'use client'

import React, { useMemo, useRef, useState } from 'react'
import {
    AlertTriangle, CheckCircle2, Eye, Loader2, Pencil, RefreshCw, Save,
    Trash2, UploadCloud, X, Download, ShieldCheck,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { toast } from '@/app/hooks/useToast'
import { textoError } from '@/components/contabilidad/datos-generales/comunes'
import {
    FilaPreview, Preview, Resultado, SireComprasService, leerArchivoSireCompras,
} from '@/app/services/contabilidad/SireComprasService'

const soles = (v: unknown) => `S/ ${Number(v ?? 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const dmy = (v: unknown) => { if (!v) return ''; const s = String(v).slice(0, 10); return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` }
const TIPO: Record<string, string> = { '01': 'FAC', '03': 'BOL', '07': 'NC', '08': 'ND', '14': 'REC', '50': 'DUA' }
const nivelDe = (f: FilaPreview): 'rechazo' | 'aviso' | 'ok' => (f.motivo_rechazo ? 'rechazo' : f.aviso ? 'aviso' : 'ok')

type Fila = FilaPreview
type EditState = { fila: Fila; campos: Record<string, string> } | null

export default function ImportarComprasSirePage() {
    const [preview, setPreview] = useState<Preview | null>(null)
    const [arrastrando, setArrastrando] = useState(false)
    const [cargando, setCargando] = useState<string | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [filtro, setFiltro] = useState<'todos' | 'rechazo' | 'aviso'>('todos')
    const [busca, setBusca] = useState('')
    const [edit, setEdit] = useState<EditState>(null)
    const [resultado, setResultado] = useState<Resultado | null>(null)
    const input = useRef<HTMLInputElement>(null)

    const c = preview?.contadores
    const filas = preview?.filas ?? []
    const bloqueaImportar = !preview || filas.length === 0 || (c?.rechazos ?? 0) > 0

    const vistas = useMemo(() => {
        let fs = filas
        if (filtro !== 'todos') fs = fs.filter(f => nivelDe(f) === filtro)
        const q = busca.trim().toLowerCase()
        if (q) fs = fs.filter(f => `${f.razon_prov ?? ''} ${f.ruc_prov ?? ''} ${f.serie ?? ''} ${f.nro ?? ''}`.toLowerCase().includes(q))
        return fs
    }, [filas, filtro, busca])

    const tomarArchivo = async (f: File | undefined) => {
        if (!f) return
        setError(null)
        if (!/\.(txt|xlsx|xls)$/i.test(f.name)) { setError('Sube el .txt de SUNAT o el .xlsx editado.'); return }
        setCargando('Leyendo el archivo…')
        try {
            const { origen, filas } = await leerArchivoSireCompras(f)
            setCargando(`Cargando ${filas.length} comprobantes…`)
            const p = await SireComprasService.cargar(filas, origen)
            setPreview(p); setFiltro((p.contadores.rechazos ?? 0) > 0 ? 'rechazo' : 'todos')
        } catch (e) { setError(await textoError(e, 'No se pudo leer o cargar el archivo.')) }
        finally { setCargando(null) }
    }

    const refrescar = (p: Preview) => setPreview(prev => ({ ...p, origen: prev?.origen }))

    const guardarEdicion = async () => {
        if (!preview || !edit) return
        setCargando('Guardando cambios…')
        try {
            const p = await SireComprasService.editarFila(preview.sesion, edit.fila.stg_id, edit.campos)
            refrescar(p); setEdit(null)
            toast({ title: 'Fila actualizada', description: 'Se recalculó la validación.', variant: 'success' })
        } catch (e) { toast({ title: 'No se pudo guardar', description: await textoError(e, 'Revisa los datos.'), variant: 'error' }) }
        finally { setCargando(null) }
    }

    const eliminar = async (fila: Fila) => {
        if (!preview) return
        setCargando('Quitando fila…')
        try { refrescar(await SireComprasService.eliminarFila(preview.sesion, fila.stg_id)) }
        catch (e) { toast({ title: 'No se pudo quitar', description: await textoError(e, ''), variant: 'error' }) }
        finally { setCargando(null) }
    }

    const limpiar = async () => {
        if (!preview) return
        try { await SireComprasService.limpiar(preview.sesion) } catch { /* no bloquea */ }
        setPreview(null); setResultado(null); setFiltro('todos'); setBusca('')
    }

    const anioEjercicio = () => { const a = Number(filas[0]?.anio); return Number.isInteger(a) && a > 2000 ? a : new Date().getFullYear() }

    const correr = async (grabar: boolean) => {
        if (!preview) return
        if (grabar && !window.confirm('¿Importar al Registro de Compras? Se grabarán los comprobantes válidos.')) return
        setCargando(grabar ? 'Importando…' : 'Simulando (no graba)…')
        try {
            const r = grabar ? await SireComprasService.grabar(preview.sesion, anioEjercicio())
                : await SireComprasService.simular(preview.sesion, anioEjercicio())
            setResultado(r)
            if (grabar) { toast({ title: 'Importación realizada', description: 'Los comprobantes se grabaron.', variant: 'success' }) }
        } catch (e) { toast({ title: grabar ? 'No se pudo importar' : 'No se pudo simular', description: await textoError(e, 'Inténtalo de nuevo.'), variant: 'error' }) }
        finally { setCargando(null) }
    }

    return (
        <div className="mx-auto w-full max-w-7xl space-y-4 p-4 sm:p-6">
            {/* Cabecera */}
            <div className="overflow-hidden rounded-2xl border bg-gradient-to-br from-indigo-600 via-blue-700 to-cyan-700 text-white shadow-sm">
                <div className="flex items-center gap-3 px-5 py-4">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-4 ring-white/10"><ShieldCheck className="h-5 w-5" /></span>
                    <div className="min-w-0">
                        <h1 className="text-lg font-bold">Importar Compras SIRE</h1>
                        <p className="text-xs text-blue-100">
                            {preview ? `${filas.length} comprobantes · revisa y corrige antes de importar`
                                : 'Sube la propuesta de SUNAT (.txt) o tu Excel corregido (.xlsx), revísala y corrígela antes de importar al Registro de Compras.'}
                        </p>
                    </div>
                </div>
            </div>

            {/* Subir */}
            {!preview && (
                <div className="space-y-3">
                    <div role="button" tabIndex={0} onClick={() => input.current?.click()}
                        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') input.current?.click() }}
                        onDragOver={e => { e.preventDefault(); setArrastrando(true) }} onDragLeave={() => setArrastrando(false)}
                        onDrop={e => { e.preventDefault(); setArrastrando(false); tomarArchivo(e.dataTransfer.files?.[0]) }}
                        className={cn('group flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-6 py-14 text-center transition-all',
                            arrastrando ? 'scale-[1.01] border-blue-500 bg-blue-50 dark:bg-blue-950/40' : 'border-muted-foreground/30 bg-muted/20 hover:border-blue-400 hover:bg-blue-50/50 dark:hover:bg-blue-950/20')}>
                        <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-lg shadow-blue-600/30 group-hover:-translate-y-1 transition-transform">
                            {cargando ? <Loader2 className="h-8 w-8 animate-spin" /> : <UploadCloud className="h-8 w-8" />}
                        </span>
                        <div>
                            <p className="text-base font-semibold">{cargando ?? (arrastrando ? 'Suelta el archivo aquí' : 'Arrastra aquí la propuesta SIRE de compras')}</p>
                            <p className="mt-0.5 text-sm text-muted-foreground">o haz clic para elegirla · acepta <b>.txt</b> (original SUNAT) y <b>.xlsx</b> (editado)</p>
                        </div>
                        <div className="flex flex-wrap justify-center gap-2 text-[11px] text-muted-foreground">
                            {['Detecta el formato solo', 'Vista previa validada', 'Edita antes de importar'].map(t =>
                                <span key={t} className="rounded-full bg-background px-2 py-0.5 ring-1 ring-border">{t}</span>)}
                        </div>
                        <input ref={input} type="file" accept=".txt,.xlsx,.xls" className="hidden" onChange={e => { tomarArchivo(e.target.files?.[0]); e.target.value = '' }} />
                    </div>
                    {error && (
                        <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> <span className="flex-1">{error}</span>
                            <button onClick={() => setError(null)}><X className="h-4 w-4" /></button>
                        </div>
                    )}
                </div>
            )}

            {/* Revisar */}
            {preview && (
                <>
                    {/* Contadores */}
                    <div className="flex flex-wrap items-center gap-2">
                        <Chip tono="slate" label="Comprobantes" valor={c?.total ?? 0} />
                        <Chip tono="emerald" label="OK" valor={c?.ok ?? 0} />
                        <Chip tono="amber" label="Con aviso" valor={c?.avisos ?? 0} />
                        <Chip tono="rose" label="Con rechazo" valor={c?.rechazos ?? 0} />
                        {preview.origen && <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-[11px] text-muted-foreground"><Download className="h-3 w-3" /> {preview.origen.toUpperCase()}</span>}
                    </div>

                    {/* Filtros + búsqueda */}
                    <div className="flex flex-wrap items-center gap-2">
                        <div className="flex gap-1 rounded-xl border bg-muted/40 p-1">
                            {([['todos', 'Todas'], ['rechazo', 'Solo rechazos'], ['aviso', 'Solo avisos']] as const).map(([k, t]) => (
                                <button key={k} onClick={() => setFiltro(k)}
                                    className={cn('rounded-lg px-3 py-1.5 text-sm transition-colors', filtro === k ? 'bg-blue-600 text-white shadow-sm' : 'text-muted-foreground hover:text-foreground')}>{t}</button>
                            ))}
                        </div>
                        <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar proveedor / número…"
                            className="ml-auto min-w-[220px] rounded-xl border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500/40" />
                    </div>

                    {/* Tabla */}
                    <div className="overflow-x-auto rounded-2xl border bg-card shadow-sm">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="border-b bg-muted/40 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                                    <th className="px-3 py-2.5 w-10"></th>
                                    <th className="px-3 py-2.5">Comprobante</th>
                                    <th className="px-3 py-2.5">Fecha</th>
                                    <th className="px-3 py-2.5">Proveedor</th>
                                    <th className="px-3 py-2.5">Mon.</th>
                                    <th className="px-3 py-2.5 text-right">Total</th>
                                    <th className="px-3 py-2.5 w-24"></th>
                                </tr>
                            </thead>
                            <tbody>
                                {vistas.length === 0 ? (
                                    <tr><td colSpan={7} className="px-3 py-10 text-center text-muted-foreground">Nada que mostrar en este filtro.</td></tr>
                                ) : vistas.map(f => {
                                    const n = nivelDe(f)
                                    return (
                                        <tr key={f.stg_id} className="border-b last:border-0 hover:bg-muted/30">
                                            <td className="px-3 py-2">
                                                <span className={cn('inline-block h-2.5 w-2.5 rounded-full', n === 'rechazo' ? 'bg-rose-500' : n === 'aviso' ? 'bg-amber-500' : 'bg-emerald-500')}
                                                    title={f.motivo_rechazo ?? f.aviso ?? 'OK'} />
                                            </td>
                                            <td className="px-3 py-2">
                                                <div className="flex items-center gap-2">
                                                    <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-bold">{TIPO[String(f.tipo_doc ?? '')] ?? f.tipo_doc}</span>
                                                    <span className="font-mono font-semibold">{f.serie}-{f.nro}</span>
                                                </div>
                                                {(f.motivo_rechazo || f.aviso) && (
                                                    <p className={cn('mt-0.5 text-[11px]', f.motivo_rechazo ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400')}>
                                                        {f.motivo_rechazo ?? f.aviso}
                                                    </p>
                                                )}
                                            </td>
                                            <td className="px-3 py-2 whitespace-nowrap">{dmy(f.fecha)}</td>
                                            <td className="px-3 py-2"><div className="max-w-[260px] truncate" title={f.razon_prov ?? ''}>{f.razon_prov}</div><span className="text-[11px] text-muted-foreground">{f.ruc_prov}</span></td>
                                            <td className="px-3 py-2">{f.moneda}</td>
                                            <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">{soles(f.total)}</td>
                                            <td className="px-3 py-2">
                                                <div className="flex justify-end gap-1">
                                                    <button onClick={() => setEdit({ fila: f, campos: camposIniciales(f) })} className="rounded-lg p-1.5 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40" title="Editar"><Pencil className="h-4 w-4" /></button>
                                                    <button onClick={() => eliminar(f)} className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40" title="Quitar"><Trash2 className="h-4 w-4" /></button>
                                                </div>
                                            </td>
                                        </tr>
                                    )
                                })}
                            </tbody>
                        </table>
                    </div>

                    {bloqueaImportar && (c?.rechazos ?? 0) > 0 && (
                        <p className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-300"><AlertTriangle className="h-3.5 w-3.5" /> Resuelve o quita los {c?.rechazos} comprobante(s) con rechazo para poder importar.</p>
                    )}

                    {/* Acciones */}
                    <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
                        <Button variant="outline" onClick={limpiar} disabled={!!cargando}><RefreshCw className="mr-2 h-4 w-4" /> Limpiar</Button>
                        <Button variant="outline" onClick={() => correr(false)} disabled={!!cargando || filas.length === 0}>
                            {cargando?.startsWith('Simul') ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Eye className="mr-2 h-4 w-4" />} Simular (no graba)
                        </Button>
                        <Button onClick={() => correr(true)} disabled={!!cargando || bloqueaImportar}>
                            {cargando === 'Importando…' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />} Importar
                        </Button>
                    </div>
                </>
            )}

            {/* Modal de edición */}
            <Dialog open={!!edit} onOpenChange={o => { if (!o) setEdit(null) }}>
                <DialogContent className="max-w-lg">
                    <DialogHeader>
                        <DialogTitle className="text-base">Editar comprobante</DialogTitle>
                        <DialogDescription className="text-xs">Corrige los datos; al guardar se recalcula la validación.</DialogDescription>
                    </DialogHeader>
                    {edit && (
                        <div className="grid grid-cols-2 gap-3">
                            {CAMPOS_EDIT.map(({ k, label, tipo }) => (
                                <label key={k} className={cn('text-xs', k === 'razon_social_prov' && 'col-span-2')}>
                                    <span className="mb-1 block font-medium text-muted-foreground">{label}</span>
                                    <input type={tipo === 'num' ? 'number' : tipo === 'date' ? 'date' : 'text'} step="0.01"
                                        value={edit.campos[k] ?? ''} onChange={e => setEdit(s => s && ({ ...s, campos: { ...s.campos, [k]: e.target.value } }))}
                                        className="w-full rounded-lg border bg-background px-2.5 py-1.5 text-sm outline-none focus:ring-2 focus:ring-blue-500/40" />
                                </label>
                            ))}
                        </div>
                    )}
                    <div className="mt-2 flex justify-end gap-2">
                        <Button variant="outline" onClick={() => setEdit(null)}>Cancelar</Button>
                        <Button onClick={guardarEdicion} disabled={!!cargando}><Save className="mr-2 h-4 w-4" /> Guardar</Button>
                    </div>
                </DialogContent>
            </Dialog>

            {/* Modal de resultado (simular / grabar) */}
            <Dialog open={!!resultado} onOpenChange={o => { if (!o) setResultado(null) }}>
                <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle className="text-base flex items-center gap-2">
                            {resultado?.grabado ? <CheckCircle2 className="h-5 w-5 text-emerald-600" /> : <Eye className="h-5 w-5 text-blue-600" />}
                            {resultado?.grabado ? 'Importación realizada' : 'Simulación (no se grabó nada)'}
                        </DialogTitle>
                    </DialogHeader>
                    {resultado && (
                        <div className="space-y-4">
                            <div className="rounded-xl border bg-card">
                                <table className="w-full text-sm">
                                    <tbody>
                                        {resultado.resumen.map((r, i) => (
                                            <tr key={i} className="border-b last:border-0"><td className="px-3 py-1.5 text-muted-foreground">{r.concepto}</td><td className="px-3 py-1.5 text-right font-mono font-semibold">{r.valor}</td></tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            {resultado.rechazos?.length > 0 && (
                                <div>
                                    <p className="mb-1.5 text-sm font-semibold text-rose-600">Rechazos y avisos ({resultado.rechazos.length})</p>
                                    <ul className="space-y-1 text-xs">
                                        {resultado.rechazos.map((x, i) => (
                                            <li key={i} className="flex gap-2 rounded-lg bg-muted/40 px-2.5 py-1.5">
                                                <span className={cn('font-semibold', x.nivel === 'RECHAZADO' ? 'text-rose-600' : 'text-amber-600')}>{x.nivel}</span>
                                                <span className="font-mono">{x.car_sire}</span><span className="flex-1">{x.motivo}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            )}
                            {resultado.descuadres?.length > 0 && (
                                <div>
                                    <p className="mb-1.5 text-sm font-semibold text-amber-600">Asientos que no cuadran ({resultado.descuadres.length})</p>
                                    <ul className="space-y-1 text-xs">
                                        {resultado.descuadres.map((x, i) => (
                                            <li key={i} className="flex gap-2 rounded-lg bg-amber-50 px-2.5 py-1.5 dark:bg-amber-950/30">
                                                <span className="font-mono">{x.car_sire}</span><span>{x.grupo}</span>
                                                <span className="ml-auto font-mono">Cargo {soles(x.cargos)} · Abono {soles(x.abonos)}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            )}
                            {!resultado.grabado && (
                                <Button className="w-full" onClick={() => { setResultado(null); correr(true) }} disabled={bloqueaImportar}><CheckCircle2 className="mr-2 h-4 w-4" /> Importar ahora</Button>
                            )}
                        </div>
                    )}
                </DialogContent>
            </Dialog>
        </div>
    )
}

// ------------------------------------------------ auxiliares de UI
const TONOS = {
    slate: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
    emerald: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200',
    amber: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200',
    rose: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200',
} as const
function Chip({ tono, label, valor }: { tono: keyof typeof TONOS; label: string; valor: number }) {
    return <span className={cn('inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold', TONOS[tono])}><b className="tabular-nums">{valor}</b> {label}</span>
}

const CAMPOS_EDIT: { k: string; label: string; tipo: 'text' | 'num' | 'date' }[] = [
    { k: 'tipo_cp', label: 'Tipo doc.', tipo: 'text' },
    { k: 'serie_cdp', label: 'Serie', tipo: 'text' },
    { k: 'nro_cp', label: 'Número', tipo: 'text' },
    { k: 'fecha_emision', label: 'Fecha emisión', tipo: 'date' },
    { k: 'nro_doc_ident', label: 'RUC proveedor', tipo: 'text' },
    { k: 'moneda', label: 'Moneda', tipo: 'text' },
    { k: 'tipo_cambio', label: 'Tipo de cambio', tipo: 'num' },
    { k: 'total_cp', label: 'Total', tipo: 'num' },
    { k: 'razon_social_prov', label: 'Razón social proveedor', tipo: 'text' },
]
function camposIniciales(f: FilaPreview): Record<string, string> {
    return {
        tipo_cp: String(f.tipo_doc ?? ''), serie_cdp: String(f.serie ?? ''), nro_cp: String(f.nro ?? ''),
        fecha_emision: f.fecha ? String(f.fecha).slice(0, 10) : '', nro_doc_ident: String(f.ruc_prov ?? ''),
        moneda: String(f.moneda ?? ''), tipo_cambio: String(f.tc_uso ?? ''), total_cp: String(f.total ?? ''),
        razon_social_prov: String(f.razon_prov ?? ''),
    }
}
