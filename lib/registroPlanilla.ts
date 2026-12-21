/**
 * Lógica del formulario "Nuevo registro" de la planilla de cobranza, portada línea por línea del formulario de la
 * app (lib/features/planilla_cobranza/presentation/widgets/nueva_planilla.dart): mismos campos, mismas validaciones
 * y mismos textos. Sin React, para poder probarla.
 */

export type Titular = 'CLIENTE' | 'VENDEDOR'
export type EstadoLectura = 'leyendo' | 'leido' | 'manual'
/** Campos del depósito que pueden venir del voucher (quedan con candado). */
export type CampoVoucher = 'banco' | 'fecha' | 'operacion' | 'importe'
export const CAMPOS_VOUCHER: CampoVoucher[] = ['banco', 'fecha', 'operacion', 'importe']

/** Máximo de vouchers por cobro (voucher 1 + los demás), como `maxVouchersPorCobro` de la app. */
export const MAX_VOUCHERS_POR_COBRO = 10
/** Máximo de fotos del recibo de cobranza (efectivo). */
export const MAX_FOTOS_RECIBO = 3

export const centimos = (v: number | null | undefined) => Math.round((Number(v) || 0) * 100)
export const fmtSoles = (v: number | null | undefined) => `S/ ${(Number(v) || 0).toFixed(2)}`

/** Número escrito por el usuario (acepta coma decimal); vacío o inválido -> null. */
export function monto(s: string | number | null | undefined): number | null {
    const t = String(s ?? '').trim().replace(/,/g, '.')
    if (t === '') return null
    const n = Number(t)
    return Number.isFinite(n) ? n : null
}

/** N° de operación comparable: sin espacios alrededor ni ceros a la izquierda. */
export const claveOp = (x: string | null | undefined) => String(x ?? '').trim().replace(/^0+(?=.)/, '')
export function mismaOperacion(a: string | null | undefined, b: string | null | undefined) {
    const x = claveOp(a)
    return x !== '' && x === claveOp(b)
}

/** `YAPE` o `PLIN` si el medio es una billetera; null en cualquier otro caso. */
export function medioBilletera(medio: string | null | undefined): 'YAPE' | 'PLIN' | null {
    const m = String(medio ?? '').trim().toUpperCase()
    return m === 'YAPE' || m === 'PLIN' ? m : null
}

/** Lo que el servidor lee de un voucher (POST /planilla-cobranza/leer-voucher). Lo no leído queda sin valor. */
export interface DatosVoucher {
    cod_banco?:        string
    /** AAAA-MM-DD */
    fecha?:            string
    numero_operacion?: string
    importe?:          number
    /** Cuenta de DIFAR donde llegó el dinero y su banco (si la lectura la reconoció). */
    cod_bco?:          string
    entidad_cuenta?:   string
    /** YAPE o PLIN si la lectura reconoció una billetera. */
    medio_pago?:       'YAPE' | 'PLIN'
}

/** Rango permitido para la fecha del depósito (el del selector de fecha de la app). */
export function rangoFechaDeposito(hoy = new Date()) {
    const y = hoy.getFullYear()
    return { min: `${y - 2}-01-01`, max: `${y + 1}-12-31` }
}

/** Lo leído tal cual: la fecha vale aunque sea antigua (el rango solo limita la que se escribe a mano). */
export function normalizarLectura(d: any): DatosVoucher {
    const t = (v: unknown) => {
        const s = v == null ? '' : String(v).trim()
        return s && s !== 'null' ? s : undefined
    }
    const fecha = t(d?.fecha)
    const importe = d?.importe != null ? Number(d.importe) : NaN
    const f10 = fecha?.slice(0, 10)
    const cuenta = d?.cuenta_banco && typeof d.cuenta_banco === 'object' ? d.cuenta_banco : null
    return {
        cod_banco:        t(d?.cod_banco),
        fecha:            f10 && /^\d{4}-\d{2}-\d{2}$/.test(f10) && !isNaN(Date.parse(f10)) ? f10 : undefined,
        numero_operacion: t(d?.numero_operacion),
        importe:          importe > 0 ? importe : undefined,
        cod_bco:          cuenta ? t(cuenta.cod_bco) : undefined,
        entidad_cuenta:   cuenta ? t(cuenta.entidad) : undefined,
        medio_pago:       medioBilletera(d?.medio_pago) ?? undefined,
    }
}

