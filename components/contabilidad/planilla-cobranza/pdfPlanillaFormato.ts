import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb, RGB } from 'pdf-lib'
import { cargarLogoPdf, sanitizarPdf, truncarPdf } from '@/components/reporte/pdfCabecera'
import { crearPdfReporte, hexARgb, aclarar, OpcionesPdfReporte } from '@/components/reporte/pdfOpciones'
import { CatalogosBanco, PlanillaCabecera, PlanillaDetalle, TipoComprobante } from '@/app/types/planilla-types'
import { ConciliacionPlanilla, VoucherConciliado } from '@/lib/conciliacionPlanilla'

/**
 * PDF de la planilla de cobranza con el mismo formato que la planilla impresa
 * que llenan los vendedores: cabecera con Fecha / Zona / Vendedor / N° planilla,
 * tabla Cliente · Documento · Liquidación de cobranza, totales, observaciones y
 * las leyendas de tipo de documento y código de banco.
 */

const PAGE_W = 841.89
const PAGE_H = 595.28
const M      = 24
const W      = PAGE_W - M * 2

const COLS: { h: string; w: number; align: 'left' | 'center' | 'right' }[] = [
    { h: 'CÓDIGO',      w: 70,  align: 'left'   },
    { h: 'NOMBRE',      w: 202, align: 'left'   },
    { h: 'T/D',         w: 26,  align: 'center' },
    { h: 'SERIE',       w: 38,  align: 'center' },
    { h: 'N° DOC.',     w: 52,  align: 'center' },
    { h: 'IMPORTE COBRADO',    w: 64,  align: 'right'  },
    { h: 'RECIBO N°',   w: 56,  align: 'center' },
    { h: 'IMPORTE DEPOSITADO', w: 66,  align: 'right'  },
    { h: 'C/B',         w: 28,  align: 'center' },
    { h: 'FEC. DEP.',   w: 54,  align: 'center' },
    { h: 'N° OP',       w: 74,  align: 'center' },
    { h: 'N° CHEQUE',   w: 64,  align: 'center' },
]
// Grupos de la fila superior del encabezado: [título, cantidad de columnas]
const GRUPOS: [string, number][] = [['CLIENTE', 2], ['DOCUMENTO', 4], ['LIQUIDACIÓN DE COBRANZA', 6]]
/** Columnas del depósito (importe, C/B, fecha, N° OP): una sola celda para todos los documentos del mismo voucher. */
const COLS_DEPOSITO = [7, 8, 9, 10]

const FILA_H        = 15
const ESPACIO_PIE   = 8    // aire entre la tabla y los totales
const LEY_H         = 11   // alto de cada renglón de las leyendas
const FILAS_MINIMAS = 18   // la planilla impresa siempre muestra renglones vacíos para completar
const NEGRO  = rgb(0.1, 0.1, 0.1)
const LINEA  = rgb(0.35, 0.35, 0.35)
const ROJO   = rgb(0.78, 0.1, 0.1)

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const fechaLarga = (f?: string | null) => {
    const m = String(f ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/)
    return m ? `${Number(m[3])} de ${MESES[Number(m[2]) - 1]} de ${m[1]}` : ''
}
const fechaCorta = (f?: string | null) => {
    const m = String(f ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/)
    return m ? `${m[3]}/${m[2]}/${m[1].slice(2)}` : ''
}
const ESTADOS: Record<string, string> = { borrador: 'Borrador', enviado: 'Enviada', validado: 'Aprobada', rechazado: 'Observada' }
/** 'YYYY-MM-DDTHH:mm…' (o Date ISO) → '17/10/2026 10:10 p. m.' en hora local. */
const fechaHora = (f?: string | null) => {
    if (!f) return ''
    const d = new Date(f)
    if (isNaN(d.getTime())) return ''
    return `${d.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' })} ${d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: true })}`
}
const monto = (v: unknown) => {
    const n = Number(v)
    return Number.isFinite(n) && n !== 0 ? n.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : ''
}

interface Fuentes { normal: PDFFont; negrita: PDFFont }

function texto(page: PDFPage, f: PDFFont, t: string, x: number, y: number, w: number, size: number,
               align: 'left' | 'center' | 'right' = 'left', color: RGB = NEGRO) {
    const limpio = truncarPdf(t, w - 4, size, f)
    const ancho = f.widthOfTextAtSize(limpio, size)
    const px = align === 'left' ? x + 3 : align === 'right' ? x + w - 3 - ancho : x + (w - ancho) / 2
    page.drawText(limpio, { x: px, y, size, font: f, color })
}

const GRILLA = rgb(0.8, 0.8, 0.82)
const R      = 6   // radio de las esquinas redondeadas

/**
 * Rectángulo con esquinas redondeadas (pdf-lib no lo trae): se dibuja como path SVG.
 * radios = [arriba-izq, arriba-der, abajo-der, abajo-izq]; (x, y) es la esquina inferior izquierda.
 */
function redondeado(page: PDFPage, x: number, y: number, w: number, h: number,
                    { radios = [R, R, R, R], borde, fondo, grosor = 0.8 }:
                    { radios?: number[]; borde?: RGB; fondo?: RGB; grosor?: number } = {}) {
    const [tl, tr, br, bl] = radios.map(r => Math.min(r, w / 2, h / 2))
    const d = `M ${tl} 0 H ${w - tr} Q ${w} 0 ${w} ${tr} V ${h - br} Q ${w} ${h} ${w - br} ${h} `
            + `H ${bl} Q 0 ${h} 0 ${h - bl} V ${tl} Q 0 0 ${tl} 0 Z`
    page.drawSvgPath(d, {
        x, y: y + h,
        color: fondo,
        borderColor: borde,
        borderWidth: borde ? grosor : 0,
    })
}

