import { useState } from "react"
import axios from "axios"
import { FileCheck2, FileCode2, Loader2, MessageSquareText } from "lucide-react"
import apiClient from "@/app/api/client"
import { toast } from "@/app/hooks/useToast"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"
import { RespuestaSunatDialog, type RespuestaSunat } from "@/app/dashboard/comprobantes/components/RespuestaSunatDialog"

type Archivo = "xml" | "cdr"

interface ArchivosSunatMenuProps {
    documento: { idSunat?: number | null; serie: string; numero: string; anulado?: number | boolean | null }
    className?: string
    conTexto?: boolean
}

/** Al descargar, los errores llegan como Blob porque la petición pide un archivo. */
async function mensajeDe(error: unknown) {
    const porDefecto = "Revisa tu conexión e inténtalo de nuevo."
    if (!axios.isAxiosError(error) || !error.response) return porDefecto
    const { data } = error.response
    try {
        return (data instanceof Blob ? JSON.parse(await data.text()) : data)?.message || porDefecto
    } catch {
        return porDefecto
    }
}

export function ArchivosSunatMenu({ documento, className, conTexto = false }: ArchivosSunatMenuProps) {
    const [descargando, setDescargando] = useState(false)
    const [respuesta, setRespuesta] = useState<RespuestaSunat | null>(null)
    if (!documento.idSunat) return null

    const descargar = async (tipo: Archivo) => {
        setDescargando(true)
        try {
            const { data, headers } = await apiClient.get("/pedidos/archivo-sunat", {
                params: { idSunat: documento.idSunat, tipo },
                responseType: "blob",
            })
            const nombre = /filename="([^"]+)"/.exec(headers["content-disposition"] || "")?.[1]
            const url = URL.createObjectURL(data)
            const enlace = document.createElement("a")
            enlace.href = url
            enlace.download = nombre || `${tipo === "cdr" ? "R-" : ""}${documento.serie}-${documento.numero}.xml`
            enlace.click()
            setTimeout(() => URL.revokeObjectURL(url), 1000)
        } catch (error) {
            toast({
                title: `No se pudo descargar el ${tipo.toUpperCase()}`,
                description: await mensajeDe(error),
                variant: "warning",
            })
        } finally {
            setDescargando(false)
        }
    }

    const verRespuesta = async () => {
        setDescargando(true)
        try {
            const { data } = await apiClient.get("/pedidos/archivo-sunat", { params: { idSunat: documento.idSunat, tipo: "respuesta" } })
            setRespuesta(data.data)
        } catch (error) {
            toast({ title: "No se pudo ver la respuesta de SUNAT", description: await mensajeDe(error), variant: "warning" })
        } finally {
            setDescargando(false)
        }
    }

    const distintivo = descargando
        ? <Loader2 className="h-4 w-4 animate-spin" />
        : <span className="rounded bg-[#0B5CAB] px-1.5 py-0.5 text-[10px] font-bold leading-none tracking-wide text-white">SUNAT</span>

    return (
        <>
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                {conTexto ? (
                    <Button variant="outline" size="sm" className="text-xs bg-transparent gap-1.5" disabled={descargando}>
                        {distintivo} XML / CDR
                    </Button>
                ) : (
                    <Button variant="ghost" size="icon" className={cn("hover:bg-blue-50 dark:hover:bg-blue-950", className, "w-auto min-w-14 px-1.5")}
                            disabled={descargando} title="Descargar XML o CDR" aria-label="Descargar XML o CDR de SUNAT">
                        {distintivo}
                    </Button>
                )}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel>{documento.serie}-{documento.numero}</DropdownMenuLabel>
                <DropdownMenuItem onClick={verRespuesta}>
                    <MessageSquareText className="mr-2 h-4 w-4 text-muted-foreground" />
                    <span>Ver respuesta de SUNAT<span className="block text-xs text-muted-foreground">Si fue aceptada y por qué</span></span>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => descargar("xml")}>
                    <FileCode2 className="mr-2 h-4 w-4 text-muted-foreground" />
                    <span>Descargar XML<span className="block text-xs text-muted-foreground">Comprobante enviado a SUNAT</span></span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => descargar("cdr")}>
                    <FileCheck2 className="mr-2 h-4 w-4 text-muted-foreground" />
                    <span>Descargar CDR<span className="block text-xs text-muted-foreground">Constancia de respuesta de SUNAT</span></span>
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
        <RespuestaSunatDialog respuesta={respuesta} documento={`${documento.serie}-${documento.numero}`}
                              anulado={Boolean(documento.anulado)} onClose={() => setRespuesta(null)} />
        </>
    )
}
