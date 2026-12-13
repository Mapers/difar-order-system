'use client'

import { useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import { LogoDifar } from "@/components/LogoDifar"
import {
    iniciarNavegacion, navegacionEnCurso, rutaInterna, terminarNavegacion, useNavegacionPendiente,
} from "@/lib/navegacionPendiente"

/** Si la vista nunca llega (error, enlace a la misma ruta con otros parámetros), el aviso se retira solo. */
const LIMITE_MS = 60_000
/** El aviso sobre el contenido aparece solo si la espera se nota: en navegaciones rápidas basta la barra. */
const RETARDO_AVISO_MS = 250

/** Enlace interno del panel que lleva a otra ruta (los de nueva pestaña, descargas o anclas no cuentan). */
function destinoInterno(e: MouseEvent): { a: HTMLAnchorElement; ruta: string } | null {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null
    const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
    if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return null
    const ruta = rutaInterna(a.href, window.location.href)
    return ruta ? { a, ruta } : null
}

/**
 * Indicador de carga entre vistas del panel:
 *  - barra fina arriba en cuanto se toca un enlace;
 *  - aviso "Cargando…" sobre el contenido, que además impide tocar la vista anterior mientras llega la nueva;
 *  - mientras hay una navegación en curso se ignoran otros enlaces, para no lanzar varias cargas a la vez.
 */
export function IndicadorNavegacion() {
    const pathname = usePathname()
    const pendiente = useNavegacionPendiente()
    const [verAviso, setVerAviso] = useState(false)

    // Llegó la nueva ruta (o el usuario volvió atrás): termina la espera.
    useEffect(() => { terminarNavegacion() }, [pathname])

    useEffect(() => {
        const alTocar = (e: MouseEvent) => {
            const destino = destinoInterno(e)
            if (!destino) return
            if (navegacionEnCurso()) {
                // Ya hay una vista en camino: este toque no hace nada (Link respeta defaultPrevented).
                e.preventDefault()
                return
            }
            const titulo = (destino.a.getAttribute('aria-label') || destino.a.textContent || '').trim()
            iniciarNavegacion(destino.ruta, titulo)
        }
        const alVolver = () => terminarNavegacion()
        // Fase de captura: corre antes que el onClick de Link.
        document.addEventListener('click', alTocar, true)
        window.addEventListener('popstate', alVolver)
        return () => {
            document.removeEventListener('click', alTocar, true)
            window.removeEventListener('popstate', alVolver)
        }
    }, [])

    useEffect(() => {
        if (!pendiente) { setVerAviso(false); return }
        const aviso = setTimeout(() => setVerAviso(true), RETARDO_AVISO_MS)
        const limite = setTimeout(terminarNavegacion, LIMITE_MS)
        return () => { clearTimeout(aviso); clearTimeout(limite) }
    }, [pendiente])

    if (!pendiente) return null

    return (
        <>
            <style>{`
@keyframes carga-barra { 0% { transform: translateX(-100%) } 100% { transform: translateX(260%) } }
@keyframes carga-aparece { from { opacity: 0 } to { opacity: 1 } }
@keyframes carga-logo { 0%, 100% { opacity: .55; transform: scale(.985) } 50% { opacity: .8; transform: scale(1) } }
@keyframes carga-pista { 0% { transform: translateX(-100%) } 100% { transform: translateX(250%) } }
`}</style>
            {/* Barra superior, sobre todo lo demás. */}
            <div role="progressbar" aria-label="Cargando vista" className="fixed inset-x-0 top-0 z-[100] h-[3px] overflow-hidden bg-blue-100/70 dark:bg-blue-950/70">
                <div className="h-full w-2/5 rounded-full bg-gradient-to-r from-blue-500 via-indigo-500 to-blue-600 [animation:carga-barra_1.1s_ease-in-out_infinite]" />
            </div>
            {verAviso && (
                <div
                    data-testid="aviso-cargando-vista"
                    aria-live="polite"
                    className="absolute inset-0 z-40 flex items-start justify-center bg-background/60 pt-24 backdrop-blur-[2px] [animation:carga-aparece_.2s_ease-out_both]"
                >
                    {/* sticky: el aviso queda a la vista aunque la página anterior esté desplazada hacia abajo. */}
                    <div className="sticky top-[30vh] flex flex-col items-center gap-4">
                        {/* Logo semitransparente que "respira" y, debajo, una pista de carga tenue. */}
                        <LogoDifar width={150} height={77} priority className="h-auto w-[150px] object-contain [animation:carga-logo_2.2s_ease-in-out_infinite]" />
                        <div className="h-1 w-36 overflow-hidden rounded-full bg-blue-500/15 dark:bg-blue-400/15">
                            <div className="h-full w-2/5 rounded-full bg-gradient-to-r from-blue-500/30 via-blue-600/60 to-indigo-500/30 [animation:carga-pista_1.3s_ease-in-out_infinite]" />
                        </div>
                        <p className="text-xs font-medium text-muted-foreground/80">
                            Cargando{pendiente.titulo ? ` ${pendiente.titulo}` : ' la vista'}…
                        </p>
                    </div>
                </div>
            )}
        </>
    )
}
