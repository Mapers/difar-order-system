import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
    asignadoAlDeposito, avisoErrores, avisoNoCubre, claveOp, compartidoDe, compartidoDelServidor, cuentaPara, depositosDistintos,
    difiereImporte, errorImporteCobrado, excedenteVouchers, faltanDeVoucher, fechaEnRango, medioBilletera, mismaOperacion, monto,
    normalizarLectura, quedanDe, repartirCobro, validarRegistro, type DatosValidar,
} from '../registroPlanilla.ts'

const HOY = new Date(2026, 11, 21)

test('monto: acepta coma decimal; vacío o inválido es null', () => {
    assert.equal(monto('12,50'), 12.5)
    assert.equal(monto(' 7 '), 7)
    assert.equal(monto(''), null)
    assert.equal(monto('abc'), null)
})

test('N° de operación: se compara sin espacios ni ceros a la izquierda', () => {
    assert.equal(claveOp(' 000123 '), '123')
    assert.equal(claveOp('0'), '0')
    assert.ok(mismaOperacion('000123', '123'))
    assert.ok(!mismaOperacion('', ''))
    assert.equal(medioBilletera(' yape '), 'YAPE')
    assert.equal(medioBilletera('DEPOSITO'), null)
})

test('lectura del voucher: descarta vacíos, "null", fechas inválidas e importes en cero', () => {
    const d = normalizarLectura({
        cod_banco: ' 02 ', fecha: '2026-12-01T05:00:00Z', numero_operacion: 'null', importe: '0',
        cuenta_banco: { cod_bco: '104', entidad: '02' }, medio_pago: 'plin',
    })
    assert.deepEqual(d, { cod_banco: '02', fecha: '2026-12-01', numero_operacion: undefined, importe: undefined, cod_bco: '104', entidad_cuenta: '02', medio_pago: 'PLIN' })
    assert.equal(normalizarLectura({ fecha: '2019-01-01' }).fecha, '2019-01-01')
    assert.equal(normalizarLectura({ fecha: 'ayer' }).fecha, undefined)
    assert.equal(cuentaPara(d, '02'), '104')
    assert.equal(cuentaPara(d, '03'), undefined)
    assert.equal(fechaEnRango('2026-12-01', HOY), '2026-12-01')
    assert.equal(fechaEnRango('2030-01-01', HOY), null)
    assert.equal(fechaEnRango('', HOY), null)
})

test('varios vouchers: la misma hoja dos veces cuenta una sola vez', () => {
    const r = depositosDistintos([
        { numero_operacion: '100', importe: 50 }, { numero_operacion: '100', importe: 50 },
        { numero_operacion: '100', importe: 60 }, {}, {},
    ])
    assert.deepEqual(r, { unicos: [0, 2, 3, 4], repetidos: 1 })
})

test('lo que falta de un voucher', () => {
    assert.deepEqual(faltanDeVoucher({ banco: null, fecha: null, operacion: ' ', importe: '' }), ['banco', 'fecha', 'n° de operación', 'importe'])
    assert.deepEqual(faltanDeVoucher({ banco: '02', fecha: '2026-12-01', operacion: '1', importe: '10' }), [])
})

const base: DatosValidar = {
    nombreCliente: 'BOTICA', tipo: '01', importe: 100, cobrado: 100, efectivo: false, soloSaldoFavor: false,
    banco: '02', fecha: '2026-12-01', operacion: '123', titular: 'VENDEDOR', numRecibo: '', hayRecibo: false, fotosRecibo: 0, docKardex: null,
}

test('validación: los mismos mensajes de la app', () => {
    assert.deepEqual(validarRegistro(base), {})
    assert.deepEqual(validarRegistro({ ...base, nombreCliente: ' ', tipo: null, importe: null, cobrado: null, banco: null, fecha: null, operacion: '', titular: null }), {
        cliente: 'Elige el cliente.', tipo: 'Elige el tipo.', importe: 'Ingresa el importe del documento (mayor a 0).',
        cobrado: 'El importe cobrado debe ser mayor a 0.', banco: 'Elige el banco.', fecha: 'Elige la fecha del depósito.',
        operacion: 'Ingresa el N° de operación.', titular: 'Indica quién hizo el depósito: el cliente o tú (vendedor).',
    })
    assert.equal(validarRegistro({ ...base, cobrado: 100.01 }).cobrado, 'El importe cobrado no puede ser mayor al importe del documento.')
    assert.equal(errorImporteCobrado(100, 100), null)
})

