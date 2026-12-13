// ─── Formatters ───────────────────────────────────────────────────────────────

export function fmtMoney(v: number | string | null | undefined): string {
    // Con separador de miles: S/ 1,350.78.
    return `S/ ${Number(v ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

/**
 * Sigla corta del banco para mostrarla como etiqueta: lo que va después del
 * último " - " ("De Credito del Peru - BCP" -> "BCP") o la primera palabra si
 * ya es una sigla ("BBVA Continental" -> "BBVA").
 */
export function siglaBanco(nombre: string | null | undefined): string {
    const n = (nombre ?? '').trim()
    if (!n) return ''
    const tras = n.split(' - ').pop()!.trim()
    if (tras !== n && tras.length <= 8) return tras.toUpperCase()
    const primera = n.split(/\s+/)[0]
    return /^[A-Z0-9]{2,6}$/.test(primera) ? primera : ''
}

export function fmtFecha(d: string | null | undefined): string {
    if (!d) return '—'
    try {
        const date = new Date(d.includes('T') ? d : `${d}T12:00:00`)
        if (isNaN(date.getTime())) return d
        return date.toLocaleDateString('es-PE', {
            day:   '2-digit',
            month: '2-digit',
            year:  'numeric',
        })
    } catch {
        return d
    }
}

export function fmtHora(d: string | null | undefined): string {
    if (!d) return ''
    try {
        return new Date(d).toLocaleTimeString('es-PE', {
            hour:   '2-digit',
            minute: '2-digit',
        })
    } catch {
        return ''
    }
}

export function fmtRel(d: string | null | undefined): string {
    if (!d) return ''
    const s = (Date.now() - new Date(d).getTime()) / 1000
    if (s < 60)    return 'hace un momento'
    if (s < 3600)  return `hace ${Math.floor(s / 60)} min`
    if (s < 86400) return `hace ${Math.floor(s / 3600)} h`
    return fmtFecha(d.split('T')[0])
}

export function getInitials(name: string): string {
    return name
        .split(' ')
        .map(w => w[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
}
// ─── Montos de la planilla (04/12/2026) ───────────────────────────────────────
// Igual que la app y el servidor: con varios depósitos, el voucher compartido o la misma factura en
// varios registros, lo cobrado de una factura no puede pasar su saldo; y lo registrado con un depósito
// no puede pasar lo que dice su voucher (planilla 005611: S/ 1,380.00 usado para S/ 1,482.13).

export interface MovimientoPlanilla {
    tipo_documento:    string
    serie?:            string | null
    numero_doc?:       string | null
    importe:           number | string
    importe_cobrado:   number | string
    cod_banco?:        string | null
    numero_operacion?: string | null
}

export interface DepositoPlanilla { cod_banco?: string | null; numero_operacion: string; importe: number }

/** Clave de la factura: tipo + serie + número (sin ceros a la izquierda); null sin documento. */
export function claveDocumento(r: Pick<MovimientoPlanilla, 'tipo_documento' | 'serie' | 'numero_doc'>): string | null {
    const serie = String(r.serie ?? '').trim().toUpperCase()
    const numero = String(r.numero_doc ?? '').trim().replace(/^0+(?=\d)/, '')
    return !serie && !numero ? null : `${String(r.tipo_documento ?? '').trim()}|${serie}|${numero}`
}

/**
 * Total de documentos: cada factura cuenta UNA vez aunque se cobre en varios registros (un registro por depósito),
 * con su mayor importe informado; los registros sin documento cuentan cada uno. Igual que el backend y la app.
 */
export function totalDocumentos(registros: Pick<MovimientoPlanilla, 'tipo_documento' | 'serie' | 'numero_doc' | 'importe'>[]): number {
    const porDoc = new Map<string, number>()
    let sinDoc = 0
    for (const r of registros) {
        const centimos = Math.round((Number(r.importe) || 0) * 100)
        const k = claveDocumento(r)
        if (k === null) sinDoc += centimos
        else porDoc.set(k, Math.max(porDoc.get(k) ?? 0, centimos))
    }
    return (sinDoc + [...porDoc.values()].reduce((s, n) => s + n, 0)) / 100
}

const mismoDeposito = (r: MovimientoPlanilla, d: DepositoPlanilla) =>
    String(r.numero_operacion ?? '').trim() === d.numero_operacion.trim()
    && (!d.cod_banco || !r.cod_banco || r.cod_banco === d.cod_banco)

/**
 * Mensaje si lo que se va a guardar ([nuevos]) junto con lo que ya tiene la planilla ([otros]) deja una
 * factura cobrada de más o un depósito usado por encima de su voucher ([depositos]); null si cuadra.
 * Se tolera un céntimo de redondeo.
 */
export function errorMontosPlanilla(otros: MovimientoPlanilla[], nuevos: MovimientoPlanilla[], depositos: DepositoPlanilla[] = []): string | null {
    const todos = [...otros, ...nuevos]
    const claves = new Set(nuevos.map(claveDocumento).filter((k): k is string => !!k))
    for (const clave of claves) {
        const del = todos.filter(r => claveDocumento(r) === clave)
        const saldo = Math.max(0, ...del.map(r => Number(r.importe) || 0))
        const cobrado = Math.round(del.reduce((s, r) => s + (Number(r.importe_cobrado) || 0), 0) * 100) / 100
        if (saldo > 0 && cobrado > saldo + 0.011) {
            const doc = [del[0].serie, del[0].numero_doc].map(x => String(x ?? '').trim()).filter(Boolean).join('-')
            return `El documento ${doc} tiene saldo ${fmtMoney(saldo)} y en la planilla suma ${fmtMoney(cobrado)} cobrado ` +
                `(${fmtMoney(cobrado - saldo)} de más${del.length > 1 ? `, en ${del.length} registros` : ''}). Revisa los importes cobrados.`
        }
    }
    for (const d of depositos) {
        if (!(d.importe > 0) || !d.numero_operacion.trim()) continue
        const con = todos.filter(r => mismoDeposito(r, d))
        const usado = Math.round(con.reduce((s, r) => s + (Number(r.importe_cobrado) || 0), 0) * 100) / 100
        if (usado > d.importe + 0.011) {
            return `El depósito N° ${d.numero_operacion.trim()} es de ${fmtMoney(d.importe)} y con él se registran ${fmtMoney(usado)} ` +
                `(${fmtMoney(usado - d.importe)} de más${con.length > 1 ? `, en ${con.length} registros` : ''}). ` +
                'El importe cobrado no puede pasar lo depositado: revisa los importes o agrega el otro voucher.'
        }
    }
    return null
}