function linea(page: PDFPage, x1: number, y1: number, x2: number, y2: number, color = GRILLA, grosor = 0.5) {
    page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, color, thickness: grosor })
}

/** Archivos que se pueden anexar después de la planilla. */
export interface AnexosPlanilla {
    /** Vouchers de cada registro (imagen o PDF), con su URL pública. */
    vouchers: { id_detalle: number; url: string }[]
    /** PDF de los recibos de cuenta, por número de recibo tal como figura en el registro. */
    recibos:  Record<string, string>
}

/** Fuentes del PDF: Roboto, la misma de los PDF de la app; si no carga, Helvetica. */
async function cargarFuentes(pdf: PDFDocument): Promise<Fuentes> {
    try {
        const leer = (url: string) => fetch(url).then(r => { if (!r.ok) throw new Error(url); return r.arrayBuffer() })
        const [{ default: fontkit }, normal, negrita] = await Promise.all([
            import('@pdf-lib/fontkit'), leer('/fonts/Roboto-Regular.ttf'), leer('/fonts/Roboto-Bold.ttf'),
        ])
        pdf.registerFontkit(fontkit)
        return { normal: await pdf.embedFont(normal), negrita: await pdf.embedFont(negrita) }
    } catch (e) {
        console.warn('PDF planilla: sin Roboto, se usa Helvetica', e)
        return { normal: await pdf.embedFont(StandardFonts.Helvetica), negrita: await pdf.embedFont(StandardFonts.HelveticaBold) }
    }
}

/** Depósito que respalda un registro, para combinar sus celdas en la tabla. */
interface DepositoFila {
    clave:     string
    importe:   number | null
    cod_banco: string | null
    fecha:     string | null
    operacion: string | null
    nota:      string          // segunda línea pequeña: anticipo, saldo a favor, sin aplicar
}

/** Nombre corto del excedente de un voucher: sin aplicar (vendedor), no aplicable (cta 7590102) o anticipo (cta 122). */
const nombreExcedente = (v: VoucherConciliado) => v.estado === 'diferencia_vendedor' ? 'sin aplicar'
    : v.estado === 'no_aplicable_registrado' || v.estado === 'no_aplicable_pendiente' ? 'no aplicable' : 'anticipo'

function depositosPorRegistro(detalle: PlanillaDetalle[], c?: ConciliacionPlanilla): Map<number, DepositoFila> {
    const mapa = new Map<number, DepositoFila>()
    const agregar = (v: VoucherConciliado, ajeno: boolean) => {
        const nota = ajeno ? 'saldo a favor'
            : v.excedente > 0.004 ? `${nombreExcedente(v)} ${monto(v.excedente)}` : ''
        for (const l of v.lineas) {
            if (mapa.has(l.id_detalle)) continue
            mapa.set(l.id_detalle, { clave: `dep-${v.id_deposito}`, importe: ajeno ? null : v.importe, cod_banco: v.cod_banco,
                                     fecha: v.fecha, operacion: v.numero_operacion, nota })
        }
    }
    c?.vouchers.forEach(v => agregar(v, false))
    c?.saldosFavorUsados.forEach(v => agregar(v, true))
    // Sin depósito registrado (efectivo o planilla anterior al registro de depósitos): cada registro va solo.
    for (const r of detalle) {
        if (mapa.has(r.id_detalle)) continue
        mapa.set(r.id_detalle, { clave: `reg-${r.id_detalle}`, importe: c ? null : (Number(r.importe_cobrado) || null),
                                 cod_banco: r.cod_banco ?? null, fecha: r.fecha_deposito ?? null, operacion: r.numero_operacion ?? null, nota: '' })
    }
    return mapa
}

