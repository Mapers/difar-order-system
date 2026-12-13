'use client'

import { useSyncExternalStore } from "react"

/**
 * Navegación en curso dentro del panel: se marca al tocar un enlace interno y se limpia cuando la ruta cambia.
 * La usan el indicador de carga (barra y aviso sobre el contenido) y el menú (spinner en la opción tocada).
 */
export interface NavegacionPendiente {
    href: string
    titulo: string
    desde: number
}

let actual: NavegacionPendiente | null = null
const oyentes = new Set<() => void>()

function avisar() {
    oyentes.forEach(o => o())
}

/**
 * Ruta a la que lleva un enlace, si es otra vista de esta misma web; null si es externo, un ancla
 * o la misma ruta (por ejemplo, solo cambian los parámetros de búsqueda).
 */
export function rutaInterna(href: string, ubicacion: string): string | null {
    let url: URL, aqui: URL
    try { url = new URL(href, ubicacion); aqui = new URL(ubicacion) } catch { return null }
    if (url.origin !== aqui.origin) return null
    if (url.pathname === aqui.pathname) return null
    return url.pathname
}

export function iniciarNavegacion(href: string, titulo: string) {
    actual = { href, titulo, desde: Date.now() }
    avisar()
}

export function terminarNavegacion() {
    if (!actual) return
    actual = null
    avisar()
}

export function navegacionEnCurso(): NavegacionPendiente | null {
    return actual
}

function suscribir(o: () => void) {
    oyentes.add(o)
    return () => { oyentes.delete(o) }
}

export function useNavegacionPendiente(): NavegacionPendiente | null {
    return useSyncExternalStore(suscribir, () => actual, () => null)
}
