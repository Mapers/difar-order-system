'use client'

import { useEffect, useRef, useState } from "react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import {
    Check, Loader2, AlertTriangle, Database, FileText, ListChecks, BookOpenCheck, Receipt,
    ClipboardCheck, Building2, Ban,
} from "lucide-react"

/**
 * Ventana que acompaña "Importar" en Compras SIRE: muestra, en el orden real en que
 * sp_ws_sire_compras_cargar graba (igual que el proceso de Access), cada tabla que toca.
 * El servidor hace todo en una sola llamada (un COMMIT al final); los pasos avanzan mientras
 * espera y se cierran con la respuesta real (éxito o error). Nunca marca "listo" algo que el
 * servidor no confirmó. Los documentos "ya registrados" se muestran como OMITIDOS (no se graban).
 */

export interface FilaProgresoSire {
    id:        number
    tipo:      string
    doc:       string
    proveedor: string
    importe:   number
    omite:     boolean
}

export type EstadoProgresoSire =
    | { fase: 'grabando' }
    | { fase: 'listo'; grabados: number; omitidos: number }
    | { fase: 'error'; mensaje: string }

const PASOS = [
    { tabla: 'mnombrerazsoc',          titulo: 'Creando proveedores nuevos',      texto: 'Los RUC que aún no existen se dan de alta como proveedor.',                 icono: Building2 },
    { tabla: 'reg compras encabezado', titulo: 'Registrando el encabezado',       texto: 'Una cabecera por comprobante; los ya registrados se omiten (igual que Access).', icono: FileText },
    { tabla: 'reg compras detalle',    titulo: 'Grabando el detalle',             texto: 'Una línea por documento con su cuenta de gasto.',                            icono: ListChecks },
    { tabla: 'registro de compras',    titulo: 'Agregando al Registro de Compras', texto: 'Base imponible, IGV y total de cada comprobante.',                          icono: Receipt },
    { tabla: 'kardex proveedores',     titulo: 'Provisionando al proveedor',      texto: 'La deuda con cada proveedor y su vencimiento.',                              icono: ClipboardCheck },
    { tabla: 'mayor auxiliar',         titulo: 'Generando el asiento',            texto: 'Cargo y abono cuadrados; en notas de crédito, al revés.',                    icono: BookOpenCheck },
    { tabla: 'mkardexinventarios',     titulo: 'Actualizando inventarios',        texto: 'Solo las existencias que llevan kardex.',                                    icono: Database },
] as const

