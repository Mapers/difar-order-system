import { test } from 'node:test'
import assert from 'node:assert/strict'
import { conciliarPlanilla, type DepositoPlanilla, type RegistroConciliacion } from '../conciliacionPlanilla.ts'

// Planilla 005657 (id 80): CASANA deposita 1,380 para una factura de 707.20; FLORES (vendedor) 100.
const registros: RegistroConciliacion[] = [
    { id_detalle: 205, nombre_cliente: 'CASANA', serie: 'F002', numero_doc: '11718', importe_cobrado: '707.20' },
    { id_detalle: 206, nombre_cliente: 'FLORES', serie: 'F002', numero_doc: '11625', importe_cobrado: '100.00' },
]
const dep = (x: Partial<DepositoPlanilla>): DepositoPlanilla => ({
    id_deposito: 1, id_planilla: 80, numero_operacion: '1', fecha_deposito: '2026-11-11', importe: 0, aplicado: 0,
    por_distribuir: 0, titular: 'VENDEDOR', nombre_cliente: null, aplicaciones: [], anticipo: null, ...x,
})
const casana = (anticipo: DepositoPlanilla['anticipo']) => dep({
    id_deposito: 82, numero_operacion: '000000013784', importe: 1380, aplicado: 707.2, por_distribuir: 672.8,
    titular: 'CLIENTE', nombre_cliente: 'CASANA', aplicaciones: [{ id_detalle: 205, importe_aplicado: 707.2 }], anticipo,
})
const flores = dep({ id_deposito: 83, numero_operacion: '000000013785', importe: 100, aplicado: 100,
    aplicaciones: [{ id_detalle: 206, importe_aplicado: 100 }] })

test('depositado 1,480 = aplicado 807.20 + anticipo 672.80, sin descuadre', () => {
    const c = conciliarPlanilla(80, registros, [casana({ documento: '13 OP-13784', fecha: '2026-12-13', importe: 672.8, usado: 0, disponible: 672.8 }), flores])
    assert.equal(c.totales.depositado, 1480)
    assert.equal(c.totales.aplicadoVoucher, 807.2)
    assert.equal(c.totales.anticipos, 672.8)
    assert.equal(c.totales.descuadre, 0)
    assert.equal(c.totales.cobrado, 807.2)
    assert.equal(c.vouchers[0].estado, 'anticipo_registrado')
    assert.deepEqual(c.vouchers[0].lineas.map(l => l.documento), ['F002-11718'])
    assert.equal(c.vouchers[1].estado, 'sin_excedente')
})

test('antes de aceptar en caja el sobrante del cliente queda como anticipo pendiente', () => {
    const c = conciliarPlanilla(80, registros, [casana(null), flores])
    assert.equal(c.vouchers[0].estado, 'anticipo_pendiente')
    assert.equal(c.vouchers[0].excedente, 672.8)
    assert.equal(c.totales.anticipos, 672.8)
})

test('sobrante en un deposito del vendedor es diferencia, no anticipo', () => {
    const c = conciliarPlanilla(80, registros, [dep({ id_deposito: 9, importe: 150, aplicaciones: [{ id_detalle: 206, importe_aplicado: 100 }] })])
    assert.equal(c.vouchers[0].estado, 'diferencia_vendedor')
    assert.equal(c.totales.diferencias, 50)
    assert.equal(c.totales.anticipos, 0)
    assert.deepEqual(c.sinDeposito.map(l => l.id_detalle), [205])
    assert.equal(c.totales.sinDeposito, 707.2)
})

test('saldo a favor de otra planilla no suma al depositado', () => {
    const otra: RegistroConciliacion[] = [{ id_detalle: 300, nombre_cliente: 'CASANA', serie: 'F002', numero_doc: '11697', importe_cobrado: 300 }]
    const c = conciliarPlanilla(90, otra, [dep({ id_deposito: 82, id_planilla: 80, importe: 1380, titular: 'CLIENTE',
        aplicaciones: [{ id_detalle: 300, importe_aplicado: 300 }] })])
    assert.equal(c.vouchers.length, 0)
    assert.equal(c.totales.depositado, 0)
    assert.equal(c.totales.aplicadoSaldoFavor, 300)
    assert.equal(c.saldosFavorUsados[0].lineas[0].documento, 'F002-11697')
    assert.equal(c.sinDeposito.length, 0)
})

test('voucher sin importe registrado se marca y no inventa excedente', () => {
    const c = conciliarPlanilla(80, registros.slice(1), [dep({ importe: null, aplicaciones: [{ id_detalle: 206, importe_aplicado: 100 }] })])
    assert.equal(c.vouchers[0].estado, 'importe_desconocido')
    assert.equal(c.totales.importeDesconocido, true)
    assert.equal(c.totales.descuadre, 0)
})

test('redondeo del deposito del vendedor (1,558.00 para 1,557.96): va a 7590102 y cuadra sin diferencia', () => {
    const regs: RegistroConciliacion[] = [
        { id_detalle: 401, nombre_cliente: 'A', serie: 'F001', numero_doc: '1', importe_cobrado: '1000.00' },
        { id_detalle: 402, nombre_cliente: 'B', serie: 'F001', numero_doc: '2', importe_cobrado: '557.96' },
    ]
    const redondeo = { importe: 0.04, id_planilla: 80, registrado: false, cuenta: '7590102' }
    const c = conciliarPlanilla(80, regs, [dep({ id_deposito: 10, importe: 1558, redondeo,
        aplicaciones: [{ id_detalle: 401, importe_aplicado: 1000 }, { id_detalle: 402, importe_aplicado: 557.96 }] })])
    const v = c.vouchers[0]
    assert.equal(v.estado, 'redondeo_pendiente')
    assert.equal(v.excedente, 0.04)
    assert.deepEqual(v.redondeo, redondeo)
    assert.equal(c.totales.redondeos, 0.04)
    assert.equal(c.totales.diferencias, 0)
    assert.equal(c.totales.anticipos, 0)
    assert.equal(c.totales.descuadre, 0)
})

test('redondeo del deposito del cliente ya registrado en Libro Caja: no es anticipo', () => {
    const c = conciliarPlanilla(80, registros, [dep({ id_deposito: 11, importe: 100.03, titular: 'CLIENTE', nombre_cliente: 'FLORES',
        redondeo: { importe: 0.03, id_planilla: 80, registrado: true, cuenta: '7590102' },
        aplicaciones: [{ id_detalle: 206, importe_aplicado: 100 }] })])
    assert.equal(c.vouchers[0].estado, 'redondeo_registrado')
    assert.equal(c.totales.anticipos, 0)
    assert.equal(c.totales.redondeos, 0.03)
    assert.equal(c.totales.descuadre, 0)
})

test('sin marca del servidor un sobrante chico sigue la regla anterior (planilla aun en borrador)', () => {
    const c = conciliarPlanilla(80, registros, [dep({ id_deposito: 12, importe: 100.04, aplicaciones: [{ id_detalle: 206, importe_aplicado: 100 }] })])
    assert.equal(c.vouchers[0].estado, 'diferencia_vendedor')
    assert.equal(c.totales.redondeos, 0)
})
