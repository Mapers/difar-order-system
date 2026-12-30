import { toast } from "@/app/hooks/useToast"
import { ProductoConLotes } from "@/app/types/order/order-interface"

// El stock del lote viaja en el value: "lote|vencimiento|stock".

/** Lote del backend para el selector: `stock` es lo disponible (sin lo que ya separaron otros pedidos). */
export function loteParaPedido(l: { numeroLote: string; fechaVencimiento: string; stock: string | number; stockFisico?: string | number }) {
    const stock = Math.max(0, Number(l.stockFisico ?? l.stock) || 0).toFixed(2)
    return {
        value: `${l.numeroLote}|${l.fechaVencimiento}|${stock}`,
        numeroLote: l.numeroLote,
        fechaVencimiento: l.fechaVencimiento,
        stock,
        stockTotal: Number(l.stock) || 0,
    }
}

/** El primero (vence antes) que alcance para la cantidad; si ninguno alcanza, el primero. */
export function primerLoteQueAlcanza(lotes: { value: string; stock: string }[], cantidad: number) {
    return (lotes.find(l => Number(l.stock) >= cantidad) ?? lotes[0])?.value ?? ""
}

/** Avisa y devuelve true si el lote no alcanza para la cantidad pedida. */
export function avisarLoteNoAlcanza(producto: ProductoConLotes, value: string) {
    const [lote, , stock] = value.split('|')
    if (Number(producto.cantidadPedido) <= Number(stock)) return false
    toast({
        title: "No se puede usar ese lote",
        description: `Se piden ${producto.cantidadPedido} y el lote ${lote} solo tiene ${Number(stock)}. Elige otro lote.`,
        variant: "error",
    })
    return true
}
