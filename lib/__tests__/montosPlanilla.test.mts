/**
 * Montos de la planilla de cobranza (04/12/2026): factura de S/ 320.40 pagada con 1 a 6 depósitos.
 * Ejecutar: node --test lib/__tests__/montosPlanilla.test.mts
 */
import test from 'node:test'
import assert from 'node:assert'
import { errorMontosPlanilla, type MovimientoPlanilla } from '../planilla.helper.ts'

const reg = (cobrado: number, extra: Partial<MovimientoPlanilla> = {}): MovimientoPlanilla =>
    ({ tipo_documento: '01', serie: 'F001', numero_doc: '00099', importe: 320.40, importe_cobrado: cobrado, cod_banco: '002', numero_operacion: '1', ...extra })
const partes = (total: number, n: number) => {
    const base = Math.floor((total / n) * 100) / 100
    return Array.from({ length: n }, (_, i) => (i < n - 1 ? base : Math.round((total - base * (n - 1)) * 100) / 100))
}

for (let n = 1; n <= 6; n++) {
    test(`${n} depósito(s): exacto y faltante pasan; sobrante se rechaza`, () => {
        const regs = (total: number) => partes(total, n).map((c, i) => reg(c, { numero_operacion: String(i) }))
        const deps = (l: MovimientoPlanilla[]) => l.map(r => ({ cod_banco: '002', numero_operacion: String(r.numero_operacion), importe: Number(r.importe_cobrado) }))
        assert.equal(errorMontosPlanilla([], regs(320.40), deps(regs(320.40))), null)
        assert.equal(errorMontosPlanilla([], regs(200), deps(regs(200))), null)
        assert.match(errorMontosPlanilla([], regs(400), deps(regs(400))) ?? '', /^El documento F001-00099 tiene saldo S\/ 320\.40 y en la planilla suma S\/ 400\.00 cobrado \(S\/ 79\.60 de más/)
        const todos = regs(400)
        assert.notEqual(errorMontosPlanilla(todos.slice(0, -1), [todos[n - 1]]), null, 'los anteriores ya guardados en la planilla')
    })
}

test('00099 y 99 son la misma factura; otra factura va aparte', () => {
    assert.match(errorMontosPlanilla([reg(200)], [reg(200, { numero_doc: '99' })]) ?? '', /en 2 registros/)
    assert.equal(errorMontosPlanilla([reg(300, { numero_doc: '00100' })], [reg(300)]), null)
})

test('caso 005611: depósito de S/ 1,380.00 usado para S/ 1,482.13 se rechaza; si cuadra pasa', () => {
    const fac = (nro: string, v: number) => reg(v, { serie: 'F002', numero_doc: nro, importe: v, numero_operacion: '13784' })
    const dep = { cod_banco: '002', numero_operacion: '13784', importe: 1380 }
    assert.match(errorMontosPlanilla([fac('11312', 594.37)], [fac('11310', 887.76)], [dep]) ?? '',
        /^El depósito N° 13784 es de S\/ 1,380\.00 y con él se registran S\/ 1,482\.13 \(S\/ 102\.13 de más, en 2 registros\)/)
    assert.equal(errorMontosPlanilla([fac('11312', 594.37)], [fac('11310', 785.63)], [dep]), null)
    assert.equal(errorMontosPlanilla([reg(900, { numero_operacion: '13784', cod_banco: '011' })], [fac('11310', 887.76)], [dep]), null, 'otro banco = otro depósito')
})

test('un céntimo de redondeo no bloquea', () => {
    assert.equal(errorMontosPlanilla([], [reg(160.21), reg(160.20)]), null)
    assert.notEqual(errorMontosPlanilla([], [reg(160.21), reg(160.21)]), null)
})