const MS_POR_PASO = 600
const TIPO: Record<string, string> = { '01': 'FAC', '03': 'BOL', '07': 'NC', '08': 'ND', '14': 'REC', '50': 'DUA' }
const money = (v: number) => `S/ ${v.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

interface Props {
    abierto:  boolean
    filas:    FilaProgresoSire[]
    estado:   EstadoProgresoSire
    onCerrar: () => void
}

export function ProgresoImportarSire({ abierto, filas, estado, onCerrar }: Props) {
    // paso visible: avanza solo mientras se graba; el último espera la respuesta del servidor.
    const [paso, setPaso] = useState(0)
    // la respuesta puede llegar antes que la animación: se guarda y se muestra al terminar el recorrido.
    const [mostrarFin, setMostrarFin] = useState(false)
    const inicio = useRef(0)

    useEffect(() => {
        if (!abierto) return
        setPaso(0)
        setMostrarFin(false)
        inicio.current = Date.now()
        const t = setInterval(() => setPaso(p => Math.min(p + 1, PASOS.length - 1)), MS_POR_PASO)
        return () => clearInterval(t)
    }, [abierto])

    useEffect(() => {
        if (!abierto || estado.fase === 'grabando') return
        if (estado.fase === 'error') { setMostrarFin(true); return }
        // éxito: deja terminar el recorrido para que se vea cada tabla.
        const falta = Math.max(0, PASOS.length * MS_POR_PASO - (Date.now() - inicio.current))
        const t = setTimeout(() => { setPaso(PASOS.length); setMostrarFin(true) }, falta)
        return () => clearTimeout(t)
    }, [abierto, estado])

    const grabando = !mostrarFin
    const ok    = mostrarFin && estado.fase === 'listo'
    const fallo = mostrarFin && estado.fase === 'error'
    const total = filas.reduce((s, f) => s + f.importe, 0)
    const avance = ok ? 100 : Math.round((Math.min(paso + 0.5, PASOS.length) / PASOS.length) * 100)
    // documentos "procesados" acompañan al avance para que la lista también se mueva.
    const docsHechos = ok ? filas.length : fallo ? 0 : Math.floor((filas.length * Math.min(paso, PASOS.length - 1)) / PASOS.length)

    return (
        <Dialog open={abierto} onOpenChange={v => { if (!v && !grabando) onCerrar() }}>
            <DialogContent
                className="max-w-2xl overflow-hidden p-0"
                onInteractOutside={e => { if (grabando) e.preventDefault() }}
                onEscapeKeyDown={e => { if (grabando) e.preventDefault() }}
            >
                {/* Cabecera con barra de avance */}
                <div className={`relative px-6 pb-4 pt-5 text-white transition-colors duration-500 ${fallo ? 'bg-gradient-to-r from-red-700 to-rose-600' : ok ? 'bg-gradient-to-r from-emerald-700 to-teal-600' : 'bg-gradient-to-r from-blue-800 to-indigo-600'}`}>
                    <DialogHeader className="space-y-1 text-left">
                        <DialogTitle className="flex items-center gap-2 text-lg text-white">
                            {fallo ? <AlertTriangle className="h-5 w-5" /> : ok ? <Check className="h-5 w-5 animate-in zoom-in duration-300" /> : <Database className="h-5 w-5 animate-pulse" />}
                            {fallo ? 'No se pudo importar' : ok ? 'Compras importadas' : 'Importando al Registro de Compras…'}
                        </DialogTitle>
                        <DialogDescription className="text-white/80">
                            {filas.length} comprobante{filas.length !== 1 ? 's' : ''} · {money(total)}
                        </DialogDescription>
                    </DialogHeader>
                    <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/20">
                        <div
                            className={`h-full rounded-full transition-all duration-500 ease-out ${fallo ? 'bg-white/70' : 'bg-white'}`}
                            style={{ width: `${fallo ? 100 : avance}%` }}
                        />
                    </div>
                </div>

                <div className="grid gap-5 px-6 py-5 md:grid-cols-[1.25fr_1fr]">
                    {/* Pasos: una tabla por paso, en el orden real del servidor */}
                    <ol className="relative space-y-3">
                        {PASOS.map((p, i) => {
                            const hecho  = ok || (grabando && i < paso)
                            const actual = grabando && i === paso
                            const Icono  = p.icono
                            return (
                                <li
                                    key={i}
                                    className={`relative flex gap-3 transition-all duration-500 ${i <= paso || ok ? 'translate-x-0 opacity-100' : 'translate-x-2 opacity-40'}`}
                                >
                                    {i < PASOS.length - 1 && (
                                        <span className={`absolute left-[15px] top-8 h-[calc(100%-14px)] w-0.5 transition-colors duration-500 ${hecho ? 'bg-emerald-500' : 'bg-border'}`} />
                                    )}
                                    <span className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 transition-all duration-500
                                        ${hecho ? 'border-emerald-500 bg-emerald-500 text-white'
                                            : actual ? 'border-blue-500 bg-blue-50 text-blue-600 dark:bg-blue-950'
                                                : fallo && i === paso ? 'border-red-500 bg-red-50 text-red-600 dark:bg-red-950'
                                                    : 'border-border bg-background text-muted-foreground'}`}>
                                        {hecho ? <Check className="h-4 w-4 animate-in zoom-in duration-300" />
                                            : actual ? <Loader2 className="h-4 w-4 animate-spin" />
                                                : <Icono className="h-4 w-4" />}
                                        {actual && <span className="absolute inset-0 animate-ping rounded-full border-2 border-blue-400/60" />}
                                    </span>
                                    <div className="min-w-0 pt-0.5">
                                        <p className={`text-sm font-semibold leading-tight ${actual ? 'text-blue-700 dark:text-blue-300' : ''}`}>{p.titulo}</p>
                                        <p className="mt-0.5 flex items-center gap-1 font-mono text-[11px] text-muted-foreground">
                                            <Database className="h-3 w-3" /> {p.tabla}
                                        </p>
                                        {actual && <p className="mt-1 text-xs text-muted-foreground animate-in fade-in slide-in-from-top-1 duration-300">{p.texto}</p>}
                                    </div>
                                </li>
                            )
                        })}
                    </ol>

                    {/* Documentos que se están pasando */}
                    <div className="flex min-h-0 flex-col rounded-lg border bg-muted/30">
                        <div className="flex items-center justify-between border-b px-3 py-2 text-xs font-semibold text-muted-foreground">
                            <span>Comprobantes</span>
                            <span className="tabular-nums">{docsHechos}/{filas.length}</span>
                        </div>
                        <ul className="max-h-[300px] space-y-1 overflow-y-auto p-2">
                            {filas.map((f, i) => {
                                const procesado = i < docsHechos || ok
                                const omitido   = procesado && f.omite
                                return (
                                    <li
                                        key={f.id}
                                        className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-xs transition-all duration-500 animate-in fade-in slide-in-from-right-2 ${omitido ? 'bg-amber-50 dark:bg-amber-950/40' : procesado ? 'bg-emerald-50 dark:bg-emerald-950/40' : 'bg-background'}`}
                                        style={{ animationDelay: `${Math.min(i, 12) * 60}ms`, animationFillMode: 'both' }}
                                    >
                                        <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${omitido ? 'bg-amber-500 text-white' : procesado ? 'bg-emerald-500 text-white' : 'border border-border'}`}>
                                            {omitido ? <Ban className="h-3 w-3" /> : procesado && <Check className="h-3 w-3" />}
                                        </span>
                                        <div className="min-w-0 flex-1">
                                            <p className="truncate font-medium">
                                                <span className="mr-1 rounded bg-muted px-1 py-0.5 text-[9px] font-bold">{TIPO[f.tipo] ?? f.tipo}</span>
                                                <span className="font-mono">{f.doc}</span>
                                            </p>
                                            <p className="truncate text-[10.5px] text-muted-foreground">{f.proveedor}</p>
                                        </div>
                                        {omitido
                                            ? <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-700 dark:bg-amber-900/50 dark:text-amber-300">omitido</span>
                                            : <span className="shrink-0 font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">{money(f.importe)}</span>}
                                    </li>
                                )
                            })}
                        </ul>
                    </div>
                </div>

                {/* Pie: resultado real */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/30 px-6 py-3">
                    <p className="text-xs text-muted-foreground">
                        {grabando && 'No cierres esta ventana mientras se graba.'}
                        {ok && estado.fase === 'listo' && (
                            <span className="text-emerald-700 dark:text-emerald-400">
                                ✓ {estado.grabados} comprobante{estado.grabados !== 1 ? 's' : ''} grabado{estado.grabados !== 1 ? 's' : ''} en el Registro de Compras
                                {estado.omitidos > 0 && <span className="text-amber-700 dark:text-amber-400"> · {estado.omitidos} ya registrado{estado.omitidos !== 1 ? 's' : ''} (omitido{estado.omitidos !== 1 ? 's' : ''})</span>}.
                            </span>
                        )}
                        {fallo && estado.fase === 'error' && <span className="text-red-600">{estado.mensaje} No se grabó nada.</span>}
                    </p>
                    <Button onClick={onCerrar} disabled={grabando} className={ok ? 'bg-emerald-600 hover:bg-emerald-700' : ''}>
                        {grabando ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Grabando…</> : 'Listo'}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    )
}