/** Cuenta leída, solo si es del banco elegido (si el vendedor cambió el banco, la cuenta leída ya no vale). */
export const cuentaPara = (d: DatosVoucher | null | undefined, banco: string | null | undefined) =>
    d?.cod_bco && banco && d.entidad_cuenta === banco ? d.cod_bco : undefined

/**
 * Varias hojas a la vez: posiciones de los vouchers distintos (el mismo voucher dos veces, con el mismo N° de
 * operación e importe, cuenta una sola vez) y cuántos se descartaron.
 */
export function depositosDistintos(hojas: { numero_operacion?: string; importe?: number | null }[]) {
    const unicos: number[] = []
    hojas.forEach((h, i) => {
        const op = h.numero_operacion?.trim()
        const repetido = !!op && unicos.some(u => hojas[u].numero_operacion?.trim() === op && (hojas[u].importe ?? null) === (h.importe ?? null))
        if (!repetido) unicos.push(i)
    })
    return { unicos, repetidos: hojas.length - unicos.length }
}

/** Lo cobrado debe ser mayor a 0 y no pasar el importe del documento. */
export function errorImporteCobrado(importe: number | null, cobrado: number | null) {
    if (cobrado == null || !(cobrado > 0)) return 'Ingresa el importe cobrado.'
    if (importe != null && cobrado > importe + 0.001) return 'El importe cobrado no puede ser mayor al importe del documento.'
    return null
}

/** Lo registrado en la planilla con un depósito (mismo N° de operación y, si se conoce, mismo banco). */
export function asignadoAlDeposito(
    registros: { numero_operacion?: string | null; cod_banco?: string | null; importe_cobrado: number | string }[],
    codBanco: string | null | undefined,
    operacion: string,
) {
    return registros
        .filter(r => (r.numero_operacion ?? '').trim() === operacion.trim() && (!codBanco || !r.cod_banco || r.cod_banco === codBanco))
        .reduce((s, r) => s + (Number(r.importe_cobrado) || 0), 0)
}

/** Un mismo depósito que paga varios documentos: el siguiente registro reusa el voucher y sus datos (bloqueados). */
export interface VoucherCompartido<F = unknown> {
    files:            F[]
    cod_banco:        string
    desc_banco?:      string
    /** AAAA-MM-DD */
    fecha_deposito:   string
    numero_operacion: string
    /** Importe del depósito (lo que dice el voucher). */
    importe:          number
    /** Lo ya registrado con este depósito. */
    asignado:         number
    /** CLIENTE: solo paga sus facturas (lo que sobra es saldo a favor de él). VENDEDOR o null: se reparte. */
    titular?:         Titular | null
    codigo_cliente?:  string | null
    nombre_cliente?:  string | null
    /** YAPE / PLIN si el depósito es de una billetera. */
    medio?:           string | null
}
export const quedanDe = (v: { importe: number; asignado: number }) => Math.round((v.importe - v.asignado) * 100) / 100
export const delCliente = (v: { titular?: string | null } | null | undefined) => v?.titular === 'CLIENTE'

/** Depósito tal como lo devuelve el servidor (GET /planilla-cobranza/:id/depositos y /saldo-favor). */
export interface DepositoServidor {
    id_deposito:      number
    id_planilla?:     number | null
    cod_banco?:       string | null
    medio_pago?:      string | null
    numero_operacion: string | null
    fecha_deposito:   string | null
    importe:          number | null
    aplicado:         number
    por_distribuir:   number | null
    titular?:         Titular | null
    codigo_cliente?:  string | null
    nombre_cliente?:  string | null
    numero_planilla?: string | null
    anticipo?:        unknown
}
export const conSaldo = (d: DepositoServidor) => (Number(d.por_distribuir) || 0) > 0.009

