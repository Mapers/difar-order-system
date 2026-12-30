/** Respuesta de POST /reportes/ventas-totales-cuadre. Venta neta = venta menos el IGV de facturas; costo sin IGV. */
export interface ProductoVenta {
    Codigo_Art:   string
    Producto:     string
    AbrevUnidMed: string
    Cantidad:     number
    Ventas:       number
    VentaNeta:  number
    Costo:        number
    Utilidad:     number
    Linea?:       string | null
    VentasHojaBlanco: number
}

export interface LaboratorioVenta {
    Laboratorio:       string
    TotalCantidad:     number
    TotalVentas:       number
    TotalVentaNeta:  number
    TotalCosto:        number
    TotalUtilidad:     number
    TotalFacturas:     number
    TotalHojaBlanco:   number
    TotalDevoluciones: number
    TotalDescuentos:   number
    productos:         ProductoVenta[]
}

export interface FilaResumenVentas {
    Clave:       string
    Texto:       string
    Ventas:      number
    Igv:         number
    VentaNeta: number
    Costo:       number
    Utilidad:    number
}

export interface CuadreVentas {
    Cuadra:      boolean
    /** Facturas de cuando no se registraban las salidas de almacén: el mes no se puede cuadrar. */
    SinAlmacen: number
    /** Pantallas con las que se compara; hasta abril de 2026 incluye el Registro de Ventas. */
    ComparadoCon: string
    Pasos:       { Clave: string; Texto: string; Nota: string; Monto: number }[]
    Total:       number
    Diferencias: { Tipo: string; Documento: string; Detalle: string; Monto: number }[]
}

export interface VentasTotalesData {
    Anio:    string
    Mes:     string
    Empresa: { NombreRazSocial: string; RUC: string }
    TotalCantidad:    number
    TotalVentas:      number
    /** Solo el de facturas y boletas. */
    TotalIgv:         number
    /** IGV de hojas en blanco: no se declara y va dentro de la venta neta y la utilidad. */
    TotalIgvNoDeclarado: number
    TotalVentaNeta: number
    TotalCosto:       number
    TotalUtilidad:    number
    /** Venta sin costo registrado, solo si es tanta que la utilidad no es real. */
    CostoFaltante:    number
    Resumen:          FilaResumenVentas[]
    /** null cuando se filtra por laboratorio: un comprobante puede tener varios. */
    Cuadre:           CuadreVentas | null
    Laboratorios: LaboratorioVenta[]
}

export interface PasoCuenta {
    clave: string
    texto: string
    nota:  string
    monto: number
    /** true en los resultados: van con "=" y en negrita. */
    esTotal?: boolean
}

const soles = (n: number) => Number(n || 0).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",")

/** Cómo se llega a las ventas. Con filtro de laboratorio no hay cuadre: se parte de la venta por tipo. */
export const cuentaVentas = (d: VentasTotalesData): PasoCuenta[] => [
    ...(d.Cuadre
        ? d.Cuadre.Pasos.map(p => ({ clave: p.Clave, texto: p.Texto, nota: p.Nota, monto: p.Monto }))
        : d.Resumen.map(r => ({ clave: r.Clave, texto: r.Texto, nota: 'Solo los laboratorios elegidos.', monto: r.Ventas }))
    ).filter(p => p.monto !== 0),
    { clave: 'ventas', texto: 'Ventas totales', nota: 'Lo vendido en productos, con IGV.', monto: d.TotalVentas, esTotal: true },
]

/** Cómo se pasa de las ventas a la utilidad. */
export const cuentaUtilidad = (d: VentasTotalesData): PasoCuenta[] => {
    const hojas = d.TotalIgvNoDeclarado
    return [
        { clave: 'ventas', texto: 'Ventas totales', nota: 'El total de la cuenta anterior.', monto: d.TotalVentas },
        hojas
            ? { clave: 'igv', texto: 'IGV de todas las ventas', monto: -(d.TotalIgv + hojas),
                nota: `Facturas S/ ${soles(d.TotalIgv)} y hojas en blanco S/ ${soles(hojas)}.` }
            : { clave: 'igv', texto: 'IGV de facturas', nota: 'Se declara a SUNAT; no es ganancia.', monto: -d.TotalIgv },
        { clave: 'costo', texto: 'Costo de los productos', nota: 'Lo que costó comprarlos, sin IGV.', monto: -d.TotalCosto },
        ...(hojas ? [{ clave: 'igv_hojas', texto: 'IGV de hojas en blanco', nota: 'No se declara a SUNAT; se suma a la ganancia.', monto: hojas }] : []),
        { clave: 'utilidad', texto: 'Utilidad', nota: 'Lo que queda de las ventas.', monto: d.TotalUtilidad, esTotal: true },
    ]
}

/** Fila de totales del resumen, con la misma forma que las demás. */
export const totalResumen = (d: VentasTotalesData): FilaResumenVentas => ({
    Clave: 'total', Texto: 'Total', Ventas: d.TotalVentas, Igv: d.TotalIgv, VentaNeta: d.TotalVentaNeta,
    Costo: d.TotalCosto, Utilidad: d.TotalUtilidad,
})
