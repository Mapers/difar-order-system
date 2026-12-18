/**
 * Conciliación de una planilla de cobranza con sus vouchers (depósitos), para que el contador cuadre la planilla
 * contra el banco sin sumar aparte:
 *
 *   TOTAL DEPOSITADO (vouchers de esta planilla) = APLICADO A FACTURAS + ANTICIPOS GENERADOS (cta 122) [+ DIFERENCIA]
 *   TOTAL COBRADO (registros)                    = APLICADO CON VOUCHER + APLICADO CON SALDO A FAVOR + SIN DEPÓSITO
 *
 * Reglas (las del sistema, ver docs/planilla_caja/06_anticipos_clientes.sql en el backend):
 *  - Depósito del CLIENTE: solo paga sus facturas; lo que sobra es saldo a favor del cliente, que Libro Caja registra
 *    como anticipo 13 OP <operación> en la cuenta 122.
 *  - Depósito del VENDEDOR: debe quedar aplicado por completo; un sobrante es una diferencia a revisar, no un anticipo.
 *  - Redondeo (18/12/2026, ver 08_redondeo_depositos.sql): hasta S/ 0.50 de sobrante de un depósito (del vendedor o del
 *    cliente) con todas sus facturas canceladas es redondeo del agente o banco: no es saldo a favor ni diferencia;
 *    Libro Caja lo abona a la cuenta 7590102 Ingresos por redondeo. El servidor lo marca al enviar la planilla.
 *  - Un depósito registrado en OTRA planilla y usado aquí es saldo a favor que ya entró al banco: no es dinero nuevo.
 * Todo se calcula en céntimos para no arrastrar errores de redondeo.
 */

export interface AnticipoDeposito {
    documento:  string
    fecha:      string | null
    importe:    number
    usado:      number
    disponible: number
}

/** Redondeo del depósito marcado por el servidor al enviar la planilla (cuenta 7590102). */
export interface RedondeoDeposito {
    importe:     number
    id_planilla: number
    /** true = Libro Caja ya registró el asiento (al aceptar los cobros). */
    registrado:  boolean
    cuenta:      string
}

export interface DepositoPlanilla {
    id_deposito:      number
    id_planilla:      number | null
    cod_banco?:       string | null
    numero_operacion: string | null
    fecha_deposito:   string | null
    importe:          number | null
    aplicado:         number
    por_distribuir:   number | null
    titular:          'CLIENTE' | 'VENDEDOR'
    codigo_cliente?:  string | null
    nombre_cliente:   string | null
    aplicaciones:     { id_detalle: number; importe_aplicado: number }[]
    anticipo:         AnticipoDeposito | null
    redondeo?:        RedondeoDeposito | null
}

/** Lo mínimo que la conciliación necesita de cada registro de la planilla. */
export interface RegistroConciliacion {
    id_detalle:      number
    nombre_cliente:  string
    tipo_documento?: string | null
    serie:           string | null
    numero_doc:      string | null
    importe_cobrado: number | string
}

export interface LineaVoucher {
    id_detalle: number
    cliente:    string
    documento:  string
    importe:    number
}

export type EstadoExcedente =
    | 'sin_excedente'
    | 'anticipo_registrado'   // ya es 13 OP en Libro Caja
    | 'anticipo_pendiente'    // se registrará al aceptar los cobros en Libro Caja
    | 'diferencia_vendedor'   // sobrante en un depósito del vendedor: revisar
    | 'redondeo_registrado'   // hasta S/ 0.50: ya abonado a 7590102 en Libro Caja
    | 'redondeo_pendiente'    // hasta S/ 0.50: se abona a 7590102 al aceptar en Libro Caja
    | 'importe_desconocido'   // voucher sin importe registrado

export interface VoucherConciliado {
    id_deposito:      number
    numero_operacion: string | null
    cod_banco:        string | null
    fecha:            string | null
    titular:          'CLIENTE' | 'VENDEDOR'
    nombre_cliente:   string | null
    /** null = el voucher no tiene importe registrado. */
    importe:          number | null
    lineas:           LineaVoucher[]
    aplicado:         number
    excedente:        number
    estado:           EstadoExcedente
    anticipo:         AnticipoDeposito | null
    redondeo:         RedondeoDeposito | null
}

export interface ConciliacionPlanilla {
    /** Vouchers registrados en esta planilla: dinero nuevo. */
    vouchers:          VoucherConciliado[]
    /** Saldo a favor de depósitos de otras planillas, usado aquí (no es dinero nuevo). */
    saldosFavorUsados: VoucherConciliado[]
    /** Cobros sin ningún depósito que los respalde (efectivo aún no depositado, etc.). */
    sinDeposito:       LineaVoucher[]
    totales: {
        depositado:          number
        aplicadoVoucher:     number
        anticipos:           number
        diferencias:         number
        /** Redondeos de depósitos (cuenta 7590102 Ingresos por redondeo). */
        redondeos:           number
        aplicadoSaldoFavor:  number
        sinDeposito:         number
        cobrado:             number
        /** depositado − aplicado − anticipos − redondeos − diferencias: 0 si los vouchers cuadran. */
        descuadre:           number
        importeDesconocido:  boolean
    }
}