/** Un depósito ya registrado en el servidor como voucher compartido. null si no se sabe su importe, fecha o banco. */
export function compartidoDelServidor<F>(d: DepositoServidor, descBanco: (cod: string) => string | undefined, files: F[] = []): VoucherCompartido<F> | null {
    const fecha = String(d.fecha_deposito ?? '').slice(0, 10)
    if (d.importe == null || !/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !d.cod_banco) return null
    return {
        files, cod_banco: d.cod_banco, desc_banco: descBanco(d.cod_banco), fecha_deposito: fecha,
        numero_operacion: d.numero_operacion ?? '', importe: Number(d.importe), asignado: Number(d.aplicado) || 0,
        titular: d.titular ?? null, codigo_cliente: d.codigo_cliente, nombre_cliente: d.nombre_cliente,
        medio: medioBilletera(d.medio_pago),
    }
}

/** Documento del kardex elegido: lo que aún se puede cobrar y dónde ya está cobrado. */
export interface ReservaDocumento { id_planilla?: number | null; numero_planilla: string; estado: string; importe: number }
export interface DocKardex { porCobrar: number; yaCobrado: number; reservas: ReservaDocumento[] }
export const etiquetaReserva = (r: ReservaDocumento) => `planilla ${r.numero_planilla} (${r.estado})`

// --- Validación (las mismas claves y los mismos mensajes que `_validar` de la app) --------------------------

export type CampoError = 'cliente' | 'tipo' | 'importe' | 'cobrado' | 'banco' | 'fecha' | 'operacion' | 'titular' | 'recibo' | 'fotoRecibo'
export type Errores = Partial<Record<CampoError, string>>

export interface DatosValidar {
    nombreCliente: string
    tipo:          string | null
    importe:       number | null
    cobrado:       number | null
    efectivo:      boolean
    soloSaldoFavor: boolean
    banco:         string | null
    fecha:         string | null
    operacion:     string
    titular:       Titular | null
    numRecibo:     string
    hayRecibo:     boolean
    fotosRecibo:   number
    /** Documento del kardex elegido (null si se escribió a mano). */
    docKardex:     DocKardex | null
}

export function validarRegistro(d: DatosValidar): Errores {
    const e: Errores = {}
    if (!d.nombreCliente.trim()) e.cliente = 'Elige el cliente.'
    if (!d.tipo) e.tipo = 'Elige el tipo.'
    if (d.importe == null || d.importe <= 0) e.importe = 'Ingresa el importe del documento (mayor a 0).'
    if (d.cobrado == null || d.cobrado <= 0) e.cobrado = 'El importe cobrado debe ser mayor a 0.'
    else {
        const err = errorImporteCobrado(d.importe, d.cobrado)
        if (err) e.cobrado = err
        else if (d.docKardex && d.cobrado > d.docKardex.porCobrar + 0.009) {
            const k = d.docKardex
            e.cobrado = `Del documento solo quedan ${fmtSoles(k.porCobrar)} por cobrar`
                + `${k.reservas.length === 0 ? '' : ` (ya se cobraron ${fmtSoles(k.yaCobrado)} en ${k.reservas.map(etiquetaReserva).join(', ')})`}.`
        }
    }
    const bancario = !d.efectivo && !d.soloSaldoFavor
    if (bancario && !d.banco) e.banco = 'Elige el banco.'
    if (bancario && !d.fecha) e.fecha = 'Elige la fecha del depósito.'
    if (bancario && !d.operacion.trim()) e.operacion = 'Ingresa el N° de operación.'
    if (bancario && !d.titular) e.titular = 'Indica quién hizo el depósito: el cliente o tú (vendedor).'
    // Efectivo: el recibo de cobranza llenado a mano es el sustento (su número y su foto).
    if (d.efectivo && !d.numRecibo.trim()) e.recibo = 'Ingresa el N° del recibo de cobranza.'
    if (d.efectivo && !d.hayRecibo && d.fotosRecibo === 0) e.fotoRecibo = 'Sube la foto del recibo de cobranza.'
    return e
}

/** Aviso al no pasar la validación: el único error o cuántos campos faltan. */
export const avisoErrores = (e: Errores) => {
    const v = Object.values(e)
    return v.length === 1 ? v[0]! : `Completa los ${v.length} campos marcados en rojo.`
}

