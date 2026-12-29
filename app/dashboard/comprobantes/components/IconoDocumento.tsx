import { Ban, FileMinus, Hash, ReceiptText } from "lucide-react"
import { cn } from "@/lib/utils"
import { Comprobante } from "@/app/types/order/order-interface"

/** Factura o boleta, nota de crédito, anulado o número sin usar. Mismos íconos que la app de vendedores. */
export function IconoDocumento({ comprobante: c, className }: { comprobante: Comprobante; className?: string }) {
    const [Icono, color, nombre] =
        c.estado_correlativo === 'LIBRE' || c.estado === 'No utilizado' ? [Hash, 'bg-muted text-muted-foreground', 'Número sin usar'] as const
        : c.anulado ? [Ban, 'bg-red-100 text-red-700', 'Anulado'] as const
        : c.tipoNC === 'nota_credito' || Number(c.tipo_comprobante) === 7 ? [FileMinus, 'bg-purple-100 text-purple-700', 'Nota de crédito'] as const
        : [ReceiptText, 'bg-blue-100 text-blue-700', 'Factura o boleta'] as const

    return (
        <span title={nombre} className={cn("inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", color, className)}>
            <Icono className="h-4 w-4" />
        </span>
    )
}

/** Etiqueta de una factura con notas de crédito, y su explicación. */
export function estadoPorNotas(c: Comprobante): { label: string; ayuda: string; cubierta: boolean } | null {
    if (c.tipoNC === 'sin_nc' || c.tipoNC === 'nota_credito') return null
    const monto = Number(c.nc_monto_acum ?? 0)
    if (c.tipoNC === 'total') return { label: 'Cubierta', ayuda: 'La nota de crédito cubre todo el documento.', cubierta: true }
    return {
        label: 'Con nota',
        ayuda: monto > 0
            ? `Se le descontó ${c.moneda === 1 ? 'S/' : '$'} ${monto.toFixed(2)} con nota de crédito. Total menos notas: ${(Number(c.total ?? 0) - monto).toFixed(2)}.`
            : 'Se le descontó una nota de crédito.',
        cubierta: false,
    }
}
