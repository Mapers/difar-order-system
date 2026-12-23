'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
    AlertTriangle, CheckCircle2, ChevronDown, Eye, Landmark, Loader2, Pencil, RefreshCw,
    Save, Search, Trash2, UploadCloud, X, ShieldCheck, FileText, Building2,
    History, Clock, User, Hash, Sheet, FileType2, Ban,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { toast } from '@/app/hooks/useToast'
import { textoError } from '@/components/contabilidad/datos-generales/comunes'
import {
    CuentaOpcion, FilaPreview, HistItem, Preview, ProveedorOpcion, Resultado, SireComprasService,
    archivoABase64, base64AArchivo, leerArchivoSireCompras,
} from '@/app/services/contabilidad/SireComprasService'
import { ProgresoImportarSire, EstadoProgresoSire, FilaProgresoSire } from './ProgresoImportarSire'

const soles = (v: unknown) => `S/ ${Number(v ?? 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const dmy = (v: unknown) => { if (!v) return ''; const s = String(v).slice(0, 10); return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` }
const fechaHora = (v: unknown) => { if (!v) return ''; const s = String(v); const t = s.slice(11, 16); return `${dmy(s)}${t ? ` ${t}` : ''}` }
const TIPO: Record<string, string> = { '01': 'FAC', '03': 'BOL', '07': 'NC', '08': 'ND', '14': 'REC', '50': 'DUA' }
const nivelDe = (f: FilaPreview): 'rechazo' | 'aviso' | 'ok' => (f.motivo_rechazo ? 'rechazo' : f.aviso ? 'aviso' : 'ok')
// Un aviso de "ya registrado" significa que el motor lo SALTA al grabar (NOT EXISTS): no se graba.
// Los demás avisos sí se graban. Solo este tipo lleva el badge "No se grabará".
const seOmite = (f: FilaPreview): boolean => f.ya_registrado === true || /ya registrad/i.test(f.aviso ?? '')

type EditState = { fila: FilaPreview; campos: Record<string, string> } | null