export async function construirPdfPlanilla(
    planilla: PlanillaCabecera,
    detalle: PlanillaDetalle[],
    tipos: TipoComprobante[],
    bancos: CatalogosBanco[],
    op: OpcionesPdfReporte,
    anexos?: AnexosPlanilla,
    conciliacion?: ConciliacionPlanilla,
): Promise<Uint8Array> {
    const pdf = await crearPdfReporte(op.tamanoLetra)
    const fuentes = await cargarFuentes(pdf)
    const logo  = await cargarLogoPdf(pdf)
    const acento = hexARgb(op.color)
    const suave  = aclarar(acento, 0.88)

    const impresoEn = fechaHora(new Date().toISOString())
    const totalCbza = detalle.reduce((s, r) => s + (Number(r.importe_cobrado) || 0), 0)
    const deps = depositosPorRegistro(detalle, conciliacion)
    // Los documentos de un mismo depósito van seguidos, en el orden en que se registraron.
    const primero = new Map<string, number>()
    detalle.forEach((r, i) => { const k = deps.get(r.id_detalle)!.clave; if (!primero.has(k)) primero.set(k, i) })
    const ordenados = detalle.map((r, i) => ({ r, i, k: deps.get(r.id_detalle)!.clave }))
        .sort((a, b) => primero.get(a.k)! - primero.get(b.k)! || a.i - b.i).map(x => x.r)
    const totalDep = conciliacion?.vouchers.length ? conciliacion.totales.depositado
        : [...new Map([...deps.values()].map(d => [d.clave, d.importe ?? 0])).values()].reduce((s, v) => s + v, 0)

    // Filas por página: la última deja espacio para totales, observaciones y leyendas.
    // Cuántas filas caben, según el espacio real: la cabecera ocupa hasta el inicio de la tabla y la última página
    // además lleva el pie (totales 32 + leyenda más alta de 6 renglones 84). Así el pie nunca pasa a otra hoja.
    const Y_FILAS = PAGE_H - M - 124                      // borde superior del primer renglón
    const ALTO_PIE = ESPACIO_PIE + 36 + 12 + 6 * LEY_H
    const FILAS_PAGINA = Math.floor((Y_FILAS - M) / FILA_H)
    const FILAS_ULTIMA = Math.floor((Y_FILAS - M - ALTO_PIE) / FILA_H)
    const paginas: PlanillaDetalle[][] = []
    let resto = [...ordenados]
    while (resto.length > FILAS_ULTIMA) {
        // Deja al menos una fila para la última página, que lleva el pie.
        const n = Math.min(FILAS_PAGINA, resto.length - 1)
        paginas.push(resto.slice(0, n))
        resto = resto.slice(n)
    }
    paginas.push(resto)

    paginas.forEach((filas, ip) => {
        const page = pdf.addPage([PAGE_W, PAGE_H])
        const ultima = ip === paginas.length - 1
        let y = PAGE_H - M

        // ── Cabecera ────────────────────────────────────────────────────────
        if (logo) {
            const h = 38, w = (logo.width / logo.height) * h
            page.drawImage(logo, { x: M, y: y - h, width: w, height: h })
        }
        page.drawText('DISTRIBUIDORA E IMPORTADORA FARMACEUTICA S.A.C.', { x: M, y: y - 48, size: 7.5, font: fuentes.negrita, color: acento })
        page.drawText('RUC 20481321892  ·  Jr. M. Villavicencio 783  ·  Telf. 043-706762  ·  Chimbote', { x: M, y: y - 58, size: 6.5, font: fuentes.normal, color: NEGRO })

        const titulo = sanitizarPdf(op.titulo || 'PLANILLA DE COBRANZA').toUpperCase()
        const tw = fuentes.negrita.widthOfTextAtSize(titulo, 18)
        page.drawText(titulo, { x: M + (W - tw) / 2, y: y - 26, size: 18, font: fuentes.negrita, color: acento })

        const numero = `N° ${planilla.numero_planilla ?? ''}`
        const nw = fuentes.negrita.widthOfTextAtSize(numero, 15)
        page.drawText(numero, { x: PAGE_W - M - nw, y: y - 24, size: 15, font: fuentes.negrita, color: ROJO })
        const impreso = `Impreso: ${impresoEn}${paginas.length > 1 ? `  ·  Página ${ip + 1} de ${paginas.length}` : ''}`
        page.drawText(impreso, { x: PAGE_W - M - fuentes.normal.widthOfTextAtSize(impreso, 7), y: y - 38, size: 7, font: fuentes.normal, color: LINEA })
        const estado = [`Estado: ${ESTADOS[planilla.estado] ?? planilla.estado ?? ''}`,
                        planilla.fecha_envio ? `Enviada: ${fechaHora(planilla.fecha_envio)}` : '',
                        planilla.fecha_revision ? `Revisada: ${fechaHora(planilla.fecha_revision)}` : '']
            .filter(Boolean).join('  ·  ')
        page.drawText(sanitizarPdf(estado), { x: PAGE_W - M - fuentes.normal.widthOfTextAtSize(sanitizarPdf(estado), 7), y: y - 48, size: 7, font: fuentes.normal, color: LINEA })

        // Fila de datos: FECHA | ZONA | VENDEDOR | N° PLANILLA
        y -= 84
        const datos: [string, string, number][] = [
            ['FECHA', fechaLarga(planilla.fecha_ruta), 0.24],
            ['ZONA', planilla.zona ?? '', 0.2],
            ['VENDEDOR', `${planilla.codigo_vendedor ?? ''} ${planilla.nombre_vendedor ?? ''}`.trim(), 0.38],
            ['N° PLANILLA', planilla.numero_planilla ?? '', 0.18],
        ]
        let x = M
        const SEP = 6
        datos.forEach(([et, val, frac], i) => {
            const w = W * frac - (i < datos.length - 1 ? SEP : 0)
            const wEt = fuentes.negrita.widthOfTextAtSize(et, 7) + 12
            redondeado(page, x, y, wEt, 20, { radios: [R, 0, 0, R], fondo: suave })
            redondeado(page, x, y, w, 20, { borde: LINEA })
            texto(page, fuentes.negrita, et, x, y + 7, wEt, 7, 'center', acento)
            texto(page, fuentes.normal, val, x + wEt, y + 7, w - wEt, 8.5, 'left')
            x += w + SEP
        })

        // ── Tabla: fondo de encabezados, grilla fina y marco redondeado ─────
        y -= 10
        const renglones = ultima ? Math.max(filas.length, Math.min(FILAS_MINIMAS, FILAS_ULTIMA)) : FILAS_PAGINA
        const yTop = y
        const yCols = yTop - 14
        const yFilas = yCols - 16
        const yFin = yFilas - renglones * FILA_H
        const bordes: number[] = []
        COLS.reduce((acc, c) => { bordes.push(acc); return acc + c.w }, M)
        bordes.push(M + W)

        redondeado(page, M, yCols, W, 14, { radios: [R, R, 0, 0], fondo: acento })
        page.drawRectangle({ x: M, y: yFilas, width: W, height: 16, color: suave })
        for (let i = 0; i < renglones; i++) {
            if (i % 2 === 1) page.drawRectangle({ x: M, y: yFilas - (i + 1) * FILA_H, width: W, height: FILA_H, color: aclarar(acento, 0.965) })
        }

        // Títulos de grupo, separados por una línea blanca
        let ic = 0
        for (const [g, n] of GRUPOS) {
            const x0 = bordes[ic], x1 = bordes[ic + n]
            texto(page, fuentes.negrita, g, x0, yCols + 4, x1 - x0, 7.5, 'center', rgb(1, 1, 1))
            if (ic > 0) linea(page, x0, yCols, x0, yTop, rgb(1, 1, 1), 0.8)
            ic += n
        }
        // Títulos de columna
        COLS.forEach((c, ci) => {
            const corte = c.h.indexOf(' ')
            if (corte > 0 && fuentes.negrita.widthOfTextAtSize(c.h, 6.5) > c.w - 4) {
                texto(page, fuentes.negrita, c.h.slice(0, corte), bordes[ci], yFilas + 9, c.w, 5.8, 'center', acento)
                texto(page, fuentes.negrita, c.h.slice(corte + 1), bordes[ci], yFilas + 2.5, c.w, 5.8, 'center', acento)
            } else texto(page, fuentes.negrita, c.h, bordes[ci], yFilas + 5, c.w, 6.5, 'center', acento)
        })

        // Bloques de documentos seguidos con el mismo depósito: sus celdas de depósito se combinan.
        const bloques: { desde: number; hasta: number; d: DepositoFila }[] = []
        filas.forEach((r, i) => {
            const d = deps.get(r.id_detalle)!
            const b = bloques[bloques.length - 1]
            if (b && b.d.clave === d.clave) b.hasta = i
            else bloques.push({ desde: i, hasta: i, d })
        })
        const yFila = (i: number) => yFilas - (i + 1) * FILA_H
        const x0Dep = bordes[COLS_DEPOSITO[0]], x1Dep = bordes[COLS_DEPOSITO[COLS_DEPOSITO.length - 1] + 1]
        // Fondo uniforme en la celda combinada, del mismo tono suave de la cebra, para que se lea como una sola.
        for (const b of bloques) if (b.hasta > b.desde)
            page.drawRectangle({ x: x0Dep, y: yFila(b.hasta), width: x1Dep - x0Dep, height: (b.hasta - b.desde + 1) * FILA_H, color: aclarar(acento, 0.965) })

        // Grilla: verticales internas (más marcadas entre grupos) y horizontales entre filas
        const inicioGrupo = new Set([2, 6])
        for (let ci = 1; ci < COLS.length; ci++) {
            linea(page, bordes[ci], yCols, bordes[ci], yFin, inicioGrupo.has(ci) ? LINEA : GRILLA, inicioGrupo.has(ci) ? 0.7 : 0.5)
        }
        linea(page, M, yFilas, M + W, yFilas, LINEA, 0.7)
        const dentro = new Set<number>()   // renglones cuya línea inferior queda dentro de un depósito
        for (const b of bloques) for (let i = b.desde; i < b.hasta; i++) dentro.add(i)
        for (let i = 1; i < renglones; i++) {
            const yy = yFilas - i * FILA_H
            if (dentro.has(i - 1)) { linea(page, M, yy, x0Dep, yy); linea(page, x1Dep, yy, M + W, yy) }
            else linea(page, M, yy, M + W, yy)
        }

        filas.forEach((r, i) => {
            const valores = [
                r.codigo_cliente ?? '', r.nombre_cliente ?? '', r.tipo_documento ?? '', r.serie ?? '',
                r.numero_doc ?? '', monto(r.importe_cobrado), r.numero_recibo ?? '', '', '', '', '', r.numero_cheque ?? '',
            ]
            const yt = yFilas - (i + 1) * FILA_H + 5
            COLS.forEach((c, ci) => { if (valores[ci]) texto(page, fuentes.normal, valores[ci], bordes[ci], yt, c.w, 7.5, c.align) })
        })
        for (const b of bloques) {
            const d = b.d
            const yc = yFila(b.hasta) + (b.hasta - b.desde + 1) * FILA_H / 2   // centro vertical del bloque
            const yt = d.nota ? yc + 0.5 : yc - 2.7
            const importe = d.importe !== null ? monto(d.importe) : ''
            if (importe) texto(page, b.hasta > b.desde ? fuentes.negrita : fuentes.normal, importe, bordes[7], yt, COLS[7].w, 7.5, 'center')
            if (d.nota) texto(page, fuentes.normal, d.nota, bordes[7], yc - 6.3, COLS[7].w, 5.3, 'center', d.nota.startsWith('sin aplicar') ? ROJO : LINEA)
            if (d.cod_banco) texto(page, fuentes.normal, d.cod_banco, bordes[8], yc - 2.7, COLS[8].w, 7.5, 'center')
            if (d.fecha) texto(page, fuentes.normal, fechaCorta(d.fecha), bordes[9], yc - 2.7, COLS[9].w, 7.5, 'center')
            if (d.operacion) texto(page, fuentes.normal, d.operacion, bordes[10], yc - 2.7, COLS[10].w, 7.5, 'center')
        }

        redondeado(page, M, yFin, W, yTop - yFin, { borde: LINEA, grosor: 0.9 })
        y = yFin

        if (!ultima) return
        y -= ESPACIO_PIE

        // ── Totales ─────────────────────────────────────────────────────────
        const xCol = (i: number) => M + COLS.slice(0, i).reduce((s, c) => s + c.w, 0)
        // Como en la planilla impresa: la etiqueta en dos líneas a la izquierda del total.
        const totalCaja = (linea1: string, linea2: string, valor: number, ic: number, anchoEt: number) => {
            const xv = xCol(ic)
            texto(page, fuentes.negrita, linea1, xv - anchoEt, y - 10, anchoEt, 6.5, 'right', acento)
            texto(page, fuentes.negrita, linea2, xv - anchoEt, y - 18, anchoEt, 6.5, 'right', acento)
            redondeado(page, xv, y - 21, COLS[ic].w, 18, { radios: [4, 4, 4, 4], borde: acento, fondo: aclarar(acento, 0.94), grosor: 0.9 })
            texto(page, fuentes.negrita, monto(valor) || '0.00', xv, y - 14, COLS[ic].w, 8.5, 'right')
        }
        totalCaja('TOTAL', 'COBRADO', totalCbza, 5, 60)
        totalCaja('TOTAL', 'DEPOSITADO', totalDep, 7, COLS[6].w)
        // Cuadre con el banco: lo depositado en los vouchers = lo aplicado a facturas + anticipos de clientes.
        if (conciliacion && conciliacion.vouchers.length) {
            const t = conciliacion.totales
            const partes = [`Aplicado a facturas S/ ${monto(t.aplicadoVoucher) || '0.00'}`]
            if (t.anticipos > 0.004) partes.push(`Anticipos (cta 122) S/ ${monto(t.anticipos)}`)
            if (t.noAplicables > 0.004) partes.push(`No aplicable (cta 7590102) S/ ${monto(t.noAplicables)}`)
            if (t.diferencias > 0.004) partes.push(`Sin aplicar S/ ${monto(t.diferencias)}`)
            texto(page, fuentes.negrita, `TOTAL DEPOSITADO (VOUCHERS): S/ ${monto(t.depositado) || '0.00'}`, M, y - 10, 300, 8, 'left', acento)
            texto(page, fuentes.normal, `= ${partes.join(' + ')}`, M, y - 20, 300, 7, 'left', NEGRO)
        }
        y -= 36

        // ── Observaciones ───────────────────────────────────────────────────
        const altoObs = 62
        const anchoObs = 430
        redondeado(page, M, y - altoObs, anchoObs, altoObs, { borde: LINEA })
        page.drawText('OBSERVACIONES', { x: M + 4, y: y - 11, size: 7.5, font: fuentes.negrita, color: acento })
        // La observación del vendedor para Contabilidad (excedentes no aplicables) va primero.
        const obs = [conciliacion?.observacionContable?.observacion, planilla.observacion_admin, op.nota].filter(Boolean).join(' · ')
        const lineas = partir(sanitizarPdf(obs), fuentes.normal, 8, anchoObs - 10).slice(0, 4)
        lineas.forEach((l, i) => page.drawText(l, { x: M + 5, y: y - 24 - i * 10, size: 8, font: fuentes.normal, color: NEGRO }))

        // ── Leyendas: tipo de documento y código de banco ───────────────────
        // Los bancos de DIFAR con nombre corto, como en la planilla impresa (Interbank es 38 en el catálogo, el código
        // que usan Access y la cuenta 006). Otro banco solo aparece si algún registro lo usa.
        const PRINCIPALES: [string, string][] = [['02', 'BCP'], ['38', 'INTERBANK'], ['11', 'BBVA']]
        const usados = new Set([...detalle.map(r => r.cod_banco), ...[...deps.values()].map(d => d.cod_banco)].filter(Boolean) as string[])
        const leyBancos = [
            ...PRINCIPALES.map(([c, n]) => `${c} ${n}`),
            ...bancos.filter(b => usados.has(b.CodigoEntidadFinanciera) && !PRINCIPALES.some(([c]) => c === b.CodigoEntidadFinanciera))
                .slice(0, 3).map(b => `${b.CodigoEntidadFinanciera} ${b.DescripcionEntidadFinanciera}`),
        ]
        const leyTipos = tipos.slice(0, 6).map(t => `${t.codigo} ${t.descripcion}`)
        leyenda(page, fuentes, 'TIPO DCMTO.', leyTipos, M + anchoObs + 16, y, 140, acento)
        leyenda(page, fuentes, 'CÓDIGO BCO.', leyBancos, M + anchoObs + 166, y, W - anchoObs - 166, acento)
    })

    if (conciliacion && (conciliacion.vouchers.length || conciliacion.saldosFavorUsados.length))
        dibujarConciliacion(pdf, fuentes, planilla, conciliacion, bancos, acento)

    if (anexos && (op.extras?.vouchers || op.extras?.recibos))
        await anexarPorRegistro(pdf, fuentes, planilla, detalle, bancos, anexos, acento, !!op.extras?.vouchers, !!op.extras?.recibos)

    return pdf.save()
}

