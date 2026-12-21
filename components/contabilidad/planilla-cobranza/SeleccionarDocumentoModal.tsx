'use client'

import { useState, useEffect } from 'react'
import {
    Dialog, DialogContent, DialogHeader,
    DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Card, CardContent } from '@/components/ui/card'
import {
    FileText, Search, CheckCircle,
    Loader2, AlertCircle, ArrowRight, Calendar,
} from 'lucide-react'
import apiClient from '@/app/api/client'
import { format, parseISO } from 'date-fns'
import { motivoError } from '@/lib/registroPlanilla'

export interface DocumentoCliente {
    IdKardexClientes:  number
    CodVend:           string
    nomVend:           string
    Cod_Clie:          string
    Nombre:            string
    NombreComercial:   string
    Fecha_Emision:     string
    Fecha_Vcto:        string
    Fecha_Amortizacion: string | null
    Tipo_Doc:          string
    Abre_Doc:          string
    SerieDoc:          string
    NumeroDoc:         string
    documento_completo: string
    Tipo_Moneda:       string
    Simb_Moneda:       string
    Provision:         number
    Amortizacion:      number
    saldo_pendiente:   number
    /** Solo con `agrupado`: lo ya cobrado en planillas vigentes y lo que aún se puede cobrar. */
    reservado?:        number
    disponible?:       number | null
    reservas?:         { id_planilla?: number | null; numero_planilla: string; estado: string; importe: number }[]
}

/** Lo que aún se puede cobrar del documento (saldo menos lo cobrado en planillas vigentes), como la app. */
export const porCobrarDoc = (d: DocumentoCliente) => d.disponible != null ? Number(d.disponible) : Number(d.saldo_pendiente)
export const yaCobradoDoc = (d: DocumentoCliente) => (d.reservas ?? []).reduce((s, r) => s + (Number(r.importe) || 0), 0)
/** Sin nada por cobrar: ya está cubierto por registros de alguna planilla. */
export const cubiertoDoc = (d: DocumentoCliente) => porCobrarDoc(d) <= 0.005

const TIPO_NOTA_CREDITO = '07'

function esNotaCredito(doc: DocumentoCliente) {
    return String(doc.Tipo_Doc ?? '').trim().padStart(2, '0') === TIPO_NOTA_CREDITO
}

export function consolidarPendientes(docs: DocumentoCliente[]): DocumentoCliente[] {
    const porDocumento = new Map<string, { base: DocumentoCliente; saldo: number }>()

    for (const d of docs) {
        if (esNotaCredito(d)) continue

        const clave = d.documento_completo || `${d.Tipo_Doc}-${d.SerieDoc}-${d.NumeroDoc}`
        const saldo = Number(d.saldo_pendiente) || 0
        const acumulado = porDocumento.get(clave)

        if (!acumulado) {
            porDocumento.set(clave, { base: d, saldo })
            continue
        }

        acumulado.saldo += saldo
        if (saldo > 0) acumulado.base = d
    }

    return [...porDocumento.values()]
        .filter(x => x.saldo > 0.005)
        .map(x => ({ ...x.base, saldo_pendiente: Number(x.saldo.toFixed(2)) }))
}

interface Props {
    open:            boolean
    onOpenChange:    (v: boolean) => void
    codCliente:      string
    codVendedor?:    string
    soloVigentes?:   boolean
    // Un documento por línea con su saldo real (provisión menos amortizaciones y NC).
    consolidar?:     boolean
    /**
     * Como la app (planilla de cobranza): una fila por documento con lo ya cobrado en planillas vigentes; los ya
     * cubiertos van al final y no se pueden elegir.
     */
    agrupado?:       boolean
    /** N° de la planilla en curso: sus cobros se muestran como "esta planilla". */
    planillaEnCurso?: string
    onSelect:        (doc: DocumentoCliente) => void
}

function fmtFecha(f: string | null) {
    if (!f) return '—'
    try { return format(parseISO(f), 'dd/MM/yyyy') } catch { return f }
}

function fmtMoney(v: number, simb = 'S/') {
    return `${simb} ${Number(v).toFixed(2)}`
}