export default function ImportarComprasSirePage() {
    const [preview, setPreview] = useState<Preview | null>(null)
    const [arrastrando, setArrastrando] = useState(false)
    const [cargando, setCargando] = useState<string | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [filtro, setFiltro] = useState<'todos' | 'rechazo' | 'aviso'>('todos')
    const [busca, setBusca] = useState('')
    const [edit, setEdit] = useState<EditState>(null)
    const [resultado, setResultado] = useState<Resultado | null>(null)
    const [confirmar, setConfirmar] = useState<{ titulo: string; mensaje: string; ok: string; tono: 'rojo' | 'azul'; pedirMotivo?: boolean; accion: (motivo?: string) => void } | null>(null)
    const [cuentas, setCuentas] = useState<CuentaOpcion[]>([])
    const [cta, setCta] = useState<string>('6010101')
    // Histórico de cargas + modo "solo visualizar"
    const [archivoInfo, setArchivoInfo] = useState<{ nombre: string; origen: 'txt' | 'xlsx' | 'xls'; mime: string; b64: string } | null>(null)
    const [soloVista, setSoloVista] = useState(false)
    // Aviso "este archivo ya se subió": carga previa del histórico que coincide con el archivo actual (B)
    const [archivoPrevio, setArchivoPrevio] = useState<HistItem | null>(null)
    const [histOpen, setHistOpen] = useState(false)
    const [histItems, setHistItems] = useState<HistItem[]>([])
    const [histCargando, setHistCargando] = useState(false)
    const [motivoTxt, setMotivoTxt] = useState('')
    // Progreso de la importación (ventana animada con los pasos reales del motor)
    const [progreso, setProgreso] = useState<EstadoProgresoSire | null>(null)
    const input = useRef<HTMLInputElement>(null)

    const c = preview?.contadores
    const filas = preview?.filas ?? []
    const bloqueaImportar = !preview || filas.length === 0 || (c?.rechazos ?? 0) > 0
    const totalLote = useMemo(() => filas.reduce((s, f) => s + Number(f.total ?? 0), 0), [filas])
    const ctaDesc = useMemo(() => cuentas.find(x => x.Cod_Contab === cta)?.Descricpion ?? '', [cuentas, cta])

    // Catálogo de cuentas contables (una sola vez, al entrar a revisar)
    useEffect(() => {
        if (!preview || cuentas.length) return
        SireComprasService.catalogos()
            .then(cat => { setCuentas(cat.cuentas ?? []); if (cat.ctaDefecto) setCta(cat.ctaDefecto) })
            .catch(() => { /* el backend usa 6010101 por defecto */ })
    }, [preview, cuentas.length])

    const vistas = useMemo(() => {
        let fs = filas
        if (filtro !== 'todos') fs = fs.filter(f => nivelDe(f) === filtro)
        const q = busca.trim().toLowerCase()
        if (q) fs = fs.filter(f => `${f.razon_prov ?? ''} ${f.ruc_prov ?? ''} ${f.serie ?? ''} ${f.nro ?? ''}`.toLowerCase().includes(q))
        return fs
    }, [filas, filtro, busca])
    const totalVistas = useMemo(() => vistas.reduce((s, f) => s + Number(f.total ?? 0), 0), [vistas])

    // Comprobantes que entran a la importación (todo menos los rechazados), para la ventana de progreso.
    const filasProgreso = useMemo<FilaProgresoSire[]>(() => filas
        .filter(f => !f.motivo_rechazo)
        .map(f => ({
            id:        Number(f.stg_id),
            tipo:      String(f.tipo_doc ?? ''),
            doc:       `${f.serie}-${f.nro}`,
            proveedor: f.razon_prov ?? f.ruc_prov ?? '—',
            importe:   Number(f.total ?? 0),
            omite:     seOmite(f),
        })), [filas])
    const omitidosCount = useMemo(() => filas.filter(seOmite).length, [filas])

    const tomarArchivo = async (f: File | undefined) => {
        if (!f) return
        setError(null); setArchivoPrevio(null)
        if (!/\.(txt|xlsx|xls)$/i.test(f.name)) { setError('Sube el .txt de SUNAT o el .xlsx editado.'); return }
        setCargando('Leyendo el archivo…')
        try {
            const [{ origen, filas }, b64] = await Promise.all([leerArchivoSireCompras(f), archivoABase64(f).catch(() => '')])
            setCargando(`Cargando ${filas.length} comprobantes…`)
            const p = await SireComprasService.cargar(filas, origen)
            setSoloVista(false)
            setArchivoInfo(b64 ? { nombre: f.name.slice(0, 255), origen, mime: f.type || '', b64 } : null)
            setPreview(p); setFiltro((p.contadores.rechazos ?? 0) > 0 ? 'rechazo' : 'todos')
            // (B) ¿este mismo archivo (nombre + tamaño) ya se importó antes? -> aviso con fecha/usuario
            SireComprasService.listarHistorial()
                .then(hist => setArchivoPrevio(hist.find(h => h.nombre_archivo === f.name && Number(h.archivo_bytes) === f.size) ?? null))
                .catch(() => { /* el aviso del histórico es opcional */ })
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

    const eliminar = async (fila: FilaPreview) => {
        if (!preview) return
        setCargando('Quitando fila…')
        try { refrescar(await SireComprasService.eliminarFila(preview.sesion, fila.stg_id)) }
        catch (e) { toast({ title: 'No se pudo quitar', description: await textoError(e, ''), variant: 'error' }) }
        finally { setCargando(null) }
    }

    const limpiar = async () => {
        if (!preview) return
        try { await SireComprasService.limpiar(preview.sesion) } catch { /* no bloquea */ }
        setPreview(null); setResultado(null); setFiltro('todos'); setBusca(''); setCuentas([])
        setSoloVista(false); setArchivoInfo(null)
    }

    // ---- Histórico de cargas ----
    const abrirHistorial = async () => {
        setHistOpen(true); setHistCargando(true)
        try { setHistItems(await SireComprasService.listarHistorial(100)) }
        catch (e) { toast({ title: 'No se pudo cargar el histórico', description: await textoError(e, ''), variant: 'error' }) }
        finally { setHistCargando(false) }
    }

    // Vuelve a cargar una carga del histórico SOLO para visualizar (no permite doble importación).
    const verDesdeHistorial = async (it: HistItem) => {
        setHistCargando(true)
        try {
            const a = await SireComprasService.archivoHistorial(it.id)
            const file = base64AArchivo(a.archivo_b64, a.nombre_archivo, a.mime ?? undefined)
            const { origen, filas } = await leerArchivoSireCompras(file)
            const p = await SireComprasService.cargar(filas, origen)
            setArchivoInfo(null); setSoloVista(true)
            setPreview(p); setFiltro('todos'); setBusca(''); setResultado(null)
            if (it.cuenta_gasto) setCta(it.cuenta_gasto)
            setHistOpen(false)
            toast({ title: 'Carga abierta en modo lectura', description: `${it.nombre_archivo} · ${it.total_comprobantes} comprobantes`, variant: 'success' })
        } catch (e) { toast({ title: 'No se pudo abrir la carga', description: await textoError(e, ''), variant: 'error' }) }
        finally { setHistCargando(false) }
    }

    const anioEjercicio = () => { const a = Number(filas[0]?.anio); return Number.isInteger(a) && a > 2000 ? a : new Date().getFullYear() }

    const correr = async (grabar: boolean, motivo?: string) => {
        if (!preview || soloVista) return
        setCargando(grabar ? 'Importando…' : 'Simulando (no graba)…')
        if (grabar) setProgreso({ fase: 'grabando' })
        try {
            const r = grabar ? await SireComprasService.grabar(preview.sesion, anioEjercicio(), cta)
                : await SireComprasService.simular(preview.sesion, anioEjercicio(), cta)
            setResultado(r)
            if (grabar) {
                const grabados = Math.max(0, filasProgreso.length - omitidosCount)
                setProgreso({ fase: 'listo', grabados, omitidos: omitidosCount })
                // Registrar la carga en el histórico (binario + autoría + motivo). No bloquea la importación.
                if (archivoInfo) {
                    SireComprasService.guardarHistorial({
                        sesion: preview.sesion, nombre: archivoInfo.nombre, origen: archivoInfo.origen, mime: archivoInfo.mime,
                        total: filas.length, importe: totalLote, cuenta: cta, anio: anioEjercicio(), motivo, archivoB64: archivoInfo.b64,
                    }).catch(() => { /* el histórico no debe afectar la importación */ })
                }
            }
        } catch (e) {
            const msg = await textoError(e, 'Inténtalo de nuevo.')
            if (grabar) setProgreso({ fase: 'error', mensaje: msg })
            else toast({ title: 'No se pudo simular', description: msg, variant: 'error' })
        } finally { setCargando(null) }
    }

    return (
        <div className="mx-auto w-full max-w-7xl space-y-4 p-4 sm:p-6">
            {/* Cabecera */}
            <div className="relative overflow-hidden rounded-2xl border bg-gradient-to-br from-indigo-600 via-blue-700 to-cyan-700 text-white shadow-md">
                <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/10 blur-2xl" />
                <div className="flex flex-wrap items-center gap-3 px-5 py-4">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-4 ring-white/10"><ShieldCheck className="h-6 w-6" /></span>
                    <div className="min-w-0 flex-1">
                        <h1 className="text-lg font-bold">Importar Compras SIRE</h1>
                        <p className="text-xs text-blue-100">
                            {preview ? `${filas.length} comprobantes · ${soles(totalLote)} · revisa y corrige antes de importar`
                                : 'Sube la propuesta de SUNAT (.txt) o tu Excel corregido (.xlsx), revísala y corrígela antes de importar al Registro de Compras.'}
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        {preview && (
                            <>
                                <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1"><FileText className="h-3.5 w-3.5" /> {preview.origen?.toUpperCase() ?? 'SIRE'}</span>
                                <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1">Ejercicio {anioEjercicio()}</span>
                            </>
                        )}
                        <button onClick={abrirHistorial}
                            className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 font-medium shadow-sm ring-1 ring-white/10 transition-colors hover:bg-white/25">
                            <History className="h-3.5 w-3.5" /> Histórico
                        </button>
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
                        className={cn('group flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-6 py-16 text-center transition-all',
                            arrastrando ? 'scale-[1.01] border-blue-500 bg-blue-50 dark:bg-blue-950/40' : 'border-muted-foreground/30 bg-muted/20 hover:border-blue-400 hover:bg-blue-50/50 dark:hover:bg-blue-950/20')}>
                        <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-lg shadow-blue-600/30 transition-transform group-hover:-translate-y-1">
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
                    {/* Tarjetas de conteo */}
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <Tarjeta tono="slate" label="Comprobantes" valor={c?.total ?? 0} />
                        <Tarjeta tono="emerald" label="OK" valor={c?.ok ?? 0} />
                        <Tarjeta tono="amber" label="Con aviso" valor={c?.avisos ?? 0} />
                        <Tarjeta tono="rose" label="Con rechazo" valor={c?.rechazos ?? 0} />
                    </div>

                    {/* Aviso: este archivo ya se subió (comprobantes ya en el Registro de Compras y/o archivo idéntico en el histórico) */}
                    {((c?.ya_registrados ?? 0) > 0 || archivoPrevio) && (
                        <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                            <div className="flex-1 space-y-0.5">
                                {(c?.ya_registrados ?? 0) > 0 && (
                                    <p className="font-semibold">
                                        {(c?.ya_registrados ?? 0) >= (c?.total ?? 0)
                                            ? `Este archivo ya se subió: sus ${c?.ya_registrados} comprobantes ya están en el Registro de Compras.`
                                            : `${c?.ya_registrados} de ${c?.total} comprobantes ya están en el Registro de Compras y se omitirán al importar.`}
                                    </p>
                                )}
                                {archivoPrevio && (
                                    <p className={(c?.ya_registrados ?? 0) > 0 ? 'text-[13px] opacity-90' : 'font-semibold'}>
                                        Este archivo ya se subió{archivoPrevio.fecha_crea ? ` el ${fechaHora(archivoPrevio.fecha_crea)}` : ''}{archivoPrevio.usuario_crea ? ` por ${archivoPrevio.usuario_crea}` : ''}.
                                    </p>
                                )}
                            </div>
                        </div>
                    )}

                    {/* Barra: cuenta contable + filtros + búsqueda */}
                    <div className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-3 shadow-sm">
                        <SelectorCuenta cuentas={cuentas} valor={cta} onChange={setCta} />
                        <div className="h-8 w-px bg-border" />
                        <div className="flex gap-1 rounded-xl border bg-muted/40 p-1">
                            {([['todos', 'Todas'], ['rechazo', 'Solo rechazos'], ['aviso', 'Solo avisos']] as const).map(([k, t]) => (
                                <button key={k} onClick={() => setFiltro(k)}
                                    className={cn('rounded-lg px-3 py-1.5 text-sm transition-colors', filtro === k ? 'bg-blue-600 text-white shadow-sm' : 'text-muted-foreground hover:text-foreground')}>{t}</button>
                            ))}
                        </div>
                        <div className="relative ml-auto">
                            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                            <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar proveedor / número…"
                                className="min-w-[240px] rounded-xl border bg-background py-2 pl-8 pr-3 text-sm outline-none focus:ring-2 focus:ring-blue-500/40" />
                        </div>
                    </div>

                    {/* Comprobantes · widget acotado con scroll interno */}
                    <div className="group/widget relative overflow-hidden rounded-2xl border bg-card shadow-lg shadow-black/5 ring-1 ring-black/5 transition-shadow duration-300 hover:shadow-xl hover:shadow-blue-600/10 dark:ring-white/10">
                        {/* acento superior degradado */}
                        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-blue-500/60 to-transparent" />
                        {/* cabecera del widget */}
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-gradient-to-r from-muted/60 via-card to-muted/40 px-4 py-3 backdrop-blur">
                            <div className="flex items-center gap-2">
                                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-sm shadow-blue-600/30"><FileText className="h-4 w-4" /></span>
                                <h2 className="text-sm font-bold tracking-tight">Comprobantes</h2>
                            </div>
                            <p className="text-xs text-muted-foreground">
                                Mostrando <b className="text-foreground">{vistas.length}</b> de {filas.length} · total <b className="font-mono text-foreground">{soles(totalVistas)}</b>
                            </p>
                        </div>
                        {/* zona de scroll interno */}
                        <div className="max-h-[56vh] overflow-auto overscroll-contain [scrollbar-width:thin]">
                        <table className="w-full text-sm">
                            <thead className="sticky top-0 z-10">
                                <tr className="border-b bg-muted/80 text-left text-[11px] uppercase tracking-wide text-muted-foreground shadow-sm backdrop-blur-md">
                                    <th className="w-10 px-3 py-2.5"></th>
                                    <th className="px-3 py-2.5">Comprobante</th>
                                    <th className="px-3 py-2.5">Fecha</th>
                                    <th className="px-3 py-2.5">Proveedor</th>
                                    <th className="px-3 py-2.5">Cuenta</th>
                                    <th className="px-3 py-2.5">Mon.</th>
                                    <th className="px-3 py-2.5 text-right">Total</th>
                                    <th className="w-24 px-3 py-2.5"></th>
                                </tr>
                            </thead>
                            <tbody>
                                {vistas.length === 0 ? (
                                    <tr><td colSpan={8} className="px-3 py-12 text-center text-muted-foreground">Nada que mostrar en este filtro.</td></tr>
                                ) : vistas.map((f, i) => {
                                    const n = nivelDe(f)
                                    return (
                                        <tr key={f.stg_id} className={cn('border-b last:border-0 transition-colors hover:bg-blue-50/40 dark:hover:bg-blue-950/20', i % 2 && 'bg-muted/20')}>
                                            <td className="px-3 py-2">
                                                <span className={cn('inline-block h-2.5 w-2.5 rounded-full ring-2 ring-offset-1 ring-offset-card',
                                                    n === 'rechazo' ? 'bg-rose-500 ring-rose-200 dark:ring-rose-900' : n === 'aviso' ? 'bg-amber-500 ring-amber-200 dark:ring-amber-900' : 'bg-emerald-500 ring-emerald-200 dark:ring-emerald-900')}
                                                    title={f.motivo_rechazo ?? f.aviso ?? 'OK'} />
                                            </td>
                                            <td className="px-3 py-2">
                                                <div className="flex items-center gap-2">
                                                    <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-bold">{TIPO[String(f.tipo_doc ?? '')] ?? f.tipo_doc}</span>
                                                    <span className="font-mono font-semibold">{f.serie}-{f.nro}</span>
                                                    {seOmite(f) && (
                                                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-700 ring-1 ring-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:ring-amber-800"
                                                              title="Ya está registrado; al importar se omite (no se duplica, igual que el Access)">
                                                            <Ban className="h-3 w-3" /> No se grabará
                                                        </span>
                                                    )}
                                                </div>
                                                {(f.motivo_rechazo || f.aviso) && (
                                                    <p className={cn('mt-0.5 text-[11px]', f.motivo_rechazo ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400')}>
                                                        {f.motivo_rechazo ?? f.aviso}
                                                    </p>
                                                )}
                                            </td>
                                            <td className="whitespace-nowrap px-3 py-2">{dmy(f.fecha)}</td>
                                            <td className="px-3 py-2"><div className="max-w-[260px] truncate font-medium" title={f.razon_prov ?? ''}>{f.razon_prov}</div><span className="text-[11px] text-muted-foreground">{f.ruc_prov}</span></td>
                                            <td className="px-3 py-2">
                                                <span className="font-mono text-xs font-semibold text-blue-700 dark:text-blue-300">{cta}</span>
                                                {ctaDesc && <div className="max-w-[190px] truncate text-[11px] text-muted-foreground" title={ctaDesc}>{ctaDesc}</div>}
                                            </td>
                                            <td className="px-3 py-2">{f.moneda}</td>
                                            <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">{soles(f.total)}</td>
                                            <td className="px-3 py-2">
                                                {!soloVista && (
                                                    <div className="flex justify-end gap-1">
                                                        <button onClick={() => setEdit({ fila: f, campos: camposIniciales(f) })} className="rounded-lg p-1.5 text-blue-600 transition-colors hover:bg-blue-100 dark:hover:bg-blue-950/50" title="Editar"><Pencil className="h-4 w-4" /></button>
                                                        <button onClick={() => eliminar(f)} className="rounded-lg p-1.5 text-rose-600 transition-colors hover:bg-rose-100 dark:hover:bg-rose-950/50" title="Quitar"><Trash2 className="h-4 w-4" /></button>
                                                    </div>
                                                )}
                                            </td>
                                        </tr>
                                    )
                                })}
                            </tbody>
                            {vistas.length > 0 && (
                                <tfoot className="sticky bottom-0 z-10">
                                    <tr className="border-t bg-muted/80 font-semibold shadow-[0_-2px_8px_-4px_rgba(0,0,0,0.25)] backdrop-blur-md">
                                        <td colSpan={6} className="px-3 py-2 text-right text-xs uppercase tracking-wide text-muted-foreground">Total mostrado ({vistas.length})</td>
                                        <td className="px-3 py-2 text-right font-mono tabular-nums">{soles(totalVistas)}</td>
                                        <td />
                                    </tr>
                                </tfoot>
                            )}
                        </table>
                        </div>
                    </div>

                    {(c?.rechazos ?? 0) > 0 && (
                        <p className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-300"><AlertTriangle className="h-3.5 w-3.5" /> Resuelve o quita los {c?.rechazos} comprobante(s) con rechazo para poder importar.</p>
                    )}

                    {/* Acciones (barra flotante inferior) */}
                    <div
                        className="sticky bottom-0 z-20 -mx-4 border-t bg-background/85 px-4 py-3 shadow-[0_-4px_16px_-8px_rgba(0,0,0,0.25)] backdrop-blur supports-[backdrop-filter]:bg-background/70 sm:-mx-6 sm:px-6"
                        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom, 0px))' }}
                    >
                        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2">
                            {soloVista ? (
                                <>
                                    <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-100 px-3 py-1 text-xs font-medium text-sky-800 ring-1 ring-sky-200 dark:bg-sky-950/50 dark:text-sky-200 dark:ring-sky-900">
                                        <Eye className="h-3.5 w-3.5" /> Vista del histórico · solo lectura (no se puede volver a importar)
                                    </span>
                                    <Button className="ml-auto" variant="outline" onClick={limpiar} disabled={!!cargando}>
                                        <X className="mr-2 h-4 w-4" /> Salir de la vista
                                    </Button>
                                </>
                            ) : (
                                <>
                                    <span className="text-xs text-muted-foreground">
                                        Cuenta de gasto: <b className="font-mono text-foreground">{cta}</b>
                                        {ctaDesc && <span className="hidden sm:inline"> · {ctaDesc}</span>}
                                    </span>
                                    <div className="ml-auto flex flex-wrap gap-2">
                                        <Button variant="outline" disabled={!!cargando}
                                            onClick={() => setConfirmar({ titulo: 'Vaciar la vista previa', mensaje: 'Se quitarán todos los comprobantes cargados y volverás a la pantalla de subida. No se graba nada en el Registro de Compras.', ok: 'Sí, limpiar', tono: 'rojo', accion: limpiar })}>
                                            <RefreshCw className="mr-2 h-4 w-4" /> Limpiar
                                        </Button>
                                        <Button variant="outline" onClick={() => correr(false)} disabled={!!cargando || filas.length === 0}>
                                            {cargando?.startsWith('Simul') ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Eye className="mr-2 h-4 w-4" />} Simular (no graba)
                                        </Button>
                                        <Button disabled={!!cargando || bloqueaImportar}
                                            onClick={() => { setMotivoTxt(''); setConfirmar({ titulo: 'Importar al Registro de Compras', mensaje: `Se grabarán ${filas.length - (c?.rechazos ?? 0)} comprobante(s) válido(s) en el Registro de Compras (cuenta ${cta}). Esta acción sí graba.`, ok: 'Sí, importar', tono: 'azul', pedirMotivo: true, accion: (m) => correr(true, m) }) }}>
                                            {cargando === 'Importando…' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />} Importar
                                        </Button>
                                    </div>
                                </>
                            )}
                        </div>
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
                        <div className="space-y-3">
                            {/* Autocompletar de proveedor */}
                            <AutocompleteProveedor
                                ruc={edit.campos.nro_doc_ident ?? ''} razon={edit.campos.razon_social_prov ?? ''}
                                onElegir={(p) => setEdit(s => s && ({ ...s, campos: { ...s.campos, nro_doc_ident: p.RUC, razon_social_prov: p.Nombre } }))}
                            />
                            <div className="grid grid-cols-2 gap-3">
                                {CAMPOS_EDIT.map(({ k, label, tipo }) => (
                                    <label key={k} className="text-xs">
                                        <span className="mb-1 block font-medium text-muted-foreground">{label}</span>
                                        <input type={tipo === 'num' ? 'number' : tipo === 'date' ? 'date' : 'text'} step="0.01"
                                            value={edit.campos[k] ?? ''} onChange={e => setEdit(s => s && ({ ...s, campos: { ...s.campos, [k]: e.target.value } }))}
                                            className="w-full rounded-lg border bg-background px-2.5 py-1.5 text-sm outline-none focus:ring-2 focus:ring-blue-500/40" />
                                    </label>
                                ))}
                            </div>
                        </div>
                    )}
                    <div className="mt-2 flex justify-end gap-2">
                        <Button variant="outline" onClick={() => setEdit(null)}>Cancelar</Button>
                        <Button onClick={guardarEdicion} disabled={!!cargando}><Save className="mr-2 h-4 w-4" /> Guardar</Button>
                    </div>
                </DialogContent>
            </Dialog>

            {/* Modal de resultado */}
            {/* Ventana de progreso de la importación (pasos reales del motor + comprobantes) */}
            <ProgresoImportarSire
                abierto={!!progreso}
                filas={filasProgreso}
                estado={progreso ?? { fase: 'grabando' }}
                onCerrar={() => setProgreso(null)}
            />

            {/* El resumen detallado aparece recién al cerrar la ventana de progreso */}
            <Dialog open={!!resultado && !progreso} onOpenChange={o => { if (!o) setResultado(null) }}>
                <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2 text-base">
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
                            {!resultado.grabado && !soloVista && (
                                <Button className="w-full" disabled={bloqueaImportar}
                                    onClick={() => { setResultado(null); setMotivoTxt(''); setConfirmar({ titulo: 'Importar al Registro de Compras', mensaje: `Se grabarán ${filas.length - (c?.rechazos ?? 0)} comprobante(s) válido(s) en el Registro de Compras (cuenta ${cta}). Esta acción sí graba.`, ok: 'Sí, importar', tono: 'azul', pedirMotivo: true, accion: (m) => correr(true, m) }) }}>
                                    <CheckCircle2 className="mr-2 h-4 w-4" /> Importar ahora
                                </Button>
                            )}
                        </div>
                    )}
                </DialogContent>
            </Dialog>

            {/* Modal de confirmación (acciones que pueden pulsarse por error) */}
            <Dialog open={!!confirmar} onOpenChange={o => { if (!o) setConfirmar(null) }}>
                <DialogContent className="max-w-sm">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2 text-base">
                            <AlertTriangle className={cn('h-5 w-5', confirmar?.tono === 'rojo' ? 'text-rose-600' : 'text-blue-600')} />
                            {confirmar?.titulo}
                        </DialogTitle>
                        <DialogDescription className="text-sm">{confirmar?.mensaje}</DialogDescription>
                    </DialogHeader>
                    {confirmar?.pedirMotivo && (
                        <label className="mt-1 block text-xs">
                            <span className="mb-1 block font-medium text-muted-foreground">Motivo / glosa <span className="opacity-60">(opcional, queda en el histórico)</span></span>
                            <textarea value={motivoTxt} onChange={e => setMotivoTxt(e.target.value)} rows={2} maxLength={500}
                                placeholder="Ej.: Carga de compras de noviembre 2026"
                                className="w-full resize-none rounded-lg border bg-background px-2.5 py-1.5 text-sm outline-none focus:ring-2 focus:ring-blue-500/40" />
                        </label>
                    )}
                    <div className="mt-3 flex justify-end gap-2">
                        <Button variant="outline" onClick={() => setConfirmar(null)}>Cancelar</Button>
                        <Button
                            className={cn(confirmar?.tono === 'rojo' && 'bg-rose-600 text-white hover:bg-rose-700')}
                            onClick={() => { const a = confirmar?.accion; const m = confirmar?.pedirMotivo ? motivoTxt.trim() : undefined; setConfirmar(null); a?.(m || undefined) }}>
                            {confirmar?.ok}
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>

            {/* Histórico de cargas · widget lateral (drawer) */}
            {histOpen && (
                <div className="fixed inset-0 z-40">
                    <div className="absolute inset-0 bg-black/40 backdrop-blur-sm animate-in fade-in" onClick={() => setHistOpen(false)} />
                    <aside className="absolute right-0 top-0 flex h-full w-full max-w-md flex-col border-l bg-background shadow-2xl ring-1 ring-black/10 duration-300 animate-in slide-in-from-right dark:ring-white/10">
                        {/* cabecera del widget */}
                        <div className="flex items-center gap-2 border-b bg-gradient-to-r from-indigo-600 via-blue-700 to-cyan-700 px-4 py-3 text-white">
                            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 ring-1 ring-white/20"><History className="h-4 w-4" /></span>
                            <div className="min-w-0 flex-1">
                                <h2 className="text-sm font-bold">Histórico de cargas</h2>
                                <p className="text-[11px] text-blue-100">Cada importación guarda el archivo original · abre en modo lectura</p>
                            </div>
                            <button onClick={() => setHistOpen(false)} className="rounded-lg p-1.5 transition-colors hover:bg-white/15"><X className="h-4 w-4" /></button>
                        </div>
                        {/* contenido */}
                        <div className="flex-1 overflow-auto overscroll-contain p-3 [scrollbar-width:thin]">
                            {histCargando ? (
                                <div className="flex flex-col items-center justify-center gap-2 py-16 text-muted-foreground">
                                    <Loader2 className="h-6 w-6 animate-spin" /> <span className="text-sm">Cargando histórico…</span>
                                </div>
                            ) : histItems.length === 0 ? (
                                <div className="flex flex-col items-center justify-center gap-2 py-16 text-center text-muted-foreground">
                                    <History className="h-8 w-8 opacity-40" />
                                    <p className="text-sm">Todavía no hay cargas registradas.</p>
                                    <p className="text-xs">Al importar, la carga aparecerá aquí con su archivo.</p>
                                </div>
                            ) : (
                                <ul className="space-y-3">
                                    {histItems.map(it => <TarjetaHist key={it.id} it={it} onVer={() => verDesdeHistorial(it)} ocupado={histCargando} />)}
                                </ul>
                            )}
                        </div>
                    </aside>
                </div>
            )}
        </div>
    )
}