// ─── Conciliación de vouchers ────────────────────────────────────────────────

const VERDE = rgb(0.02, 0.45, 0.3)

/**
 * Hoja de conciliación: cada voucher con las facturas que cubre y su excedente. Si el depósito es del cliente, el
 * excedente es su saldo a favor (anticipo 13 OP, cuenta 122); si es del vendedor no debe haberlo (se marca a revisar).
 * Al final, el cuadre: total depositado = aplicado a facturas + anticipos (+ sin aplicar).
 */
function dibujarConciliacion(pdf: PDFDocument, f: Fuentes, planilla: PlanillaCabecera, c: ConciliacionPlanilla,
                             bancos: CatalogosBanco[], acento: RGB) {
    const nombreBanco = (cod: string | null) => bancos.find(b => b.CodigoEntidadFinanciera === cod)?.DescripcionEntidadFinanciera ?? ''
    // Columnas: voucher/cliente | documento | importe | observación
    const C = [{ x: M, w: 300 }, { x: M + 300, w: 110 }, { x: M + 410, w: 90 }, { x: M + 500, w: W - 500 }]
    const ALTO = 15
    let page: PDFPage
    let y = 0
    let hoja = 0

    const nuevaHoja = () => {
        page = pdf.addPage([PAGE_W, PAGE_H])
        hoja += 1
        cabeceraAnexo(page, f, 'CONCILIACIÓN DE VOUCHERS',
            `Planilla N° ${planilla.numero_planilla} · ${planilla.nombre_vendedor ?? ''}${hoja > 1 ? ` · continuación ${hoja}` : ''}`, acento)
        y = PAGE_H - M - 50
        redondeado(page, M, y - 14, W, 14, { radios: [R, R, 0, 0], fondo: aclarar(acento, 0.85) })
        ;['VOUCHER / CLIENTE', 'DOCUMENTO', 'IMPORTE', 'OBSERVACIÓN'].forEach((h, i) =>
            texto(page, f.negrita, h, C[i].x, y - 10, C[i].w, 7, i === 2 ? 'right' : 'left', acento))
        y -= 14
    }
    const fila = (celdas: string[], { negrita = false, fondo, color = NEGRO, sangria = 0 }:
                  { negrita?: boolean; fondo?: RGB; color?: RGB; sangria?: number } = {}) => {
        if (y - ALTO < M + 70) nuevaHoja()
        if (fondo) page.drawRectangle({ x: M, y: y - ALTO, width: W, height: ALTO, color: fondo })
        celdas.forEach((t, i) => {
            if (!t) return
            const x = C[i].x + (i === 0 ? sangria : 0)
            texto(page, negrita ? f.negrita : f.normal, sanitizarPdf(t), x, y - 10.5, C[i].w - (i === 0 ? sangria : 0), 7.5, i === 2 ? 'right' : 'left', color)
        })
        linea(page, M, y - ALTO, M + W, y - ALTO)
        y -= ALTO
    }
    const bloque = (v: VoucherConciliado, ajeno: boolean) => {
        const quien = v.titular === 'CLIENTE' ? `Depósito del cliente${v.nombre_cliente ? ` ${v.nombre_cliente}` : ''}` : 'Depósito del vendedor'
        const cab = [`Op. ${v.numero_operacion || '-'}`, nombreBanco(v.cod_banco), fechaCorta(v.fecha)].filter(Boolean).join(' · ')
        fila([cab, '', ajeno ? '' : v.importe === null ? 'sin importe' : monto(v.importe) || '0.00',
              ajeno ? 'Saldo a favor de una planilla anterior (no entra al banco)' : quien],
             { negrita: true, fondo: aclarar(acento, 0.93) })
        v.lineas.forEach(l => fila([l.cliente, l.documento, monto(l.importe) || '0.00', 'Aplicado a la factura'], { sangria: 12 }))
        if (!ajeno && v.excedente > 0.004) {
            const vendedor = v.estado === 'diferencia_vendedor'
            const redondeo = v.estado === 'no_aplicable_registrado' || v.estado === 'no_aplicable_pendiente'
            const doc = redondeo ? `Cta ${v.redondeo?.cuenta ?? '7590102'}`
                : v.anticipo?.documento ?? (vendedor ? '' : `13 OP-${Number(v.numero_operacion) || v.numero_operacion}`)
            const obs = vendedor ? 'REVISAR: el depósito del vendedor debe cubrir solo cobros'
                : redondeo ? `No aplicable (redondeo del depósito): Ingresos por redondeo${v.estado === 'no_aplicable_pendiente' ? ' (al aceptar en Libro Caja)' : ' registrado'}`
                : v.anticipo ? `Anticipo cta 122 registrado${v.anticipo.usado > 0.004 ? ` · usado ${monto(v.anticipo.usado)}` : ''} · disponible ${monto(v.anticipo.disponible) || '0.00'}`
                : 'Anticipo cta 122: se registra al aceptar en Libro Caja'
            fila([vendedor ? 'Sin aplicar' : redondeo ? 'Excedente no aplicable' : `Saldo a favor de ${v.nombre_cliente ?? 'el cliente'}`, doc, monto(v.excedente), obs],
                 { sangria: 12, color: vendedor ? ROJO : VERDE, negrita: true })
        }
        if (!ajeno && v.importe !== null) {
            const cuadra = v.estado !== 'diferencia_vendedor'
            fila([`Aplicado ${monto(v.aplicado) || '0.00'}${v.excedente > 0.004 ? ` + ${nombreExcedente(v)} ${monto(v.excedente)}` : ''} = ${monto(v.importe) || '0.00'}`,
                  '', '', cuadra ? 'Cuadra con el voucher' : 'No cuadra: revisar'], { sangria: 12, color: cuadra ? LINEA : ROJO })
        }
        y -= 4
    }

    nuevaHoja()
    c.vouchers.forEach(v => bloque(v, false))
    c.saldosFavorUsados.forEach(v => bloque(v, true))
    if (c.sinDeposito.length) {
        fila(['Cobros sin depósito', '', '', 'Efectivo aún no depositado'], { negrita: true, fondo: rgb(1, 0.96, 0.86) })
        c.sinDeposito.forEach(l => fila([l.cliente, l.documento, monto(l.importe) || '0.00', ''], { sangria: 12 }))
        y -= 4
    }

    // ── Cuadre final ────────────────────────────────────────────────────────
    const t = c.totales
    const filas: [string, number, RGB][] = [
        ['TOTAL DEPOSITADO (VOUCHERS)', t.depositado, acento],
        ['Aplicado a facturas', t.aplicadoVoucher, NEGRO],
        ...(t.anticipos > 0.004 ? [['Anticipos de clientes generados (cta 122)', t.anticipos, VERDE] as [string, number, RGB]] : []),
        ...(t.noAplicables > 0.004 ? [['Excedente no aplicable (cta 7590102)', t.noAplicables, VERDE] as [string, number, RGB]] : []),
        ...(t.diferencias > 0.004 ? [['Sin aplicar (revisar)', t.diferencias, ROJO] as [string, number, RGB]] : []),
    ]
    const extra: string[] = []
    if (t.aplicadoSaldoFavor > 0.004) extra.push(`con saldo a favor de planillas anteriores S/ ${monto(t.aplicadoSaldoFavor)}`)
    if (t.sinDeposito > 0.004) extra.push(`sin depósito S/ ${monto(t.sinDeposito)}`)
    const alto = 18 + filas.length * 13 + 14 + (extra.length ? 12 : 0)
    if (y - alto < M) nuevaHoja()
    const x = M + W - 330
    redondeado(page!, x, y - alto, 330, alto, { borde: acento, fondo: aclarar(acento, 0.96), grosor: 0.9 })
    texto(page!, f.negrita, 'CUADRE CON EL BANCO', x + 6, y - 12, 200, 8, 'left', acento)
    filas.forEach(([et, v, col], i) => {
        const yy = y - 26 - i * 13
        texto(page!, i === 0 ? f.negrita : f.normal, `${i > 1 ? '+ ' : ''}${et}`, x + 6, yy, 230, 8, 'left', col)
        texto(page!, f.negrita, `S/ ${monto(v) || '0.00'}`, x + 230, yy, 94, 8, 'right', col)
    })
    const yc = y - 26 - filas.length * 13
    const cuadra = Math.abs(t.descuadre) < 0.005
    texto(page!, f.negrita, cuadra ? `Cuadra: depositado = aplicado + anticipos${t.noAplicables > 0.004 ? ' + no aplicables' : ''}` : `Descuadre: S/ ${monto(t.descuadre)}`,
          x + 6, yc, 318, 7.5, 'left', cuadra ? VERDE : ROJO)
    if (extra.length)
        texto(page!, f.normal, `Total cobrado S/ ${monto(t.cobrado) || '0.00'} incluye ${extra.join(' y ')}`, x + 6, yc - 12, 318, 6.5, 'left', LINEA)
}

