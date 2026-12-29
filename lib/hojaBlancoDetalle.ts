/** Lo que se necesita de una línea del detalle para saber si puede grabarse. */
export interface LineaGrabable {
    idArticulo: string
    /** true si la línea ya estaba grabada en el comprobante que se abrió. */
    Guardada?: boolean
}

/**
 * Posiciones (desde 1) de las líneas ya grabadas que siguen en pantalla sin artículo identificado.
 * El guardado reemplaza todo el detalle y esas líneas no viajan: se perderían sin aviso.
 * Las que el usuario quitó ya no están en el detalle, así que no cuentan; las nuevas en blanco se ignoran.
 */
export const lineasQueSePerderian = (detalle: LineaGrabable[]): number[] =>
    detalle.flatMap((l, i) => (l.Guardada && !l.idArticulo ? [i + 1] : []))
