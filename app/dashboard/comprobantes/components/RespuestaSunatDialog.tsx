import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"

export interface RespuestaSunat {
    resultado: "aceptada" | "observada" | "rechazada" | "error"
    codigo: string
    descripcion: string
    observaciones: string[]
    fecha: string | null
    hora: string | null
}

const VERDE = "border-green-200 bg-green-50 text-green-800 dark:border-green-900 dark:bg-green-950 dark:text-green-300"
const AMBAR = "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300"
const ROJO = "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-300"

const RESULTADOS = {
    aceptada: { titulo: "Aceptada por SUNAT", ayuda: "El comprobante es válido.", Icono: CheckCircle2, color: VERDE },
    observada: { titulo: "Aceptada con observaciones", ayuda: "El comprobante es válido, pero SUNAT pide revisar lo siguiente.", Icono: AlertTriangle, color: AMBAR },
    rechazada: { titulo: "Rechazada por SUNAT", ayuda: "El comprobante no es válido.", Icono: XCircle, color: ROJO },
    error: { titulo: "SUNAT no pudo procesarla", ayuda: "Hubo un error en el envío. El comprobante no consta como aceptado.", Icono: XCircle, color: ROJO },
}

interface RespuestaSunatDialogProps {
    respuesta: RespuestaSunat | null
    documento: string
    anulado: boolean
    onClose: () => void
}

export function RespuestaSunatDialog({ respuesta, documento, anulado, onClose }: RespuestaSunatDialogProps) {
    if (!respuesta) return null
    const { titulo, ayuda, Icono, color } = RESULTADOS[respuesta.resultado]
    const fecha = respuesta.fecha?.split("-").reverse().join("/")

    return (
        <Dialog open onOpenChange={(abierto) => { if (!abierto) onClose() }}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Respuesta de SUNAT</DialogTitle>
                    <DialogDescription>{documento}</DialogDescription>
                </DialogHeader>
                <div className={cn("flex items-start gap-3 rounded-lg border p-4", color)}>
                    <Icono className="mt-0.5 h-6 w-6 shrink-0" />
                    <div>
                        <p className="font-semibold">{titulo}</p>
                        <p className="text-sm">{ayuda}</p>
                    </div>
                </div>
                {anulado && (
                    <p className={cn("rounded-lg border p-3 text-sm", AMBAR)}>
                        Este comprobante se anuló después. Esta es la respuesta al envío original.
                    </p>
                )}
                <dl className="space-y-3 text-sm">
                    <div>
                        <dt className="text-muted-foreground">Mensaje</dt>
                        <dd className="break-words">{respuesta.descripcion || "Sin mensaje"}</dd>
                    </div>
                    <div>
                        <dt className="text-muted-foreground">Observaciones</dt>
                        <dd>
                            {respuesta.observaciones.length === 0 ? "Ninguna" : (
                                <ul className="list-disc space-y-1 pl-4">
                                    {respuesta.observaciones.map((texto, i) => <li key={i} className="break-words">{texto}</li>)}
                                </ul>
                            )}
                        </dd>
                    </div>
                    <div className="flex gap-10">
                        <div>
                            <dt className="text-muted-foreground">Fecha de respuesta</dt>
                            <dd>{fecha ? `${fecha}${respuesta.hora ? ` ${respuesta.hora}` : ""}` : "No indicada"}</dd>
                        </div>
                        <div>
                            <dt className="text-muted-foreground">Código</dt>
                            <dd>{respuesta.codigo}</dd>
                        </div>
                    </div>
                </dl>
            </DialogContent>
        </Dialog>
    )
}