// ─── Anexos ──────────────────────────────────────────────────────────────────

type Archivo = { tipo: 'jpg' | 'png' | 'pdf'; bytes: ArrayBuffer }
const cacheArchivos = new Map<string, Promise<Archivo | null>>()

/** Descarga una vez cada archivo; las imágenes que pdf-lib no lee (WEBP) se pasan a PNG. */
function cargarArchivo(url: string): Promise<Archivo | null> {
    if (!cacheArchivos.has(url)) {
        cacheArchivos.set(url, (async () => {
            try {
                const res = await fetch(url)
                if (!res.ok) return null
                const tipo = (res.headers.get('content-type') ?? '').toLowerCase()
                const bytes = await res.arrayBuffer()
                if (tipo.includes('pdf') || /\.pdf($|\?)/i.test(url)) return { tipo: 'pdf', bytes }
                if (tipo.includes('jpeg') || tipo.includes('jpg')) return { tipo: 'jpg', bytes }
                if (tipo.includes('png')) return { tipo: 'png', bytes }
                const bitmap = await createImageBitmap(new Blob([bytes]))
                const canvas = document.createElement('canvas')
                canvas.width = bitmap.width; canvas.height = bitmap.height
                canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
                const png = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/png'))
                return png ? { tipo: 'png', bytes: await png.arrayBuffer() } : null
            } catch {
                return null
            }
        })())
    }
    return cacheArchivos.get(url)!
}