// ------------------------------------------------ Tarjeta del histórico
function TarjetaHist({ it, onVer, ocupado }: { it: HistItem; onVer: () => void; ocupado: boolean }) {
    const esExcel = it.origen === 'xlsx' || it.origen === 'xls'
    return (
        <li className="group relative overflow-hidden rounded-xl border bg-card p-3 shadow-sm ring-1 ring-black/5 transition-shadow hover:shadow-md dark:ring-white/10">
            <div className="flex items-start gap-2">
                <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white shadow-sm',
                    esExcel ? 'bg-gradient-to-br from-emerald-600 to-green-600 shadow-emerald-600/30' : 'bg-gradient-to-br from-blue-600 to-indigo-600 shadow-blue-600/30')}>
                    {esExcel ? <Sheet className="h-4 w-4" /> : <FileType2 className="h-4 w-4" />}
                </span>
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                        <span className={cn('rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide',
                            esExcel ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300')}>
                            {esExcel ? 'Excel' : 'TXT'}
                        </span>
                        {it.anio && <span className="text-[11px] text-muted-foreground">Ejercicio {it.anio}</span>}
                    </div>
                    <p className="mt-0.5 truncate text-sm font-semibold" title={it.nombre_archivo}>{it.nombre_archivo}</p>
                </div>
            </div>
            {/* 3 datos */}
            <div className="mt-2.5 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-muted/50 py-1.5">
                    <p className="flex items-center justify-center gap-1 text-sm font-bold tabular-nums"><Hash className="h-3 w-3 opacity-60" />{it.total_comprobantes}</p>
                    <p className="text-[10px] text-muted-foreground">Comprob.</p>
                </div>
                <div className="rounded-lg bg-muted/50 py-1.5">
                    <p className="text-sm font-bold tabular-nums">{soles(it.total_importe)}</p>
                    <p className="text-[10px] text-muted-foreground">Importe</p>
                </div>
                <div className="rounded-lg bg-muted/50 py-1.5">
                    <p className="font-mono text-sm font-bold">{it.cuenta_gasto ?? '—'}</p>
                    <p className="text-[10px] text-muted-foreground">Cuenta</p>
                </div>
            </div>
            {it.motivo && <p className="mt-2 rounded-lg bg-amber-50 px-2 py-1 text-[11px] text-amber-800 dark:bg-amber-950/30 dark:text-amber-200">“{it.motivo}”</p>}
            <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                <span className="inline-flex min-w-0 items-center gap-1 truncate"><User className="h-3 w-3 shrink-0" /><span className="truncate">{it.usuario_crea ?? '—'}</span></span>
                <span className="inline-flex shrink-0 items-center gap-1"><Clock className="h-3 w-3" />{fechaHora(it.fecha_crea)}</span>
            </div>
            <Button variant="outline" size="sm" className="mt-2.5 w-full" onClick={onVer} disabled={ocupado}>
                <Eye className="mr-2 h-4 w-4" /> Ver (solo lectura)
            </Button>
        </li>
    )
}