// --- Reparto del cobro entre los depósitos (como `_listo` de la app) ----------------------------------------

export interface DatosReparto {
    cobradoCent:     number
    /** Saldos a favor del cliente aplicados a la factura, en orden. */
    saldos:          { clave: string; cent: number }[]
    /** Operaciones que el registro ya usa como voucher (no se cuentan otra vez como saldo a favor). */
    enUso:           Set<string>
    soloSaldoFavor:  boolean
    hayVoucher1:     boolean
    /** Lo que aporta el voucher 1: su importe o lo que queda del depósito compartido. */
    disponible1Cent: number
    /** Importes de los demás vouchers, en orden. */
    extrasCent:      number[]
}

/**
 * El cobro se reparte en orden: primero el saldo a favor del cliente, luego el voucher 1 y después los demás; cada
 * uno aporta hasta su importe y solo los que se usan generan un registro. Lo que sobra no se aplica al documento.
 */
export function repartirCobro(d: DatosReparto) {
    let resta = d.cobradoCent
    const deSaldo: { i: number; cent: number }[] = []
    d.saldos.forEach((s, i) => {
        if (d.enUso.has(s.clave)) return
        const a = Math.min(s.cent, resta)
        if (a <= 0) return
        deSaldo.push({ i, cent: a })
        resta -= a
    })
    const aplica1 = d.soloSaldoFavor ? 0 : (!d.hayVoucher1 ? resta : Math.min(d.disponible1Cent, resta))
    resta -= aplica1
    const usados: { i: number; cent: number }[] = []
    d.extrasCent.forEach((c, i) => {
        const a = Math.min(c, resta)
        if (a <= 0) return
        usados.push({ i, cent: a })
        resta -= a
    })
    return { deSaldo, aplica1, usados }
}

/** Lo que sobra de los vouchers NUEVOS sobre el importe cobrado (el saldo a favor se usa primero). */
export function excedenteVouchers(d: { efectivo: boolean; hayVoucher1: boolean; cobrado: number | null; totalDepositos: number; totalSaldoFavor: number }) {
    if (d.efectivo || !d.hayVoucher1) return 0
    const c = d.cobrado ?? 0
    if (c <= 0) return 0
    const paraVouchers = Math.max(0, centimos(c) - centimos(d.totalSaldoFavor))
    return Math.max(0, (centimos(d.totalDepositos - d.totalSaldoFavor) - paraVouchers) / 100)
}

/** Lo que dicen los depósitos cuando no cuadra con el importe cobrado (null si cuadra o no hay voucher). */
export function difiereImporte(d: { hayVoucher1: boolean; totalDepositos: number; cobrado: number | null }) {
    const c = d.cobrado ?? 0
    if (!d.hayVoucher1 || d.totalDepositos <= 0 || c <= 0 || Math.abs(c - d.totalDepositos) <= 0.009) return null
    return d.totalDepositos
}

/** Mensajes cuando los depósitos no cubren el importe cobrado. */
export function avisoNoCubre(d: { haySaldoFavor: boolean; hayExtras: boolean; totalDepositos: number; cobrado: number }) {
    const falta = (centimos(d.cobrado) - centimos(d.totalDepositos)) / 100
    return `${d.haySaldoFavor ? 'El saldo a favor y los vouchers suman' : !d.hayExtras ? 'El voucher dice' : 'Los vouchers suman'} ${fmtSoles(d.totalDepositos)} y el importe cobrado es `
        + `${fmtSoles(d.cobrado)}: faltan ${fmtSoles(falta)}. Agrega el voucher que falta o corrige el importe cobrado.`
}

// --- Lo que entrega el formulario y los depósitos de la planilla en curso -----------------------------------

/** Un depósito (voucher) cargado en el registro: lo que quede sin asignar de él se ofrece para otra factura. */
export interface DepositoRegistro<F = unknown> {
    files:           F[]
    cod_banco:       string
    desc_banco?:     string
    /** AAAA-MM-DD */
    fecha:           string
    operacion:       string
    importe:         number
    titular:         Titular | null
    codigo_cliente:  string | null
    nombre_cliente:  string
    medio?:          string | null
}