/** Cabecera común de las páginas de anexo. */
function cabeceraAnexo(page: PDFPage, f: Fuentes, titulo: string, sub: string, acento: RGB) {
    redondeado(page, M, PAGE_H - M - 34, W, 34, { fondo: acento })
    page.drawText(titulo, { x: M + 14, y: PAGE_H - M - 15, size: 12, font: f.negrita, color: rgb(1, 1, 1) })
    page.drawText(sanitizarPdf(sub), { x: M + 14, y: PAGE_H - M - 27, size: 7.5, font: f.normal, color: rgb(1, 1, 1) })
}

/** Dibuja una imagen o la primera página de un PDF ajustada dentro del recuadro, centrada. */
async function dibujarAjustado(pdf: PDFDocument, page: PDFPage, archivo: Archivo, x: number, y: number, w: number, h: number) {
    if (archivo.tipo === 'pdf') {
        const origen = await PDFDocument.load(archivo.bytes)
        const [pag] = await pdf.embedPdf(origen, [0])
        const k = Math.min(w / pag.width, h / pag.height)
        page.drawPage(pag, { x: x + (w - pag.width * k) / 2, y: y + (h - pag.height * k) / 2, width: pag.width * k, height: pag.height * k })
        return
    }
    const img = archivo.tipo === 'png' ? await pdf.embedPng(archivo.bytes) : await pdf.embedJpg(archivo.bytes)
    const k = Math.min(w / img.width, h / img.height)
    page.drawImage(img, { x: x + (w - img.width * k) / 2, y: y + (h - img.height * k) / 2, width: img.width * k, height: img.height * k })
}