// ------------------------------------------------ Selector de cuenta contable (buscable)
function SelectorCuenta({ cuentas, valor, onChange }: { cuentas: CuentaOpcion[]; valor: string; onChange: (v: string) => void }) {
    const [open, setOpen] = useState(false)
    const [q, setQ] = useState('')
    const sel = cuentas.find(x => x.Cod_Contab === valor)
    const lista = useMemo(() => {
        const s = q.trim().toLowerCase()
        const base = s ? cuentas.filter(x => `${x.Cod_Contab} ${x.Descricpion}`.toLowerCase().includes(s)) : cuentas
        return base.slice(0, 80)
    }, [cuentas, q])
    return (
        <div className="relative">
            <button type="button" onClick={() => setOpen(o => !o)}
                className="flex items-center gap-2 rounded-xl border bg-background px-3 py-2 text-sm hover:border-blue-400">
                <Landmark className="h-4 w-4 text-blue-600" />
                <span className="text-muted-foreground">Cuenta de gasto:</span>
                <span className="font-mono font-semibold">{valor}</span>
                {sel && <span className="max-w-[180px] truncate text-xs text-muted-foreground">· {sel.Descricpion}</span>}
                <ChevronDown className="h-4 w-4 text-muted-foreground" />
            </button>
            {open && (
                <>
                    <div className="fixed inset-0 z-20" onClick={() => setOpen(false)} />
                    <div className="absolute left-0 top-full z-30 mt-1 w-[360px] rounded-xl border bg-popover p-2 shadow-lg">
                        <div className="relative mb-2">
                            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                            <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar cuenta por código o nombre…"
                                className="w-full rounded-lg border bg-background py-2 pl-8 pr-3 text-sm outline-none focus:ring-2 focus:ring-blue-500/40" />
                        </div>
                        <ul className="max-h-72 overflow-y-auto">
                            {lista.length === 0 ? <li className="px-2 py-3 text-center text-xs text-muted-foreground">Sin coincidencias.</li>
                                : lista.map(x => (
                                    <li key={x.Cod_Contab}>
                                        <button type="button" onClick={() => { onChange(x.Cod_Contab); setOpen(false); setQ('') }}
                                            className={cn('flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-blue-50 dark:hover:bg-blue-950/40', x.Cod_Contab === valor && 'bg-blue-50 dark:bg-blue-950/40')}>
                                            <span className="font-mono font-semibold text-blue-700 dark:text-blue-300">{x.Cod_Contab}</span>
                                            <span className="truncate text-muted-foreground">{x.Descricpion}</span>
                                        </button>
                                    </li>
                                ))}
                        </ul>
                    </div>
                </>
            )}
        </div>
    )
}

