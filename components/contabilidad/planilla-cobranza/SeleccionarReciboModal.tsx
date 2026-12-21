'use client'

import { useEffect, useMemo, useState } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ArrowLeft, Eye, FileText, Loader2, Receipt, Search } from 'lucide-react'
import apiClient, { publicApi } from '@/app/api/client'
import { fmtFecha } from '@/lib/planilla.helper'
import { motivoError } from '@/lib/registroPlanilla'
import { ReciboCabecera, simboloMoneda } from '@/app/types/recibo-cliente-types'

/** Documento pagado dentro de un recibo (detalle de sp_ws_recibo_obtener_det). */
export interface ReciboDocumento {
    id_detalle:         number
    tipo_documento:     string
    abre_documento:     string
    serie:              string
    numero_doc:         string
    documento_completo: string
    importe:            number | string
    saldo_documento:    number | string | null
}

/** N° del recibo como lo muestra la app: con prefijo y guion si lo tiene. */
export function numeroRecibo(r: { prefijo?: string | null; numero_recibo: string | number }): string {
    const pre = (r.prefijo ?? '').toString().trim()
    return pre ? `${pre}-${r.numero_recibo}` : String(r.numero_recibo)
}

/** Documento de la línea del recibo como lo muestra la app: el que manda el servidor o, si falta, ABRE-SERIE-NÚMERO. */
export function documentoRecibo(d: Pick<ReciboDocumento, 'documento_completo' | 'abre_documento' | 'serie' | 'numero_doc'>): string {
    const t = (v: unknown) => (v == null ? '' : String(v).trim())
    const completo = t(d.documento_completo)
    if (completo) return completo
    const armado = [t(d.abre_documento), t(d.serie), t(d.numero_doc)].filter(Boolean).join('-')
    return armado || 'Sin documento'
}

const monto = (v: number | string | null | undefined, moneda: unknown) => `${simboloMoneda(moneda as any)} ${(Number(v) || 0).toFixed(2)}`

interface Props {
    open:           boolean
    onOpenChange:   (v: boolean) => void
    /** Usuario web del vendedor: solo se listan sus recibos. */
    idUsuarioWeb:   number | null | undefined
    /** Modo administración: código del vendedor elegido (se listan sus recibos). */
    codVendedor?:   string
    /** Si ya hay un cliente elegido, se filtra por él (se puede desactivar). */
    codCliente?:    string
    onImportar:     (recibo: ReciboCabecera, documento: ReciboDocumento) => void
}

/**
 * "Seleccionar recibo de cuenta", igual que en la app: se elige uno de los recibos emitidos, se puede ver su PDF y
 * se toca el documento que se liquida en la planilla (con eso se importa y se cierra).
 */
