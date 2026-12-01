'use client'

import { useEffect, useMemo, useState, useCallback } from 'react'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/components/ui/use-toast'
import { Plus, Trash2, Save, Search, FilePlus2, Printer, Loader2 } from 'lucide-react'
import { ldaCombo, ldaListar, ldaObtener, ldaGuardar, ldaEliminar } from '@/app/api/libroDiarioAux'
import type { LdaLinea, LdaCabecera } from '@/app/types/libro-diario-aux-types'
import { imprimirDiarioAux } from '@/components/contabilidad/libro-diario-aux/pdfDiarioAuxFormato'

const MESES = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'))
const hoy = () => new Date().toISOString().slice(0, 10)

function lineaVacia(): LdaLinea {
  return { tipoDoc: '', serie: '', numeroDoc: null, nombre: '', concepto: '', debe: 0, abono: 0, centroCostos: '', ctaContable: null, provision: 1, tipAmortiza: '00' }
}
const soles = (n: number) => 'S/ ' + Number(n || 0).toFixed(2)
const toArr = (r: any) => (Array.isArray(r?.data?.data) ? r.data.data : Array.isArray(r?.data) ? r.data : [])

export default function LibroDiarioAuxPage() {
  const { toast } = useToast()
  const [cab, setCab] = useState<LdaCabecera>({ item: null, numeroVoucher: null, fecha: hoy(), moneda: 'NSO', mes: MESES[new Date().getMonth()], anio: String(new Date().getFullYear()), glosa: '', tipoAsiento: 0, destino: 0 })
  const [lineas, setLineas] = useState<LdaLinea[]>([lineaVacia()])
  const [guardando, setGuardando] = useState(false)
  const [buscando, setBuscando] = useState(false)
  const [listado, setListado] = useState<any[]>([])
  const [verBuscar, setVerBuscar] = useState(false)

  // combos
  const [tiposAsiento, setTiposAsiento] = useState<any[]>([])
  const [tiposDoc, setTiposDoc] = useState<any[]>([])
  const [cuentas, setCuentas] = useState<any[]>([])
  const [centros, setCentros] = useState<any[]>([])

  useEffect(() => {
    (async () => {
      try {
        const [ta, td, cc, ctas] = await Promise.all([
          ldaCombo('tipo-asiento'), ldaCombo('tipo-documento'),
          ldaCombo('centro-costos'), ldaCombo('cuenta-contable'),
        ])
        setTiposAsiento(toArr(ta)); setTiposDoc(toArr(td))
        setCentros(toArr(cc)); setCuentas(toArr(ctas))
      } catch (e) { toast({ title: 'Error', description: 'No se pudieron cargar los combos', variant: 'error' as any }) }
    })()
  }, [])

  const totalDebe = useMemo(() => lineas.reduce((s, l) => s + Number(l.debe || 0), 0), [lineas])
  const totalAbono = useMemo(() => lineas.reduce((s, l) => s + Number(l.abono || 0), 0), [lineas])
  const diferencia = +(totalDebe - totalAbono).toFixed(2)

  const setLinea = (i: number, patch: Partial<LdaLinea>) =>
    setLineas(prev => prev.map((l, idx) => idx === i ? { ...l, ...patch } : l))
  const addLinea = () => setLineas(prev => [...prev, lineaVacia()])
  const delLinea = (i: number) => setLineas(prev => prev.length > 1 ? prev.filter((_, idx) => idx !== i) : prev)

  const nuevo = () => {
    setCab({ item: null, numeroVoucher: null, fecha: hoy(), moneda: 'NSO', mes: MESES[new Date().getMonth()], anio: String(new Date().getFullYear()), glosa: '', tipoAsiento: 0, destino: 0 })
    setLineas([lineaVacia()])
  }

  const guardar = useCallback(async () => {
    if (!cab.glosa?.trim()) return toast({ title: 'Falta la glosa', description: 'Ingrese la glosa del registro', variant: 'error' as any })
    if (diferencia !== 0) return toast({ title: 'No cuadra', description: `Diferencia ${soles(diferencia)}`, variant: 'error' as any })
    setGuardando(true)
    try {
      const body = {
        item: cab.item || null, fecha: cab.fecha, numero: cab.numeroVoucher || null,
        moneda: cab.moneda, mes: cab.mes, anio: cab.anio, glosa: cab.glosa,
        tipoAsiento: cab.tipoAsiento, destino: cab.destino,
        lineas: lineas.map(l => ({ ...l, numeroDoc: l.numeroDoc ? Number(l.numeroDoc) : null, ctaContable: l.ctaContable ? Number(l.ctaContable) : null, debe: Number(l.debe || 0), abono: Number(l.abono || 0) })),
      }
      const r = await ldaGuardar(body)
      const d = r?.data?.data || r?.data
      toast({ title: 'Guardado', description: d?.mensaje || 'Asiento registrado' })
      setCab(c => ({ ...c, item: d?.item ?? c.item, numeroVoucher: d?.numero ?? c.numeroVoucher }))
    } catch (e: any) {
      toast({ title: 'Error al guardar', description: e?.response?.data?.message || 'No se pudo guardar', variant: 'error' as any })
    } finally { setGuardando(false) }
  }, [cab, lineas, diferencia])

  const buscar = async () => {
    setBuscando(true); setVerBuscar(true)
    try { const r = await ldaListar({ anio: cab.anio, mes: cab.mes }); setListado(toArr(r)) }
    catch { toast({ title: 'Error', description: 'No se pudo buscar', variant: 'error' as any }) }
    finally { setBuscando(false) }
  }

  const abrir = async (item: number) => {
    try {
      const r = await ldaObtener(item)
      const d = r?.data?.data || r?.data
      const c = d?.cabecera; const det = d?.detalle || []
      if (!c) return
      setCab({ item: c.Item ?? c.item, numeroVoucher: c.numeroVoucher, fecha: (c.Fecha || '').slice?.(0, 10) || c.Fecha, moneda: c.Moneda || 'NSO', mes: c.mes, anio: c.anio, glosa: c.glosa, tipoAsiento: Number(c.tipoAsiento || 0), destino: Number(c.destino || 0) })
      setLineas(det.length ? det.map((x: any) => ({ idDetalle: x.idDetalle, tipoDoc: x.tipoDoc, serie: x.serie, numeroDoc: x.numeroDoc, nombre: x.nombre, nombreDesc: x.nombreDesc, concepto: x.concepto, debe: Number(x.debe || 0), abono: Number(x.abono || 0), centroCostos: x.centroCostos, ctaContable: x.ctaContable, codContable: x.codContable, fecEmision: x.fecEmision, fecVcto: x.fecVcto, provision: x.provision, tipAmortiza: x.tipAmortiza, codvend: x.codvend })) : [lineaVacia()])
      setVerBuscar(false)
    } catch { toast({ title: 'Error', description: 'No se pudo abrir el asiento', variant: 'error' as any }) }
  }

  const imprimir = () => imprimirDiarioAux(cab, lineas, { totalDebe, totalAbono })

  const selCls = 'h-9 w-full rounded-md border border-input bg-background px-2 text-sm'

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#0f2a4a]">Libro Diario Auxiliar</h1>
          <p className="text-sm text-muted-foreground">Captura de asientos del Diario (libro 99). {cab.item ? `Editando asiento ${cab.item} (voucher ${cab.numeroVoucher ?? '-'})` : 'Asiento nuevo'}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={nuevo}><FilePlus2 className="h-4 w-4 mr-1" />Nuevo</Button>
          <Button variant="outline" onClick={buscar}><Search className="h-4 w-4 mr-1" />Buscar</Button>
          <Button variant="outline" onClick={imprimir}><Printer className="h-4 w-4 mr-1" />Imprimir</Button>
          <Button onClick={guardar} disabled={guardando}>{guardando ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Save className="h-4 w-4 mr-1" />}Guardar y nuevo</Button>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-2"><span className="text-sm font-medium">Cabecera del asiento</span></CardHeader>
        <CardContent className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
          <div><Label className="text-xs">Fecha</Label><Input type="date" value={cab.fecha || ''} onChange={e => setCab({ ...cab, fecha: e.target.value })} /></div>
          <div><Label className="text-xs">Moneda</Label>
            <select className={selCls} value={cab.moneda} onChange={e => setCab({ ...cab, moneda: e.target.value })}>
              <option value="NSO">SOLES</option><option value="USD">DOLARES</option>
            </select></div>
          <div><Label className="text-xs">Mes</Label>
            <select className={selCls} value={cab.mes || ''} onChange={e => setCab({ ...cab, mes: e.target.value })}>{MESES.map(m => <option key={m} value={m}>{m}</option>)}</select></div>
          <div><Label className="text-xs">Año</Label><Input value={cab.anio || ''} onChange={e => setCab({ ...cab, anio: e.target.value })} /></div>
          <div><Label className="text-xs">Nro Voucher</Label><Input value={cab.numeroVoucher ?? ''} readOnly placeholder="auto" /></div>
          <div><Label className="text-xs">Tipo de Asiento</Label>
            <select className={selCls} value={cab.tipoAsiento} onChange={e => setCab({ ...cab, tipoAsiento: Number(e.target.value) })}>
              <option value={0}>REGISTROS</option>
              {tiposAsiento.map((t: any, i: number) => <option key={i} value={t.codigo ?? t.Id ?? t.id ?? i}>{t.descripcion ?? t.Descripcion ?? t.nombre}</option>)}
            </select></div>
          <div className="flex items-end gap-2"><input id="dest" type="checkbox" checked={cab.destino === 1} onChange={e => setCab({ ...cab, destino: e.target.checked ? 1 : 0 })} /><Label htmlFor="dest" className="text-xs">Destino?</Label></div>
          <div className="col-span-2 md:col-span-4 lg:col-span-7"><Label className="text-xs">Glosa Registro</Label><Input value={cab.glosa || ''} onChange={e => setCab({ ...cab, glosa: e.target.value })} /></div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2 flex-row items-center justify-between">
          <span className="text-sm font-medium">Detalle</span>
          <Button size="sm" variant="outline" onClick={addLinea}><Plus className="h-4 w-4 mr-1" />Agregar línea</Button>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead><tr className="text-left border-b">
              <th className="p-1">Tipo Doc</th><th className="p-1">Serie</th><th className="p-1">Nro Doc</th>
              <th className="p-1">Nombre (código)</th><th className="p-1">Concepto</th>
              <th className="p-1">Cuenta</th><th className="p-1">Cº Costos</th>
              <th className="p-1 text-right">Cargo</th><th className="p-1 text-right">Abono</th><th className="p-1"></th>
            </tr></thead>
            <tbody>
              {lineas.map((l, i) => (
                <tr key={i} className="border-b">
                  <td className="p-1"><select className={selCls} value={l.tipoDoc || ''} onChange={e => setLinea(i, { tipoDoc: e.target.value })}>
                    <option value=""></option>{tiposDoc.map((t: any, k: number) => <option key={k} value={t.Cod_Tipo ?? t.codigo}>{t.Cod_Tipo ?? t.codigo}</option>)}</select></td>
                  <td className="p-1"><Input className="h-8" value={l.serie || ''} onChange={e => setLinea(i, { serie: e.target.value })} /></td>
                  <td className="p-1"><Input className="h-8" value={l.numeroDoc ?? ''} onChange={e => setLinea(i, { numeroDoc: e.target.value ? Number(e.target.value) : null })} /></td>
                  <td className="p-1"><Input className="h-8" value={l.nombre || ''} onChange={e => setLinea(i, { nombre: e.target.value })} placeholder="RUC/DNI" /></td>
                  <td className="p-1"><Input className="h-8" value={l.concepto || ''} onChange={e => setLinea(i, { concepto: e.target.value })} /></td>
                  <td className="p-1"><select className={selCls} value={l.ctaContable ?? ''} onChange={e => setLinea(i, { ctaContable: e.target.value ? Number(e.target.value) : null })}>
                    <option value=""></option>{cuentas.map((c: any, k: number) => <option key={k} value={c.IdCtaContable}>{c.Cod_Contab} - {c.Descripcion}</option>)}</select></td>
                  <td className="p-1"><select className={selCls} value={l.centroCostos || ''} onChange={e => setLinea(i, { centroCostos: e.target.value })}>
                    <option value=""></option>{centros.map((c: any, k: number) => <option key={k} value={c.CodCentroCostos}>{c.Descripcion}</option>)}</select></td>
                  <td className="p-1"><Input className="h-8 text-right" value={l.debe ?? 0} onChange={e => setLinea(i, { debe: Number(e.target.value || 0) })} /></td>
                  <td className="p-1"><Input className="h-8 text-right" value={l.abono ?? 0} onChange={e => setLinea(i, { abono: Number(e.target.value || 0) })} /></td>
                  <td className="p-1"><Button size="icon" variant="ghost" onClick={() => delLinea(i)}><Trash2 className="h-4 w-4 text-red-500" /></Button></td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr className="font-semibold border-t">
              <td className="p-1" colSpan={7}>Totales</td>
              <td className="p-1 text-right">{soles(totalDebe)}</td>
              <td className="p-1 text-right">{soles(totalAbono)}</td><td></td>
            </tr>
            <tr className={diferencia === 0 ? 'text-green-600' : 'text-red-600'}>
              <td className="p-1" colSpan={7}>Diferencia</td><td className="p-1 text-right" colSpan={2}>{soles(diferencia)}</td><td></td>
            </tr></tfoot>
          </table>
        </CardContent>
      </Card>

      {verBuscar && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50" onClick={() => setVerBuscar(false)}>
          <Card className="w-[760px] max-h-[80vh] overflow-auto" onClick={e => e.stopPropagation()}>
            <CardHeader className="pb-2"><span className="text-sm font-medium">Buscar asiento — {cab.mes}/{cab.anio}</span></CardHeader>
            <CardContent>
              {buscando ? <div className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" />Cargando…</div> : (
                <table className="w-full text-xs">
                  <thead><tr className="text-left border-b"><th className="p-1">Voucher</th><th className="p-1">Fecha</th><th className="p-1">Glosa</th><th className="p-1 text-right">Debe</th><th className="p-1 text-right">Abono</th><th></th></tr></thead>
                  <tbody>{listado.map((a: any) => (
                    <tr key={a.Item} className="border-b hover:bg-muted/50">
                      <td className="p-1">{a.numeroVoucher}</td><td className="p-1">{(a.Fecha || '').slice?.(0, 10)}</td>
                      <td className="p-1">{a.glosa}{a.es_nc_web ? ' (NC web)' : ''}</td>
                      <td className="p-1 text-right">{soles(a.totalDebe)}</td><td className="p-1 text-right">{soles(a.totalAbono)}</td>
                      <td className="p-1"><Button size="sm" variant="outline" disabled={!!a.es_nc_web} onClick={() => abrir(a.Item)}>Abrir</Button></td>
                    </tr>))}</tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}