// ------------------------------------------------ Autocompletar de proveedor
function AutocompleteProveedor({ ruc, razon, onElegir }: { ruc: string; razon: string; onElegir: (p: ProveedorOpcion) => void }) {
    const [q, setQ] = useState('')
    const [sug, setSug] = useState<ProveedorOpcion[]>([])
    const [buscando, setBuscando] = useState(false)
    const [abierto, setAbierto] = useState(false)
    const t = useRef<ReturnType<typeof setTimeout> | null>(null)

    const buscar = (texto: string) => {
        setQ(texto); setAbierto(true)
        if (t.current) clearTimeout(t.current)
        if (texto.trim().length < 2) { setSug([]); return }
        setBuscando(true)
        t.current = setTimeout(async () => {
            try { setSug(await SireComprasService.buscarProveedores(texto)) } catch { setSug([]) } finally { setBuscando(false) }
        }, 300)
    }

    return (
        <div className="rounded-xl border bg-muted/30 p-3">
            <div className="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><Building2 className="h-3.5 w-3.5" /> Buscar proveedor (autocompletar)</div>
            <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input value={q} onChange={e => buscar(e.target.value)} onFocus={() => q && setAbierto(true)}
                    placeholder="Escribe RUC o nombre del proveedor…"
                    className="w-full rounded-lg border bg-background py-2 pl-8 pr-8 text-sm outline-none focus:ring-2 focus:ring-blue-500/40" />
                {buscando && <Loader2 className="absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
                {abierto && q.trim().length >= 2 && (
                    <>
                        <div className="fixed inset-0 z-20" onClick={() => setAbierto(false)} />
                        <ul className="absolute left-0 right-0 top-full z-30 mt-1 max-h-60 overflow-y-auto rounded-xl border bg-popover p-1 shadow-lg">
                            {!buscando && sug.length === 0 ? <li className="px-2 py-3 text-center text-xs text-muted-foreground">Sin coincidencias.</li>
                                : sug.map(p => (
                                    <li key={p.Codigo}>
                                        <button type="button" onClick={() => { onElegir(p); setAbierto(false); setQ('') }}
                                            className="flex w-full flex-col rounded-lg px-2 py-1.5 text-left hover:bg-blue-50 dark:hover:bg-blue-950/40">
                                            <span className="text-sm font-medium">{p.Nombre}</span>
                                            <span className="font-mono text-[11px] text-muted-foreground">{p.RUC}</span>
                                        </button>
                                    </li>
                                ))}
                        </ul>
                    </>
                )}
            </div>
            <p className="mt-1.5 text-[11px] text-muted-foreground">Actual: <span className="font-mono">{ruc || '—'}</span> · {razon || 'sin proveedor'}</p>
        </div>
    )
}

// ------------------------------------------------ auxiliares de UI
const TONOS = {
    slate: 'from-slate-50 to-slate-100 text-slate-700 ring-slate-200 dark:from-slate-900 dark:to-slate-800 dark:text-slate-200 dark:ring-slate-700',
    emerald: 'from-emerald-50 to-teal-50 text-emerald-800 ring-emerald-200 dark:from-emerald-950 dark:to-teal-950 dark:text-emerald-200 dark:ring-emerald-900',
    amber: 'from-amber-50 to-orange-50 text-amber-800 ring-amber-200 dark:from-amber-950 dark:to-orange-950 dark:text-amber-200 dark:ring-amber-900',
    rose: 'from-rose-50 to-red-50 text-rose-800 ring-rose-200 dark:from-rose-950 dark:to-red-950 dark:text-rose-200 dark:ring-rose-900',
} as const
function Tarjeta({ tono, label, valor }: { tono: keyof typeof TONOS; label: string; valor: number }) {
    return (
        <div className={cn('rounded-2xl bg-gradient-to-br p-3 ring-1', TONOS[tono])}>
            <p className="text-2xl font-bold tabular-nums">{valor}</p>
            <p className="text-xs font-medium opacity-80">{label}</p>
        </div>
    )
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
]
function camposIniciales(f: FilaPreview): Record<string, string> {
    return {
        tipo_cp: String(f.tipo_doc ?? ''), serie_cdp: String(f.serie ?? ''), nro_cp: String(f.nro ?? ''),
        fecha_emision: f.fecha ? String(f.fecha).slice(0, 10) : '', nro_doc_ident: String(f.ruc_prov ?? ''),
        moneda: String(f.moneda ?? ''), tipo_cambio: String(f.tc_uso ?? ''), total_cp: String(f.total ?? ''),
        razon_social_prov: String(f.razon_prov ?? ''),
    }
}