test('validación: efectivo pide recibo y su foto, no datos del banco', () => {
    const e = validarRegistro({ ...base, efectivo: true, banco: null, fecha: null, operacion: '', titular: null })
    assert.deepEqual(e, { recibo: 'Ingresa el N° del recibo de cobranza.', fotoRecibo: 'Sube la foto del recibo de cobranza.' })
    assert.deepEqual(validarRegistro({ ...base, efectivo: true, numRecibo: 'B/1', fotosRecibo: 1 }), {})
    assert.deepEqual(validarRegistro({ ...base, efectivo: true, numRecibo: 'B/1', hayRecibo: true }), {})
})

test('validación: solo saldo a favor no pide banco, fecha, operación ni titular', () => {
    assert.deepEqual(validarRegistro({ ...base, soloSaldoFavor: true, banco: null, fecha: null, operacion: '', titular: null }), {})
})

test('validación: no se cobra más de lo que queda del documento', () => {
    const e = validarRegistro({ ...base, cobrado: 80, docKardex: { porCobrar: 60, yaCobrado: 40, reservas: [{ numero_planilla: '005700', estado: 'borrador', importe: 40 }] } })
    assert.equal(e.cobrado, 'Del documento solo quedan S/ 60.00 por cobrar (ya se cobraron S/ 40.00 en planilla 005700 (borrador)).')
    assert.equal(validarRegistro({ ...base, cobrado: 80, docKardex: { porCobrar: 60, yaCobrado: 0, reservas: [] } }).cobrado, 'Del documento solo quedan S/ 60.00 por cobrar.')
})

test('aviso de validación: un error o cuántos campos', () => {
    assert.equal(avisoErrores({ banco: 'Elige el banco.' }), 'Elige el banco.')
    assert.equal(avisoErrores({ banco: 'x', fecha: 'y' }), 'Completa los 2 campos marcados en rojo.')
})

const reparto = (x: Partial<Parameters<typeof repartirCobro>[0]>) => repartirCobro({
    cobradoCent: 0, saldos: [], enUso: new Set(), soloSaldoFavor: false, hayVoucher1: true, disponible1Cent: 0, extrasCent: [], ...x,
})

test('reparto: saldo a favor primero, luego el voucher 1 y los demás; solo los que se usan', () => {
    assert.deepEqual(reparto({ cobradoCent: 15000, saldos: [{ clave: '9', cent: 4000 }], disponible1Cent: 10000, extrasCent: [5000, 3000] }),
        { deSaldo: [{ i: 0, cent: 4000 }], aplica1: 10000, usados: [{ i: 0, cent: 1000 }] })
})

test('reparto: sin voucher el registro lleva todo; el saldo ya usado como voucher no cuenta dos veces', () => {
    assert.deepEqual(reparto({ cobradoCent: 5000, hayVoucher1: false }), { deSaldo: [], aplica1: 5000, usados: [] })
    assert.deepEqual(reparto({ cobradoCent: 5000, saldos: [{ clave: '9', cent: 4000 }], enUso: new Set(['9']), disponible1Cent: 6000 }),
        { deSaldo: [], aplica1: 5000, usados: [] })
    assert.deepEqual(reparto({ cobradoCent: 3000, saldos: [{ clave: '9', cent: 4000 }], soloSaldoFavor: true, hayVoucher1: false }),
        { deSaldo: [{ i: 0, cent: 3000 }], aplica1: 0, usados: [] })
})

test('excedente: lo que sobra de los vouchers nuevos (el saldo a favor se usa primero)', () => {
    assert.equal(excedenteVouchers({ efectivo: false, hayVoucher1: true, cobrado: 99.7, totalDepositos: 100, totalSaldoFavor: 0 }), 0.3)
    assert.equal(excedenteVouchers({ efectivo: false, hayVoucher1: true, cobrado: 120, totalDepositos: 150, totalSaldoFavor: 50 }), 30)
    assert.equal(excedenteVouchers({ efectivo: false, hayVoucher1: false, cobrado: 10, totalDepositos: 100, totalSaldoFavor: 0 }), 0)
    assert.equal(excedenteVouchers({ efectivo: true, hayVoucher1: true, cobrado: 10, totalDepositos: 100, totalSaldoFavor: 0 }), 0)
    assert.equal(excedenteVouchers({ efectivo: false, hayVoucher1: true, cobrado: null, totalDepositos: 100, totalSaldoFavor: 0 }), 0)
})

