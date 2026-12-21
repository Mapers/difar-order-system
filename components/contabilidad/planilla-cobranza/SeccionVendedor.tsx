'use client'

import { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import {
    Select, SelectContent, SelectItem,
    SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
    Dialog, DialogContent, DialogHeader, DialogTitle,
    DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import {
    Send, Plus, ChevronDown, ChevronRight,
    CheckCircle2, AlertCircle,
    RefreshCw, FileText, Loader2, MapPin,
    X, Paperclip, Receipt, Trash2,
    Split, UserCog, Filter, Ban, Wallet, PiggyBank,
} from 'lucide-react'
import apiClient from '@/app/api/client'
import { toast } from '@/app/hooks/useToast'
import DetalleVendedor from './DetalleVendedor'
import EstadoPill from './EstadoPill'
import {
    CatalogosBanco, NuevoDetalle,
    PlanillaCabecera,
    PlanillaDetalle,
    TipoComprobante, VendedorInfo,
    ZonaOption
} from "@/app/types/planilla-types";
import {errorMontosPlanilla, fmtFecha, fmtMoney, fmtRel, totalDocumentos} from "@/lib/planilla.helper";
import { esExcedenteMinimo, observacionPorDefecto, ReglaExcedente } from '@/lib/conciliacionPlanilla'
import { obtenerInfoDepositos } from '@/components/contabilidad/planilla-cobranza/DepositosPlanilla'
import FormularioRegistro, { PreguntaConAyuda, RegistroConVouchers } from '@/components/contabilidad/planilla-cobranza/FormularioRegistro'
import {
    DepositoRegistro, DepositoServidor, ReciboEfectivo, VoucherCompartido,
    claveOp, compartidoDe, compartidoDelServidor, conSaldo, delCliente, errorImporteCobrado, mismaOperacion, quedanDe,
} from '@/lib/registroPlanilla'
import ZonaCombobox from "@/components/contabilidad/planilla-cobranza/ZonaComboBox";
import MiniTabla from "@/components/contabilidad/planilla-cobranza/Minitabla";
import {useAuth} from "@/context/authContext";
import { ClienteBusqueda } from "@/components/reporte/BuscadorClienteReporte"
import {publicApi} from "@/app/api/client";
import {Voucher, VouchersModal, vouchersUnicos} from "@/components/contabilidad/planilla-cobranza/VouchersModal";
import { ExportarPlanillaFormato } from "@/components/contabilidad/planilla-cobranza/ExportarPlanillaFormato";
import { fetchGetAllClients } from "@/app/api/takeOrders";


/** Varias zonas en la única `zona` de texto que guarda el backend: `HUARAZ / HUARMEY`. */
const MAX_ZONA = 100
const unirZonas = (zonas: string[]) => zonas.map(z => z.trim()).filter(Boolean).join(' / ')

const ESTADOS_FILTRO = [
    { v: 'todos',     t: 'Todos los estados' },
    { v: 'borrador',  t: 'Borrador' },
    { v: 'enviado',   t: 'Enviado' },
    { v: 'validado',  t: 'Aprobado' },
    { v: 'rechazado', t: 'Con observación' },
]

/** "Creada por <x>": la planilla la creó administración a nombre del vendedor. */
function BadgeCreadoPor({ nombre }: { nombre?: string | null }) {
    if (!nombre) return null
    return (
        <span className="inline-flex max-w-full items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[10px] font-medium text-violet-700 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-300">
            <UserCog className="h-3 w-3 shrink-0" />
            <span className="truncate">Creada por {nombre}</span>
        </span>
    )
}

interface Props {
    tiposComprobante: TipoComprobante[]
    bancos:           CatalogosBanco[]
    zones:            ZonaOption[]
    planillaActiva:   PlanillaCabecera | null
    detalle:          PlanillaDetalle[]
    onGenerarCorrelativo: (v: VendedorInfo, fecha: string, zona: string) => Promise<any>
    onLimpiar:            () => void
    onAgregarDetalle:     (id: number, reg: NuevoDetalle, vouchers: File[], opciones?: { silencioso?: boolean; alError?: (motivo: string) => void }) => Promise<any>
    onRecargarDetalle:    (id: number) => Promise<any>
    onEliminarDetalle:    (id_planilla: number, id_detalle: number, opciones?: { silencioso?: boolean }) => Promise<boolean>
    onEnviarPlanilla:     (id: number, v: VendedorInfo, decision?: { excedentes_no_aplicables: number[]; observacion_contabilidad?: string } | null) => Promise<any>
    misPlanillas:         PlanillaCabecera[]
    loadingMisPlanillas:  boolean
    onFetchMisPlanillas:  (params: { id_vendedor: number | string; estado?: string; fecha_desde?: string; fecha_hasta?: string }) => void
    onFetchDetalle:       (id: number) => Promise<{ planilla: any; detalle: PlanillaDetalle[] } | null>
    onReenviar:           (id: number, v: VendedorInfo, regs: NuevoDetalle[]) => Promise<any>
    onCargarBorrador:     (planilla: PlanillaCabecera, detalle: PlanillaDetalle[]) => void
    onEliminarPlanilla:   (id: number, v: VendedorInfo) => Promise<boolean>
    vendedorInfo: VendedorInfo
    /**
     * Administración crea la planilla a nombre del vendedor de `vendedorInfo`: clientes,
     * recibos, kardex y zonas son los de ese vendedor (no los del usuario de la sesión).
     */
    modoAdmin?: boolean
}

export default function SeccionVendedor({
                                            tiposComprobante, bancos, zones,
                                            planillaActiva, detalle,
                                            onGenerarCorrelativo, onLimpiar,
                                            onAgregarDetalle, onRecargarDetalle, onEliminarDetalle, onEnviarPlanilla,
                                            misPlanillas, loadingMisPlanillas, onFetchMisPlanillas,
                                            onFetchDetalle, onReenviar, onCargarBorrador, onEliminarPlanilla,
                                            vendedorInfo, modoAdmin = false,
                                        }: Props) {

    const [tab,     setTab]     = useState<'nueva' | 'mis'>('nueva')
    const [creando, setCreando] = useState(false)
    const [enviando, setEnviando] = useState(false)
    const [guardando, setGuardando] = useState(false)
    const [confirmOpen, setConfirmOpen] = useState(false)
    const [fechaRuta,  setFechaRuta]  = useState(new Date().toLocaleDateString('en-CA'))

    // --- Zonas: una o varias (las asignadas al vendedor, de la lista o escritas a mano) ---
    const [zonasElegidas, setZonasElegidas] = useState<string[]>([])
    const [zonaTexto,     setZonaTexto]     = useState('')
    const [misZonas,      setMisZonas]      = useState<ZonaOption[]>([])
    const codigoVendedor = vendedorInfo.codigo_vendedor ?? ''

    useEffect(() => {
        if (!codigoVendedor) { setMisZonas([]); return }
        let vivo = true
        apiClient.get('/rutas/seller-zone', { params: { seller: codigoVendedor } })
            .then(res => {
                const d = res.data?.data
                const lista: any[] = Array.isArray(d) ? d : Array.isArray(d?.data) ? d.data : []
                const ids = lista.map(z => String(z?.IdZona ?? '')).filter(Boolean)
                const asignadas = ids
                    .map(id => zones.find(z => String(z.IdZona) === id))
                    .filter((z): z is ZonaOption => !!z)
                if (vivo) setMisZonas(asignadas)
            })
            .catch(() => { if (vivo) setMisZonas([]) })
        return () => { vivo = false }
    }, [codigoVendedor, zones])

    const nombresMisZonas = useMemo(() => new Set(misZonas.map(z => String(z.NombreZona ?? '').toUpperCase())), [misZonas])
    const otrasZonas = zonasElegidas.filter(z => !nombresMisZonas.has(z))
    const zonaEscrita = zonaTexto.trim().toUpperCase()
    const zonaFinal = unirZonas([...zonasElegidas, ...(zonaEscrita && !zonasElegidas.includes(zonaEscrita) ? [zonaEscrita] : [])])

    const agregarZona = (z: string) => {
        const n = z.trim().toUpperCase()
        if (!n) return
        setZonasElegidas(prev => prev.includes(n) ? prev : [...prev, n])
        setZonaTexto('')
    }
    const alternarZona = (z: string) => {
        const n = z.toUpperCase()
        setZonasElegidas(prev => prev.includes(n) ? prev.filter(x => x !== n) : [...prev, n])
    }

    const { user } = useAuth()

    // Modo administración: el buscador lista los clientes del vendedor elegido.
    const [clientesVendedor, setClientesVendedor] = useState<ClienteBusqueda[] | undefined>(undefined)
    useEffect(() => {
        if (!modoAdmin) { setClientesVendedor(undefined); return }
        let vivo = true
        setClientesVendedor([])
        if (!codigoVendedor) return
        fetchGetAllClients(codigoVendedor, false, '')
            .then(res => {
                if (!vivo) return
                const todos: any[] = res.data?.data?.data || res.data?.data || []
                setClientesVendedor(todos.filter(c => Number(c.isMine) === 1))
            })
            .catch(() => { if (vivo) setClientesVendedor([]) })
        return () => { vivo = false }
    }, [modoAdmin, codigoVendedor])


    const [openRows,     setOpenRows]     = useState<Set<number>>(new Set())
    const [detalleCache, setDetalleCache] = useState<Record<number, PlanillaDetalle[]>>({})
    const [loadingDet,   setLoadingDet]   = useState<number | null>(null)
    const [editId,       setEditId]       = useState<number | null>(null)
    const [editRegs,     setEditRegs]     = useState<PlanillaDetalle[]>([])
    const [reenviando,   setReen]         = useState(false)

    const [vouchersModal, setVouchersModal] = useState<{ open: boolean; planilla: any }>({ open: false, planilla: null })

    const rechazadas = useMemo(
        () => misPlanillas.filter(p => p.estado === 'rechazado').length,
        [misPlanillas]
    )

    // --- Mis planillas: filtros por estado y fechas ---
    const [filtroEstado, setFiltroEstado] = useState('todos')
    const [filtroDesde,  setFiltroDesde]  = useState('')
    const [filtroHasta,  setFiltroHasta]  = useState('')
    const hayFiltros = filtroEstado !== 'todos' || !!filtroDesde || !!filtroHasta

    const cargarMisPlanillas = useCallback(() => {
        onFetchMisPlanillas({
            id_vendedor: vendedorInfo.id_vendedor,
            estado:      filtroEstado === 'todos' ? undefined : filtroEstado,
            fecha_desde: filtroDesde || undefined,
            fecha_hasta: filtroHasta || undefined,
        })
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [vendedorInfo.id_vendedor, filtroEstado, filtroDesde, filtroHasta])

    useEffect(() => { cargarMisPlanillas() }, [cargarMisPlanillas])

    // "Creada por": planillas que administración creó a nombre del vendedor. Si falla, no se muestra.
    const [creadoPor, setCreadoPor] = useState<Record<number, string>>({})
    useEffect(() => {
        let vivo = true
        apiClient.get('/planilla-cobranza/creado-por', { params: { id_vendedor: vendedorInfo.id_vendedor } })
            .then(res => {
                const d = res.data?.data
                const lista: any[] = Array.isArray(d?.data) ? d.data : Array.isArray(d) ? d : []
                const m: Record<number, string> = {}
                lista.forEach(x => { if (x?.id_planilla != null && x?.creado_por) m[Number(x.id_planilla)] = String(x.creado_por) })
                if (vivo) setCreadoPor(m)
            })
            .catch(() => { /* silencioso */ })
        return () => { vivo = false }
    }, [vendedorInfo.id_vendedor, misPlanillas, planillaActiva?.id_planilla])
    const creadorDe = (p: PlanillaCabecera | null) => p ? (p.creado_por || creadoPor[p.id_planilla] || null) : null

    const handleCrear = async () => {
        if (!fechaRuta || !zonaFinal) {
            toast({ title: 'Campos requeridos', description: 'Completa fecha de ruta y zona.', variant: 'warning' })
            return
        }
        if (zonaFinal.length > MAX_ZONA) {
            toast({ title: 'Demasiadas zonas', description: `La zona admite hasta ${MAX_ZONA} caracteres. Quita alguna.`, variant: 'warning' })
            return
        }
        setCreando(true)
        const p = await onGenerarCorrelativo(vendedorInfo, fechaRuta, zonaFinal)
        setCreando(false)
        if (p) { setZonasElegidas([]); setZonaTexto('') }
    }

    const descBanco = (cod?: string | null) => bancos.find(b => b.CodigoEntidadFinanciera === cod)?.DescripcionEntidadFinanciera
    const idPlanilla = planillaActiva?.id_planilla ?? null
    const aviso = (texto: string) => toast({ description: texto })

    // --- Formulario "Nuevo registro" (el mismo de la app): se vuelve a montar en blanco con cada registro ---
    const [formKey, setFormKey] = useState(0)
    const [formInicio, setFormInicio] = useState<{ compartido?: VoucherCompartido<File> | null; recibo?: ReciboEfectivo<File> | null }>({})
    const formRef = useRef<HTMLDivElement>(null)
    const [formConDatos, setFormConDatos] = useState(false)
    const abrirFormulario = (inicio: { compartido?: VoucherCompartido<File> | null; recibo?: ReciboEfectivo<File> | null } = {}) => {
        setFormInicio(inicio)
        setFormKey(k => k + 1)
        if (inicio.compartido || inicio.recibo) setTimeout(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
    }
    /** Lo que falta por ofrecer después de un registro: cada depósito con sobrante y el recibo en efectivo. */
    type Paso = { tipo: 'deposito'; d: DepositoRegistro<File> } | { tipo: 'recibo'; rec: ReciboEfectivo<File> }
    const cola = useRef<Paso[]>([])
    /** Deja el formulario del registro en blanco y olvida lo que faltaba ofrecer. */
    const reiniciarFormulario = () => { cola.current = []; abrirFormulario() }

    /** Registros de la planilla al instante (el estado de la página llega un render después). */
    const regsRef = useRef<PlanillaDetalle[]>(detalle)
    regsRef.current = detalle

    // --- Vouchers de la planilla en curso: lo que queda de cada uno y los marcados como excedente no aplicable ---
    const porAsignarRef = useRef<Record<number, DepositoRegistro<File>[]>>({})
    const noAplicablesRef = useRef<Record<number, Set<string>>>({})
    const [, repintar] = useState(0)
    const porAsignar = idPlanilla != null ? porAsignarRef.current[idPlanilla] ?? [] : []
    const noAplicables = idPlanilla != null ? noAplicablesRef.current[idPlanilla] ?? new Set<string>() : new Set<string>()
    const ponPorAsignar = (lista: DepositoRegistro<File>[]) => {
        if (idPlanilla == null) return
        porAsignarRef.current = { ...porAsignarRef.current, [idPlanilla]: lista }
        repintar(n => n + 1)
    }
    const ponNoAplicables = (s: Set<string>) => {
        if (idPlanilla == null) return
        noAplicablesRef.current = { ...noAplicablesRef.current, [idPlanilla]: s }
        repintar(n => n + 1)
    }
    const leerPorAsignar = () => idPlanilla != null ? porAsignarRef.current[idPlanilla] ?? [] : []
    const leerNoAplicables = () => idPlanilla != null ? noAplicablesRef.current[idPlanilla] ?? new Set<string>() : new Set<string>()

    // Depósitos de la planilla según el servidor: se vuelven a leer cada vez que cambian los registros.
    const [depositosSrv, setDepositosSrv] = useState<DepositoServidor[]>([])
    useEffect(() => {
        if (idPlanilla == null) { setDepositosSrv([]); return }
        let vivo = true
        obtenerInfoDepositos(idPlanilla)
            .then(r => { if (vivo) setDepositosSrv(r.depositos as unknown as DepositoServidor[]) })
            .catch(() => { if (vivo) setDepositosSrv([]) })
        return () => { vivo = false }
    }, [idPlanilla, detalle])

    /** Los vouchers de la planilla en curso: lo que quede de cada uno se ve en "Saldo de vouchers por asignar". */
    const recordarDepositos = (nuevos: DepositoRegistro<File>[]) => {
        if (nuevos.length === 0) return
        const clave = (d: DepositoRegistro<File>) => `${d.cod_banco}|${d.operacion.trim()}`
        const claves = new Set(nuevos.map(clave))
        ponPorAsignar([...leerPorAsignar().filter(d => !claves.has(clave(d))), ...nuevos])
    }
    const sinDeposito = (v: VoucherCompartido<File>) =>
        leerPorAsignar().filter(d => !(d.cod_banco === v.cod_banco && d.operacion.trim() === v.numero_operacion.trim()))

    /**
     * El sobrante mínimo del depósito queda como excedente no aplicable: sale de "por asignar" y al enviar la planilla
     * llega preseleccionado (con la observación para Contabilidad).
     */
    const marcarNoAplicable = (v: VoucherCompartido<File>) => {
        ponNoAplicables(new Set([...leerNoAplicables(), claveOp(v.numero_operacion)]))
        ponPorAsignar(sinDeposito(v))
        aviso(`Los ${fmtMoney(quedanDe(v))} del depósito Op. ${v.numero_operacion} quedan como excedente no aplicable: `
            + 'al enviar la planilla van con una observación para Contabilidad (ahí puedes cambiar la decisión).')
    }

    const dejarDeposito = (v: VoucherCompartido<File>) => {
        const marcas = new Set(leerNoAplicables())
        marcas.delete(claveOp(v.numero_operacion))
        ponNoAplicables(marcas)
        ponPorAsignar(sinDeposito(v))
        aviso(v.asignado <= 0.009
            ? `El voucher Op. ${v.numero_operacion} no se usó y no quedó guardado: para usarlo, súbelo de nuevo en otra factura.`
            : delCliente(v)
                ? `Los ${fmtMoney(quedanDe(v))} del depósito Op. ${v.numero_operacion} quedan como saldo a favor de `
                    + `${v.nombre_cliente ?? 'el cliente'}: se ofrecerán al cobrarle otra factura.`
                : `Los ${fmtMoney(quedanDe(v))} del voucher Op. ${v.numero_operacion} quedan como saldo del depósito `
                    + '(los ves en "Saldo dejado en depósitos"): para usarlos, sube el mismo voucher en otra factura.')
    }

    /** Diálogos que esperan la respuesta (como los de la app). */
    const [errorDlg, setErrorDlg] = useState<{ texto: string; cerrar: () => void } | null>(null)
    const mostrarError = (texto: string) => new Promise<void>(cerrar => setErrorDlg({ texto, cerrar }))
    const [reciboDlg, setReciboDlg] = useState<{ rec: ReciboEfectivo<File>; responder: (si: boolean) => void } | null>(null)
    const preguntarOtraFacturaRecibo = (rec: ReciboEfectivo<File>) => new Promise<boolean>(responder => setReciboDlg({ rec, responder }))

    /** Error de un alta que guardó solo parte de los registros (varios vouchers). */
    const errorParcial = useRef<string | null>(null)

    /**
     * Guarda lo que devuelve el formulario (el registro y, con varios vouchers, uno más por depósito). Devuelve el motivo
     * si el servidor no aceptó nada (el formulario sigue con lo escrito); si se guardó parte, deja el motivo en
     * `errorParcial` y el formulario termina (lo guardado ya está en la planilla).
     */
    const guardarRegistro = async (r: RegistroConVouchers): Promise<string | null> => {
        if (!planillaActiva) return 'No se pudo agregar el registro.'
        const id = planillaActiva.id_planilla
        errorParcial.current = null
        setGuardando(true)
        // Este registro y, si se escanearon varios vouchers, uno más por cada depósito.
        const todos = [{ registro: r.registro, files: r.files }, ...r.adicionales]
        const error = { motivo: null as string | null }
        let agregados = 0
        for (const x of todos) {
            const nuevo = await onAgregarDetalle(id, x.registro, x.files, { silencioso: true, alError: m => { error.motivo = m } })
            if (!nuevo) break
            agregados++
            if (nuevo.id_detalle != null) regsRef.current = [...regsRef.current, nuevo]
        }
        if (agregados === todos.length) {
            setGuardando(false)
            const n = r.files.length
            aviso(todos.length > 1
                ? `${todos.length} registros agregados (uno por depósito): ${r.registro.nombre_cliente} — `
                    + todos.map(x => fmtMoney(x.registro.importe_cobrado)).join(' + ')
                : r.registro.medio_cobro === 'EFECTIVO'
                    ? `Registro agregado (efectivo): ${r.registro.nombre_cliente} — ${fmtMoney(r.registro.importe_cobrado)} · recibo ${r.registro.numero_recibo}`
                    : `Registro agregado: ${r.registro.nombre_cliente} — ${fmtMoney(r.registro.importe)}${n === 0 ? '' : ` · ${n} voucher${n === 1 ? '' : 's'}`}`)
            return null
        }
        const motivo = error.motivo ?? 'No se pudo agregar el registro.'
        if (agregados === 0) { setGuardando(false); return motivo }
        // Algunos depósitos ya quedaron: se muestra la planilla al día y el formulario termina (no se repiten).
        try {
            const det = await onRecargarDetalle(id)
            if (Array.isArray(det)) regsRef.current = det
        } catch { /* se queda con lo que ya se veía */ }
        setGuardando(false)
        errorParcial.current = `Se agregaron ${agregados} de ${todos.length} registros. ${motivo}`
        return null
    }

    /** Sigue con lo que faltaba ofrecer: el siguiente depósito con sobrante o el recibo en efectivo. */
    const avanzar = async () => {
        while (cola.current.length > 0) {
            const paso = cola.current.shift()!
            if (paso.tipo === 'deposito') {
                // Lo ya registrado incluye lo asignado antes.
                const v = compartidoDe(paso.d, regsRef.current)
                if (quedanDe(v) <= 0.009) continue
                return abrirFormulario({ compartido: v })
            }
            if (await preguntarOtraFacturaRecibo(paso.rec)) return abrirFormulario({ recibo: paso.rec })
        }
        abrirFormulario()
    }

    /**
     * El registro ya se guardó. Si el vendedor eligió usar lo que sobra de sus vouchers, se abre de inmediato la
     * siguiente factura (del mismo u otro cliente) con el mismo voucher; un recibo en efectivo puede cubrir otras
     * facturas del MISMO cliente: se ofrece agregarlas con el mismo recibo.
     */
    const alRegistroListo = async (r: RegistroConVouchers) => {
        const err = errorParcial.current
        errorParcial.current = null
        if (err) await mostrarError(err)
        recordarDepositos(r.depositos)
        if (r.excedenteNoAplicable) {
            for (const d of r.depositos) {
                const v = compartidoDe(d, regsRef.current)
                if (esExcedenteMinimo(quedanDe(v))) marcarNoAplicable(v)
            }
        }
        cola.current = [
            ...(r.asignarExcedente ? r.depositos.map((d): Paso => ({ tipo: 'deposito', d })) : []),
            ...(r.reciboEfectivo ? [{ tipo: 'recibo', rec: r.reciboEfectivo } as Paso] : []),
            ...cola.current,
        ]
        avanzar()
    }

    /** Usa en otra factura lo que queda de un depósito (sin subir el voucher de nuevo). */
    const usarCompartido = (v: VoucherCompartido<File>) => abrirFormulario({ compartido: v })

    // --- Eliminar un registro ---
    const [regAEliminar, setRegAEliminar] = useState<PlanillaDetalle | null>(null)
    /**
     * Al eliminar un registro, su voucher deja de ofrecerse en "por asignar" si ya no respalda ningún otro registro
     * (era un voucher equivocado: el servidor también lo descarta). Devuelve su N° de operación si se descartó.
     */
    const descartarVoucherSinUso = (eliminado: PlanillaDetalle, quedan: PlanillaDetalle[]) => {
        const op = (eliminado.numero_operacion ?? '').trim()
        if (!op) return null
        if (quedan.some(r => mismaOperacion(r.numero_operacion ?? '', op))) return null
        const antes = leerPorAsignar()
        const despues = antes.filter(x => !mismaOperacion(x.operacion, op))
        if (despues.length === antes.length) return null
        ponPorAsignar(despues)
        return op
    }
    const confirmarEliminarRegistro = async () => {
        if (!planillaActiva || !regAEliminar) return
        const d = regAEliminar
        setRegAEliminar(null)
        const ok = await onEliminarDetalle(planillaActiva.id_planilla, d.id_detalle, { silencioso: true })
        if (!ok) return
        const quedan = regsRef.current.filter(r => r.id_detalle !== d.id_detalle)
        regsRef.current = quedan
        const descartado = descartarVoucherSinUso(d, quedan)
        aviso(descartado == null ? 'Registro eliminado.' : `Registro eliminado. El voucher Op. ${descartado} ya no respalda ningún registro: se descartó.`)
    }

    // --- Enviar la planilla ---
    // Regla: lo que sobra de un depósito DEL VENDEDOR se reparte antes de enviar; solo un mínimo que ya no se puede
    // aplicar (hasta S/ 0.50, redondeo del depósito) se declara como excedente no aplicable. Lo del CLIENTE queda a su
    // favor o, si el vendedor lo decide, también se declara no aplicable. El servidor lo vuelve a revisar al enviar.
    interface Sobrante { id_deposito: number | null; operacion: string; saldo: number; delCliente: boolean; cliente: string | null }
    const [bloqueoEnvio, setBloqueoEnvio] = useState<{ pendientes: Sobrante[]; regla: ReglaExcedente | null } | null>(null)
    const [envio, setEnvio] = useState<{ candidatos: Sobrante[]; regla: ReglaExcedente | null } | null>(null)
    const [clienteNoAplicable, setClienteNoAplicable] = useState<number[]>([])
    const [obsContable, setObsContable] = useState('')
    const [obsEditada, setObsEditada] = useState(false)
    const declarados = (envio?.candidatos ?? []).filter(x => !x.delCliente || clienteNoAplicable.includes(x.id_deposito!))
    const totalNoAplicable = Math.round(declarados.reduce((s, x) => s + Math.round(x.saldo * 100), 0)) / 100
    useEffect(() => {
        if (!obsEditada) setObsContable(declarados.length ? observacionPorDefecto(declarados, envio?.regla?.cuenta) : '')
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [envio, clienteNoAplicable, obsEditada])

    const handleSolicitar = async () => {
        if (!planillaActiva) return
        if (detalle.length === 0) return aviso('Agrega al menos un registro antes de enviar.')
        // Depósitos con sobrante sin aplicar: los del servidor (recién consultados, con su id) y los vouchers por asignar
        // de esta sesión que aún no están en el servidor. Si el servidor no responde, se sigue con lo local.
        const sobrantes: Sobrante[] = []
        let regla: ReglaExcedente | null = null
        try {
            const info = await obtenerInfoDepositos(planillaActiva.id_planilla)
            regla = info.regla
            const lista = info.depositos as unknown as DepositoServidor[]
            for (const d of lista) {
                if (conSaldo(d)) {
                    sobrantes.push({ id_deposito: d.id_deposito, operacion: d.numero_operacion ?? '', saldo: Number(d.por_distribuir),
                                     delCliente: d.titular === 'CLIENTE', cliente: d.nombre_cliente ?? d.codigo_cliente ?? null })
                }
            }
            setDepositosSrv(lista)
        } catch { /* el servidor vuelve a revisar al enviar */ }
        for (const d of leerPorAsignar()) {
            const v = compartidoDe(d, regsRef.current)
            if (quedanDe(v) > 0.009 && !sobrantes.some(x => mismaOperacion(x.operacion, v.numero_operacion))) {
                sobrantes.push({ id_deposito: null, operacion: v.numero_operacion, saldo: quedanDe(v), delCliente: delCliente(v), cliente: v.nombre_cliente ?? null })
            }
        }
        const cabe = (sobra: number) => { const c = Math.round(sobra * 100); return !!regla && c > 0 && c <= Math.round(regla.maximo * 100) }
        const declarable = (x: Sobrante) => x.id_deposito != null && cabe(x.saldo)
        const pendientes = sobrantes.filter(x => !x.delCliente && !declarable(x))
        if (pendientes.length > 0) return setBloqueoEnvio({ pendientes, regla })
        const candidatos = sobrantes.filter(declarable)
        setEnvio({ candidatos, regla })
        // Lo que el vendedor ya marcó no aplicable llega preseleccionado (se puede cambiar aquí).
        const marcados = leerNoAplicables()
        setClienteNoAplicable(candidatos.filter(x => x.delCliente && marcados.has(claveOp(x.operacion))).map(x => x.id_deposito!))
        setObsEditada(false)
        setConfirmOpen(true)
    }

    const handleConfirmar = async () => {
        if (!planillaActiva) return
        setConfirmOpen(false)
        setEnviando(true)
        const decision = envio?.regla
            ? { excedentes_no_aplicables: declarados.map(x => x.id_deposito!), ...(declarados.length ? { observacion_contabilidad: obsContable.trim() } : {}) }
            : null
        const p = await onEnviarPlanilla(planillaActiva.id_planilla, vendedorInfo, decision)
        if (p) {
            ponNoAplicables(new Set())
            cargarMisPlanillas()
            reiniciarFormulario()
            onLimpiar()
            setTab('mis')
        }
        setEnviando(false)
    }


    const toggleRow = async (planilla: PlanillaCabecera) => {
        const id = planilla.id_planilla
        const wasOpen = openRows.has(id)
        setOpenRows(prev => { const n = new Set(prev); wasOpen ? n.delete(id) : n.add(id); return n })
        if (!wasOpen && !detalleCache[id]) {
            setLoadingDet(id)
            const res = await onFetchDetalle(id)
            if (res?.detalle) setDetalleCache(prev => ({ ...prev, [id]: res.detalle }))
            setLoadingDet(null)
        }
    }

    const handleIniciarEdicion = async (planilla: PlanillaCabecera) => {
        const id = planilla.id_planilla
        let regs = detalleCache[id]
        if (!regs) {
            setLoadingDet(id)
            const res = await onFetchDetalle(id)
            regs = res?.detalle ?? []
            setDetalleCache(prev => ({ ...prev, [id]: regs! }))
            setLoadingDet(null)
        }
        setEditRegs([...regs])
        setEditId(id)
        setOpenRows(prev => { const n = new Set(prev); n.add(id); return n })
        toast({ title: 'Modo edición activado', description: 'Modifica los campos y reenvía.' })
    }

    const handleCancelarEdicion = () => { setEditId(null); setEditRegs([]) }

    const handleEditarBorrador = async (planilla: PlanillaCabecera) => {
        const id = planilla.id_planilla
        let regs = detalleCache[id]
        if (!regs) {
            setLoadingDet(id)
            const res = await onFetchDetalle(id)
            regs = res?.detalle ?? []
            setDetalleCache(prev => ({ ...prev, [id]: regs! }))
            setLoadingDet(null)
        }
        reiniciarFormulario()
        onCargarBorrador(planilla, regs)
        setTab('nueva')
        toast({ title: 'Planilla cargada', description: `Editando ${planilla.numero_planilla}` })
    }

    const [aEliminar,  setAEliminar]  = useState<PlanillaCabecera | null>(null)
    const [eliminando, setEliminando] = useState(false)
    const handleEliminarPlanilla = async () => {
        if (!aEliminar) return
        setEliminando(true)
        const ok = await onEliminarPlanilla(aEliminar.id_planilla, vendedorInfo)
        setEliminando(false)
        if (!ok) return
        // Si estaba abierta en "Nueva planilla", se cierra junto con lo que se estaba llenando.
        if (planillaActiva?.id_planilla === aEliminar.id_planilla) {
            reiniciarFormulario()
            onLimpiar()
        }
        setOpenRows(prev => { const n = new Set(prev); n.delete(aEliminar.id_planilla); return n })
        setAEliminar(null)
        cargarMisPlanillas()
    }

    const CAMPOS_EDITABLES: (keyof PlanillaDetalle)[] = [
        'codigo_cliente', 'nombre_cliente', 'tipo_documento', 'serie', 'numero_doc', 'importe',
        'numero_recibo', 'importe_cobrado', 'cod_banco', 'fecha_deposito', 'numero_operacion',
    ]

    const handleReenviar = async () => {
        if (!editId) return
        const originales = detalleCache[editId] ?? []
        for (let i = 0; i < editRegs.length; i++) {
            const r = editRegs[i]
            const doc = `${r.serie ?? ''}-${r.numero_doc ?? ''}`
            const errCob = errorImporteCobrado(Number(r.importe), Number(r.importe_cobrado))
            if (errCob) {
                toast({ title: `Fila ${i + 1}: importe cobrado`, description: `${doc} · ${errCob}`, variant: 'warning' })
                return
            }
            // Las filas corregidas deben quedar completas, como un registro nuevo.
            const orig = originales.find(o => o.id_detalle === r.id_detalle)
            const editada = !orig || CAMPOS_EDITABLES.some(k => String(orig[k] ?? '') !== String(r[k] ?? ''))
            if (!editada) continue
            const falta = [
                ...(!String(r.nombre_cliente ?? '').trim() ? ['cliente'] : []),
                ...(!r.tipo_documento ? ['tipo de documento'] : []),
                ...(!(Number(r.importe) > 0) ? ['importe'] : []),
                ...(!r.cod_banco ? ['banco'] : []),
                ...(!r.fecha_deposito ? ['fecha de depósito'] : []),
                ...(!String(r.numero_operacion ?? '').trim() ? ['N° de operación'] : []),
            ]
            if (falta.length > 0) {
                toast({ title: `Fila ${i + 1}: datos incompletos`, description: `${doc} · Completa ${falta.join(', ')}.`, variant: 'warning' })
                return
            }
        }
        // La misma factura en varias filas tampoco puede pasar su saldo (el servidor también lo rechaza).
        const errMontos = errorMontosPlanilla([], editRegs)
        if (errMontos) {
            toast({ title: 'Los importes no cuadran', description: errMontos, variant: 'destructive' })
            return
        }
        setReen(true)
        const res = await onReenviar(editId, vendedorInfo, editRegs.map(r => ({
            id_detalle:       r.id_detalle,
            codigo_cliente:   r.codigo_cliente   || undefined,
            nombre_cliente:   r.nombre_cliente,
            tipo_documento:   r.tipo_documento,
            serie:            r.serie            || undefined,
            numero_doc:       r.numero_doc       || undefined,
            importe:          Number(r.importe),
            numero_recibo:    r.numero_recibo    || undefined,
            importe_cobrado:  Number(r.importe_cobrado),
            cod_banco:        r.cod_banco        || undefined,
            desc_banco:       descBanco(r.cod_banco) || r.desc_banco || undefined,
            fecha_deposito:   r.fecha_deposito ? String(r.fecha_deposito).slice(0, 10) : undefined,
            numero_operacion: r.numero_operacion || undefined,
        })))
        setReen(false)
        if (!res) return
        setDetalleCache(prev => { const n = { ...prev }; delete n[editId]; return n })
        setEditId(null)
        setEditRegs([])
        cargarMisPlanillas()
    }

    const ocupado = guardando || enviando
    // En la app el formulario abierto tapa la planilla: aquí, con un registro a medio llenar, no se abre otro encima.
    const registroAbierto = !!(formInicio.compartido || formInicio.recibo) || cola.current.length > 0 || formConDatos
    const pistaRegistroAbierto = registroAbierto ? 'Termina o limpia el registro que estás llenando para usar este saldo.' : undefined
    // Lo que queda de cada voucher de la planilla en curso.
    const vouchersPorAsignar = porAsignar.map(d => compartidoDe(d, detalle)).filter(v => quedanDe(v) > 0.009)
    const saldosDejados = depositosSrv.filter(d => conSaldo(d) && !porAsignar.some(x => mismaOperacion(x.operacion, d.numero_operacion)))


    return (
        <div className="space-y-4">

            {/* Parte de los registros (varios vouchers) no se guardó. */}
            <Dialog open={!!errorDlg} onOpenChange={v => { if (!v && errorDlg) { errorDlg.cerrar(); setErrorDlg(null) } }}>
                <DialogContent className="max-w-sm" data-guia="error-registro">
                    <DialogHeader className="items-center text-center">
                        <AlertCircle className="mx-auto h-9 w-9 text-red-700" />
                        <DialogTitle className="text-center">No se pudo agregar todo</DialogTitle>
                        <DialogDescription className="text-left">{errorDlg?.texto}</DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button className="bg-sky-600 text-white hover:bg-sky-700" onClick={() => { errorDlg?.cerrar(); setErrorDlg(null) }}>Entendido</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Un recibo en efectivo puede cubrir otras facturas del MISMO cliente. */}
            <Dialog open={!!reciboDlg} onOpenChange={v => { if (!v && reciboDlg) { reciboDlg.responder(false); setReciboDlg(null) } }}>
                <DialogContent className="max-w-sm" data-guia="recibo-otra-factura">
                    <DialogHeader className="items-center text-center">
                        <Receipt className="mx-auto h-9 w-9 text-sky-600" />
                        <DialogTitle className="text-center">¿El recibo cubre otra factura?</DialogTitle>
                        <DialogDescription className="text-left">
                            Si el recibo {reciboDlg?.rec.numero} también pagó otra factura de {reciboDlg?.rec.nombre_cliente}, agrégala con el mismo recibo.{' '}
                            Un recibo solo cubre facturas del mismo cliente.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="gap-2">
                        <Button variant="ghost" data-guia="recibo-otra-factura-no" onClick={() => { reciboDlg?.responder(false); setReciboDlg(null) }}>No, terminar</Button>
                        <Button data-guia="recibo-otra-factura-si" className="gap-1.5 bg-sky-600 text-white hover:bg-sky-700"
                                onClick={() => { reciboDlg?.responder(true); setReciboDlg(null) }}>
                            <Plus className="h-4 w-4" /> Agregar otra factura
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Lo que sobra de un depósito del vendedor debe quedar aplicado antes de enviar. */}
            <Dialog open={!!bloqueoEnvio} onOpenChange={v => { if (!v) setBloqueoEnvio(null) }}>
                <DialogContent className="max-w-md" data-guia="envio-bloqueado-saldo">
                    <DialogHeader className="items-center text-center">
                        <Ban className="mx-auto h-9 w-9 text-red-700" />
                        <DialogTitle className="text-center">Falta aplicar saldo</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-1.5 text-sm">
                        {bloqueoEnvio?.pendientes.map(x => (
                            <p key={x.operacion} className="font-semibold">• Depósito Op. {x.operacion}: {fmtMoney(x.saldo)} sin aplicar.</p>
                        ))}
                        <p className="pt-1.5">
                            Lo que depositaste debe quedar repartido en las facturas de esta planilla. Asígnalo a otra factura{' '}
                            (sube el mismo voucher en ese registro) o corrige el importe antes de enviar.
                            {bloqueoEnvio?.regla ? ` Solo un sobrante de hasta ${fmtMoney(bloqueoEnvio.regla.maximo)} que ya no se pueda aplicar se declara como excedente no aplicable.` : ''}
                        </p>
                    </div>
                    <DialogFooter>
                        <Button className="bg-sky-600 text-white hover:bg-sky-700" onClick={() => setBloqueoEnvio(null)}>Entendido</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={!!regAEliminar} onOpenChange={v => { if (!v) setRegAEliminar(null) }}>
                <DialogContent className="max-w-sm">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-red-100 text-red-600">
                                <Trash2 className="h-4 w-4" />
                            </span>
                            Eliminar registro
                        </DialogTitle>
                        <DialogDescription>
                            {regAEliminar?.nombre_cliente} — {fmtMoney(regAEliminar?.importe_cobrado)}
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="gap-2">
                        <Button variant="outline" onClick={() => setRegAEliminar(null)}>Cancelar</Button>
                        <Button className="gap-1.5 bg-red-600 text-white hover:bg-red-700" onClick={confirmarEliminarRegistro} disabled={guardando || enviando}>
                            <Trash2 className="h-4 w-4" /> Eliminar
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Send className="h-5 w-5 text-emerald-600" /> Confirmar envío
                        </DialogTitle>
                        <DialogDescription>
                            {envio?.candidatos.length ? (
                                <>Planilla {planillaActiva?.numero_planilla}: {detalle.length} registro{detalle.length !== 1 ? 's' : ''} por{' '}
                                {fmtMoney(detalle.reduce((s, r) => s + Number(r.importe_cobrado), 0))}.</>
                            ) : (
                                <>
                                    Estás a punto de enviar la planilla{' '}
                                    <strong>{planillaActiva?.numero_planilla}</strong> con{' '}
                                    <strong>{detalle.length} registro{detalle.length !== 1 ? 's' : ''}</strong>{' '}
                                    por un total de{' '}
                                    <strong>{fmtMoney(detalle.reduce((s, r) => s + Number(r.importe_cobrado), 0))}</strong>.
                                    <br /><br />
                                    Una vez enviada <strong>no podrás modificarla</strong>. ¿Deseas continuar?
                                </>
                            )}
                        </DialogDescription>
                    </DialogHeader>
                    {!!envio?.candidatos.length && (
                        <div className="space-y-2 text-sm" data-guia="envio-excedentes">
                            <p className="font-semibold">Sobrantes de depósitos</p>
                            {envio.candidatos.map(x => (
                                <div key={x.id_deposito} className="rounded-lg border px-3 py-2">
                                    <p className="font-mono font-bold">Op. {x.operacion} · {fmtMoney(x.saldo)}</p>
                                    <p className="text-xs text-muted-foreground">{x.delCliente ? `Depósito del cliente ${x.cliente ?? ''}` : 'Depósito del vendedor'}</p>
                                    {x.delCliente ? (
                                        <div className="mt-1 flex flex-wrap gap-3 text-xs">
                                            <label className="inline-flex items-center gap-1.5">
                                                <input type="radio" checked={!clienteNoAplicable.includes(x.id_deposito!)}
                                                       onChange={() => setClienteNoAplicable(l => l.filter(i => i !== x.id_deposito))} />
                                                Saldo a favor del cliente
                                            </label>
                                            <label className="inline-flex items-center gap-1.5">
                                                <input type="radio" checked={clienteNoAplicable.includes(x.id_deposito!)}
                                                       onChange={() => setClienteNoAplicable(l => [...l, x.id_deposito!])} />
                                                Excedente no aplicable
                                            </label>
                                        </div>
                                    ) : (
                                        <p className="mt-1 text-xs font-semibold text-sky-700 dark:text-sky-400">Excedente no aplicable: ya no se puede repartir en otra factura.</p>
                                    )}
                                </div>
                            ))}
                            {declarados.length > 0 ? (
                                <>
                                    <p className="font-semibold text-sky-700 dark:text-sky-400">Total excedente no aplicable: {fmtMoney(totalNoAplicable)}</p>
                                    <label className="block text-xs font-semibold">Observación para Contabilidad</label>
                                    <textarea className="w-full rounded-md border bg-background p-2 text-xs" rows={4} maxLength={500}
                                              value={obsContable} onChange={ev => { setObsEditada(true); setObsContable(ev.target.value) }} />
                                    <p className="text-[11px] text-muted-foreground">Hasta S/ {(envio.regla?.maximo ?? 0.5).toFixed(2)} por depósito (el servidor lo revisa).</p>
                                </>
                            ) : (
                                <p className="text-xs text-muted-foreground">Sin excedentes no aplicables: se envía normal, sin observación.</p>
                            )}
                            <p className="font-semibold">Una vez enviada no podrás modificarla.</p>
                        </div>
                    )}
                    <DialogFooter className="gap-2">
                        <Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={enviando}>
                            Cancelar
                        </Button>
                        <Button
                            onClick={handleConfirmar}
                            className="bg-emerald-600 hover:bg-emerald-700 gap-1.5"
                            disabled={enviando}
                        >
                            {enviando
                                ? <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                : <Send className="h-4 w-4 mr-2" />}
                            Sí, enviar planilla
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={!!aEliminar} onOpenChange={v => { if (!v && !eliminando) setAEliminar(null) }}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-red-100 text-red-600">
                                <Trash2 className="h-4 w-4" />
                            </span>
                            ¿Eliminar la planilla {aEliminar?.numero_planilla}?
                        </DialogTitle>
                        <DialogDescription>
                            Se borrará la planilla con todos sus registros y vouchers. Esta acción no se puede deshacer.
                        </DialogDescription>
                    </DialogHeader>
                    {aEliminar && (
                        <div className="grid grid-cols-3 gap-2 rounded-lg border bg-muted/40 p-3 text-xs">
                            <div><p className="text-muted-foreground">Fecha</p><p className="font-medium">{fmtFecha(aEliminar.fecha_ruta)}</p></div>
                            <div><p className="text-muted-foreground">Zona</p><p className="truncate font-medium">{aEliminar.zona || '—'}</p></div>
                            <div><p className="text-muted-foreground">Registros</p><p className="font-medium">{detalleCache[aEliminar.id_planilla]?.length ?? (aEliminar as any).total_registros ?? 0}</p></div>
                        </div>
                    )}
                    <DialogFooter>
                        <Button variant="outline" disabled={eliminando} onClick={() => setAEliminar(null)}>Cancelar</Button>
                        <Button className="gap-1.5 bg-red-600 text-white hover:bg-red-700" disabled={eliminando} onClick={handleEliminarPlanilla}>
                            {eliminando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} Sí, eliminar
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <div className="flex bg-background border border-border rounded-lg overflow-hidden shadow-sm">
                {[
                    { id: 'nueva', label: 'Nueva planilla' },
                    { id: 'mis',   label: modoAdmin ? 'Planillas del vendedor' : 'Mis planillas', badge: rechazadas },
                ].map(t => (
                    <button
                        key={t.id}
                        onClick={() => setTab(t.id as any)}
                        className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold
                            whitespace-nowrap transition-all border-b-2
                            ${tab === t.id
                            ? 'text-sky-700 border-sky-600 bg-sky-50/50'
                            : 'text-muted-foreground border-transparent hover:text-sky-600'}`}
                    >
                        {t.label}
                        {t.badge ? (
                            <span className="bg-red-500 text-white text-[9px] font-bold rounded-full w-4 h-4 flex items-center justify-center">
                                {t.badge}
                            </span>
                        ) : null}
                    </button>
                ))}
            </div>

            {tab === 'nueva' && (
                <div className="space-y-4">
                    {!planillaActiva && (
                        <Card className="shadow-sm max-w-lg mx-auto overflow-hidden">
                            <div className="bg-slate-800 px-6 py-5">
                                <h2 className="text-lg font-semibold text-white mb-1">Nueva planilla de cobranza</h2>
                                <p className="text-xs text-blue-200">Selecciona la fecha y zona de ruta para generar el correlativo.</p>
                            </div>
                            <CardContent className="p-4 sm:p-6 space-y-4">
                                <div className="flex flex-col gap-1.5">
                                    <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                                        Fecha de ruta <span className="text-red-500">*</span>
                                    </label>
                                    <Input type="date" value={fechaRuta} onChange={e => setFechaRuta(e.target.value)} />
                                </div>
                                <div className="flex flex-col gap-2">
                                    <div className="flex items-center gap-1.5">
                                        <MapPin className="w-3.5 h-3.5 text-muted-foreground" />
                                        <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                                            Zona <span className="text-red-500">*</span>
                                        </label>
                                        <span className="ml-auto text-[10px] text-muted-foreground">Puedes elegir más de una</span>
                                    </div>

                                    {misZonas.length > 0 && (
                                        <div className="space-y-1.5">
                                            <p className="text-[11px] font-semibold text-foreground">
                                                {modoAdmin ? 'Zonas asignadas al vendedor' : 'Tus zonas asignadas'}
                                            </p>
                                            <div className="flex flex-wrap gap-1.5">
                                                {misZonas.map(z => {
                                                    const sel = zonasElegidas.includes(String(z.NombreZona ?? '').toUpperCase())
                                                    return (
                                                        <button
                                                            key={z.IdZona} type="button"
                                                            onClick={() => alternarZona(z.NombreZona)}
                                                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors
                                                                ${sel
                                                                ? 'border-sky-600 bg-sky-600 text-white'
                                                                : 'border-sky-200 bg-background text-sky-700 hover:bg-sky-50 dark:border-sky-900 dark:text-sky-300'}`}
                                                        >
                                                            {sel && <CheckCircle2 className="h-3 w-3" />}
                                                            {z.NombreZona}
                                                        </button>
                                                    )
                                                })}
                                            </div>
                                        </div>
                                    )}

                                    {otrasZonas.length > 0 && (
                                        <div className="flex flex-wrap gap-1.5">
                                            {otrasZonas.map(z => (
                                                <span key={z} className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 py-0.5 pl-2 pr-1 text-xs font-medium dark:border-slate-800 dark:bg-slate-900">
                                                    <MapPin className="h-3 w-3 text-muted-foreground" />
                                                    {z}
                                                    <button type="button" title={`Quitar ${z}`}
                                                            onClick={() => setZonasElegidas(prev => prev.filter(x => x !== z))}
                                                            className="flex h-5 w-5 items-center justify-center rounded-full text-muted-foreground hover:bg-red-50 hover:text-red-600">
                                                        <X className="h-3 w-3" />
                                                    </button>
                                                </span>
                                            ))}
                                        </div>
                                    )}

                                    <ZonaCombobox
                                        zones={zones.filter(z => !zonasElegidas.includes(String(z.NombreZona ?? '').toUpperCase()))}
                                        value=""
                                        onChange={agregarZona}
                                    />
                                    <div className="flex gap-2">
                                        <Input
                                            placeholder="O escribe otra zona, ej: CHIMBOTE NORTE"
                                            value={zonaTexto}
                                            onChange={e => setZonaTexto(e.target.value.toUpperCase())}
                                            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); agregarZona(zonaTexto) } }}
                                            maxLength={MAX_ZONA}
                                        />
                                        <Button type="button" variant="outline" className="shrink-0 gap-1"
                                                disabled={!zonaTexto.trim()} onClick={() => agregarZona(zonaTexto)}>
                                            <Plus className="h-4 w-4" /> <span className="hidden sm:inline">Agregar</span>
                                        </Button>
                                    </div>
                                    {zonaFinal && (
                                        <p className="text-[11px] text-sky-600 font-medium break-words">
                                            Zona de la planilla: <strong>{zonaFinal}</strong>
                                        </p>
                                    )}
                                    {zonaFinal.length > MAX_ZONA && (
                                        <p className="flex items-start gap-1 text-[11px] text-red-600">
                                            <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
                                            Demasiadas zonas: la zona admite hasta {MAX_ZONA} caracteres ({zonaFinal.length}/{MAX_ZONA}). Quita alguna.
                                        </p>
                                    )}
                                </div>
                                <Button onClick={handleCrear} disabled={creando} className="w-full bg-sky-600 hover:bg-sky-700 h-11">
                                    {creando ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Plus className="h-4 w-4 mr-2" />}
                                    Generar correlativo y continuar
                                </Button>
                            </CardContent>
                        </Card>
                    )}

                    {planillaActiva && (
                        <>
                            <div className="bg-background border border-sky-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
                                <div className="flex min-w-0 items-center gap-3">
                                    <div className="w-11 h-11 rounded-xl bg-sky-600 flex items-center justify-center shrink-0">
                                        <FileText className="h-5 w-5 text-white" />
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-lg font-bold font-mono text-sky-700 tracking-wider">
                                            {planillaActiva.numero_planilla}
                                        </p>
                                        <p className="text-xs text-muted-foreground flex items-center gap-1">
                                            <MapPin className="h-3 w-3 shrink-0" />
                                            <span className="truncate">{planillaActiva.zona} · {fmtFecha(planillaActiva.fecha_ruta)}</span>
                                        </p>
                                        {creadorDe(planillaActiva) && (
                                            <div className="mt-1"><BadgeCreadoPor nombre={creadorDe(planillaActiva)} /></div>
                                        )}
                                    </div>
                                </div>
                                <div className="flex items-center gap-3">
                                    <EstadoPill estado={planillaActiva.estado} size="md" />
                                    <div className="text-right">
                                        <p className="text-[10px] uppercase text-muted-foreground font-semibold">Total cobrado</p>
                                        <p className="font-mono font-bold text-emerald-600">
                                            {fmtMoney(detalle.reduce((s, r) => s + Number(r.importe_cobrado), 0))}
                                        </p>
                                    </div>
                                </div>
                            </div>

                            <div ref={formRef} className="scroll-mt-4">
                                <FormularioRegistro
                                    key={`${planillaActiva.id_planilla}-${formKey}`}
                                    tiposComprobante={tiposComprobante} bancos={bancos}
                                    modoAdmin={modoAdmin} codigoVendedor={codigoVendedor} clientesVendedor={clientesVendedor}
                                    idUsuarioWeb={user?.idUsuarioWeb}
                                    planilla={planillaActiva} registros={detalle} depositosServidor={depositosSrv}
                                    compartido={formInicio.compartido ?? null} reciboEfectivo={formInicio.recibo ?? null}
                                    alGuardar={guardarRegistro} alListo={alRegistroListo}
                                    // Cerrar el registro del voucher compartido o del recibo: se sigue con lo que faltaba ofrecer.
                                    alCerrar={formInicio.compartido || formInicio.recibo ? () => { avanzar() } : undefined}
                                    ocupado={enviando} alHayDatos={setFormConDatos}
                                />
                            </div>

                            {/* Lo que queda de los vouchers de esta planilla: el vendedor decide qué hacer con ello. */}
                            {vouchersPorAsignar.length > 0 && (
                                <div data-guia="saldo-vouchers" className="space-y-2">
                                    <PreguntaConAyuda texto="Saldo de vouchers por asignar" clave="ayuda-saldo-vouchers" ayuda={[
                                        'Lo que sobra de un voucher no se aplica solo a ninguna factura: tú decides qué hacer con ello.',
                                        'Depósito del vendedor: "Usar en otra factura" lo aplica a otra factura del mismo u otro cliente. Todo lo depositado debe quedar aplicado antes de enviar la planilla.',
                                        'Depósito del cliente: "Otra factura suya" solo permite facturas de ese cliente. "Dejar a su favor" lo guarda como saldo a favor de él.',
                                        'Hasta S/ 0.50 que ya no se puede aplicar (redondeo del depósito en agente o banco): al enviar la planilla lo declaras como excedente no aplicable y va con una observación para Contabilidad.',
                                        'Si eliminas el registro de un voucher equivocado, el voucher se descarta y desaparece de aquí.',
                                    ]} />
                                    {vouchersPorAsignar.map(v => (
                                        <div key={`${v.cod_banco}|${v.numero_operacion}`} data-guia={`saldo-voucher-${v.numero_operacion}`}
                                             className="rounded-xl border border-amber-600/45 bg-amber-600/[0.08] px-3 pb-1.5 pt-2.5">
                                            <p className="flex items-center gap-2 text-sm font-extrabold">
                                                <Wallet className="h-5 w-5 shrink-0 text-amber-700" />
                                                Quedan {fmtMoney(quedanDe(v))} · Op. {v.numero_operacion}
                                            </p>
                                            <p className="text-xs text-muted-foreground">
                                                {v.desc_banco ?? v.cod_banco} · voucher {fmtMoney(v.importe)} · usado {fmtMoney(v.asignado)}
                                            </p>
                                            {delCliente(v) && (
                                                <p data-guia={`saldo-voucher-cliente-${v.numero_operacion}`} className="text-xs font-semibold">
                                                    Depósito del cliente {v.nombre_cliente ?? ''}: solo paga sus facturas.
                                                </p>
                                            )}
                                            {!delCliente(v) && v.asignado > 0.009 && esExcedenteMinimo(quedanDe(v)) && (
                                                <p data-guia={`saldo-voucher-minimo-${v.numero_operacion}`} className="text-xs font-semibold">
                                                    Excedente mínimo: úsalo en otra factura o márcalo como no aplicable.
                                                </p>
                                            )}
                                            {v.asignado <= 0.009 && (
                                                <p className="text-xs text-amber-700 dark:text-amber-400">Aún no se usó en ningún registro: no está guardado en el servidor.</p>
                                            )}
                                            <div className="flex flex-wrap items-center justify-end gap-1 pt-1">
                                                {v.asignado > 0.009 && esExcedenteMinimo(quedanDe(v)) && (
                                                    <Button type="button" variant="ghost" size="sm" className="text-sky-700" disabled={ocupado}
                                                            data-guia={`no-aplicable-saldo-${v.numero_operacion}`} onClick={() => marcarNoAplicable(v)}>
                                                        No aplicable
                                                    </Button>
                                                )}
                                                {/* Del vendedor ya usado: no se puede dejar (debe quedar aplicado antes de enviar). Sin usar, "Dejar" lo descarta. */}
                                                {(delCliente(v) || v.asignado <= 0.009) && (
                                                    <Button type="button" variant="ghost" size="sm" className="text-sky-700" disabled={ocupado}
                                                            data-guia={`dejar-saldo-${v.numero_operacion}`} onClick={() => dejarDeposito(v)}>
                                                        {delCliente(v) ? 'Dejar a su favor' : 'Dejar'}
                                                    </Button>
                                                )}
                                                <Button type="button" size="sm" disabled={ocupado || registroAbierto} title={pistaRegistroAbierto} data-guia={`usar-saldo-${v.numero_operacion}`} onClick={() => usarCompartido(v)}
                                                        className="gap-1.5 bg-sky-100 text-sky-800 hover:bg-sky-200 dark:bg-sky-950 dark:text-sky-200">
                                                    <Split className="h-4 w-4" /> {delCliente(v) ? 'Otra factura suya' : 'Usar en otra factura'}
                                                </Button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {/* Lo que se "dejó" de un voucher queda guardado como saldo del depósito (servidor). Los que siguen en "por asignar" no se repiten. */}
                            {saldosDejados.length > 0 && (
                                <div data-guia="saldo-dejado" className="space-y-2">
                                    <PreguntaConAyuda texto="Saldo dejado en depósitos" clave="ayuda-saldo-dejado" ayuda={[
                                        'Es lo que sobró de un depósito. Queda guardado en el servidor: no se pierde al cerrar la app.',
                                        'Depósito del vendedor: es obligatorio aplicarlo antes de enviar la planilla. Úsalo con "Usar en otra factura" o subiendo el mismo voucher en otra factura.',
                                        'Depósito del cliente: es saldo a favor de él. Se ofrece al elegir a ese cliente en otro cobro, a cualquier vendedor, sin subir el voucher de nuevo.',
                                        'Hasta S/ 0.50 que ya no se puede aplicar: al enviar la planilla puedes declararlo como excedente no aplicable (con observación para Contabilidad).',
                                    ]} />
                                    {saldosDejados.map(d => (
                                        <div key={d.id_deposito} data-guia={`saldo-dejado-${d.numero_operacion}`}
                                             className="flex items-start gap-2 rounded-xl border border-blue-700/35 bg-blue-700/[0.06] px-3 py-2.5">
                                            <PiggyBank className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" />
                                            <div className="min-w-0 flex-1">
                                                <p className="text-sm font-extrabold">Saldo {fmtMoney(d.por_distribuir ?? 0)} · Op. {d.numero_operacion}</p>
                                                {noAplicables.has(claveOp(d.numero_operacion)) && esExcedenteMinimo(Number(d.por_distribuir) || 0) ? (
                                                    <p data-guia={`saldo-dejado-no-aplicable-${d.numero_operacion}`} className="text-xs font-bold text-sky-700 dark:text-sky-400">
                                                        Excedente no aplicable: va con observación para Contabilidad al enviar
                                                    </p>
                                                ) : d.titular === 'CLIENTE' ? (
                                                    <p data-guia={`saldo-dejado-cliente-${d.numero_operacion}`} className="text-xs font-bold text-blue-700 dark:text-blue-400">
                                                        A favor del cliente {d.nombre_cliente ?? d.codigo_cliente ?? ''}
                                                    </p>
                                                ) : (
                                                    <p data-guia={`saldo-dejado-pendiente-${d.numero_operacion}`} className="text-xs font-bold text-red-700 dark:text-red-400">
                                                        {esExcedenteMinimo(Number(d.por_distribuir) || 0)
                                                            ? 'Pendiente: aplícalo o, si ya no se puede, decláralo no aplicable al enviar'
                                                            : 'Pendiente: aplícalo a otra factura antes de enviar'}
                                                    </p>
                                                )}
                                                <p className="text-xs text-muted-foreground">
                                                    {[descBanco(d.cod_banco) ?? d.medio_pago ?? d.cod_banco ?? '',
                                                      ...(d.fecha_deposito ? [fmtFecha(d.fecha_deposito)] : []),
                                                      ...(d.importe != null ? [`voucher ${fmtMoney(d.importe)}`] : []),
                                                      `usado ${fmtMoney(d.aplicado)}`].filter(Boolean).join(' · ')}
                                                </p>
                                                {d.titular !== 'CLIENTE' && d.importe != null && (
                                                    <div className="flex justify-end pt-1">
                                                        <Button type="button" size="sm" disabled={ocupado || registroAbierto} title={pistaRegistroAbierto} data-guia={`usar-saldo-dejado-${d.numero_operacion}`}
                                                                onClick={() => { const v = compartidoDelServidor<File>(d, c => descBanco(c)); if (v) usarCompartido(v) }}
                                                                className="gap-1.5 bg-sky-100 text-sky-800 hover:bg-sky-200 dark:bg-sky-950 dark:text-sky-200">
                                                            <Split className="h-4 w-4" /> Usar en otra factura
                                                        </Button>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                            <div className="bg-background border border-border rounded-xl overflow-hidden shadow-sm">
                                <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-muted">
                                    <span className="text-sm font-semibold text-foreground">Registros ingresados ({detalle.length})</span>
                                </div>
                                <div className="p-4">
                                    <MiniTabla
                                        registros={detalle}
                                        tiposComprobante={tiposComprobante}
                                        bancos={bancos}
                                        onEliminar={guardando || enviando ? undefined : (id => setRegAEliminar(detalle.find(r => r.id_detalle === id) ?? null))}
                                    />
                                </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-3 bg-background border border-border rounded-xl px-4 py-3 shadow-sm">
                                <div className="flex gap-5">
                                    <div>
                                        <p className="text-[10px] uppercase text-muted-foreground font-semibold tracking-wider">Total documentos</p>
                                        <p className="font-mono font-semibold text-blue-800">
                                            {fmtMoney(totalDocumentos(detalle))}
                                        </p>
                                    </div>
                                    <div>
                                        <p className="text-[10px] uppercase text-muted-foreground font-semibold tracking-wider">Total cobrado</p>
                                        <p className="font-mono font-semibold text-emerald-600">
                                            {fmtMoney(detalle.reduce((s, r) => s + Number(r.importe_cobrado), 0))}
                                        </p>
                                    </div>
                                </div>
                                <div className="flex flex-wrap justify-end gap-2">
                                    <ExportarPlanillaFormato planilla={planillaActiva} detalle={detalle}
                                                             tiposComprobante={tiposComprobante} bancos={bancos} etiqueta="Vista previa" />
                                    <Button variant="outline" size="sm" onClick={() => { reiniciarFormulario(); onLimpiar() }} disabled={guardando || enviando} className="text-muted-foreground">
                                        Cancelar
                                    </Button>
                                    <Button
                                        data-guia="cerrar-y-enviar"
                                        size="sm"
                                        className="bg-emerald-600 hover:bg-emerald-700 gap-1.5"
                                        onClick={handleSolicitar}
                                        disabled={enviando || guardando || detalle.length === 0}
                                    >
                                        {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                                        Cerrar y enviar
                                    </Button>
                                </div>
                            </div>
                        </>
                    )}
                </div>
            )}

            {tab === 'mis' && (
                <div className="space-y-3">
                    <div className="flex flex-wrap items-end gap-2 rounded-xl border border-border bg-background p-3 shadow-sm">
                        <div className="flex min-w-[150px] flex-1 flex-col gap-1 sm:flex-none">
                            <label className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                                <Filter className="h-3 w-3" /> Estado
                            </label>
                            <Select value={filtroEstado} onValueChange={setFiltroEstado}>
                                <SelectTrigger className="h-9 bg-background text-xs sm:w-44"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    {ESTADOS_FILTRO.map(e => <SelectItem key={e.v} value={e.v}>{e.t}</SelectItem>)}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="flex min-w-[130px] flex-1 flex-col gap-1 sm:flex-none">
                            <label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Desde</label>
                            <Input type="date" value={filtroDesde} max={filtroHasta || undefined}
                                   onChange={e => setFiltroDesde(e.target.value)} className="h-9 text-xs" />
                        </div>
                        <div className="flex min-w-[130px] flex-1 flex-col gap-1 sm:flex-none">
                            <label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Hasta</label>
                            <Input type="date" value={filtroHasta} min={filtroDesde || undefined}
                                   onChange={e => setFiltroHasta(e.target.value)} className="h-9 text-xs" />
                        </div>
                        {hayFiltros && (
                            <Button variant="ghost" size="sm" className="h-9 gap-1 text-muted-foreground"
                                    onClick={() => { setFiltroEstado('todos'); setFiltroDesde(''); setFiltroHasta('') }}>
                                <X className="h-3.5 w-3.5" /> Quitar filtros
                            </Button>
                        )}
                    </div>

                    <div className="flex items-center justify-between">
                        <p className="text-sm text-muted-foreground">
                            {misPlanillas.length} planilla{misPlanillas.length !== 1 ? 's' : ''}
                        </p>
                        <Button
                            variant="outline" size="sm"
                            onClick={cargarMisPlanillas}
                            disabled={loadingMisPlanillas}
                        >
                            <RefreshCw className={`h-3.5 w-3.5 mr-1 ${loadingMisPlanillas ? 'animate-spin' : ''}`} />
                            Actualizar
                        </Button>
                    </div>

                    {loadingMisPlanillas ? (
                        Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16 rounded-xl" />)
                    ) : misPlanillas.length === 0 ? (
                        <Card>
                            <CardContent className="py-12 text-center">
                                <div className="text-3xl mb-3 opacity-40">📋</div>
                                <p className="text-muted-foreground">
                                    {hayFiltros
                                        ? 'No hay planillas con esos filtros.'
                                        : modoAdmin ? 'El vendedor aún no tiene planillas.' : 'Aún no tienes planillas enviadas.'}
                                </p>
                            </CardContent>
                        </Card>
                    ) : [...misPlanillas].reverse().map(planilla => {
                        const isOpen    = openRows.has(planilla.id_planilla)
                        const isLoading = loadingDet === planilla.id_planilla
                        const planillaVouchers: Voucher[] = vouchersUnicos((planilla as any).vouchers ?? [])

                        const borderColor = planilla.estado === 'validado'  ? 'border-l-emerald-500'
                            : planilla.estado === 'rechazado' ? 'border-l-red-500'
                                : planilla.estado === 'enviado'   ? 'border-l-amber-500'
                                    : 'border-l-slate-300'

                        const avatarCls = planilla.estado === 'validado'  ? 'bg-emerald-50 text-emerald-700'
                            : planilla.estado === 'rechazado' ? 'bg-red-50 text-red-600'
                                : 'bg-amber-50 text-amber-600'

                        const tDocs = totalDocumentos(detalleCache[planilla.id_planilla] ?? [])
                        const tCbza = (detalleCache[planilla.id_planilla] ?? []).reduce((s, r) => s + Number(r.importe_cobrado), 0)

                        return (
                            <Card key={planilla.id_planilla} className={`shadow-sm overflow-hidden border-l-4 ${borderColor}`}>
                                <div
                                    className="flex items-center justify-between gap-2 p-3.5 cursor-pointer hover:bg-muted transition-colors"
                                    onClick={() => toggleRow(planilla)}
                                >
                                    <div className="flex items-center gap-3 min-w-0">
                                        <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${avatarCls}`}>
                                            {planilla.estado === 'validado'  ? <CheckCircle2 className="h-4 w-4" />
                                                : planilla.estado === 'rechazado' ? <AlertCircle  className="h-4 w-4" />
                                                    : <Send className="h-4 w-4" />}
                                        </div>
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <p className="text-sm font-bold font-mono text-card-foreground">
                                                    {planilla.numero_planilla}
                                                </p>
                                                <span className="text-[10px] text-muted-foreground">· {planilla.zona}</span>
                                                <EstadoPill estado={planilla.estado} />
                                                {planilla.estado === 'rechazado' && (
                                                    <span className="text-[9px] bg-red-500 text-white px-1.5 py-0.5 rounded font-bold animate-pulse">!</span>
                                                )}
                                                <BadgeCreadoPor nombre={creadorDe(planilla)} />
                                            </div>
                                            <p className="text-[11px] text-muted-foreground mt-0.5">
                                                {fmtFecha(planilla.fecha_ruta)} · {fmtRel(planilla.fecha_envio)}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-3 shrink-0">
                                        {planillaVouchers.length > 0 && (
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                onClick={(e) => {
                                                    e.stopPropagation()
                                                    setVouchersModal({ open: true, planilla })
                                                }}
                                                className="gap-1 text-sky-700 border-sky-200 hover:bg-sky-50 h-7 px-2"
                                                title="Ver vouchers"
                                            >
                                                <Paperclip className="h-3 w-3" />
                                                <span className="text-[10px] font-semibold">{planillaVouchers.length}</span>
                                            </Button>
                                        )}
                                        <div className="text-right">
                                            <p className="font-mono font-semibold text-card-foreground">
                                                {fmtMoney(planilla.total_cobrado ?? tCbza)}
                                            </p>
                                            <p className="text-[10px] text-muted-foreground">
                                                {planilla.total_registros ?? (detalleCache[planilla.id_planilla]?.length ?? 0)} reg
                                                {tDocs > 0 ? ` · doc ${fmtMoney(tDocs)}` : ''}
                                            </p>
                                        </div>
                                        {isLoading
                                            ? <Loader2 className="h-4 w-4 text-muted-foreground animate-spin shrink-0" />
                                            : isOpen
                                                ? <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0 transition-transform" />
                                                : <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0 transition-transform" />
                                        }
                                    </div>
                                </div>

                                {isOpen && (
                                    <DetalleVendedor
                                        planilla={planilla}
                                        detalle={detalleCache[planilla.id_planilla] ?? []}
                                        loadingDet={isLoading}
                                        tiposComprobante={tiposComprobante}
                                        bancos={bancos}
                                        editId={editId}
                                        editRegs={editRegs}
                                        setEditRegs={setEditRegs}
                                        onIniciarEdicion={() => handleIniciarEdicion(planilla)}
                                        onCancelarEdicion={handleCancelarEdicion}
                                        onReenviar={handleReenviar}
                                        reenviando={reenviando}
                                        onEditarBorrador={planilla.estado === 'borrador'
                                            ? () => handleEditarBorrador(planilla)
                                            : undefined}
                                        onEliminarBorrador={planilla.estado === 'borrador'
                                            ? () => setAEliminar(planilla)
                                            : undefined}
                                    />
                                )}
                            </Card>
                        )
                    })}
                </div>
            )}

            <VouchersModal
                open={vouchersModal.open}
                onOpenChange={(v) => setVouchersModal(prev => ({ ...prev, open: v }))}
                numeroPlanilla={vouchersModal.planilla?.numero_planilla ?? ''}
                vouchers={(vouchersModal.planilla as any)?.vouchers ?? []}
                baseUrl={publicApi ?? ''}
            />
        </div>
    )
}
