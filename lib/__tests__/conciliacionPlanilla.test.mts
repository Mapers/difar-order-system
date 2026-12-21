import { test } from 'node:test'
import assert from 'node:assert/strict'
import { claveOperacion, conciliarPlanilla, esExcedenteMinimo, observacionPorDefecto, sobrantesAlEnviar, type DepositoPlanilla, type RegistroConciliacion } from '../conciliacionPlanilla.ts'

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

test('excedente no aplicable del vendedor (1,558.00 para 1,557.96): va a 7590102 y cuadra sin diferencia', () => {
    const regs: RegistroConciliacion[] = [
        { id_detalle: 401, nombre_cliente: 'A', serie: 'F001', numero_doc: '1', importe_cobrado: '1000.00' },
        { id_detalle: 402, nombre_cliente: 'B', serie: 'F001', numero_doc: '2', importe_cobrado: '557.96' },
    ]
    const redondeo = { importe: 0.04, id_planilla: 80, registrado: false, cuenta: '7590102' }
    const c = conciliarPlanilla(80, regs, [dep({ id_deposito: 10, importe: 1558, redondeo,
        aplicaciones: [{ id_detalle: 401, importe_aplicado: 1000 }, { id_detalle: 402, importe_aplicado: 557.96 }] })])
    const v = c.vouchers[0]
    assert.equal(v.estado, 'no_aplicable_pendiente')
    assert.equal(v.excedente, 0.04)
    assert.deepEqual(v.redondeo, redondeo)
    assert.equal(c.totales.noAplicables, 0.04)
    assert.equal(c.totales.diferencias, 0)
    assert.equal(c.totales.anticipos, 0)
    assert.equal(c.totales.descuadre, 0)
})

test('excedente no aplicable del cliente ya registrado en Libro Caja: no es anticipo', () => {
    const c = conciliarPlanilla(80, registros, [dep({ id_deposito: 11, importe: 100.03, titular: 'CLIENTE', nombre_cliente: 'FLORES',
        redondeo: { importe: 0.03, id_planilla: 80, registrado: true, cuenta: '7590102' },
        aplicaciones: [{ id_detalle: 206, importe_aplicado: 100 }] })])
    assert.equal(c.vouchers[0].estado, 'no_aplicable_registrado')
    assert.equal(c.totales.anticipos, 0)
    assert.equal(c.totales.noAplicables, 0.03)
    assert.equal(c.totales.descuadre, 0)
})

test('sin declararlo, un sobrante chico sigue la regla anterior (diferencia del vendedor)', () => {
    const c = conciliarPlanilla(80, registros, [dep({ id_deposito: 12, importe: 100.04, aplicaciones: [{ id_detalle: 206, importe_aplicado: 100 }] })])
    assert.equal(c.vouchers[0].estado, 'diferencia_vendedor')
    assert.equal(c.totales.noAplicables, 0)
})

test('la observacion del vendedor llega a la conciliacion', () => {
    const obs = { observacion: 'Redondeó en agente BCP', total: 0.4 }
    assert.deepEqual(conciliarPlanilla(80, registros, [flores], obs).observacionContable, obs)
    assert.equal(conciliarPlanilla(80, registros, [flores]).observacionContable, null)
})

test('al enviar: el sobrante del vendedor hasta S/ 0.50 es declarable; mas, bloquea; el del cliente lo decide el vendedor', () => {
    const regla = { maximo: 0.5, cuenta: '7590102' }
    const deps = [
        dep({ id_deposito: 1, numero_operacion: '11', importe: 100.04, por_distribuir: 0.04 }),                       // vendedor 0.04
        dep({ id_deposito: 2, numero_operacion: '12', importe: 101, por_distribuir: 1 }),                             // vendedor 1.00
        dep({ id_deposito: 3, numero_operacion: '13', importe: 50.4, por_distribuir: 0.4, titular: 'CLIENTE', nombre_cliente: 'A' }),
        dep({ id_deposito: 4, numero_operacion: '14', importe: 60, por_distribuir: 10, titular: 'CLIENTE' }),       // saldo a favor
        dep({ id_deposito: 5, numero_operacion: '15', importe: 70, por_distribuir: 0 }),                              // exacto
        dep({ id_deposito: 6, id_planilla: 70, numero_operacion: '16', importe: 70, por_distribuir: 0.1 }),           // de otra planilla
    ]
    const r = sobrantesAlEnviar(80, deps, regla)
    assert.deepEqual(r.pendientes.map(x => x.operacion), ['12'])
    assert.deepEqual(r.declarables.map(x => [x.operacion, x.saldo, x.delCliente]), [['11', 0.04, false], ['13', 0.4, true]])
    const anterior = sobrantesAlEnviar(80, deps, null)
    assert.deepEqual(anterior.pendientes.map(x => x.operacion), ['11', '12'], 'servidor anterior: todo sobrante del vendedor bloquea')
    assert.equal(anterior.declarables.length, 0)
})

test('observacion por defecto igual a la del servidor', () => {
    assert.equal(observacionPorDefecto([{ operacion: '8396', saldo: 0.04 }, { operacion: '13784', saldo: 0.4 }]),
        'Excedente no aplicable de depósitos por S/ 0.44 (Op. 8396: S/ 0.04; Op. 13784: S/ 0.40). '
        + 'El sobrante no se puede aplicar (redondeo del depósito en agente o banco) y no queda como saldo a favor. Registrar en 7590102 Ingresos por redondeo.')
})

test('excedente minimo: mas de 0 y hasta S/ 0.50 (igual que la app)', () => {
    assert.equal(esExcedenteMinimo(0), false)
    assert.equal(esExcedenteMinimo(-0.1), false)
    assert.equal(esExcedenteMinimo(0.01), true)
    assert.equal(esExcedenteMinimo(0.5), true)
    assert.equal(esExcedenteMinimo(0.51), false)
    assert.equal(esExcedenteMinimo(500 - 499.7), true, 'sin error de coma flotante')
})

test('clave de operacion: sin espacios ni ceros a la izquierda', () => {
    assert.equal(claveOperacion(' 0190759 '), '190759')
    assert.equal(claveOperacion('190759'), '190759')
    assert.equal(claveOperacion('0'), '0')
    assert.equal(claveOperacion('000'), '0')
    assert.equal(claveOperacion(null), '')
})

test('lo marcado en el formulario llega preseleccionado al enviar (solo depositos del cliente)', () => {
    const deps = [
        dep({ id_deposito: 21, numero_operacion: '0190759', importe: 500, aplicado: 499.7, por_distribuir: 0.3, titular: 'CLIENTE', nombre_cliente: 'CASANA' }),
        dep({ id_deposito: 22, numero_operacion: '555', importe: 100, aplicado: 99.9, por_distribuir: 0.1, titular: 'CLIENTE', nombre_cliente: 'FLORES' }),
        dep({ id_deposito: 23, numero_operacion: '777', importe: 50, aplicado: 49.8, por_distribuir: 0.2, titular: 'VENDEDOR' }),
    ]
    const { declarables } = sobrantesAlEnviar(80, deps, { maximo: 0.5, cuenta: '7590102' })
    const marcados = [claveOperacion('190759'), claveOperacion('777')]
    const preseleccion = declarables.filter(x => x.delCliente && marcados.includes(claveOperacion(x.operacion))).map(x => x.id_deposito)
    assert.deepEqual(preseleccion, [21], 'el del vendedor siempre va como no aplicable; no necesita preseleccion')
})