const cent  = (v: unknown) => Math.round((Number(v) || 0) * 100)
const soles = (c: number) => c / 100

export const documentoRegistro = (r: RegistroConciliacion) =>
    [r.serie, r.numero_doc].filter(Boolean).join('-') || 'Sin documento'

export function conciliarPlanilla(idPlanilla: number, registros: RegistroConciliacion[],
                                  depositos: DepositoPlanilla[]): ConciliacionPlanilla {
    const porId = new Map(registros.map(r => [r.id_detalle, r]))
    const conDeposito = new Set<number>()

    const conciliar = (d: DepositoPlanilla): VoucherConciliado => {
        const lineas: LineaVoucher[] = d.aplicaciones
            .filter(a => porId.has(a.id_detalle))
            .map(a => {
                conDeposito.add(a.id_detalle)
                const r = porId.get(a.id_detalle)!
                return { id_detalle: a.id_detalle, cliente: r.nombre_cliente, documento: documentoRegistro(r), importe: soles(cent(a.importe_aplicado)) }
            })
        const aplicadoC = lineas.reduce((s, l) => s + cent(l.importe), 0)
        let excedenteC = 0
        let estado: EstadoExcedente = 'sin_excedente'
        if (d.importe === null || d.importe === undefined) {
            estado = 'importe_desconocido'
        } else if (d.anticipo) {
            // El anticipo se generó con lo que sobraba al aceptar en caja: es el excedente de este voucher.
            excedenteC = cent(d.anticipo.importe)
            estado = 'anticipo_registrado'
        } else if (d.redondeo) {
            excedenteC = cent(d.redondeo.importe)
            estado = d.redondeo.registrado ? 'redondeo_registrado' : 'redondeo_pendiente'
        } else {
            excedenteC = Math.max(0, cent(d.importe) - aplicadoC)
            if (excedenteC > 0) estado = d.titular === 'CLIENTE' ? 'anticipo_pendiente' : 'diferencia_vendedor'
        }
        return {
            id_deposito: d.id_deposito, numero_operacion: d.numero_operacion, cod_banco: d.cod_banco ?? null,
            fecha: d.fecha_deposito, titular: d.titular, nombre_cliente: d.nombre_cliente,
            importe: d.importe === null || d.importe === undefined ? null : soles(cent(d.importe)),
            lineas, aplicado: soles(aplicadoC), excedente: soles(excedenteC), estado, anticipo: d.anticipo,
            redondeo: d.redondeo ?? null,
        }
    }

    const propios = depositos.filter(d => d.id_planilla === null || d.id_planilla === undefined || Number(d.id_planilla) === idPlanilla)
    const ajenos  = depositos.filter(d => !propios.includes(d))
    const vouchers = propios.map(conciliar)
    const saldosFavorUsados = ajenos.map(conciliar).filter(v => v.lineas.length > 0)

    const sinDeposito: LineaVoucher[] = registros
        .filter(r => cent(r.importe_cobrado) > 0 && !conDeposito.has(r.id_detalle))
        .map(r => ({ id_detalle: r.id_detalle, cliente: r.nombre_cliente, documento: documentoRegistro(r), importe: soles(cent(r.importe_cobrado)) }))

    const suma = (lista: VoucherConciliado[], f: (v: VoucherConciliado) => number) => lista.reduce((s, v) => s + cent(f(v)), 0)
    const depositadoC  = suma(vouchers, v => v.importe ?? 0)
    const aplicadoC    = suma(vouchers, v => v.aplicado)
    const anticiposC   = suma(vouchers.filter(v => v.estado === 'anticipo_registrado' || v.estado === 'anticipo_pendiente'), v => v.excedente)
    const diferenciasC = suma(vouchers.filter(v => v.estado === 'diferencia_vendedor'), v => v.excedente)
    const redondeosC   = suma(vouchers.filter(v => v.estado === 'redondeo_registrado' || v.estado === 'redondeo_pendiente'), v => v.excedente)
    const saldoFavorC  = suma(saldosFavorUsados, v => v.aplicado)
    const sinDepC      = sinDeposito.reduce((s, l) => s + cent(l.importe), 0)
    const conocidos    = vouchers.filter(v => v.importe !== null)

    return {
        vouchers, saldosFavorUsados, sinDeposito,
        totales: {
            depositado:         soles(depositadoC),
            aplicadoVoucher:    soles(aplicadoC),
            anticipos:          soles(anticiposC),
            diferencias:        soles(diferenciasC),
            redondeos:          soles(redondeosC),
            aplicadoSaldoFavor: soles(saldoFavorC),
            sinDeposito:        soles(sinDepC),
            cobrado:            soles(registros.reduce((s, r) => s + cent(r.importe_cobrado), 0)),
            descuadre:          soles(depositadoC - suma(conocidos, v => v.aplicado) - anticiposC - redondeosC - diferenciasC),
            importeDesconocido: vouchers.length !== conocidos.length,
        },
    }
}
