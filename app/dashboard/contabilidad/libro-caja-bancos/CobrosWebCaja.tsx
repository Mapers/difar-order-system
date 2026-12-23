'use client'

import { useCallback, useEffect, useMemo, useState } from "react"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
    AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
    Loader2, RefreshCw, CheckCheck, BadgeCheck, MessageSquareWarning, Inbox, History, Undo2, Search, FileText, Globe,
} from "lucide-react"
import { toast } from "@/app/hooks/useToast"
import apiClient from "@/app/api/client"
import { CajaBancosService } from "@/app/services/contabilidad/ContabilidadService"
import {
    CajaCatalogos, CajaCobroWebHistorial, CajaCobroWebPendiente, CajaCtaBanco,
} from "@/app/types/contabilidad-types"

/**
 * Cobros web: pedidos AL CONTADO de la web de clientes (cliente.difar.click). Decisión DIFAR 22/12/2026:
 *   1) Caja VERIFICA que el dinero llegó a la cuenta (importe, operación, fecha y cuenta): el pedido queda autorizado
 *      y se atiende. Si no llegó o no coincide, lo OBSERVA con un motivo y el cliente sube otro voucher.
 *   2) Con la factura emitida (Estados de pedidos, antes del despacho), Caja COBRA: amortiza la factura con lo
 *      verificado; si pagó menos el resto queda debiendo, y si pagó de más el excedente queda como saldo a favor
 *      (13 OP, cuenta 1220101). Mismo asiento que la aceptación de planillas y la línea DEP. WEB al banco.
 */

