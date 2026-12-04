'use client'

import { useEffect, useMemo, useState, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useToast } from '@/components/ui/use-toast'
import { Plus, Trash2, Save, Search, FilePlus2, Printer, Loader2, BookOpen, Pencil, RefreshCw, Users, X } from 'lucide-react'
import { ldaCombo, ldaListar, ldaObtener, ldaGuardar, ldaEliminar, ldaEliminarDetalle } from '@/app/api/libroDiarioAux'
import type { LdaLinea, LdaCabecera } from '@/app/types/libro-diario-aux-types'
import { generarPdfDiarioAux } from '@/components/contabilidad/libro-diario-aux/pdfDiarioAuxFormato'
import { PdfVistaPreviaDialog } from '@/components/reporte/PdfVistaPreviaDialog'
import { OpcionesPdfReporte } from '@/components/reporte/pdfOpciones'

const MESES = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'))
const hoy = () => new Date().toISOString().slice(0, 10)
const soles = (n: number) => 'S/ ' + Number(n || 0).toFixed(2)
// El backend de contabilidad envuelve como { data: { data: <resultado> } } -> se lee res.data.data.data
const unwrap = (r: any) => (r?.data?.data?.data ?? r?.data?.data ?? r?.data)
const toArr = (r: any) => { const v = unwrap(r); return Array.isArray(v) ? v : [] }
function lineaVacia(): LdaLinea { return { tipoDoc: '', serie: '', numeroDoc: null, nombre: '', concepto: '', debe: 0, abono: 0, centroCostos: '', ctaContable: null, provision: 1, tipAmortiza: '00' } }

const selCls = 'h-9 w-full rounded-md border border-input bg-background px-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40'
const inCls = 'h-9'
const lblCls = 'block text-[10px] font-medium uppercase tracking-wide text-muted-foreground'