export function SeleccionarReciboModal({ open, onOpenChange, idUsuarioWeb, codVendedor, codCliente, onImportar }: Props) {
    const [recibos,   setRecibos]   = useState<ReciboCabecera[]>([])
    const [cargando,  setCargando]  = useState(false)
    const [errorLista, setErrorLista] = useState<string | null>(null)
    const [busqueda,  setBusqueda]  = useState('')
    const [soloCliente, setSoloCliente] = useState(true)
    const [elegido,   setElegido]   = useState<ReciboCabecera | null>(null)
    const [documentos, setDocumentos] = useState<ReciboDocumento[] | null>(null)
    const [errorDetalle, setErrorDetalle] = useState<string | null>(null)

    useEffect(() => {
        if (!open) return
        setElegido(null); setDocumentos(null); setErrorDetalle(null); setBusqueda(''); setSoloCliente(true); setErrorLista(null)
        if (!codVendedor && idUsuarioWeb == null) { setRecibos([]); return }
        let vivo = true
        setCargando(true)
        const params = codVendedor
            ? { estado: 'EMITIDO', cod_vendedor: codVendedor }
            : { id_usuario_web: idUsuarioWeb, estado: 'EMITIDO' }
        apiClient.get('/recibos', { params })
            .then(res => { if (vivo) setRecibos(res.data?.data?.data ?? []) })
            .catch(e => { if (vivo) { setRecibos([]); setErrorLista(motivoError(e, 'No se pudieron cargar tus recibos.')) } })
            .finally(() => { if (vivo) setCargando(false) })
        return () => { vivo = false }
    }, [open, idUsuarioWeb, codVendedor])

    const elegir = async (r: ReciboCabecera) => {
        setElegido(r); setDocumentos(null); setErrorDetalle(null)
        try {
            const res = await apiClient.get(`/recibos/${r.id_recibo}`)
            setDocumentos(res.data?.data?.detalle ?? [])
        } catch (e) {
            setErrorDetalle(motivoError(e, 'No se pudo cargar el recibo.'))
        }
    }

    const filtrados = useMemo(() => {
        const q = busqueda.trim().toLowerCase()
        return recibos.filter(r =>
            r.estado !== 'ANULADO'
            && (!soloCliente || !codCliente || r.cod_cliente === codCliente || r.ruc_cliente === codCliente)
            && (!q || `${numeroRecibo(r)} ${r.numero_recibo} ${r.nombre_cliente} ${r.ruc_cliente ?? ''}`.toLowerCase().includes(q)))
    }, [recibos, busqueda, soloCliente, codCliente])

    const urlPdf = elegido?.ruta_pdf ? (String(elegido.ruta_pdf).startsWith('http') ? String(elegido.ruta_pdf) : `${publicApi}${elegido.ruta_pdf}`) : null

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="flex h-[85vh] w-[96vw] max-w-xl flex-col gap-0 overflow-hidden p-0" onOpenAutoFocus={e => e.preventDefault()}>
                <DialogHeader className="px-4 pb-2 pt-4 text-left">
                    <div className="flex items-start gap-2">
                        {elegido && (
                            <button type="button" data-guia="recibo-volver" title="Volver" onClick={() => setElegido(null)}
                                    className="mt-0.5 rounded-full p-1.5 hover:bg-muted">
                                <ArrowLeft className="h-5 w-5" />
                            </button>
                        )}
                        <div className="min-w-0 flex-1">
                            <DialogTitle className="text-base font-extrabold">Seleccionar recibo de cuenta</DialogTitle>
                            <DialogDescription className="text-xs">
                                Tus recibos emitidos. Revisa el PDF y elige el documento que se liquida en la planilla.
                            </DialogDescription>
                        </div>
                    </div>
                </DialogHeader>

                {!elegido ? (
                    <div className="flex min-h-0 flex-1 flex-col">
                        <div className="space-y-1 px-4 pb-1">
                            <div className="relative">
                                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                <Input data-guia="buscar-recibo-planilla" value={busqueda} onChange={e => setBusqueda(e.target.value)}
                                       placeholder="N° de recibo, cliente o RUC" className="pl-8" />
                            </div>
                            {codCliente && (
                                <label className="flex items-center gap-2 py-1.5 text-sm" data-guia="recibo-solo-cliente">
                                    <input type="checkbox" checked={soloCliente} onChange={e => setSoloCliente(e.target.checked)} />
                                    Solo del cliente seleccionado
                                </label>
                            )}
                        </div>
                        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
                            {cargando ? (
                                <div className="flex h-full items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-sky-600" /></div>
                            ) : errorLista ? (
                                <div className="flex h-full items-center justify-center px-4 text-center text-sm">{errorLista}</div>
                            ) : filtrados.length === 0 ? (
                                <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-sm">
                                    <Receipt className="h-9 w-9 text-muted-foreground" />
                                    No hay recibos emitidos{soloCliente && codCliente ? ' para este cliente' : ''}.
                                </div>
                            ) : filtrados.map(r => (
                                <button key={r.id_recibo} type="button" data-guia={`recibo-planilla-${r.id_recibo}`} onClick={() => elegir(r)}
                                        className="mb-2 flex w-full items-center gap-3 rounded-xl border bg-background p-3 text-left shadow-sm transition-colors hover:bg-muted/60">
                                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300">
                                        <Receipt className="h-5 w-5" />
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-sm font-extrabold">{numeroRecibo(r)}</span>
                                        <span className="block truncate text-xs text-muted-foreground">{r.nombre_cliente}</span>
                                        <span className="block truncate text-xs text-muted-foreground">{fmtFecha(r.fecha_emision)} · {r.total_documentos ?? 0} doc.</span>
                                    </span>
                                    <span className="shrink-0 text-sm font-bold">{monto(r.total, r.moneda)}</span>
                                </button>
                            ))}
                        </div>
                    </div>
                ) : (
                    <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
                        <div className="flex items-center gap-3 rounded-xl border bg-background p-3 shadow-sm">
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300">
                                <Receipt className="h-5 w-5" />
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className="block text-sm font-extrabold">{numeroRecibo(elegido)}</span>
                                <span className="block truncate text-xs text-muted-foreground">{elegido.nombre_cliente} · {fmtFecha(elegido.fecha_emision)}</span>
                            </span>
                            {urlPdf && (
                                <a href={urlPdf} target="_blank" rel="noreferrer" data-guia="recibo-ver-pdf" title="Ver PDF del recibo"
                                   className="shrink-0 rounded-full p-2 text-muted-foreground hover:bg-muted">
                                    <Eye className="h-5 w-5" />
                                </a>
                            )}
                        </div>
                        <p className="pb-2 pt-4 text-sm font-bold">Documento que se liquida</p>
                        {errorDetalle ? (
                            <p className="text-sm text-red-600">{errorDetalle}</p>
                        ) : documentos === null ? (
                            <div className="flex justify-center p-6"><Loader2 className="h-7 w-7 animate-spin text-sky-600" /></div>
                        ) : documentos.length === 0 ? (
                            <p className="text-sm">Este recibo no tiene documentos.</p>
                        ) : documentos.map((d, i) => (
                            <button key={d.id_detalle ?? i} type="button" data-guia={`recibo-documento-${i}`}
                                    onClick={() => { onImportar(elegido, d); onOpenChange(false) }}
                                    className="mb-2 flex w-full items-center gap-3 rounded-xl border bg-background p-3 text-left shadow-sm transition-colors hover:bg-muted/60">
                                <FileText className="h-5 w-5 shrink-0 text-muted-foreground" />
                                <span className="min-w-0 flex-1">
                                    <span className="block text-sm font-bold">{documentoRecibo(d)}</span>
                                    {d.saldo_documento != null && d.saldo_documento !== '' && (
                                        <span className="block text-xs text-muted-foreground">Saldo del documento {monto(d.saldo_documento, elegido.moneda)}</span>
                                    )}
                                </span>
                                <span className="shrink-0 text-sm font-extrabold">{monto(d.importe, elegido.moneda)}</span>
                            </button>
                        ))}
                    </div>
                )}
            </DialogContent>
        </Dialog>
    )
}
