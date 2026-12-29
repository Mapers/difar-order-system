import { ReactNode } from "react"
import { AlertTriangle } from "lucide-react"

interface AvisoVistaPreviaDesactualizadaProps {
    desactualizada: boolean
    cambios: string[]
    total: string | null
    total_actual: string | null
    /** Qué debe hacer el usuario en esta pantalla. */
    indicacion: ReactNode
}

/** El pedido cambió después de generar la vista previa: su PDF ya no coincide con lo que se emitirá. */
export function AvisoVistaPreviaDesactualizada({ desactualizada, cambios, total, total_actual, indicacion }: AvisoVistaPreviaDesactualizadaProps) {
    if (!desactualizada) return null
    const cambioTotal = total != null && total_actual != null && Number(total) !== Number(total_actual)

    return (
        <div role="alert" className="p-3 bg-red-50 border border-red-300 rounded-md flex gap-2 items-start">
            <AlertTriangle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
            <div className="text-sm text-red-800">
                <span className="font-semibold block">Vista previa desactualizada</span>
                El pedido cambió después de generarla ({cambios.join(', ')}).
                {cambioTotal && <> Vista previa: S/ {Number(total).toFixed(2)}. Pedido actual: <b>S/ {Number(total_actual).toFixed(2)}</b>.</>}
                {' '}{indicacion}
            </div>
        </div>
    )
}