test('no cuadra: aviso solo si hay voucher y difiere', () => {
    assert.equal(difiereImporte({ hayVoucher1: true, totalDepositos: 90, cobrado: 100 }), 90)
    assert.equal(difiereImporte({ hayVoucher1: true, totalDepositos: 100, cobrado: 100 }), null)
    assert.equal(difiereImporte({ hayVoucher1: false, totalDepositos: 90, cobrado: 100 }), null)
    assert.equal(avisoNoCubre({ haySaldoFavor: false, hayExtras: false, totalDepositos: 90, cobrado: 100 }),
        'El voucher dice S/ 90.00 y el importe cobrado es S/ 100.00: faltan S/ 10.00. Agrega el voucher que falta o corrige el importe cobrado.')
    assert.ok(avisoNoCubre({ haySaldoFavor: false, hayExtras: true, totalDepositos: 90, cobrado: 100 }).startsWith('Los vouchers suman S/ 90.00'))
    assert.ok(avisoNoCubre({ haySaldoFavor: true, hayExtras: false, totalDepositos: 90, cobrado: 100 }).startsWith('El saldo a favor y los vouchers suman'))
})

test('voucher compartido: lo asignado sale de los registros del mismo depósito', () => {
    const regs = [
        { numero_operacion: '123', cod_banco: '02', importe_cobrado: '60.00' },
        { numero_operacion: '123', cod_banco: null, importe_cobrado: 10 },
        { numero_operacion: '123', cod_banco: '03', importe_cobrado: 5 },
        { numero_operacion: '999', cod_banco: '02', importe_cobrado: 7 },
    ]
    assert.equal(asignadoAlDeposito(regs, '02', ' 123 '), 70)
    const v = compartidoDe({ files: [], cod_banco: '02', fecha: '2026-12-01', operacion: '123', importe: 100.5, titular: 'CLIENTE', codigo_cliente: '20', nombre_cliente: 'BOTICA' }, regs)
    assert.equal(v.asignado, 70)
    assert.equal(quedanDe(v), 30.5)
    assert.equal(v.titular, 'CLIENTE')
})

test('depósito del servidor como voucher compartido: necesita importe, fecha y banco', () => {
    const d = { id_deposito: 1, cod_banco: '02', medio_pago: 'YAPE', numero_operacion: '55', fecha_deposito: '2026-12-01T00:00:00.000Z', importe: 100, aplicado: 99.6, por_distribuir: 0.4, titular: 'VENDEDOR' as const }
    const v = compartidoDelServidor(d, () => 'BCP')
    assert.deepEqual(v && { b: v.desc_banco, f: v.fecha_deposito, q: quedanDe(v), m: v.medio }, { b: 'BCP', f: '2026-12-01', q: 0.4, m: 'YAPE' })
    assert.equal(compartidoDelServidor({ ...d, importe: null }, () => undefined), null)
    assert.equal(compartidoDelServidor({ ...d, cod_banco: null }, () => undefined), null)
})

test('motivoError: mismos textos que la app', async () => {
    const { motivoError } = await import('../registroPlanilla.ts')
    const d = 'No se pudo agregar el registro.'
    assert.equal(motivoError({ request: {}, code: 'ERR_NETWORK' }, d), 'No se pudo conectar con el servidor. Revisa tu conexion.')
    assert.equal(motivoError({ response: { status: 413, data: '<html>' } }, d), 'Los archivos pesan demasiado para el servidor. Quita alguno o toma la foto de nuevo.')
    assert.equal(motivoError({ response: { status: 500, data: {} } }, d), 'Error interno del servidor. Intentalo mas tarde.')
    assert.equal(motivoError({ response: { status: 500, data: { message: 'Falló X' } } }, d), 'Falló X')
    assert.equal(motivoError({ response: { status: 401, data: {} } }, d), 'Sesion expirada. Inicia sesion nuevamente.')
    assert.equal(motivoError({ response: { status: 400, data: { message: 'Línea 1\nLínea 2' } } }, d), 'Línea 1')
    assert.equal(motivoError({ response: { status: 400, data: { error: { message: 'Del error' } } } }, d), 'Del error')
    assert.equal(motivoError({ response: { status: 400, data: {} } }, d), d)
    assert.equal(motivoError(new Error('x'), d), d)
})

test('totalDocumentosPlanilla: cada documento una vez, como la app', async () => {
    const { totalDocumentosPlanilla } = await import('../registroPlanilla.ts')
    const r = (codigo_cliente: string, serie: string | null, numero_doc: string | null, importe: number) => ({ codigo_cliente, nombre_cliente: 'X', tipo_documento: '01', serie, numero_doc, importe })
    // Mismo documento en dos registros: cuenta el importe del primero.
    assert.equal(totalDocumentosPlanilla([r('A', 'F001', '77', 100), r('A', 'f001', '0077', 120)]), 100)
    // Mismo número en dos clientes: se suman los dos.
    assert.equal(totalDocumentosPlanilla([r('A', 'F001', '77', 100), r('B', 'F001', '77', 50)]), 150)
    // Sin número no se agrupa.
    assert.equal(totalDocumentosPlanilla([r('A', 'F001', null, 10), r('A', 'F001', '', 20)]), 30)
})
