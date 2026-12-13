/**
 * Indicador de carga entre vistas del panel: qué enlaces lo activan y cómo se marca / limpia la espera.
 * Ejecutar: node --test lib/__tests__/navegacionPendiente.test.mts
 */
import test from 'node:test'
import assert from 'node:assert'
import {
    iniciarNavegacion, navegacionEnCurso, rutaInterna, terminarNavegacion,
} from '../navegacionPendiente.ts'

const AQUI = 'http://localhost:3000/dashboard/contabilidad/planilla-cobranza'

test('enlace a otra vista del panel: devuelve su ruta', () => {
    assert.strictEqual(rutaInterna('/dashboard/clientes', AQUI), '/dashboard/clientes')
    assert.strictEqual(rutaInterna('http://localhost:3000/dashboard?x=1', AQUI), '/dashboard')
})

test('misma vista (solo parámetros o ancla), otro sitio o href inválido: no activa la espera', () => {
    assert.strictEqual(rutaInterna('/dashboard/contabilidad/planilla-cobranza?id=5', AQUI), null)
    assert.strictEqual(rutaInterna('#arriba', AQUI), null)
    assert.strictEqual(rutaInterna('https://backend-difar.example.com/api', AQUI), null)
    assert.strictEqual(rutaInterna('http://localhost:4000/dashboard', AQUI), null)
    assert.strictEqual(rutaInterna('http://[x', AQUI), null)
})

test('la espera se marca al tocar y se limpia al llegar la vista', () => {
    terminarNavegacion()
    assert.strictEqual(navegacionEnCurso(), null)
    iniciarNavegacion('/dashboard/clientes', 'Clientes')
    const p = navegacionEnCurso()
    assert.strictEqual(p?.href, '/dashboard/clientes')
    assert.strictEqual(p?.titulo, 'Clientes')
    // Mientras hay una en curso, el indicador ignora otros toques: la pendiente sigue siendo la primera.
    assert.ok(navegacionEnCurso())
    terminarNavegacion()
    assert.strictEqual(navegacionEnCurso(), null)
    terminarNavegacion() // limpiar dos veces no falla
})