// Autocomplete de razón social (clientes + proveedores), como el "Nombre" de Access.
function BuscadorNombre({ value, desc, onPick }: { value: string | null; desc?: string; onPick: (codigo: string, nombre: string) => void }) {
  const [q, setQ] = useState(value || '')
  const [opts, setOpts] = useState<any[]>([])
  const [open, setOpen] = useState(false)
  useEffect(() => { setQ(value || '') }, [value])
  useEffect(() => {
    if (!open) return
    const h = setTimeout(async () => {
      if (!q || q.trim().length < 2) { setOpts([]); return }
      try { const r = await ldaCombo('razon-social', { q: q.trim() }); setOpts(toArr(r)) } catch { /* noop */ }
    }, 300)
    return () => clearTimeout(h)
  }, [q, open])
  return (
    <div className="relative">
      <Input className={inCls} value={q} placeholder="RUC/Nombre"
        onChange={e => { setQ(e.target.value); setOpen(true); onPick(e.target.value, desc || '') }}
        onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} />
      {desc && !open && <p className="truncate text-[10px] text-muted-foreground" title={desc}>{desc}</p>}
      {open && opts.length > 0 && (
        <div className="absolute z-50 mt-1 max-h-48 w-72 overflow-auto rounded-md border bg-popover shadow-lg">
          {opts.map((o: any, k: number) => (
            <button key={k} type="button" className="block w-full truncate px-2 py-1 text-left text-xs hover:bg-muted"
              onMouseDown={() => { onPick(o.Codigo, o.Nombre); setQ(o.Codigo); setOpen(false) }}>
              <span className="font-medium">{o.RUC || o.Codigo}</span> — {o.Nombre} <span className="text-muted-foreground">({o.relacion})</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default function LibroDiarioAuxPage() {
  const { toast } = useToast()
  const router = useRouter()
  const [cab, setCab] = useState<LdaCabecera>({ item: null, numeroVoucher: null, fecha: hoy(), moneda: 'NSO', mes: MESES[new Date().getMonth()], anio: String(new Date().getFullYear()), glosa: '', tipoAsiento: 0, destino: 0 })
  const [lineas, setLineas] = useState<LdaLinea[]>([lineaVacia()])
  const [guardando, setGuardando] = useState(false)
  const [buscando, setBuscando] = useState(false)
  const [listado, setListado] = useState<any[]>([])
  const [verBuscar, setVerBuscar] = useState(false)
  const [buscarQ, setBuscarQ] = useState('')
  const [fDesde, setFDesde] = useState('')
  const [fHasta, setFHasta] = useState('')
  const [pdfAbierto, setPdfAbierto] = useState(false)
  const [soloLectura, setSoloLectura] = useState(false)

  const [tiposAsiento, setTiposAsiento] = useState<any[]>([])
  const [tiposDoc, setTiposDoc] = useState<any[]>([])
  const [cuentas, setCuentas] = useState<any[]>([])
  const [centros, setCentros] = useState<any[]>([])
  const [conceptos, setConceptos] = useState<string[]>([])
  const [galpones, setGalpones] = useState<any[]>([])
  const [vendedores, setVendedores] = useState<any[]>([])
  const [tiposAmort, setTiposAmort] = useState<any[]>([])

  useEffect(() => {
    (async () => {
      try {
        const [ta, td, cc, ctas, con, gal, ven, tam] = await Promise.all([
          ldaCombo('tipo-asiento'), ldaCombo('tipo-documento'), ldaCombo('centro-costos'), ldaCombo('cuenta-contable'),
          ldaCombo('concepto'), ldaCombo('galpon'), ldaCombo('vendedor'), ldaCombo('tipo-amortizacion'),
        ])
        const codTipo = (t: any) => String(t?.Cod_Tipo ?? t?.codigo ?? '')
        setTiposAsiento(toArr(ta)); setCentros(toArr(cc)); setCuentas(toArr(ctas))
        setTiposDoc(toArr(td).sort((a: any, b: any) => codTipo(a).localeCompare(codTipo(b), undefined, { numeric: true })))
        setConceptos(toArr(con).map((c: any) => c.Concepto).filter(Boolean))
        setGalpones(toArr(gal)); setVendedores(toArr(ven)); setTiposAmort(toArr(tam))
      } catch { toast({ title: 'Error', description: 'No se pudieron cargar los combos', variant: 'destructive' }) }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const totalDebe = useMemo(() => lineas.reduce((s, l) => s + Number(l.debe || 0), 0), [lineas])
  const totalAbono = useMemo(() => lineas.reduce((s, l) => s + Number(l.abono || 0), 0), [lineas])
  const diferencia = +(totalDebe - totalAbono).toFixed(2)

  const setLinea = (i: number, patch: Partial<LdaLinea>) => setLineas(prev => prev.map((l, idx) => idx === i ? { ...l, ...patch } : l))

  // Enter pasa al siguiente campo de la grilla (estilo Access); al llegar al final de la fila salta a la
  // primera celda de la fila siguiente. No toca los checkboxes ni Shift+Enter.
  const avanzarCampo = (e: any) => {
    if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.altKey) return
    const t = e.target as HTMLElement
    if (t.tagName !== 'INPUT' && t.tagName !== 'SELECT') return
    if (t instanceof HTMLInputElement && t.type === 'checkbox') return
    e.preventDefault()
    const campos = Array.from(
      (e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('input:not([type="checkbox"]), select')
    ).filter((x: any) => !x.disabled && x.offsetParent !== null)
    const i = campos.indexOf(t)
    if (i >= 0 && i + 1 < campos.length) {
      const next = campos[i + 1] as HTMLElement
      next.focus()
      if (next instanceof HTMLInputElement && (next.type === 'text' || next.type === 'number')) next.select()
    }
  }
  const addLinea = () => setLineas(prev => [...prev, lineaVacia()])

  const nuevo = () => {
    setCab({ item: null, numeroVoucher: null, fecha: hoy(), moneda: 'NSO', mes: MESES[new Date().getMonth()], anio: String(new Date().getFullYear()), glosa: '', tipoAsiento: 0, destino: 0 })
    setLineas([lineaVacia()])
    setSoloLectura(false)
  }

  const guardar = useCallback(async (reset = true) => {
    if (!cab.glosa?.trim()) return toast({ title: 'Falta la glosa', description: 'Ingrese la glosa del registro', variant: 'destructive' })
    if (diferencia !== 0) return toast({ title: 'No cuadra', description: `Diferencia ${soles(diferencia)}`, variant: 'destructive' })
    setGuardando(true)
    try {
      const body = {
        item: cab.item || null, fecha: cab.fecha, numero: cab.numeroVoucher || null,
        moneda: cab.moneda, mes: cab.mes, anio: cab.anio, glosa: cab.glosa, tipoAsiento: cab.tipoAsiento, destino: cab.destino,
        lineas: lineas.map(l => ({ idDetalle: l.idDetalle, tipoDoc: l.tipoDoc, serie: l.serie, numeroDoc: l.numeroDoc ? Number(l.numeroDoc) : null, nombre: l.nombre, concepto: l.concepto, debe: Number(l.debe || 0), abono: Number(l.abono || 0), centroCostos: l.centroCostos, ctaContable: l.ctaContable ? Number(l.ctaContable) : null, idGalpon: l.idGalpon, fecEmision: l.fecEmision, fecVcto: l.fecVcto, provision: l.provision, tipAmortiza: l.tipAmortiza, codvend: l.codvend })),
      }
      const r = await ldaGuardar(body)
      const d = unwrap(r)
      const nuevoItem = d?.item ?? cab.item ?? null
      toast({ title: 'Guardado', description: d?.mensaje || 'Asiento registrado' })
      if (reset) nuevo()
      else setCab(c => ({ ...c, item: nuevoItem, numeroVoucher: d?.numero ?? c.numeroVoucher }))
      return nuevoItem
    } catch (e: any) {
      toast({ title: 'Error al guardar', description: e?.response?.data?.message || 'No se pudo guardar', variant: 'destructive' })
    } finally { setGuardando(false) }
  }, [cab, lineas, diferencia])

  const eliminarRegistro = async () => {
    if (!cab.item) return toast({ title: 'Nada que eliminar', description: 'Abre primero un asiento guardado', variant: 'destructive' })
    if (!window.confirm(`¿Eliminar el asiento ${cab.item} (voucher ${cab.numeroVoucher})? Se borran también sus movimientos del mayor y kardex.`)) return
    try {
      const r = await ldaEliminar(cab.item)
      toast({ title: 'Eliminado', description: unwrap(r)?.mensaje || 'Asiento eliminado' })
      nuevo()
    } catch (e: any) { toast({ title: 'Error', description: e?.response?.data?.message || 'No se pudo eliminar', variant: 'destructive' }) }
  }

  const eliminaDetalle = async () => {
    const marcadas = lineas.filter(l => (l as any)._sel)
    if (!marcadas.length) return toast({ title: 'Marque líneas', description: 'Seleccione con el check las líneas a eliminar', variant: 'destructive' })
    const idsPersistidas = marcadas.filter(l => l.idDetalle).map(l => l.idDetalle as number)
    if (cab.item && idsPersistidas.length) {
      try {
        await ldaEliminarDetalle(cab.item, { ids: idsPersistidas })
        await abrir(cab.item)
        toast({ title: 'Líneas eliminadas', description: `${idsPersistidas.length} línea(s) y asiento repropagado` })
        return
      } catch (e: any) { return toast({ title: 'Error', description: e?.response?.data?.message || 'No se pudo eliminar el detalle', variant: 'destructive' }) }
    }
    // líneas nuevas (o asiento sin guardar): quitar local
    const quedan = lineas.filter(l => !(l as any)._sel)
    setLineas(quedan.length ? quedan : [lineaVacia()])
    toast({ title: 'Líneas quitadas' })
  }

  const cargarBusqueda = async (q: string) => {
    setBuscando(true)
    try { const r = await ldaListar(q.trim() ? { q: q.trim() } : {}); setListado(toArr(r)) } // sin mes/año = todos, como Access
    catch { toast({ title: 'Error', description: 'No se pudo buscar', variant: 'destructive' }) }
    finally { setBuscando(false) }
  }
  const buscar = () => setVerBuscar(true)
  // Al abrir carga todo UNA sola vez; el filtrado por texto es en el navegador (instantáneo).
  useEffect(() => {
    if (verBuscar) cargarBusqueda('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [verBuscar])

  // Filtrado en cliente: instantáneo, sin llamar al backend por cada tecla.
  const listadoFiltrado = useMemo(() => {
    const q = buscarQ.trim().toLowerCase()
    return listado.filter((a: any) => {
      const f = String(a.Fecha ?? '').slice(0, 10)
      if (fDesde && f < fDesde) return false
      if (fHasta && f > fHasta) return false
      if (!q) return true
      return String(a.numeroVoucher ?? '').includes(q) || String(a.Item ?? '').includes(q) || (a.glosa || '').toLowerCase().includes(q) || f.includes(q)
    })
  }, [listado, buscarQ, fDesde, fHasta])

  const abrir = async (item: number) => {
    try {
      const r = await ldaObtener(item)
      const d = unwrap(r)
      const c = d?.cabecera; const det = d?.detalle || []
      if (!c) return
      setCab({ item: c.Item ?? c.item, numeroVoucher: c.numeroVoucher, fecha: (c.Fecha || '').slice?.(0, 10) || c.Fecha, moneda: c.Moneda || 'NSO', mes: c.mes, anio: c.anio, glosa: c.glosa, tipoAsiento: Number(c.tipoAsiento || 0), destino: Number(c.destino || 0) })
      setLineas(det.length ? det.map((x: any) => ({ idDetalle: x.idDetalle, tipoDoc: x.tipoDoc, serie: x.serie, numeroDoc: x.numeroDoc, nombre: x.nombre, nombreDesc: x.nombreDesc, concepto: x.concepto, debe: Number(x.debe || 0), abono: Number(x.abono || 0), centroCostos: x.centroCostos, ctaContable: x.ctaContable, codContable: x.codContable, fecEmision: x.fecEmision, fecVcto: x.fecVcto, provision: x.provision, tipAmortiza: x.tipAmortiza, codvend: x.codvend })) : [lineaVacia()])
      setSoloLectura(Number(c.es_nc_web) === 1)
      setVerBuscar(false)
    } catch { toast({ title: 'Error', description: 'No se pudo abrir el asiento', variant: 'destructive' }) }
  }

  // Modificar = guardar los cambios del asiento actual y permanecer en él (como Access)
  const modificar = () => guardar(false)
  // Actualiza = re-propaga el asiento (re-guarda) y recarga su estado desde la base
  const actualizar = async () => { const it = await guardar(false); if (it) await abrir(it as number) }
  const cerrar = () => { nuevo(); router.push('/dashboard') }

  return (
    <div className="space-y-4 p-3 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-600/25"><BookOpen className="h-5 w-5" /></span>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Contabilidad · Datos de movimientos</p>
            <h1 className="text-xl font-bold leading-tight sm:text-2xl">Libro Diario Auxiliar</h1>
            <p className="mt-0.5 text-sm text-muted-foreground">Captura de asientos del Diario (libro 99). {cab.item ? `Editando asiento ${cab.item} · voucher ${cab.numeroVoucher ?? '-'}` : 'Asiento nuevo'}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={nuevo}><FilePlus2 className="mr-1.5 h-4 w-4" /> Nuevo</Button>
          <Button variant="outline" size="sm" onClick={buscar}><Search className="mr-1.5 h-4 w-4" /> Buscar</Button>
          <Button variant="outline" size="sm" onClick={modificar} disabled={!cab.item || guardando || soloLectura}><Pencil className="mr-1.5 h-4 w-4" /> Modificar</Button>
          <Button variant="outline" size="sm" onClick={actualizar} disabled={!cab.item || guardando || soloLectura}><RefreshCw className="mr-1.5 h-4 w-4" /> Actualiza</Button>
          <Button variant="outline" size="sm" onClick={() => router.push('/dashboard/contabilidad/personas-empresas')}><Users className="mr-1.5 h-4 w-4" /> Personas y Empresas</Button>
          <Button variant="outline" size="sm" onClick={() => setPdfAbierto(true)}><Printer className="mr-1.5 h-4 w-4" /> Imprimir</Button>
          <Button variant="outline" size="sm" className="border-red-300 text-red-600 hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950/40" onClick={eliminarRegistro} disabled={!cab.item || soloLectura}><Trash2 className="mr-1.5 h-4 w-4" /> Eliminar</Button>
          <Button variant="outline" size="sm" onClick={cerrar}><X className="mr-1.5 h-4 w-4" /> Cerrar</Button>
          <Button size="sm" onClick={() => guardar(true)} disabled={guardando || soloLectura} className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-600/25 hover:from-blue-700 hover:to-indigo-700">
            {guardando ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Save className="mr-1.5 h-4 w-4" />} Guardar y nuevo
          </Button>
        </div>
      </div>

      {soloLectura && (
        <div className="flex items-center gap-2 rounded-xl border border-purple-300 bg-purple-50 px-3 py-2 text-sm text-purple-800 dark:border-purple-900 dark:bg-purple-950/40 dark:text-purple-200">
          <span className="font-semibold">Solo lectura</span> · asiento de Nota de Crédito del sistema web. Para modificarlo usa <b>Procesar Nota de Crédito</b>.
        </div>
      )}
      <fieldset disabled={soloLectura} className="m-0 min-w-0 space-y-4 border-0 p-0">
      {/* Cabecera */}
      <div className="rounded-2xl border bg-card p-3 shadow-md shadow-slate-900/5 dark:shadow-black/30 sm:p-4">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Cabecera del asiento</p>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-7">
          <div className="space-y-1"><p className="text-xs font-medium text-muted-foreground">Fecha</p><Input className={inCls} type="date" value={cab.fecha || ''} onChange={e => setCab({ ...cab, fecha: e.target.value })} /></div>
          <div className="space-y-1"><p className="text-xs font-medium text-muted-foreground">Moneda</p>
            <select className={selCls} value={cab.moneda} onChange={e => setCab({ ...cab, moneda: e.target.value })}><option value="NSO">SOLES</option><option value="USD">DOLARES</option></select></div>
          <div className="space-y-1"><p className="text-xs font-medium text-muted-foreground">Mes</p>
            <select className={selCls} value={cab.mes || ''} onChange={e => setCab({ ...cab, mes: e.target.value })}>{MESES.map(m => <option key={m} value={m}>{m}</option>)}</select></div>
          <div className="space-y-1"><p className="text-xs font-medium text-muted-foreground">Año</p><Input className={inCls} value={cab.anio || ''} onChange={e => setCab({ ...cab, anio: e.target.value })} /></div>
          <div className="space-y-1"><p className="text-xs font-medium text-muted-foreground">Nro Voucher</p><Input className={inCls} value={cab.numeroVoucher ?? ''} readOnly placeholder="auto" /></div>
          <div className="space-y-1"><p className="text-xs font-medium text-muted-foreground">Tipo de Asiento</p>
            <select className={selCls} value={cab.tipoAsiento} onChange={e => setCab({ ...cab, tipoAsiento: Number(e.target.value) })}>
              <option value={0}>REGISTROS</option>
              {tiposAsiento.map((t: any, i: number) => <option key={i} value={t.codigo ?? t.Id ?? t.id ?? i}>{t.descripcion ?? t.Descripcion ?? t.nombre}</option>)}
            </select></div>
          <div className="flex items-end gap-2 pb-1"><input id="dest" type="checkbox" className="h-4 w-4 accent-blue-600" checked={cab.destino === 1} onChange={e => setCab({ ...cab, destino: e.target.checked ? 1 : 0 })} /><label htmlFor="dest" className="text-xs font-medium text-muted-foreground">Destino?</label></div>
          <div className="col-span-2 space-y-1 md:col-span-4 lg:col-span-7"><p className="text-xs font-medium text-muted-foreground">Glosa Registro</p><Input className={inCls} value={cab.glosa || ''} onChange={e => setCab({ ...cab, glosa: e.target.value })} /></div>
        </div>
      </div>

      {/* Detalle */}
      <div className="rounded-2xl border bg-card p-3 shadow-md shadow-slate-900/5 dark:shadow-black/30 sm:p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Detalle</p>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" className="border-red-300 text-red-600 hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950/40" onClick={eliminaDetalle}><Trash2 className="mr-1 h-4 w-4" /> Elimina Detalle</Button>
            <Button size="sm" variant="outline" onClick={addLinea}><Plus className="mr-1 h-4 w-4" /> Agregar línea</Button>
          </div>
        </div>
        <datalist id="dl-concepto">{conceptos.map((c, i) => <option key={i} value={c} />)}</datalist>
        <div className="space-y-3" onKeyDown={avanzarCampo}>
          {lineas.map((l, i) => (
            <div key={i} className="rounded-xl border bg-background p-3 shadow-sm transition hover:border-blue-200 dark:hover:border-blue-900">
              <div className="mb-2 flex items-center gap-2">
                <input type="checkbox" className="h-4 w-4 accent-red-600" checked={!!(l as any)._sel} onChange={e => setLinea(i, { _sel: e.target.checked } as any)} />
                <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">Línea {i + 1}</span>
              </div>

              <div className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-7">
                <div className="min-w-0 space-y-0.5 col-span-2 sm:col-span-1"><span className={lblCls}>Tipo Doc</span><select className={selCls} value={l.tipoDoc || ''} onChange={e => setLinea(i, { tipoDoc: e.target.value })}><option value=""></option>{tiposDoc.map((t: any, k: number) => <option key={k} value={t.Cod_Tipo ?? t.codigo}>{t.Cod_Tipo ?? t.codigo} - {t.Descripcion ?? t.descripcion ?? ''}</option>)}</select></div>
                <div className="min-w-0 space-y-0.5"><span className={lblCls}>Serie</span><Input className={inCls} value={l.serie || ''} onChange={e => setLinea(i, { serie: e.target.value })} /></div>
                <div className="min-w-0 space-y-0.5"><span className={lblCls}>Nro Doc</span><Input className={inCls} value={l.numeroDoc ?? ''} onChange={e => setLinea(i, { numeroDoc: e.target.value ? Number(e.target.value) : null })} /></div>
                <div className="min-w-0 space-y-0.5"><span className={lblCls}>F. Emisión</span><Input className={inCls} type="date" value={l.fecEmision || ''} onChange={e => setLinea(i, { fecEmision: e.target.value || null })} /></div>
                <div className="min-w-0 space-y-0.5"><span className={lblCls}>F. Vcto</span><Input className={inCls} type="date" value={l.fecVcto || ''} onChange={e => setLinea(i, { fecVcto: e.target.value || null })} /></div>
                <div className="min-w-0 space-y-0.5"><span className={lblCls}>Nombre</span><BuscadorNombre value={l.nombre} desc={l.nombreDesc} onPick={(cod, nom) => setLinea(i, { nombre: cod, nombreDesc: nom })} /></div>
                <div className="min-w-0 space-y-0.5"><span className={lblCls}>Cuenta</span><select className={selCls} value={l.ctaContable ?? ''} onChange={e => setLinea(i, { ctaContable: e.target.value ? Number(e.target.value) : null })}><option value=""></option>{cuentas.map((c: any, k: number) => <option key={k} value={c.IdCtaContable}>{c.Cod_Contab} - {c.Descripcion ?? c.Descricpion ?? ''}</option>)}</select></div>
              </div>

              <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-8">
                <div className="min-w-0 space-y-0.5 col-span-2 sm:col-span-1"><span className={lblCls}>Concepto</span><Input className={inCls} list="dl-concepto" value={l.concepto || ''} onChange={e => setLinea(i, { concepto: e.target.value })} /></div>
                <div className="min-w-0 space-y-0.5"><span className={lblCls}>Cargo</span><Input className={`${inCls} text-right`} value={l.debe ?? 0} onChange={e => setLinea(i, { debe: Number(e.target.value || 0) })} /></div>
                <div className="min-w-0 space-y-0.5"><span className={lblCls}>Abono</span><Input className={`${inCls} text-right`} value={l.abono ?? 0} onChange={e => setLinea(i, { abono: Number(e.target.value || 0) })} /></div>
                <div className="min-w-0 space-y-0.5"><span className={lblCls}>Cº Costos</span><select className={selCls} value={l.centroCostos || ''} onChange={e => setLinea(i, { centroCostos: e.target.value })}><option value=""></option>{centros.map((c: any, k: number) => <option key={k} value={c.CodCentroCostos}>{c.CodCentroCostos} - {c.Descripcion}</option>)}</select></div>
                <div className="min-w-0 space-y-0.5"><span className={lblCls}>Galpón</span><select className={selCls} value={l.idGalpon ?? ''} onChange={e => setLinea(i, { idGalpon: e.target.value ? Number(e.target.value) : null })}><option value=""></option>{galpones.map((g: any, k: number) => <option key={k} value={g.IdGalpon}>{g.Descripcion}</option>)}</select></div>
                <div className="min-w-0 space-y-0.5"><span className={lblCls}>T. Amort.</span><select className={selCls} value={l.tipAmortiza || ''} onChange={e => setLinea(i, { tipAmortiza: e.target.value })}><option value=""></option>{tiposAmort.map((t: any, k: number) => <option key={k} value={t.Cod_Tipo_Amort ?? t.codigo}>{t.Descripcion ?? t.descripcion}</option>)}</select></div>
                <div className="min-w-0 space-y-0.5"><span className={lblCls}>Prov</span><div className="flex h-9 items-center"><input type="checkbox" className="h-4 w-4 accent-blue-600" checked={l.provision === 1} onChange={e => setLinea(i, { provision: e.target.checked ? 1 : 0 })} /></div></div>
                <div className="min-w-0 space-y-0.5"><span className={lblCls}>Vendedor</span><select className={selCls} value={l.codvend ?? ''} onChange={e => setLinea(i, { codvend: e.target.value ? Number(e.target.value) : null })}><option value=""></option>{vendedores.map((v: any, k: number) => <option key={k} value={v.idVendedor}>{v.Codigo_Vend}: {v.Apellidos} {v.Nombres}</option>)}</select></div>
              </div>
            </div>
          ))}

          <div className="mt-1 flex flex-wrap items-center justify-end gap-x-6 gap-y-1 border-t pt-3 text-xs font-semibold">
            <span className="text-muted-foreground">Totales: <span className="tabular-nums text-foreground">Cargo {soles(totalDebe)}</span> · <span className="tabular-nums text-foreground">Abono {soles(totalAbono)}</span></span>
            <span className={diferencia === 0 ? 'text-green-600' : 'text-red-600'}>Diferencia: <span className="tabular-nums">{soles(diferencia)}</span></span>
          </div>
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">Marca el check de una o más líneas y pulsa <b>Elimina Detalle</b> para quitarlas (si el asiento está guardado, se borran en base y se repropaga).</p>
      </div>
      </fieldset>

      {/* Modal Buscar — intuitivo: busca en vivo, todos los meses, clic para abrir */}
      {verBuscar && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-16" onClick={() => setVerBuscar(false)}>
          <div className="flex max-h-[80vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border bg-card shadow-xl" onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-2 border-b p-4">
              <Search className="h-5 w-5 text-blue-600" />
              <span className="text-sm font-semibold">Buscar asiento</span>
              {!buscando && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">{listadoFiltrado.length}</span>}
              <button onClick={() => setVerBuscar(false)} className="ml-auto text-muted-foreground hover:text-foreground"><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-2 border-b p-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input autoFocus className="h-10 pl-9" placeholder="Escribe glosa, voucher o fecha… (busca en todos los meses)" value={buscarQ} onChange={e => setBuscarQ(e.target.value)} />
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-muted-foreground">Fecha:</span>
                <Input type="date" className="h-8 w-[150px]" value={fDesde} onChange={e => setFDesde(e.target.value)} />
                <span className="text-muted-foreground">a</span>
                <Input type="date" className="h-8 w-[150px]" value={fHasta} onChange={e => setFHasta(e.target.value)} />
                {(fDesde || fHasta) && <button type="button" className="text-blue-600 hover:underline" onClick={() => { setFDesde(''); setFHasta('') }}>limpiar</button>}
              </div>
            </div>
            <div className="flex-1 overflow-auto">
              {buscando ? (
                <div className="flex items-center justify-center gap-2 p-10 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Buscando…</div>
              ) : listadoFiltrado.length === 0 ? (
                <div className="p-10 text-center text-sm text-muted-foreground">{buscarQ ? 'Sin resultados para esa búsqueda.' : 'No hay asientos registrados aún.'}</div>
              ) : (
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-card"><tr className="border-b text-left text-muted-foreground">
                    <th className="p-2">Voucher</th><th className="p-2">Fecha</th><th className="p-2">Glosa</th><th className="p-2 text-right">Debe</th><th className="p-2 text-right">Abono</th><th className="p-2 text-center">Estado</th>
                  </tr></thead>
                  <tbody>{listadoFiltrado.map((a: any) => (
                    <tr key={a.Item} onClick={() => abrir(a.Item)} title={a.es_nc_web ? 'Asiento de NC — se abre en solo lectura' : 'Clic para abrir'} className="cursor-pointer border-b hover:bg-blue-50/70 dark:hover:bg-blue-950/30">
                      <td className="p-2 font-medium">{a.numeroVoucher}</td>
                      <td className="p-2 whitespace-nowrap">{(a.Fecha || '').slice?.(0, 10)}</td>
                      <td className="p-2 max-w-[300px] truncate" title={a.glosa}>{a.glosa || <span className="text-muted-foreground">(sin glosa)</span>}</td>
                      <td className="p-2 text-right">{soles(a.totalDebe)}</td>
                      <td className="p-2 text-right">{soles(a.totalAbono)}</td>
                      <td className="p-2 text-center">
                        <span className="inline-flex items-center gap-1">
                          {a.cuadrado ? <span className="rounded-full bg-green-100 px-2 py-0.5 text-[10px] text-green-700 dark:bg-green-950 dark:text-green-300">cuadra</span>
                            : <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] text-red-700 dark:bg-red-950 dark:text-red-300">descuadra</span>}
                          {!!a.es_nc_web && <span className="rounded-full bg-purple-100 px-2 py-0.5 text-[10px] text-purple-700 dark:bg-purple-950 dark:text-purple-300" title="Nota de Crédito del sistema web">NC</span>}
                        </span>
                      </td>
                    </tr>))}
                  </tbody>
                </table>
              )}
            </div>
            <div className="border-t p-2 text-center text-[11px] text-muted-foreground">Clic en un asiento para abrirlo · los “NC web” se gestionan desde Procesar Nota de Crédito</div>
          </div>
        </div>
      )}

      <PdfVistaPreviaDialog
        abierto={pdfAbierto} onCerrar={() => setPdfAbierto(false)}
        titulo="Imprimir Libro Diario Auxiliar"
        archivoDefecto={`libro-diario-aux-${cab.item ?? 'nuevo'}.pdf`}
        defecto={{ titulo: `Libro Diario Auxiliar - Asiento ${cab.item ?? 'nuevo'}`, nota: '', color: '#163161', tamanoLetra: 'normal' } as OpcionesPdfReporte}
        generar={(op) => generarPdfDiarioAux({ cab, lineas, totales: { totalDebe, totalAbono } }, op)}
      />
    </div>
  )
}