/**
 * Anexo por registro: una hoja por cobro con su voucher a la izquierda y su
 * recibo de cuenta a la derecha, para revisarlos juntos. Si solo se marcó uno
 * de los dos, ocupa toda la hoja.
 */
async function anexarPorRegistro(pdf: PDFDocument, f: Fuentes, planilla: PlanillaCabecera, detalle: PlanillaDetalle[],
                                 bancos: CatalogosBanco[], anexos: AnexosPlanilla, acento: RGB,
                                 conVouchers: boolean, conRecibos: boolean) {
    const nombreBanco = (c?: string | null) => bancos.find(b => b.CodigoEntidadFinanciera === c)?.DescripcionEntidadFinanciera ?? c ?? ''
    // Una hoja por voucher; un registro sin voucher pero con recibo lleva una hoja solo con el recibo.
    const hojas: { r: PlanillaDetalle; n: number; voucher?: string; i: number; total: number; recibo?: string }[] = []
    detalle.forEach((r, n) => {
        const vouchers = conVouchers ? anexos.vouchers.filter(v => v.id_detalle === r.id_detalle).map(v => v.url) : []
        const recibo = conRecibos && r.numero_recibo ? anexos.recibos[r.numero_recibo] : undefined
        if (vouchers.length === 0 && !recibo) return
        if (vouchers.length === 0) hojas.push({ r, n: n + 1, i: 1, total: 1, recibo })
        else vouchers.forEach((url, i) => hojas.push({ r, n: n + 1, voucher: url, i: i + 1, total: vouchers.length, recibo }))
    })
    if (hojas.length === 0) return

    const titulo = conVouchers && conRecibos ? 'ANEXO · VOUCHER Y RECIBO POR REGISTRO'
                 : conVouchers ? 'ANEXO · VOUCHERS DE PAGO' : 'ANEXO · RECIBOS DE CUENTA'
    const columnas: ('voucher' | 'recibo')[] = [...(conVouchers ? ['voucher' as const] : []), ...(conRecibos ? ['recibo' as const] : [])]
    const SEP = 12
    const yTop = PAGE_H - M - 46            // debajo de la banda del anexo
    const hDatos = 40                       // franja con los datos del registro
    const yPaneles = yTop - hDatos - 10
    const wCol = (W - SEP * (columnas.length - 1)) / columnas.length
    const hCol = yPaneles - M

    for (const [p, h] of hojas.entries()) {
        const page = pdf.addPage([PAGE_W, PAGE_H])
        cabeceraAnexo(page, f, titulo,
            `Planilla N° ${planilla.numero_planilla} · ${planilla.nombre_vendedor ?? ''} · Página ${p + 1} de ${hojas.length}`, acento)

        // Datos del registro, como en la fila de la planilla
        redondeado(page, M, yTop - hDatos, W, hDatos, { fondo: aclarar(acento, 0.9) })
        texto(page, f.negrita, `${h.n}. ${h.r.nombre_cliente}`, M + 10, yTop - 16, W - 200, 10, 'left', acento)
        texto(page, f.negrita, `Cobrado S/ ${monto(h.r.importe_cobrado) || '0.00'}`, M + W - 190, yTop - 16, 180, 11, 'right', NEGRO)
        const datos = [`Doc. ${h.r.serie ?? ''}-${h.r.numero_doc ?? ''}`, nombreBanco(h.r.cod_banco),
                       h.r.numero_operacion ? `Op. ${h.r.numero_operacion}` : '',
                       h.r.fecha_deposito ? `Dep. ${fechaCorta(h.r.fecha_deposito)}` : '',
                       h.r.numero_recibo ? `Recibo ${h.r.numero_recibo}` : 'Sin recibo']
            .filter(Boolean).join('   ·   ')
        texto(page, f.normal, datos, M + 10, yTop - 32, W - 120, 8, 'left', NEGRO)
        if (h.total > 1) texto(page, f.normal, `Voucher ${h.i} de ${h.total}`, M + W - 110, yTop - 32, 100, 7.5, 'right', LINEA)

        for (const [k, col] of columnas.entries()) {
            const x = M + k * (wCol + SEP)
            const etiqueta = col === 'voucher' ? 'VOUCHER DE PAGO' : `RECIBO DE CUENTA${h.r.numero_recibo ? ' ' + h.r.numero_recibo : ''}`
            redondeado(page, x, M, wCol, hCol, { borde: GRILLA })
            redondeado(page, x, M + hCol - 18, wCol, 18, { radios: [R, R, 0, 0], fondo: acento })
            texto(page, f.negrita, etiqueta, x, M + hCol - 12.5, wCol, 8, 'center', rgb(1, 1, 1))

            const url = col === 'voucher' ? h.voucher : h.recibo
            const pad = 10
            const archivo = url ? await cargarArchivo(url) : null
            if (archivo) await dibujarAjustado(pdf, page, archivo, x + pad, M + pad, wCol - pad * 2, hCol - 18 - pad * 2)
            else texto(page, f.normal,
                url ? 'No se pudo cargar el archivo'
                    : col === 'voucher' ? 'Sin voucher (pago en efectivo)' : 'Sin recibo de cuenta',
                x, M + hCol / 2, wCol, 9, 'center', LINEA)
        }
    }
}

function leyenda(page: PDFPage, f: Fuentes, titulo: string, filas: string[], x: number, y: number, w: number, acento: RGB) {
    const alto = 12 + filas.length * LEY_H
    redondeado(page, x, y - 12, w, 12, { radios: [R, R, 0, 0], fondo: acento })
    texto(page, f.negrita, titulo, x, y - 9, w, 7, 'center', rgb(1, 1, 1))
    filas.forEach((t, i) => {
        if (i > 0) linea(page, x, y - 12 - i * LEY_H, x + w, y - 12 - i * LEY_H)
        texto(page, f.normal, t, x, y - 20 - i * LEY_H, w, 7, 'left')
    })
    redondeado(page, x, y - alto, w, alto, { borde: LINEA })
}

function partir(t: string, f: PDFFont, size: number, ancho: number): string[] {
    const lineas: string[] = []
    let actual = ''
    for (const palabra of t.split(/\s+/).filter(Boolean)) {
        const prueba = actual ? `${actual} ${palabra}` : palabra
        if (f.widthOfTextAtSize(prueba, size) > ancho && actual) { lineas.push(actual); actual = palabra }
        else actual = prueba
    }
    if (actual) lineas.push(actual)
    return lineas
}