/** Recibo de cobranza llenado a mano (sustento de un cobro en EFECTIVO): puede cubrir varias facturas del MISMO cliente. */
export interface ReciboEfectivo<F = unknown> {
    numero:          string
    fotos:           F[]
    codigo_cliente:  string | null
    nombre_cliente:  string
}

/** El depósito de un registro como voucher compartido, con lo ya registrado en la planilla. */
export function compartidoDe<F>(
    d: DepositoRegistro<F>,
    registros: { numero_operacion?: string | null; cod_banco?: string | null; importe_cobrado: number | string }[],
): VoucherCompartido<F> {
    return {
        files: d.files, cod_banco: d.cod_banco, desc_banco: d.desc_banco, fecha_deposito: d.fecha, numero_operacion: d.operacion,
        importe: d.importe, asignado: asignadoAlDeposito(registros, d.cod_banco, d.operacion),
        titular: d.titular, codigo_cliente: d.codigo_cliente, nombre_cliente: d.nombre_cliente, medio: d.medio ?? null,
    }
}

/** Lo que falta de un voucher para poder usarlo (se completa a mano). */
export function faltanDeVoucher(d: { banco: string | null; fecha: string | null; operacion: string; importe: string | number | null }) {
    return [
        ...(!d.banco ? ['banco'] : []),
        ...(!d.fecha ? ['fecha'] : []),
        ...(!String(d.operacion ?? '').trim() ? ['n° de operación'] : []),
        ...(!((monto(d.importe) ?? 0) > 0) ? ['importe'] : []),
    ]
}

/** Fecha dentro del rango del selector de la app; fuera de él cuenta como no elegida. */
export function fechaEnRango(f: string | null | undefined, hoy = new Date()) {
    const r = rangoFechaDeposito(hoy)
    return f && /^\d{4}-\d{2}-\d{2}$/.test(f) && f >= r.min && f <= r.max ? f : null
}

/**
 * Motivo de un error del servidor, con los mismos textos que la app (`mapDioError`): solo la primera línea, y un
 * texto propio cuando no hubo respuesta, el envío pesa demasiado, o el servidor no dijo por qué.
 */
export function motivoError(error: any, porDefecto: string): string {
    const res = error?.response
    if (!res) {
        // Sin respuesta: no hubo conexión o se agotó el tiempo.
        return error?.request || error?.code ? 'No se pudo conectar con el servidor. Revisa tu conexion.' : porDefecto
    }
    const data = res.data
    const dicho = data && typeof data === 'object'
        ? (data.message != null ? String(data.message) : (data.error && typeof data.error === 'object' && data.error.message != null ? String(data.error.message) : null))
        : null
    let texto: string
    if (res.status === 401) texto = dicho ?? 'Sesion expirada. Inicia sesion nuevamente.'
    else if (res.status === 413) texto = 'Los archivos pesan demasiado para el servidor. Quita alguno o toma la foto de nuevo.'
    else if (res.status === 500) texto = dicho ?? 'Error interno del servidor. Intentalo mas tarde.'
    else texto = dicho ?? porDefecto
    return texto.split('\n')[0]
}

/** Total de documentos de la planilla en curso, como la app: cada documento (cliente + tipo + serie + número) se suma una vez. */
export function totalDocumentosPlanilla(registros: { codigo_cliente?: string | null; nombre_cliente?: string | null; tipo_documento?: string | null; serie?: string | null; numero_doc?: string | null; importe: number | string }[]): number {
    const vistos = new Set<string>()
    let total = 0
    for (const r of registros) {
        const numero = (r.numero_doc ?? '').trim()
        const doc = `${(r.codigo_cliente ?? r.nombre_cliente ?? '').trim()}|${(r.tipo_documento ?? '').trim()}|${(r.serie ?? '').trim().toUpperCase()}|${numero.replace(/^0+(?=\d)/, '')}`
        if (numero && vistos.has(doc)) continue
        vistos.add(doc)
        total += Number(r.importe) || 0
    }
    return total
}