// Los vouchers se sirven desde el backend (sin el sufijo /api); la BD guarda la ruta relativa /uploads/...
const VOUCHER_BASE = (apiClient.defaults.baseURL || '').replace(/\/api\/?$/, '')
const urlVoucher = (r?: string | null) => (!r ? '' : /^https?:\/\//i.test(r) ? r : `${VOUCHER_BASE}${r}`)

const money = (v: number | string | null | undefined) =>
    Number(v ?? 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const fmtFecha = (f?: string | null) => {
    const iso = String(f ?? '').slice(0, 10)
    return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—'
}

const isoLocal = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const haceDias = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return isoLocal(d) }

const MEDIO: Record<string, string> = { YAPE: 'Yape', BCP: 'BCP', BBVA: 'BBVA', INTERBANK: 'Interbank' }
const ESTADO: Record<string, { texto: string; clase: string }> = {
    POR_VERIFICAR: { texto: 'Por verificar', clase: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' },
    VERIFICADO:    { texto: 'Verificado',    clase: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300' },
    COBRADO:       { texto: 'Cobrado',       clase: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' },
    RECHAZADO:     { texto: 'Observado',     clase: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300' },
}

const mensajeDe = (e: unknown, porDefecto: string) =>
    (e as { response?: { data?: { message?: string } } })?.response?.data?.message || porDefecto

interface Verificacion { codBco: string; operacion: string; fecha: string; importe: string }
interface Cobro { idCaja: string; fecha: string }

interface Props {
    catalogos:     CajaCatalogos | null
    onPendientes?: (n: number) => void
}

export function CobrosWebCaja({ catalogos, onPendientes }: Props) {
    const [vista, setVista] = useState<'pendientes' | 'historial'>('pendientes')
    const [pendientes, setPendientes] = useState<CajaCobroWebPendiente[]>([])
    const [cargando, setCargando] = useState(false)
    const [ctasBanco, setCtasBanco] = useState<CajaCtaBanco[]>([])
    const [verif, setVerif] = useState<Record<number, Verificacion>>({})
    const [cobro, setCobro] = useState<Record<number, Cobro>>({})
    const [trabajando, setTrabajando] = useState<number | null>(null)
    const [observar, setObservar] = useState<CajaCobroWebPendiente | null>(null)
    const [motivo, setMotivo] = useState('')
    const [foto, setFoto] = useState<string | null>(null)

    const [desde, setDesde] = useState(haceDias(30))
    const [hasta, setHasta] = useState(isoLocal(new Date()))
    const [historial, setHistorial] = useState<CajaCobroWebHistorial[]>([])
    const [cargandoHist, setCargandoHist] = useState(false)
    const [histCargado, setHistCargado] = useState(false)
    const [revertir, setRevertir] = useState<CajaCobroWebHistorial | null>(null)

    const cajasSoles = useMemo(() => (catalogos?.cajas ?? []).filter(c => c.MonedaCaja === 'NSO'), [catalogos])

    const cargar = useCallback(async () => {
        setCargando(true)
        try {
            const lista = await CajaBancosService.cobrosWebPendientes()
            setPendientes(lista)
            // Sugerencias: lo que declaró el cliente y hoy; solo llenan lo que Caja aún no tocó.
            setVerif(prev => {
                const sig: Record<number, Verificacion> = {}
                for (const p of lista) {
                    sig[p.id_pago] = prev[p.id_pago] ?? {
                        codBco: p.cod_bco, operacion: p.numero_operacion ?? '', fecha: isoLocal(new Date()),
                        importe: String(Number(p.importe_pedido).toFixed(2)),
                    }
                }
                return sig
            })
            setCobro(prev => {
                const sig: Record<number, Cobro> = {}
                for (const p of lista) {
                    sig[p.id_pago] = prev[p.id_pago] ?? {
                        idCaja: '', fecha: String(p.fecha_operacion ?? '').slice(0, 10) || isoLocal(new Date()),
                    }
                }
                return sig
            })
            onPendientes?.(lista.filter(p => p.estado === 'POR_VERIFICAR' || p.documentos).length)
        } catch (e) {
            toast({ title: "Error", description: mensajeDe(e, "No se pudieron cargar los cobros web."), variant: "destructive" })
        } finally {
            setCargando(false)
        }
    }, [onPendientes])

    const cargarHistorial = useCallback(async () => {
        setCargandoHist(true)
        try {
            setHistorial(await CajaBancosService.cobrosWebHistorial(desde, hasta))
            setHistCargado(true)
        } catch (e) {
            toast({ title: "Error", description: mensajeDe(e, "No se pudo cargar el historial."), variant: "destructive" })
        } finally {
            setCargandoHist(false)
        }
    }, [desde, hasta])

    useEffect(() => { cargar() }, [cargar])
    useEffect(() => { CajaBancosService.ctasBanco().then(setCtasBanco).catch(() => setCtasBanco([])) }, [])
    useEffect(() => { if (vista === 'historial' && !histCargado) cargarHistorial() }, [vista, histCargado, cargarHistorial])

    // Caja en soles por defecto (el pago web siempre es en soles).
    useEffect(() => {
        if (cajasSoles.length !== 1) return
        setCobro(prev => Object.fromEntries(Object.entries(prev).map(([k, v]) => [k, v.idCaja ? v : { ...v, idCaja: String(cajasSoles[0].IdCaja) }])))
    }, [cajasSoles, pendientes])

    const correr = async (id: number, accion: () => Promise<unknown>, ok: string) => {
        setTrabajando(id)
        try {
            await accion()
            toast({ description: ok })
            await cargar()
            setHistCargado(false)
            return true
        } catch (e) {
            toast({ title: "No se pudo completar", description: mensajeDe(e, "Inténtalo de nuevo."), variant: "destructive" })
            return false
        } finally {
            setTrabajando(null)
        }
    }

    const verificar = (p: CajaCobroWebPendiente) => {
        const v = verif[p.id_pago]
        const importe = Number(v?.importe)
        if (!v?.codBco || !v.operacion.trim() || !v.fecha || !(importe > 0)) {
            toast({ title: "Faltan datos", description: "Indica la cuenta, el N.º de operación, la fecha y el importe que llegó.", variant: "destructive" })
            return
        }
        correr(p.id_pago, () => CajaBancosService.cobroWebVerificar(p.id_pago, { codBco: v.codBco, operacion: v.operacion.trim(), fecha: v.fecha, importe }),
            `Pago del pedido ${p.pedidos ?? p.nro_pedido} verificado: ya se puede atender.`)
    }

    const cobrar = (p: CajaCobroWebPendiente) => {
        const c = cobro[p.id_pago]
        if (!c?.idCaja || !c.fecha) {
            toast({ title: "Faltan datos", description: "Elige la caja y la fecha del cobro.", variant: "destructive" })
            return
        }
        correr(p.id_pago, () => CajaBancosService.cobroWebAceptar(p.id_pago, Number(c.idCaja), c.fecha),
            `Cobro del pedido ${p.pedidos ?? p.nro_pedido} registrado en la cuenta del cliente.`)
    }

    const confirmarObservar = async () => {
        if (!observar) return
        if (!motivo.trim()) {
            toast({ title: "Escribe el motivo", description: "El cliente lo verá en su pedido.", variant: "destructive" })
            return
        }
        const ok = await correr(observar.id_pago, () => CajaBancosService.cobroWebRechazar(observar.id_pago, motivo.trim()),
            'Pago observado: el cliente puede subir otro voucher.')
        if (ok) { setObservar(null); setMotivo('') }
    }

    const confirmarRevertir = async () => {
        if (!revertir) return
        const ok = await correr(revertir.id_pago, () => CajaBancosService.cobroWebRevertir(revertir.id_pago), 'Cobro revertido: vuelve a verificado.')
        if (ok) { setRevertir(null); cargarHistorial() }
    }

    const setV = (id: number, campo: keyof Verificacion, valor: string) =>
        setVerif(prev => ({ ...prev, [id]: { ...prev[id], [campo]: valor } }))
    const setC = (id: number, campo: keyof Cobro, valor: string) =>
        setCobro(prev => ({ ...prev, [id]: { ...prev[id], [campo]: valor } }))

    return (
        <div className="grid grid-cols-1 gap-4">
            <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border bg-muted/40 p-1">
                    <Button size="sm" variant={vista === 'pendientes' ? 'default' : 'ghost'} className="gap-1.5" onClick={() => setVista('pendientes')}>
                        <Inbox className="h-4 w-4" /> Por atender
                    </Button>
                    <Button size="sm" variant={vista === 'historial' ? 'default' : 'ghost'} className="gap-1.5" onClick={() => setVista('historial')}>
                        <History className="h-4 w-4" /> Historial
                    </Button>
                </div>
                {vista === 'pendientes' ? (
                    <Button size="sm" variant="outline" className="gap-1.5" onClick={cargar} disabled={cargando}>
                        <RefreshCw className={`h-4 w-4 ${cargando ? 'animate-spin' : ''}`} /> Actualizar
                    </Button>
                ) : (
                    <div className="flex flex-wrap items-end gap-2">
                        <Input type="date" className="h-8 w-40 text-xs" value={desde} onChange={e => setDesde(e.target.value)} aria-label="Desde" />
                        <Input type="date" className="h-8 w-40 text-xs" value={hasta} onChange={e => setHasta(e.target.value)} aria-label="Hasta" />
                        <Button size="sm" variant="outline" className="gap-1.5" onClick={cargarHistorial} disabled={cargandoHist}>
                            {cargandoHist ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Buscar
                        </Button>
                    </div>
                )}
            </div>

            {vista === 'pendientes' && (
                cargando && pendientes.length === 0 ? (
                    <Card className="flex items-center justify-center py-16 text-muted-foreground shadow-sm">
                        <Loader2 className="h-6 w-6 animate-spin" />
                    </Card>
                ) : pendientes.length === 0 ? (
                    <Card className="shadow-sm">
                        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                            <Globe className="mb-3 h-12 w-12 opacity-20" />
                            <p className="text-sm font-medium">No hay pagos web por atender</p>
                            <p className="text-xs">Aparecen aquí cuando un cliente envía un pedido al contado desde la web.</p>
                        </div>
                    </Card>
                ) : pendientes.map(p => {
                    const v = verif[p.id_pago]
                    const c = cobro[p.id_pago]
                    const est = ESTADO[p.estado]
                    const ocupado = trabajando === p.id_pago
                    const importe = Number(p.importe ?? 0)
                    const saldo = p.saldo_documentos == null ? null : Number(p.saldo_documentos)
                    const aplica = saldo == null ? 0 : Math.min(importe, saldo)
                    const anticipo = saldo == null ? 0 : Math.max(0, Math.round((importe - saldo) * 100) / 100)
                    const debe = saldo == null ? 0 : Math.max(0, Math.round((saldo - importe) * 100) / 100)
                    return (
                        <Card key={p.id_pago} className="overflow-hidden shadow-sm">
                            <div className="flex flex-wrap items-center gap-3 border-b bg-gradient-to-r from-muted/60 to-background px-4 py-3">
                                <div className="min-w-0">
                                    <p className="flex items-center gap-2 font-mono text-[15px] font-extrabold">
                                        Pedido {p.pedidos ?? p.nro_pedido}
                                        <span className={`rounded px-1.5 py-0.5 font-sans text-[10.5px] font-semibold ${est?.clase}`}>{est?.texto}</span>
                                    </p>
                                    <p className="truncate text-xs text-muted-foreground">
                                        {p.nombre_cliente ?? '—'} · RUC {p.codigo_cliente} · enviado {fmtFecha(p.creado_en)}
                                    </p>
                                </div>
                                <div className="ml-auto text-right">
                                    <p className="font-mono text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                                        S/ {money(p.estado === 'VERIFICADO' ? p.importe : p.importe_pedido)}
                                    </p>
                                    <p className="text-[10.5px] text-muted-foreground">
                                        {p.estado === 'VERIFICADO' ? `verificado · pedido S/ ${money(p.importe_pedido)}` : 'total del pedido'}
                                    </p>
                                </div>
                            </div>

                            <div className="grid gap-4 p-4 md:grid-cols-[180px_minmax(0,1fr)]">
                                <button type="button" onClick={() => setFoto(urlVoucher(p.ruta_voucher))}
                                        className="group relative h-44 overflow-hidden rounded-md border bg-muted/30" title="Ver voucher">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src={urlVoucher(p.ruta_voucher)} alt={`Voucher del pedido ${p.nro_pedido}`} className="h-full w-full object-contain transition-transform group-hover:scale-105" />
                                    <span className="absolute bottom-1 right-1 rounded bg-black/60 px-1.5 py-0.5 text-[10px] text-white">Ampliar</span>
                                </button>

                                <div className="grid content-start gap-3 text-xs">
                                    <p className="text-muted-foreground">
                                        El cliente pagó con <b className="text-foreground">{MEDIO[p.medio] ?? p.medio}</b>
                                        {p.numero_operacion && <> · operación declarada <b className="font-mono text-foreground">{p.numero_operacion}</b></>}
                                        {p.cuenta_banco && <> · cuenta {p.cuenta_banco}</>}
                                    </p>

                                    {p.estado === 'POR_VERIFICAR' && v && (
                                        <>
                                            <p className="font-semibold">Revisa el movimiento en el banco y confirma lo que llegó:</p>
                                            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                                                <div className="grid gap-1">
                                                    <Label className="text-[11px]">Cuenta donde llegó</Label>
                                                    <select className="h-8 w-full min-w-0 rounded-md border border-input bg-background px-2 text-xs" value={v.codBco} disabled={ocupado}
                                                            onChange={e => setV(p.id_pago, 'codBco', e.target.value)}>
                                                        {!ctasBanco.some(b => b.Cod_Bco === v.codBco) && <option value={v.codBco}>{p.cuenta_banco ?? v.codBco}</option>}
                                                        {ctasBanco.filter(b => b.Moneda !== 'USD').map(b => (
                                                            <option key={b.Cod_Bco} value={b.Cod_Bco}>{b.NombreBanco} · {b.Nro_Cta}</option>
                                                        ))}
                                                    </select>
                                                </div>
                                                <div className="grid gap-1">
                                                    <Label className="text-[11px]">N.º de operación</Label>
                                                    <Input className="h-8 font-mono text-xs" value={v.operacion} disabled={ocupado} maxLength={50}
                                                           onChange={e => setV(p.id_pago, 'operacion', e.target.value)} />
                                                </div>
                                                <div className="grid gap-1">
                                                    <Label className="text-[11px]">Fecha de la operación</Label>
                                                    <Input type="date" className="h-8 text-xs" value={v.fecha} max={isoLocal(new Date())} disabled={ocupado}
                                                           onChange={e => setV(p.id_pago, 'fecha', e.target.value)} />
                                                </div>
                                                <div className="grid gap-1">
                                                    <Label className="text-[11px]">Importe que llegó (S/)</Label>
                                                    <Input type="number" min="0.01" step="0.01" className="h-8 text-right font-mono text-xs" value={v.importe} disabled={ocupado}
                                                           onChange={e => setV(p.id_pago, 'importe', e.target.value)} />
                                                </div>
                                            </div>
                                            {Number(v.importe) > 0 && Math.abs(Number(v.importe) - Number(p.importe_pedido)) >= 0.01 && (
                                                <p className="rounded-md bg-amber-50 px-2 py-1.5 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                                                    {Number(v.importe) < Number(p.importe_pedido)
                                                        ? `Pagó S/ ${money(Number(p.importe_pedido) - Number(v.importe))} menos: lo verificado amortiza la factura y el resto queda debiendo.`
                                                        : `Pagó S/ ${money(Number(v.importe) - Number(p.importe_pedido))} de más: el excedente quedará como saldo a favor del cliente.`}
                                                </p>
                                            )}
                                            <div className="flex flex-wrap justify-end gap-2">
                                                <Button size="sm" variant="outline" className="gap-1.5 text-red-600 hover:text-red-700" disabled={ocupado}
                                                        onClick={() => { setObservar(p); setMotivo('') }}>
                                                    <MessageSquareWarning className="h-4 w-4" /> Observar
                                                </Button>
                                                <Button size="sm" className="gap-1.5 bg-sky-600 text-white hover:bg-sky-700" disabled={ocupado} onClick={() => verificar(p)}>
                                                    {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <BadgeCheck className="h-4 w-4" />} Verificar pago
                                                </Button>
                                            </div>
                                        </>
                                    )}

                                    {p.estado === 'VERIFICADO' && c && (
                                        <>
                                            <p className="text-muted-foreground">
                                                Verificado: S/ <b className="font-mono text-foreground">{money(p.importe)}</b> · Op. <b className="font-mono text-foreground">{p.numero_operacion}</b> del {fmtFecha(p.fecha_operacion)} · {p.cuenta_banco}
                                            </p>
                                            {p.documentos ? (
                                                <>
                                                    <p className="flex flex-wrap items-center gap-1.5">
                                                        <FileText className="h-3.5 w-3.5 text-indigo-600" />
                                                        <span className="font-mono font-semibold">{p.documentos}</span>
                                                        <span className="text-muted-foreground">· saldo S/ {money(saldo)}</span>
                                                    </p>
                                                    <div className="grid gap-1 rounded-md border bg-muted/30 p-2 sm:grid-cols-3">
                                                        <span>Amortiza: <b className="font-mono">S/ {money(aplica)}</b></span>
                                                        <span>Queda debiendo: <b className="font-mono">S/ {money(debe)}</b></span>
                                                        <span>Saldo a favor (13 OP): <b className="font-mono">S/ {money(anticipo)}</b></span>
                                                    </div>
                                                    <div className="flex flex-wrap items-end justify-end gap-2">
                                                        <div className="grid gap-1">
                                                            <Label className="text-[11px]">Caja</Label>
                                                            <select className="h-8 w-56 rounded-md border border-input bg-background px-2 text-xs" value={c.idCaja} disabled={ocupado}
                                                                    onChange={e => setC(p.id_pago, 'idCaja', e.target.value)}>
                                                                <option value="">Elegir...</option>
                                                                {cajasSoles.map(cj => <option key={cj.IdCaja} value={String(cj.IdCaja)}>{cj.Descripcion}</option>)}
                                                            </select>
                                                        </div>
                                                        <div className="grid gap-1">
                                                            <Label className="text-[11px]">Fecha del cobro</Label>
                                                            <Input type="date" className="h-8 w-40 text-xs" value={c.fecha} disabled={ocupado}
                                                                   onChange={e => setC(p.id_pago, 'fecha', e.target.value)} />
                                                        </div>
                                                        <Button size="sm" className="gap-1.5 bg-emerald-600 text-white shadow-md shadow-emerald-600/30 hover:bg-emerald-700"
                                                                disabled={ocupado || !(saldo && saldo > 0)} onClick={() => cobrar(p)}>
                                                            {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCheck className="h-4 w-4" />} Cobrar S/ {money(p.importe)}
                                                        </Button>
                                                    </div>
                                                </>
                                            ) : (
                                                <p className="rounded-md bg-sky-50 px-2 py-1.5 text-sky-800 dark:bg-sky-950/50 dark:text-sky-300">
                                                    Esperando el comprobante: el pedido ya está autorizado. Emite la factura en Estados de pedidos
                                                    (se puede antes del despacho) y aquí se podrá cobrar.
                                                </p>
                                            )}
                                            {!p.documentos && (p.estado_pedido ?? 1) <= 1 && (
                                                <div className="flex justify-end">
                                                    <Button size="sm" variant="ghost" className="gap-1.5 text-red-600 hover:text-red-700" disabled={ocupado}
                                                            onClick={() => { setObservar(p); setMotivo('') }}>
                                                        <MessageSquareWarning className="h-4 w-4" /> Anular verificación y observar
                                                    </Button>
                                                </div>
                                            )}
                                        </>
                                    )}
                                </div>
                            </div>
                        </Card>
                    )
                })
            )}

            {vista === 'historial' && (
                <Card className="overflow-hidden shadow-sm">
                    {cargandoHist && historial.length === 0 ? (
                        <div className="flex items-center justify-center py-16 text-muted-foreground"><Loader2 className="h-6 w-6 animate-spin" /></div>
                    ) : historial.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                            <History className="mb-3 h-12 w-12 opacity-20" />
                            <p className="text-sm font-medium">Sin cobros web en esas fechas</p>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[980px] text-xs">
                                <thead>
                                    <tr className="bg-muted/40 text-[10px] uppercase tracking-wider text-muted-foreground">
                                        <th className="px-2 py-2 text-left font-semibold">Fecha</th>
                                        <th className="px-2 py-2 text-left font-semibold">Pedido</th>
                                        <th className="px-2 py-2 text-left font-semibold">Cliente</th>
                                        <th className="px-2 py-2 text-left font-semibold">Pago</th>
                                        <th className="px-2 py-2 text-right font-semibold">Importe</th>
                                        <th className="px-2 py-2 text-left font-semibold">Aplicado / motivo</th>
                                        <th className="px-2 py-2 text-left font-semibold">Estado</th>
                                        <th className="w-24 px-2 py-2" />
                                    </tr>
                                </thead>
                                <tbody>
                                    {historial.map(h => (
                                        <tr key={h.id_pago} className="border-t align-top hover:bg-muted/30">
                                            <td className="px-2 py-2 whitespace-nowrap">{fmtFecha(h.fecha_cobro ?? h.fecha_resuelve)}</td>
                                            <td className="px-2 py-2 font-mono font-semibold">{h.nro_pedido}</td>
                                            <td className="px-2 py-2">
                                                <p className="max-w-[220px] truncate font-semibold" title={h.nombre_cliente ?? ''}>{h.nombre_cliente ?? '—'}</p>
                                                <p className="font-mono text-[10.5px] text-muted-foreground">{h.codigo_cliente}</p>
                                            </td>
                                            <td className="px-2 py-2">
                                                <button type="button" className="font-semibold text-primary underline-offset-2 hover:underline" onClick={() => setFoto(urlVoucher(h.ruta_voucher))}>
                                                    {MEDIO[h.medio] ?? h.medio}
                                                </button>
                                                <p className="text-[10.5px] text-muted-foreground">
                                                    {[h.numero_operacion && `Op. ${h.numero_operacion}`, h.fecha_operacion && fmtFecha(h.fecha_operacion)].filter(Boolean).join(' · ') || '—'}
                                                </p>
                                            </td>
                                            <td className="px-2 py-2 text-right font-mono font-semibold tabular-nums">S/ {money(h.importe ?? h.importe_pedido)}</td>
                                            <td className="px-2 py-2">
                                                {h.estado === 'COBRADO' ? (
                                                    <>
                                                        <p className="font-mono">{h.aplicado ?? '—'}</p>
                                                        {Number(h.anticipo ?? 0) > 0 && <p className="text-[10.5px] text-muted-foreground">Saldo a favor S/ {money(h.anticipo)}</p>}
                                                    </>
                                                ) : <p className="text-red-700 dark:text-red-400">{h.motivo}</p>}
                                            </td>
                                            <td className="px-2 py-2">
                                                <span className={`rounded px-1.5 py-0.5 text-[10.5px] font-semibold ${ESTADO[h.estado]?.clase}`}>{ESTADO[h.estado]?.texto}</span>
                                            </td>
                                            <td className="px-2 py-2 text-right">
                                                {h.estado === 'COBRADO' && (
                                                    <Button size="sm" variant="ghost" className="h-7 gap-1 text-xs" disabled={trabajando === h.id_pago} onClick={() => setRevertir(h)}>
                                                        <Undo2 className="h-3.5 w-3.5" /> Revertir
                                                    </Button>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </Card>
            )}

            <AlertDialog open={!!observar} onOpenChange={o => { if (!o) setObservar(null) }}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Observar el pago del pedido {observar?.pedidos ?? observar?.nro_pedido}</AlertDialogTitle>
                        <AlertDialogDescription>
                            El cliente verá el motivo en "Mis pedidos" y podrá subir otro voucher. El pedido sigue por autorizar
                            (anularlo lo decide gerencia).
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <Textarea value={motivo} onChange={e => setMotivo(e.target.value.slice(0, 300))} rows={3}
                              placeholder="Ej.: El depósito no figura en la cuenta / el importe no coincide" />
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={trabajando != null}>Cancelar</AlertDialogCancel>
                        <AlertDialogAction className="bg-red-600 hover:bg-red-700" disabled={trabajando != null}
                                           onClick={e => { e.preventDefault(); confirmarObservar() }}>
                            Observar pago
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <AlertDialog open={!!revertir} onOpenChange={o => { if (!o) setRevertir(null) }}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Revertir el cobro del pedido {revertir?.nro_pedido}</AlertDialogTitle>
                        <AlertDialogDescription>
                            Se borran la amortización de la factura, el saldo a favor (si lo hubo) y la línea DEP. WEB del voucher de caja.
                            El pago vuelve a "Verificado" para cobrarlo de nuevo.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={trabajando != null}>Cancelar</AlertDialogCancel>
                        <AlertDialogAction disabled={trabajando != null} onClick={e => { e.preventDefault(); confirmarRevertir() }}>
                            Revertir
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <AlertDialog open={!!foto} onOpenChange={o => { if (!o) setFoto(null) }}>
                <AlertDialogContent className="max-w-3xl">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Voucher</AlertDialogTitle>
                        <AlertDialogDescription asChild>
                            <a href={foto ?? '#'} target="_blank" rel="noreferrer" className="text-primary underline">Abrir en otra pestaña</a>
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {foto && <img src={foto} alt="Voucher" className="max-h-[70vh] w-full rounded-md object-contain" />}
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cerrar</AlertDialogCancel>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    )
}