export function SeleccionarDocumentoModal({
                                              open, onOpenChange,
                                              codCliente, codVendedor,
                                              soloVigentes = false,
                                              consolidar = false,
                                              agrupado = false,
                                              planillaEnCurso,
                                              onSelect,
                                          }: Props) {
    const [docs,      setDocs]      = useState<DocumentoCliente[]>([])
    const [loading,   setLoading]   = useState(false)
    const [error,     setError]     = useState('')
    const [search,    setSearch]    = useState('')
    const [selected,  setSelected]  = useState<DocumentoCliente | null>(null)

    useEffect(() => {
        if (!open || !codCliente) return
        setSelected(null)
        setSearch('')
        setError('')
        fetchDocs()
    }, [open, codCliente])

    const fetchDocs = async () => {
        setLoading(true)
        setError('')
        try {
            const params = new URLSearchParams({ cod_clie: codCliente })
            if (codVendedor) params.append('cod_vend', codVendedor)
            if (soloVigentes) params.append('solo_vigentes', '1')
            if (agrupado) params.append('agrupado', '1')

            const res = await apiClient.get(`/planilla-cobranza/documentos-cliente?${params}`)

            const filas: DocumentoCliente[] = res.data?.data?.data ?? []
            setDocs(consolidar ? consolidarPendientes(filas) : filas)
        } catch (e) {
            // En la planilla, como la app: el motivo que dio el servidor.
            setError(agrupado ? motivoError(e, 'No se pudieron cargar los documentos del cliente.') : 'No se pudieron cargar los documentos del cliente.')
            setDocs([])
        } finally {
            setLoading(false)
        }
    }

    const filtrados = docs.filter(d => {
        const q = search.trim().toLowerCase()
        // En la planilla se busca como en la app: por "serie-número" y por la abreviatura del tipo.
        if (agrupado) return !q || `${d.SerieDoc ?? ''}-${d.NumeroDoc ?? ''}`.toLowerCase().includes(q) || (d.Abre_Doc ?? '').toLowerCase().includes(q)
        return (
            (d.documento_completo ?? '').toLowerCase().includes(q) ||
            `${d.SerieDoc ?? ''}-${d.NumeroDoc ?? ''}`.toLowerCase().includes(q) ||
            d.Abre_Doc?.toLowerCase().includes(q)         ||
            d.NumeroDoc?.toString().includes(q)                       ||
            d.SerieDoc?.includes(q)
        )
    })
    // Los ya cubiertos (cobrados en alguna planilla) van al final y no se pueden elegir.
    const filtered = agrupado
        ? [...filtrados].sort((a, b) => (cubiertoDoc(a) ? 1 : 0) - (cubiertoDoc(b) ? 1 : 0))
        : filtrados

    const handleConfirmar = () => {
        if (!selected) return
        onSelect(selected)
        onOpenChange(false)
    }

    const saldoColor = (s: number) =>
        s <= 0 ? 'text-green-600' : s < 100 ? 'text-amber-600' : 'text-red-600'

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-3xl h-[85vh] flex flex-col p-0 gap-0">
                <DialogHeader className="px-6 pt-6 pb-4 border-b shrink-0">
                    <DialogTitle className="flex items-center gap-2 text-lg">
                        <FileText className="h-5 w-5 text-sky-600" />
                        {agrupado ? 'Seleccionar documento' : 'Seleccionar Documento'}
                    </DialogTitle>
                    <DialogDescription>
                        {agrupado
                            ? 'Documentos del cliente con saldo pendiente (saldo neto: factura menos pagos).'
                            : 'Documentos del kardex del cliente seleccionado.'}
                    </DialogDescription>
                </DialogHeader>

                <div className="px-6 py-3 border-b shrink-0">
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input
                            placeholder="Buscar por tipo, serie o número..."
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                            className="pl-9"
                            disabled={loading}
                        />
                    </div>
                </div>

                <ScrollArea className="flex-1 px-6 py-4 bg-muted/60">
                    {loading ? (
                        <div className="flex flex-col items-center justify-center h-48 gap-3 text-muted-foreground">
                            <Loader2 className="h-8 w-8 animate-spin" />
                            {!agrupado && <p className="text-sm">Cargando documentos...</p>}
                        </div>
                    ) : error ? (
                        <div className="flex flex-col items-center justify-center h-48 gap-3 text-red-400">
                            <AlertCircle className="h-8 w-8" />
                            <p className="text-sm">{error}</p>
                            {!agrupado && <Button size="sm" variant="outline" onClick={fetchDocs}>Reintentar</Button>}
                        </div>
                    ) : !codCliente ? (
                        <div className="flex flex-col items-center justify-center h-48 gap-2 text-muted-foreground">
                            <FileText className="h-8 w-8 opacity-40" />
                            <p className="text-sm">Selecciona primero un cliente.</p>
                        </div>
                    ) : filtered.length === 0 ? (
                        <div className="flex flex-col items-center justify-center h-48 gap-2 text-muted-foreground">
                            <FileText className="h-8 w-8 opacity-40" />
                            <p className="text-sm">
                                {search ? 'Sin resultados para esa búsqueda.' : 'El cliente no tiene documentos en kardex.'}
                            </p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {filtered.map(doc => {
                                const isSelected = selected?.IdKardexClientes === doc.IdKardexClientes
                                const reservas = agrupado ? (doc.reservas ?? []) : []
                                const cubierto = agrupado && cubiertoDoc(doc)
                                const propia = reservas.some(r => r.numero_planilla === planillaEnCurso && r.estado === 'borrador')
                                const cobradoEn = reservas
                                    .map(r => r.numero_planilla === planillaEnCurso ? 'esta planilla' : `planilla ${r.numero_planilla} (${r.estado})`)
                                    .join(', ')
                                const simb = doc.Simb_Moneda || 'S/'
                                return (
                                    <Card
                                        key={doc.IdKardexClientes}
                                        data-guia={`documento-${doc.SerieDoc}-${doc.NumeroDoc}`}
                                        aria-disabled={cubierto}
                                        onClick={() => { if (cubierto) return; if (agrupado) { onSelect(doc); onOpenChange(false) } else setSelected(doc) }}
                                        className={`transition-all
                                            ${cubierto
                                            ? 'cursor-not-allowed border-border bg-muted/50 opacity-70'
                                            : `cursor-pointer hover:border-sky-400 hover:shadow-sm ${isSelected
                                                ? 'border-sky-600 ring-1 ring-sky-600 bg-sky-50'
                                                : 'border-border bg-background'}`
                                        }`}
                                    >
                                        <CardContent className="p-4 space-y-2">
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                    <Badge variant="outline" className="font-mono text-xs bg-background">
                                                        {doc.Abre_Doc || doc.Tipo_Doc}
                                                    </Badge>
                                                    <span className={`font-mono font-semibold text-sm ${isSelected ? 'text-slate-800' : 'text-foreground'}`}>
                                                        {doc.SerieDoc}-{doc.NumeroDoc}
                                                    </span>
                                                </div>
                                                {isSelected && (
                                                    <CheckCircle className="h-5 w-5 text-sky-600 shrink-0" />
                                                )}
                                            </div>

                                            <div className={`flex flex-wrap gap-3 text-xs ${isSelected ? 'text-slate-500' : 'text-muted-foreground'}`}>
                                                <span className="flex items-center gap-1">
                                                    <Calendar className="h-3 w-3" />
                                                    {agrupado ? 'Emisión' : 'Emisión:'} {fmtFecha(doc.Fecha_Emision)}
                                                </span>
                                                <span className="flex items-center gap-1">
                                                    <Calendar className="h-3 w-3" />
                                                    {agrupado ? '· Vcto' : 'Vcto:'} {fmtFecha(doc.Fecha_Vcto)}
                                                </span>
                                            </div>

                                            {agrupado && reservas.length > 0 && (
                                                <p className={`text-xs font-semibold ${cubierto ? 'text-muted-foreground' : 'text-amber-700 dark:text-amber-400'}`}>
                                                    {cubierto
                                                        ? `Ya cobrado ${fmtMoney(yaCobradoDoc(doc))} en ${cobradoEn}.${propia ? ' Para volver a cobrarlo elimina ese registro.' : ''}`
                                                        : `Ya cobrado ${fmtMoney(yaCobradoDoc(doc))} en ${cobradoEn} · por cobrar ${fmtMoney(porCobrarDoc(doc))}`}
                                                </p>
                                            )}

                                            {/* Cubierto: se ve lo cobrado (no "0.00"). Cobrado en parte: lo que falta cobrar y lo ya cobrado. */}
                                            {agrupado && (
                                                <p className="text-xs">
                                                    {cubierto && reservas.length > 0 ? (
                                                        <>
                                                            <span className="font-mono font-bold text-muted-foreground">{simb} {yaCobradoDoc(doc).toFixed(2)}</span>
                                                            <span className="ml-1 text-[11px] text-muted-foreground">cobrado</span>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <span className={`font-mono font-bold ${cubierto ? 'text-muted-foreground' : ''}`}>{simb} {porCobrarDoc(doc).toFixed(2)}</span>
                                                            {reservas.length > 0 && (
                                                                <span className="ml-1 text-[11px] text-muted-foreground">por cobrar · cobrado {yaCobradoDoc(doc).toFixed(2)}</span>
                                                            )}
                                                        </>
                                                    )}
                                                </p>
                                            )}

                                            {consolidar && !agrupado && (
                                                <p className="text-xs">
                                                    <span className="text-muted-foreground">Saldo: </span>
                                                    <span className={`font-mono font-bold ${saldoColor(doc.saldo_pendiente)}`}>
                                                        {fmtMoney(doc.saldo_pendiente, doc.Simb_Moneda || 'S/')}
                                                    </span>
                                                </p>
                                            )}

                                            {/*<div className="grid grid-cols-3 gap-1 pt-1 border-t border-dashed border-slate-100">*/}
                                            {/*    <div>*/}
                                            {/*        <p className="text-[9px] uppercase text-slate-400 font-semibold tracking-wider">Provisión</p>*/}
                                            {/*        <p className="font-mono text-xs font-medium text-slate-700">*/}
                                            {/*            {fmtMoney(doc.Provision, doc.Simb_Moneda || 'S/')}*/}
                                            {/*        </p>*/}
                                            {/*    </div>*/}
                                            {/*    <div>*/}
                                            {/*        <p className="text-[9px] uppercase text-slate-400 font-semibold tracking-wider">Amortizado</p>*/}
                                            {/*        <p className="font-mono text-xs font-medium text-emerald-600">*/}
                                            {/*            {fmtMoney(doc.Amortizacion, doc.Simb_Moneda || 'S/')}*/}
                                            {/*        </p>*/}
                                            {/*    </div>*/}
                                            {/*    <div>*/}
                                            {/*        <p className="text-[9px] uppercase text-slate-400 font-semibold tracking-wider">Saldo</p>*/}
                                            {/*        <p className={`font-mono text-xs font-bold ${saldoColor(doc.saldo_pendiente)}`}>*/}
                                            {/*            {fmtMoney(doc.saldo_pendiente, doc.Simb_Moneda || 'S/')}*/}
                                            {/*        </p>*/}
                                            {/*    </div>*/}
                                            {/*</div>*/}
                                        </CardContent>
                                    </Card>
                                )
                            })}
                        </div>
                    )}
                </ScrollArea>

                {!agrupado && (
                <div className="px-6 py-4 border-t shrink-0 flex items-center justify-between gap-4 bg-background">
                    <p className="text-xs text-muted-foreground">
                        {filtered.length} documento{filtered.length !== 1 ? 's' : ''}
                        {soloVigentes && ' con saldo pendiente'}
                    </p>
                    <div className="flex gap-2">
                        <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                            Cancelar
                        </Button>
                        <Button
                            size="sm"
                            onClick={handleConfirmar}
                            disabled={!selected}
                            className="bg-sky-600 hover:bg-sky-700 gap-1.5"
                        >
                            Usar documento
                            <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                    </div>
                </div>
                )}
            </DialogContent>
        </Dialog>
    )
}