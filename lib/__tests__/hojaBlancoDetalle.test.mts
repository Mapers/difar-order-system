/**
 * Hoja en blanco / Donación: al editar se pueden quitar productos, pero no perder líneas grabadas sin artículo.
 * Ejecutar: node --test lib/__tests__/hojaBlancoDetalle.test.mts
 */
import test from 'node:test'
import assert from 'node:assert'
import { lineasQueSePerderian } from '../hojaBlancoDetalle.ts'

const guardada = (idArticulo: string) => ({ idArticulo, Guardada: true })

test('quitar un producto de tres: se puede grabar con los dos que quedan', () => {
    const abierto = [guardada('1'), guardada('2'), guardada('3')]
    assert.deepStrictEqual(lineasQueSePerderian(abierto.filter((_, i) => i !== 1)), [])
})

test('línea grabada sin artículo: se avisa cuál es', () => {
    assert.deepStrictEqual(lineasQueSePerderian([guardada('1'), guardada(''), guardada('3')]), [2])
})

test('agregar líneas nuevas no oculta una grabada sin artículo', () => {
    assert.deepStrictEqual(lineasQueSePerderian([guardada(''), { idArticulo: '7' }, { idArticulo: '8' }]), [1])
})

test('línea nueva en blanco, comprobante nuevo o detalle vacío: no bloquea', () => {
    assert.deepStrictEqual(lineasQueSePerderian([guardada('1'), { idArticulo: '' }]), [])
    assert.deepStrictEqual(lineasQueSePerderian([{ idArticulo: '' }]), [])
    assert.deepStrictEqual(lineasQueSePerderian([]), [])
})
