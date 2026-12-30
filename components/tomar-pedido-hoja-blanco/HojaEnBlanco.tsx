'use client'

import React, { useEffect, useMemo, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ArrowLeftRight, BookOpen, Building2, CalendarClock, Check, CheckCircle2, Coins, Eraser, FilePlus2, FileText, Hash, Loader2, MessageSquareText, Package, Pencil, Percent, Plus, Printer, Receipt, RefreshCw, Save, Search, Target, Trash2, Truck, User, UserCheck } from "lucide-react"
import InlineAutocomplete from "@/components/tomar-pedido/InlineAutocomplete"
import { cn } from "@/lib/utils"
import { toast } from "@/app/hooks/useToast"
import { useAuth } from "@/context/authContext"
import apiClient from "@/app/api/client"
import { fetchGetAllClients, fetchGetConditions } from "@/app/api/takeOrders"
import { getProductsByAlmacenRequest } from "@/app/api/products"
import { fetchTypeDocuments } from "@/app/api/reports"
import { TypeDocument } from "@/app/types/report/report-interface"
import { monedas } from "@/constants"
import { IClient, ICondicion } from "@/app/types/order/client-interface"
import { IAlmacen, IProduct } from "@/app/types/order/product-interface"
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
    AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import ComprobantePreviewModal, { ComprobantePreviewData } from "@/components/tomar-pedido-hoja-blanco/ComprobantePreviewModal"
import AlmacenModal from "@/components/tomar-pedido/AlmacenModal"
import ProductSearchDialog from "@/components/tomar-pedido/product-step/ProductSearchDialog"
import PriceSelector from "@/components/tomar-pedido/product-step/PriceSelector"
import { PriceType } from "@/app/types/order/order-interface"
import { lineasQueSePerderian } from "@/lib/hojaBlancoDetalle"

const DOC_FACTURA = "01"
const DOC_BOLETA = "03"
const DOC_NOTA_CREDITO = "07"
const DOC_NOTA_DEBITO = "08"
const TIPOS_DOC_VENTA = [DOC_FACTURA, DOC_BOLETA, DOC_NOTA_CREDITO, DOC_NOTA_DEBITO]

const OPERACION_VENTA = "01"
const MOTIVO_VENTA = 1
const IGV_POR_DEFECTO = 0.18

const MONEDA_CONTABLE: Record<string, string> = { PEN: "NSO", USD: "USD" }
const aMonedaContable = (moneda: string) => MONEDA_CONTABLE[moneda] ?? "NSO"

interface Operacion { Codigo_Op: string; Operacion: string; Motivo: number }
interface CentroCosto { Cod_CC: string; Descripcion: string }
interface SerieDoc { idSerieDoc: number; Nro_Serie: string; tipoDocumento: string | null; docElectronico: number }
interface CuentaVenta { IdCtaContable: number; Cod_Contab: string; Descricpion: string }
interface LoteItem { Lote: string; VctoItem: string | null; Saldo: string | number | null; Disponible?: number; Separado?: number }

const tipoSerieDe = (tipoDoc: string) => (tipoDoc === DOC_NOTA_CREDITO || tipoDoc === DOC_NOTA_DEBITO ? DOC_FACTURA : tipoDoc)
const seriePorDefecto = (series: SerieDoc[], tipoDoc: string) =>
    series.find((s) => s.tipoDocumento === tipoSerieDe(tipoDoc))?.Nro_Serie ?? ""

// Cuenta por defecto de las lineas afectas: 7010101, la que usan todas las
// ventas afectas registradas. Para no afectas no hay una cuenta usada: se elige a mano.
const COD_CUENTA_AFECTA = "7010101"

// guardar: maximo de lineas (NroItemDetalle de Access) y marca de origen (transf_v)
const MAX_LINEAS = 17
const ORIGEN_WEB = "HOJA_BLANCO"
const DE_MONEDA_CONTABLE: Record<string, string> = { NSO: "PEN", USD: "USD" }
const primerDiaMes = () => `${hoy().slice(0, 8)}01`
const fechaCorta = (f: string | null | undefined) => (f ? String(f).slice(0, 10).split("-").reverse().join("/") : "")
const mensajeApi = (e: any, porDefecto: string) => e?.response?.data?.message || porDefecto

interface ComprobanteFila {
    Ide: number; TipoDocumento: string; DocumentoDescripcion: string | null; Serie: string; Numero: number
    Fecha: string; CodigoClie: string; ClienteNombre: string | null; Moneda: string; Total: string | number; Origen: string | null
}
const cuentaPorDefecto = (afecto: boolean, cuentas: CuentaVenta[]) =>
    afecto ? String(cuentas.find((c) => c.Cod_Contab === COD_CUENTA_AFECTA)?.IdCtaContable ?? "") : ""

// Centro de costos por defecto: 001 ADMINISTRACION para todas las lineas, sea cual
// sea el almacen. Cambiarlo pide confirmacion.
const COD_CENTRO_POR_DEFECTO = "001"
const centroPorAlmacen = (_almacen: IAlmacen | null, centros: CentroCosto[]) =>
    centros.find((c) => c.Cod_CC === COD_CENTRO_POR_DEFECTO)?.Cod_CC ?? ""

interface LineaDetalle {
    idArticulo: string
    CodigoArticulo: string
    Articulo: string
    Cantidad: number
    PU: number
    Afecto: boolean
    CuentaContab: string
    CentroCostos: string
    Lote: string
    // Lotes con saldo del articulo en el almacen (null = cargando)
    Lotes: LoteItem[] | null
    // true cuando el usuario eligio el valor a mano: ya no se reasigna automaticamente
    CuentaManual: boolean
    CentroManual: boolean
    // Producto elegido y tipo de precio (como Tomar Pedido). En comprobantes ya
    // guardados no se tiene el producto: se ve solo el PU guardado.
    Producto?: IProduct | null
    TipoPrecio?: PriceType
    // Texto tal como se escribe en "Personalizado" (para poder escribir "7." o "7.5")
    PUTexto?: string
    // Línea de flete (servicio): se agrega con el botón "Agregar flete", no por el buscador.
    EsFlete?: boolean
    // Línea que ya estaba grabada en el comprobante abierto (ver lineasQueSePerderian)
    Guardada?: boolean
}
const lineaVacia = (centro = "", cuenta = ""): LineaDetalle => ({
    idArticulo: "", CodigoArticulo: "", Articulo: "", Cantidad: 1, PU: 0, Afecto: true,
    CuentaContab: cuenta, CentroCostos: centro, Lote: "", Lotes: [], CuentaManual: false, CentroManual: false,
})

// Flete como ítem adicional. Reutiliza el artículo de servicio ya existente
// (IdArticulo 1573, código 990000009). Al ser servicio (TipoExistencia 99, Kardex=1)
// la centralización NO lo mueve en el kardex de inventario: solo suma a la venta,
// el IGV y el asiento. No requiere stock ni lote. Es editable (monto) como cualquier línea.
const COD_ARTICULO_FLETE = "990000009"
const ID_ARTICULO_FLETE = 1573
const NOMBRE_FLETE = "FLETE POR ENVIO DE MERCADERIA"
const esLineaFlete = (l: LineaDetalle) => l.EsFlete === true || l.CodigoArticulo === COD_ARTICULO_FLETE
const lineaFlete = (centro = "", cuenta = ""): LineaDetalle => ({
    idArticulo: String(ID_ARTICULO_FLETE), CodigoArticulo: COD_ARTICULO_FLETE,
    Articulo: `${COD_ARTICULO_FLETE} - ${NOMBRE_FLETE}`, Cantidad: 1, PU: 0, Afecto: true,
    CuentaContab: cuenta, CentroCostos: centro, Lote: "", Lotes: [],
    CuentaManual: true, CentroManual: false, EsFlete: true,
})
const hoy = () => new Date().toISOString().slice(0, 10)

// Descuento global (pronto pago). No hay campo en la base: se guarda en las
// observaciones con esta marca y los precios van ya descontados; al abrir el
// comprobante se lee la marca y se recalculan los precios originales.
const PORCENTAJES_DESCUENTO = [3, 4, 5]
// La marca "[DSCTO 4%]" ocupa hasta 14 caracteres de los 100 de observaciones
const MAX_OBS = 86
const MARCA_DESCUENTO = /\s*\[DSCTO ([\d.]+)%\]\s*$/
const leerDescuento = (obs: string) => {
    const m = (obs ?? "").match(MARCA_DESCUENTO)
    return { porcentaje: m ? Number(m[1]) || 0 : 0, observaciones: (obs ?? "").replace(MARCA_DESCUENTO, "") }
}
const conMarcaDescuento = (obs: string, pct: number) => (pct > 0 ? `${obs.trim()} [DSCTO ${pct}%]`.trim() : obs)

// Precio de la línea según el tipo elegido en el selector (mismos campos que Tomar Pedido).
const precioDe = (p: IProduct, tipo: PriceType, actual: number) => {
    switch (tipo) {
        case "contado":  return Number(p.PUContado) || 0
        case "credito":  return Number(p.PUCredito) || 0
        case "porMayor": return Number(p.PUPorMayor) || 0
        case "porMenor": return Number(p.PUPorMenor) || 0
        case "regalo":   return 0
        default:         return actual
    }
}

function fmt(n: number) {
    return n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

// Se abre en un modal desde Gestión de Comprobantes > Facturas y Boletas.
export default function HojaEnBlanco() {
    const auth = useAuth()

    // ── Catalogos reales ──
    const [clientes, setClientes] = useState<IClient[]>([])
    const [condicionesReal, setCondicionesReal] = useState<ICondicion[]>([])
    const [vendedoresReal, setVendedoresReal] = useState<any[]>([])
    const [tiposDocumento, setTiposDocumento] = useState<TypeDocument[]>([])
    const [operaciones, setOperaciones] = useState<Operacion[]>([])
    const [tasasIgv, setTasasIgv] = useState<{ Tasa: number }[]>([])
    const [centrosCosto, setCentrosCosto] = useState<CentroCosto[]>([])
    const [almacenes, setAlmacenes] = useState<IAlmacen[]>([])
    const [loadingAlmacenes, setLoadingAlmacenes] = useState(false)
    const [selectedAlmacen, setSelectedAlmacen] = useState<IAlmacen | null>(null)
    const [almacenModalOpen, setAlmacenModalOpen] = useState(false)
    const [series, setSeries] = useState<SerieDoc[]>([])
    const [cuentas, setCuentas] = useState<CuentaVenta[]>([])
    const [loadingCuentas, setLoadingCuentas] = useState(true)
    // MAX(fechacostos.Fecha): no se registra ni elimina en o antes de esta fecha
    const [fechaCierre, setFechaCierre] = useState<string | null>(null)
    // Comprobante abierto: null = nuevo; con valor, Guardar edita y se puede eliminar
    const [ide, setIde] = useState<number | null>(null)
    const [origenAbierto, setOrigenAbierto] = useState<string | null>(null)

    useEffect(() => {
        const sellerCode = auth.isAdmin() ? "" : (auth.user?.codigo || "")
        const representante = auth.isAdmin() ? "" : (auth.user?.codRepres || "")
        fetchGetAllClients(sellerCode, auth.isAdmin(), representante)
            .then((res) => setClientes(res.data?.data?.data || res.data?.data || []))
            .catch(() => toast({ title: "Error", description: "No se pudo cargar la lista de clientes.", variant: "destructive" }))

        fetchTypeDocuments()
            .then((res) => {
                const todos: TypeDocument[] = res.data?.data || []
                setTiposDocumento(todos.filter((t) => TIPOS_DOC_VENTA.includes(t.Cod_Tipo)))
            })
            .catch(() => toast({ title: "Error", description: "No se pudo cargar los tipos de documento.", variant: "destructive" }))

        fetchGetConditions("")
            .then((res) => setCondicionesReal(res.data?.data?.data || res.data?.data || []))
            .catch(() => toast({ title: "Error", description: "No se pudo cargar las condiciones de pago.", variant: "destructive" }))

        // sp_listar_vendedores trae tambien los inactivos: solo Estado = 'A'
        apiClient.get("/usuarios/listar/vendedores")
            .then((res) => {
                const todos: any[] = res.data?.data?.data || res.data?.data || []
                setVendedoresReal(todos.filter((v) => v.Estado === "A"))
            })
            .catch(() => toast({ title: "Error", description: "No se pudo cargar la lista de vendedores.", variant: "destructive" }))

        apiClient.get("/admin/listar/operaciones")
            .then((res) => {
                const todas: Operacion[] = res.data?.data?.data || res.data?.data || []
                setOperaciones(todas.filter((o) => Number(o.Motivo) === MOTIVO_VENTA))
            })
            .catch(() => toast({ title: "Error", description: "No se pudo cargar las operaciones.", variant: "destructive" }))

        apiClient.get("/contabilidad/compras/catalogos")
            .then((res) => {
                const c = res.data?.data?.data || res.data?.data || {}
                setTasasIgv((c.tasasIgv || []).map((t: any) => ({ Tasa: Number(t.Tasa) })))
                setCentrosCosto(c.centrosCosto || [])
                setFechaCierre(c.fechaCierre ? String(c.fechaCierre).slice(0, 10) : null)
            })
            .catch(() => toast({ title: "Error", description: "No se pudo cargar las tasas de IGV y centros de costo.", variant: "destructive" }))

        setLoadingAlmacenes(true)
        apiClient.get("/admin/listar/almacenes")
            .then((res) => setAlmacenes(res.data?.data?.data || res.data?.data || []))
            .catch(() => toast({ title: "Error", description: "No se pudo cargar la lista de almacenes.", variant: "destructive" }))
            .finally(() => setLoadingAlmacenes(false))

        apiClient.get("/hoja-blanco/series")
            .then((res) => {
                const todas: SerieDoc[] = res.data?.data?.data || []
                setSeries(todas)
                setSerie((actual) => actual || seriePorDefecto(todas, DOC_FACTURA))
            })
            .catch(() => toast({ title: "Error", description: "No se pudo cargar las series.", variant: "destructive" }))

        apiClient.get("/hoja-blanco/cuentas-ventas")
            .then((res) => {
                const todas: CuentaVenta[] = res.data?.data?.data || []
                setCuentas(todas)
                // Lineas que aun no tienen cuenta elegida a mano reciben la de afectas
                setDetalle((prev) => prev.map((l) => (l.CuentaManual || l.CuentaContab ? l : { ...l, CuentaContab: cuentaPorDefecto(l.Afecto, todas) })))
            })
            .catch(() => toast({ title: "Error", description: "No se pudo cargar las cuentas contables.", variant: "destructive" }))
            .finally(() => setLoadingCuentas(false))
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    // ── Cabecera ──
    const [tipoDoc, setTipoDoc] = useState(DOC_FACTURA)
    const [serie, setSerie] = useState("")
    // sp_ws_hoja_blanco_siguiente_numero: MAX(Numero) + 1 en registro de ventas para tipo + serie
    const [numero, setNumero] = useState<number | null>(null)
    const [loadingNumero, setLoadingNumero] = useState(false)
    const [fecha, setFecha] = useState(hoy())
    const [codCliente, setCodCliente] = useState("")
    const [codVendedor, setCodVendedor] = useState("")
    const [condicion, setCondicion] = useState("")
    const [operacion, setOperacion] = useState(OPERACION_VENTA)
    const [moneda, setMoneda] = useState("PEN")
    // null = sin seleccionar (0 es una tasa valida: exonerado/inafecto)
    const [tasaIgv, setTasaIgv] = useState<number | null>(IGV_POR_DEFECTO)
    const tasaIgvCalculo = tasaIgv ?? 0
    const [observaciones, setObservaciones] = useState("Venta")
    const [descuento, setDescuento] = useState(0)
    const [tipoDocOriginal, setTipoDocOriginal] = useState("")
    const [serieDocOriginal, setSerieDocOriginal] = useState("")
    const [numeroDocOriginal, setNumeroDocOriginal] = useState("")
    const [fechaDocOriginal, setFechaDocOriginal] = useState("")
    const [detalle, setDetalle] = useState<LineaDetalle[]>([lineaVacia()])
    const [guardando, setGuardando] = useState(false)

    const esNotaCreditoDebito = tipoDoc === DOC_NOTA_CREDITO || tipoDoc === DOC_NOTA_DEBITO
    const diasCredito = condicionesReal.find((c) => c.CodigoCondicion === condicion)?.DiasCdto ?? 0

    // Todas las series, primero las del tipo de documento elegido
    const seriesOrdenadas = useMemo(() => {
        const tipo = tipoSerieDe(tipoDoc)
        return [...series].sort((a, b) => Number(b.tipoDocumento === tipo) - Number(a.tipoDocumento === tipo))
    }, [series, tipoDoc])

    // Número: se recalcula al cambiar tipo de documento o serie (no al editar uno abierto),
    // y tras emitir uno, para que el siguiente ya traiga el número nuevo.
    const [recargaNumero, setRecargaNumero] = useState(0)
    useEffect(() => {
        if (ide !== null) return
        setNumero(null)
        if (!tipoDoc || !serie) return
        let vigente = true
        setLoadingNumero(true)
        apiClient.get("/hoja-blanco/siguiente-numero", { params: { tipoDoc, serie } })
            .then((res) => { if (vigente) setNumero(Number(res.data?.data?.siguiente_numero) || null) })
            .catch(() => { if (vigente) toast({ title: "Error", description: "No se pudo obtener el número del comprobante.", variant: "destructive" }) })
            .finally(() => { if (vigente) setLoadingNumero(false) })
        return () => { vigente = false }
    }, [tipoDoc, serie, ide, recargaNumero])

    // Comprobantes de Access (transf_v nulo) o de esta pantalla se pueden editar;
    // los escritos por otros procesos (ej. comprobante electronico) solo se consultan.
    const soloLectura = ide !== null && origenAbierto !== null && origenAbierto !== ORIGEN_WEB
    // Como "Modificar" de Access: un comprobante abierto queda en consulta hasta presionar Modificar
    const [modoEdicion, setModoEdicion] = useState(false)
    const bloqueado = ide !== null && (soloLectura || !modoEdicion)
    const serieElectronica = series.find((s) => s.Nro_Serie === serie)?.docElectronico === 1
    const numeroTexto = numero === null ? "" : String(numero).padStart(6, "0")

    // ── Buscador de productos real (mismo componente de Tomar Pedido) ──
    const [productSearchOpen, setProductSearchOpen] = useState(false)
    const [productSearchQuery, setProductSearchQuery] = useState("")
    const [productosAlmacen, setProductosAlmacen] = useState<IProduct[]>([])
    const [loadingProducts, setLoadingProducts] = useState(false)
    const [activeRowIndex, setActiveRowIndex] = useState<number | null>(null)

    // Como Tomar Pedido: se traen una vez todos los productos del almacén (con su
    // tipo de IGV y sustitutos) y se filtra mientras se escribe.
    useEffect(() => {
        if (!selectedAlmacen) { setProductosAlmacen([]); return }
        let vigente = true
        setLoadingProducts(true)
        const representante = auth.isAdmin() ? "" : (auth.user?.codRepres || "")
        getProductsByAlmacenRequest(selectedAlmacen.IdAlmacen, representante)
            .then((res) => { if (vigente) setProductosAlmacen(res.data?.data?.data || res.data?.data || []) })
            .catch(() => { if (vigente) setProductosAlmacen([]) })
            .finally(() => { if (vigente) setLoadingProducts(false) })
        return () => { vigente = false }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedAlmacen?.IdAlmacen])

    const filteredProducts = useMemo(() => {
        const q = productSearchQuery.trim().toLowerCase()
        if (!q) return []
        return productosAlmacen.filter((p) =>
            String(p.Codigo_Art ?? "").toLowerCase().includes(q) ||
            String(p.NombreItem ?? "").toLowerCase().includes(q) ||
            String(p.Descripcion ?? "").toLowerCase().includes(q))
    }, [productosAlmacen, productSearchQuery])

    const handleSearchQueryChange = (val: string) => setProductSearchQuery(val)

    const abrirBuscadorItem = (idx: number) => {
        setActiveRowIndex(idx)
        setProductSearchQuery("")
        setProductSearchOpen(true)
    }

    const handleProductSelect = (product: IProduct) => {
        if (activeRowIndex === null) return
        const idx = activeRowIndex
        const codigo = String(product.Codigo_Art)
        cambiarAfecto(idx, product.afecto_igv !== 0, {
            idArticulo: String(product.IdArticulo),
            CodigoArticulo: codigo,
            Articulo: `${product.Codigo_Art} - ${product.NombreItem}`,
            PU: Number(product.PUContado),
            Producto: product,
            TipoPrecio: "contado",
            Lote: "",
            Lotes: null,
        })
        setProductSearchOpen(false)
        if (selectedAlmacen) cargarLotes(idx, codigo, selectedAlmacen.IdAlmacen)
    }

    // Lotes con saldo del articulo en el almacen; se propone el que vence primero.
    // Si la linea ya tiene lote (comprobante abierto) se conserva aunque hoy no tenga saldo.
    const cargarLotes = (idx: number, codigo: string, almacen: number) => {
        apiClient.get("/hoja-blanco/lotes", { params: { codigoArt: codigo, almacen } })
            .then((res) => {
                const lotes: LoteItem[] = res.data?.data?.data || []
                setDetalle((prev) => prev.map((l, i) => {
                    if (i !== idx || l.CodigoArticulo !== codigo) return l
                    if (!l.Lote) return { ...l, Lotes: lotes, Lote: lotes[0]?.Lote ?? "" }
                    const conActual = lotes.some((x) => x.Lote === l.Lote) ? lotes : [{ Lote: l.Lote, VctoItem: null, Saldo: null }, ...lotes]
                    return { ...l, Lotes: conActual }
                }))
            })
            .catch(() => {
                setDetalle((prev) => prev.map((l, i) => (i !== idx || l.CodigoArticulo !== codigo ? l : { ...l, Lotes: [] })))
                toast({ title: "Error", description: "No se pudo cargar los lotes del producto.", variant: "destructive" })
            })
    }

    const setLinea = (idx: number, patch: Partial<LineaDetalle>) => {
        setDetalle((prev) => {
            const copia = [...prev]
            copia[idx] = { ...copia[idx], ...patch }
            return copia
        })
    }
    // Cambia el afecto de la linea y, si la cuenta no fue elegida a mano, la ajusta
    // (afecto → 7010101; no afecto → sin cuenta, se elige a mano).
    // Igual que Tomar Pedido: si el buscador no trae afecto_igv, el producto es gravado.
    const cambiarAfecto = (idx: number, afecto: boolean, extra: Partial<LineaDetalle> = {}) => {
        setDetalle((prev) => prev.map((l, i) => (i !== idx ? l : {
            ...l,
            ...extra,
            Afecto: afecto,
            CuentaContab: l.CuentaManual ? l.CuentaContab : cuentaPorDefecto(afecto, cuentas),
        })))
    }

    // Centro de costos por defecto; se aplica a las lineas que no fueron cambiadas a mano
    const centroAlmacen = centroPorAlmacen(selectedAlmacen, centrosCosto)
    useEffect(() => {
        if (!centroAlmacen) return
        setDetalle((prev) => prev.map((l) => (l.CentroManual ? l : { ...l, CentroCostos: centroAlmacen })))
    }, [centroAlmacen])

    const agregarLinea = () => setDetalle((prev) => [...prev, lineaVacia(centroAlmacen, cuentaPorDefecto(true, cuentas))])
    const quitarLinea = (idx: number) => setDetalle((prev) => prev.filter((_, i) => i !== idx))

    // Flete: agrega una línea de servicio ya lista (monto editable). Solo una por comprobante.
    const agregarFlete = () => {
        if (detalle.some(esLineaFlete)) {
            toast({ title: "Flete ya agregado", description: "El comprobante ya tiene una línea de flete.", variant: "destructive" })
            return
        }
        if (detalle.filter((l) => l.idArticulo).length >= MAX_LINEAS) {
            toast({ title: "Demasiados items", description: `El límite es ${MAX_LINEAS} items por comprobante.`, variant: "destructive" })
            return
        }
        setDetalle((prev) => [...prev, lineaFlete(centroAlmacen, cuentaPorDefecto(true, cuentas))])
    }

    const totales = useMemo(() => {
        let afecto = 0
        let noAfecto = 0
        detalle.forEach((l) => {
            const importe = Number(l.Cantidad || 0) * Number(l.PU || 0)
            if (l.Afecto) afecto += importe
            else noAfecto += importe
        })
        const vva = Math.round((afecto / (1 + tasaIgvCalculo)) * 100) / 100
        const igv = Math.round((afecto - vva) * 100) / 100
        const vvna = Math.round(noAfecto * 100) / 100
        return { vva, igv, vvna, total: Math.round((vva + igv + vvna) * 100) / 100 }
    }, [detalle, tasaIgvCalculo])

    const montoDescuento = Math.round(totales.total * descuento) / 100
    const saldoPagar = Math.round((totales.total - montoDescuento) * 100) / 100

    const simbolo = moneda === "USD" ? "US$" : "S/"
    const itemsConProducto = detalle.filter((l) => l.idArticulo).length
    const docSeleccionado = tiposDocumento.find((t) => t.Cod_Tipo === tipoDoc)

    // ── Vista previa / impresión ──
    const [previewOpen, setPreviewOpen] = useState(false)
    const previewData = useMemo<ComprobantePreviewData>(() => {
        const cliente = clientes.find((c) => c.codigo === codCliente)
        const vendedor = vendedoresReal.find((v) => (v.Codigo_Vend || v.codigo) === codVendedor)
        const docOriginal = tiposDocumento.find((t) => t.Cod_Tipo === tipoDocOriginal)
        return {
            documento: docSeleccionado?.Descripcion ?? "",
            serie,
            numero: numeroTexto,
            fecha,
            clienteNombre: cliente?.Nombre ?? "",
            clienteNombreComercial: (cliente as any)?.NombreComercial ?? "",
            clienteDocumento: cliente?.RUC ?? "",
            clienteDireccion: cliente?.["Dirección"] ?? "",
            clienteTelefono: cliente?.telefono ?? "",
            vendedor: vendedor ? `${vendedor.Nombres || vendedor.nombres} ${vendedor.Apellidos || vendedor.apellidos}` : "",
            condicion: condicionesReal.find((c) => c.CodigoCondicion === condicion)?.Descripcion ?? "",
            diasCredito: Number(diasCredito) || 0,
            moneda: monedas.find((m) => m.value === moneda)?.label ?? "",
            monedaCodigo: moneda,
            simbolo,
            operacion: operaciones.find((o) => o.Codigo_Op === operacion)?.Operacion ?? "",
            almacen: selectedAlmacen ? `${selectedAlmacen.Codigo_Alm} - ${selectedAlmacen.Descripcion}` : "",
            observaciones,
            referencia: esNotaCreditoDebito && (docOriginal || serieDocOriginal || numeroDocOriginal)
                ? `${docOriginal?.Descripcion ?? ""} ${serieDocOriginal}-${numeroDocOriginal}${fechaDocOriginal ? ` del ${fechaDocOriginal.split("-").reverse().join("/")}` : ""}`.trim()
                : undefined,
            tasaIgv: tasaIgvCalculo,
            lineas: detalle.filter((l) => l.idArticulo).map((l) => {
                const [codigo, ...resto] = l.Articulo.split(" - ")
                return {
                    codigo,
                    descripcion: resto.join(" - ") || l.Articulo,
                    cantidad: Number(l.Cantidad || 0),
                    precio: Number(l.PU || 0),
                    afecto: l.Afecto,
                    lote: l.Lote || "",
                    vencimiento: l.Lotes?.find((x) => x.Lote === l.Lote)?.VctoItem ?? "",
                }
            }),
            totales,
            descuento: descuento > 0 ? { porcentaje: descuento, monto: montoDescuento, saldo: saldoPagar } : undefined,
        }
    }, [clientes, codCliente, vendedoresReal, codVendedor, tiposDocumento, tipoDocOriginal, docSeleccionado, serie, numero, fecha,
        condicionesReal, condicion, diasCredito, moneda, simbolo, operacion, selectedAlmacen, observaciones, esNotaCreditoDebito,
        serieDocOriginal, numeroDocOriginal, fechaDocOriginal, tasaIgv, detalle, totales, operaciones, descuento, montoDescuento, saldoPagar])

    // ── Cambio de almacén: si ya hay productos, confirmar antes (se limpia el detalle) ──
    const [confirmAlmacenOpen, setConfirmAlmacenOpen] = useState(false)
    const solicitarCambioAlmacen = () => {
        if (selectedAlmacen && itemsConProducto > 0) setConfirmAlmacenOpen(true)
        else setAlmacenModalOpen(true)
    }

    // ── Limpiar (hoja en blanco) ──
    const [confirmLimpiarOpen, setConfirmLimpiarOpen] = useState(false)
    const limpiarFormulario = () => {
        reiniciarFormulario()
        toast({ title: "Formulario limpio", description: "Puedes empezar un nuevo comprobante." })
    }
    const reiniciarFormulario = () => {
        setIde(null)
        setOrigenAbierto(null)
        setModoEdicion(false)
        setTipoDoc(DOC_FACTURA)
        setSerie(seriePorDefecto(series, DOC_FACTURA))
        setFecha(hoy())
        setCodCliente("")
        setCodVendedor("")
        setCondicion("")
        setOperacion(OPERACION_VENTA)
        setMoneda("PEN")
        setTasaIgv(IGV_POR_DEFECTO)
        setObservaciones("Venta")
        setDescuento(0)
        setTipoDocOriginal("")
        setSerieDocOriginal("")
        setNumeroDocOriginal("")
        setFechaDocOriginal("")
        setSelectedAlmacen(null)
        setDetalle([lineaVacia("", cuentaPorDefecto(true, cuentas))])
    }

    // ── Guardar: POST /hoja-blanco/comprobantes (nuevo) o PUT /:ide (edición) ──
    // sp_ws_hoja_blanco_guardar graba guia remision encabezado/detalle y centraliza:
    // registro de ventas, kardex clientes, mayor auxiliar y kardex de inventarios.
    const [emitido, setEmitido] = useState<{ documento: string; numero: string; total: string; editado: boolean } | null>(null)

    async function handleGuardar() {
        if (soloLectura) {
            toast({ title: "Solo consulta", description: "Este comprobante lo registró otro proceso y no se puede modificar aquí.", variant: "destructive" })
            return
        }
        if (bloqueado) {
            toast({ title: "Comprobante en consulta", description: "Presiona Modificar para editarlo.", variant: "destructive" })
            return
        }
        if (!tipoDoc || !serie || !codCliente || !codVendedor || !condicion || !operacion || !moneda || tasaIgv === null) {
            toast({ title: "Complete informacion", description: "Documento, serie, cliente, vendedor, condicion, operacion, moneda e IGV son obligatorios.", variant: "destructive" })
            return
        }
        if (!selectedAlmacen) {
            toast({ title: "Falta el almacén", description: "Selecciona el almacén de despacho.", variant: "destructive" })
            return
        }
        if (fechaCierre && fecha <= fechaCierre) {
            toast({ title: "Periodo cerrado", description: `La fecha debe ser posterior al cierre contable (${fechaCorta(fechaCierre)}).`, variant: "destructive" })
            return
        }
        if (esNotaCreditoDebito && (!tipoDocOriginal || !fechaDocOriginal || !serieDocOriginal || !numeroDocOriginal)) {
            toast({ title: "Documento de referencia", description: "Complete el documento, fecha, serie y número de referencia de la nota.", variant: "destructive" })
            return
        }
        const lineas = detalle.filter((l) => l.idArticulo)
        if (lineas.length === 0) {
            toast({ title: "Falta el detalle", description: "Agregue al menos un item.", variant: "destructive" })
            return
        }
        // Consistencia al editar: el SP reinserta TODO el detalle, así que una línea grabada que
        // sigue en pantalla sin artículo no viajaría y se perdería. Quitar un item sí está permitido.
        const sinArticulo = lineasQueSePerderian(detalle)
        if (ide !== null && sinArticulo.length > 0) {
            toast({
                title: "No se guardó para no perder datos",
                description: `Falta identificar el producto en el item ${sinArticulo.join(", ")}. Elige el producto o quita el item antes de grabar.`,
                variant: "destructive",
            })
            return
        }
        if (lineas.length > MAX_LINEAS) {
            toast({ title: "Demasiados items", description: `El límite es ${MAX_LINEAS} items por comprobante.`, variant: "destructive" })
            return
        }
        if (lineas.some((l) => !(l.Cantidad > 0))) {
            toast({ title: "Cantidad inválida", description: "Todos los items deben tener una cantidad mayor a 0.", variant: "destructive" })
            return
        }
        if (lineas.some((l) => !l.CuentaContab)) {
            toast({ title: "Falta la cuenta contable", description: "Todos los items deben tener cuenta contable.", variant: "destructive" })
            return
        }

        const conDescuento = (pu: number) => Math.round(pu * (1 - descuento / 100) * 10000) / 10000

        // Nombres de api-hoja-blanco.md. Moneda PEN → NSO; afecto lleva el precio
        // en PUIncluidoIGV y no afecto en PUNoAfecto.
        const payload = {
            tipoDocumento: tipoDoc,
            serie,
            numero: ide !== null ? numero : null, // nuevo: lo calcula el SP al guardar
            fecha,
            codigoClie: codCliente,
            codigoAlmacen: selectedAlmacen.IdAlmacen,
            condicion,
            operacion,
            moneda: aMonedaContable(moneda),
            tasaIgv,
            observaciones: conMarcaDescuento(observaciones, descuento),
            codVend: codVendedor,
            docReferencia: esNotaCreditoDebito ? tipoDocOriginal : null,
            fechaDocRef: esNotaCreditoDebito ? fechaDocOriginal : null,
            serieDocRef: esNotaCreditoDebito ? serieDocOriginal : null,
            numeroDocRef: esNotaCreditoDebito ? numeroDocOriginal : null,
            usuario: auth.user?.idUsuarioWeb ?? null,
            detalle: lineas.map((l) => ({
                idArticulo: Number(l.idArticulo),
                CodigoArticulo: l.CodigoArticulo || null,
                Cantidad: l.Cantidad,
                // Con descuento global el precio va ya descontado (4 decimales, como la base)
                PUIncluidoIGV: l.Afecto ? conDescuento(Number(l.PU || 0)) : 0,
                PUNoAfecto: l.Afecto ? 0 : conDescuento(Number(l.PU || 0)),
                CtaContb: Number(l.CuentaContab),
                Centro_Costos: l.CentroCostos || null,
                Lote: l.Lote || null,
            })),
        }

        setGuardando(true)
        try {
            const res = ide !== null
                ? await apiClient.put(`/hoja-blanco/comprobantes/${ide}`, payload)
                : await apiClient.post("/hoja-blanco/comprobantes", payload)
            const r = res.data?.data
            // Aviso de éxito con cuenta regresiva; al aceptar o terminar, el formulario queda limpio.
            setEmitido({
                documento: docSeleccionado?.Descripcion ?? "Comprobante",
                numero: r ? `${r.Serie}-${String(r.Numero).padStart(6, "0")}` : `${serie}-${numeroTexto}`,
                total: r ? `${simbolo} ${fmt(Number(r.Total))}` : `${simbolo} ${fmt(totales.total)}`,
                editado: ide !== null,
            })
        } catch (e) {
            toast({ title: "No se pudo guardar", description: mensajeApi(e, "Error al guardar el comprobante."), variant: "destructive" })
        } finally {
            setGuardando(false)
        }
    }

    // ── Abrir: GET /hoja-blanco/comprobantes/:ide → carga cabecera y detalle ──
    const [abriendo, setAbriendo] = useState(false)
    async function abrirComprobante(id: number) {
        setAbriendo(true)
        try {
            const res = await apiClient.get(`/hoja-blanco/comprobantes/${id}`)
            const cab = res.data?.data?.cabecera
            const det: any[] = res.data?.data?.detalle || []
            if (!cab) throw new Error()

            const almacen = almacenes.find((a) => Number(a.IdAlmacen) === Number(cab.CodigoAlmacen)) ?? null
            setIde(Number(cab.Ide))
            setOrigenAbierto(cab.Origen ?? null)
            setModoEdicion(false)
            setTipoDoc(cab.TipoDocumento ?? "")
            setSerie(cab.Serie ?? "")
            setNumero(cab.Numero != null ? Number(cab.Numero) : null)
            setFecha(cab.Fecha ? String(cab.Fecha).slice(0, 10) : hoy())
            setCodCliente(cab.CodigoClie ?? "")
            setCodVendedor(cab.CodVend ?? "")
            setCondicion(cab.CondisionVenta ?? "")
            setOperacion(cab.Operacion ?? "")
            setMoneda(DE_MONEDA_CONTABLE[cab.Moneda] ?? "PEN")
            setTasaIgv(cab.TasaIGV != null ? Number(cab.TasaIGV) : null)
            const leido = leerDescuento(cab.Observaciones ?? "")
            setObservaciones(leido.observaciones)
            setDescuento(leido.porcentaje)
            // Cálculo inverso: los precios se guardaron descontados
            const sinDescuento = (pu: number) => leido.porcentaje > 0 ? Math.round(pu / (1 - leido.porcentaje / 100) * 100) / 100 : pu
            setTipoDocOriginal(cab.Doc_Referencia ?? "")
            setFechaDocOriginal(cab.Fecha_Doc_Ref ? String(cab.Fecha_Doc_Ref).slice(0, 10) : "")
            setSerieDocOriginal(cab.Serie_Doc_Ref ?? "")
            setNumeroDocOriginal(cab.Numero_Doc_ref != null ? String(cab.Numero_Doc_ref) : "")
            setSelectedAlmacen(almacen)

            const lineas: LineaDetalle[] = det.map((d) => {
                const afecto = Number(d.PUNoAfecto || 0) === 0
                return {
                    idArticulo: d.idArticulo != null ? String(d.idArticulo) : "",
                    CodigoArticulo: d.CodigoArticulo ?? "",
                    Articulo: `${d.CodigoArticulo ?? ""} - ${d.NombreItem ?? ""}`,
                    Cantidad: Number(d.Cantidad || 0),
                    PU: sinDescuento(Number(afecto ? d.PUIncluidoIGV : d.PUNoAfecto) || 0),
                    Afecto: afecto,
                    CuentaContab: d.CtaContb != null ? String(d.CtaContb) : "",
                    CentroCostos: d.Centro_Costos ?? "",
                    Lote: d.Lote ?? "",
                    Lotes: d.CodigoArticulo && almacen ? null : [],
                    // Lo guardado se respeta: no se reasigna automaticamente
                    CuentaManual: true,
                    CentroManual: true,
                    Guardada: true,
                }
            })
            setDetalle(lineas.length ? lineas : [lineaVacia(centroPorAlmacen(almacen, centrosCosto), cuentaPorDefecto(true, cuentas))])
            if (almacen) lineas.forEach((l, i) => { if (l.CodigoArticulo && !esLineaFlete(l)) cargarLotes(i, l.CodigoArticulo, almacen.IdAlmacen) })
            setBuscarOpen(false)
        } catch (e) {
            toast({ title: "No se pudo abrir", description: mensajeApi(e, "Error al obtener el comprobante."), variant: "destructive" })
        } finally {
            setAbriendo(false)
        }
    }

    // ── Eliminar: DELETE /hoja-blanco/comprobantes/:ide (borra, no anula; valida cierre) ──
    const [confirmEliminarOpen, setConfirmEliminarOpen] = useState(false)
    const [eliminando, setEliminando] = useState(false)
    async function eliminarComprobante() {
        if (ide === null) return
        setEliminando(true)
        try {
            await apiClient.delete(`/hoja-blanco/comprobantes/${ide}`)
            toast({ title: "Comprobante eliminado", description: `${serie}-${numeroTexto}` })
            reiniciarFormulario()
        } catch (e) {
            toast({ title: "No se pudo eliminar", description: mensajeApi(e, "Error al eliminar el comprobante."), variant: "destructive" })
        } finally {
            setEliminando(false)
        }
    }

    // ── Buscar: GET /hoja-blanco/comprobantes?fechaIni&fechaFin&tipoDoc ──
    const [buscarOpen, setBuscarOpen] = useState(false)
    const [buscarDesde, setBuscarDesde] = useState(primerDiaMes())
    const [buscarHasta, setBuscarHasta] = useState(hoy())
    const [buscarTipo, setBuscarTipo] = useState("")
    const [buscarTexto, setBuscarTexto] = useState("")
    const [resultados, setResultados] = useState<ComprobanteFila[] | null>(null)
    const [buscando, setBuscando] = useState(false)
    async function buscarComprobantes() {
        if (!buscarDesde || !buscarHasta) {
            toast({ title: "Rango de fechas", description: "Ingrese las dos fechas.", variant: "destructive" })
            return
        }
        setBuscando(true)
        try {
            const res = await apiClient.get("/hoja-blanco/comprobantes", {
                params: { fechaIni: buscarDesde, fechaFin: buscarHasta, tipoDoc: buscarTipo || undefined },
            })
            const filas: ComprobanteFila[] = res.data?.data?.data || []
            setResultados([...filas].sort((a, b) => String(b.Fecha).localeCompare(String(a.Fecha)) || b.Numero - a.Numero))
        } catch (e) {
            setResultados([])
            toast({ title: "No se pudo buscar", description: mensajeApi(e, "Error al listar los comprobantes."), variant: "destructive" })
        } finally {
            setBuscando(false)
        }
    }
    const resultadosFiltrados = useMemo(() => {
        const q = buscarTexto.trim().toLowerCase()
        if (!resultados || !q) return resultados ?? []
        return resultados.filter((r) =>
            `${r.Serie}-${r.Numero} ${r.CodigoClie} ${r.ClienteNombre ?? ""}`.toLowerCase().includes(q))
    }, [resultados, buscarTexto])

    return (
        <div className="grid gap-6">
            <div className="flex justify-end">
                <Button type="button" variant="outline" onClick={() => setBuscarOpen(true)} className="shrink-0 border-blue-200 text-blue-700 hover:bg-blue-50 dark:border-blue-900/60 dark:text-blue-400">
                    <Search className="mr-2 h-4 w-4" /> Buscar comprobante
                </Button>
            </div>

            {ide !== null && (
                <div className={cn(
                    "flex flex-col gap-3 rounded-xl border p-3 sm:flex-row sm:items-center sm:justify-between",
                    soloLectura ? "border-amber-300 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/30" : "border-blue-200 bg-blue-50 dark:border-blue-900/60 dark:bg-blue-950/30",
                )}>
                    <div className="min-w-0">
                        <p className={cn("text-sm font-semibold", soloLectura ? "text-amber-900 dark:text-amber-200" : "text-blue-900 dark:text-blue-200")}>
                            {bloqueado ? "Consultando" : "Editando"} {docSeleccionado?.Descripcion ?? tipoDoc} {serie}-{numeroTexto}
                        </p>
                        <p className={cn("text-xs", soloLectura ? "text-amber-700 dark:text-amber-400" : "text-blue-700 dark:text-blue-400")}>
                            {soloLectura
                                ? "Registrado por otro proceso (comprobante electrónico): solo consulta."
                                : `${origenAbierto === ORIGEN_WEB ? "Registrado desde esta pantalla" : "Registrado desde Access"}. ${modoEdicion
                                    ? "Guardar cambios reemplaza el comprobante y vuelve a centralizarlo."
                                    : "Presiona Modificar para editarlo."}`}
                        </p>
                    </div>
                    <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
                        {!soloLectura && !modoEdicion && (
                            <Button type="button" size="sm" onClick={() => setModoEdicion(true)} className="bg-blue-600 hover:bg-blue-700">
                                <Pencil className="mr-2 h-4 w-4" /> Modificar
                            </Button>
                        )}
                        {modoEdicion && (
                            // Descarta los cambios: vuelve a cargar el comprobante guardado
                            <Button type="button" size="sm" variant="outline" onClick={() => ide !== null && abrirComprobante(ide)} disabled={abriendo || guardando} className="bg-background">
                                Cancelar edición
                            </Button>
                        )}
                        <Button type="button" size="sm" variant="outline" onClick={() => setConfirmLimpiarOpen(true)} className="bg-background">
                            <FilePlus2 className="mr-2 h-4 w-4" /> Nuevo comprobante
                        </Button>
                    </div>
                </div>
            )}

            {/* ── Resumen arriba, como en el resto de Contabilidad ── */}
            <Card className="overflow-hidden shadow-md">
                <div className="flex flex-col gap-4 p-4 md:p-5">
                    <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-blue-100 bg-blue-50 text-blue-600 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-400">
                            <Receipt className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                            <h2 className="text-sm font-semibold leading-none text-foreground">Resumen del comprobante</h2>
                            <p className="mt-1 truncate text-xs text-muted-foreground">
                                {itemsConProducto} {itemsConProducto === 1 ? "item" : "items"} · {monedas.find((m) => m.value === moneda)?.label ?? "Sin moneda"}
                                {serie && ` · ${docSeleccionado?.Descripcion ?? ""} ${serie}-${numeroTexto}`}
                            </p>
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                        <TotalCard label="VVNA" hint="Valor venta no afecto" valor={`${simbolo} ${fmt(totales.vvna)}`} />
                        <TotalCard label="VVA" hint="Valor venta afecto" valor={`${simbolo} ${fmt(totales.vva)}`} />
                        <TotalCard label="IGV" hint={tasaIgv === null ? "Sin tasa" : `Impuesto ${(tasaIgv * 100).toFixed(tasaIgv * 100 % 1 ? 1 : 0)}%`} valor={`${simbolo} ${fmt(totales.igv)}`} />
                        <TotalCard label="Total" hint={descuento > 0 ? "Antes del descuento" : "A pagar"} valor={`${simbolo} ${fmt(totales.total)}`} destacado={descuento === 0} />
                    </div>

                    {/* Descuento global (pronto pago) */}
                    <div className={cn("flex flex-col gap-3 rounded-xl border p-3 sm:flex-row sm:items-center sm:justify-between",
                        descuento > 0 ? "border-amber-300 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/30" : "border-dashed border-border")}>
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Descuento global</span>
                            {[0, ...PORCENTAJES_DESCUENTO].map((p) => (
                                <button key={p} type="button" disabled={bloqueado} onClick={() => setDescuento(p)}
                                    className={cn("h-8 rounded-full border px-3 text-xs font-semibold transition-colors disabled:opacity-50",
                                        descuento === p ? "border-amber-500 bg-amber-500 text-white" : "border-border bg-background hover:border-amber-300")}>
                                    {p === 0 ? "Sin descuento" : `${p}%`}
                                </button>
                            ))}
                            <div className="flex h-8 items-center gap-1 rounded-full border border-border bg-background pl-3 pr-2">
                                <span className="text-xs text-muted-foreground">Otro</span>
                                <input type="number" min={0} max={99} step="0.5" disabled={bloqueado}
                                    value={PORCENTAJES_DESCUENTO.includes(descuento) || descuento === 0 ? "" : descuento}
                                    onChange={(e) => setDescuento(Math.min(Math.max(Number(e.target.value) || 0, 0), 99))}
                                    className="w-12 bg-transparent text-right text-xs font-semibold outline-none" placeholder="—" />
                                <span className="text-xs text-muted-foreground">%</span>
                            </div>
                        </div>
                        {descuento > 0 && (
                            <div className="flex items-center gap-4 text-sm">
                                <span className="text-amber-700 dark:text-amber-400">- {simbolo} {fmt(montoDescuento)}</span>
                                <div className="rounded-lg bg-amber-500 px-3 py-1.5 text-white">
                                    <span className="mr-2 text-[11px] font-bold uppercase tracking-wide">Saldo a pagar</span>
                                    <span className="font-mono text-base font-bold">{simbolo} {fmt(saldoPagar)}</span>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </Card>

            {/* ── Cabecera ── */}
            <Card className="shadow-md">
                <CardHeader className="border-b border-border bg-muted p-4 md:p-5">
                    <CardTitle className="text-base">Datos del comprobante</CardTitle>
                </CardHeader>
                <CardContent className="p-4 md:p-6">
                    {/* En consulta (comprobante abierto sin Modificar) la cabecera queda bloqueada */}
                    <fieldset disabled={bloqueado} className="m-0 grid min-w-0 gap-4 border-0 p-0">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <ComboTile
                            label="Documento"
                            required
                            value={tipoDoc}
                            items={tiposDocumento}
                            getKey={(i) => i.Cod_Tipo}
                            getLabel={(i) => i.Descripcion}
                            onSelect={(it) => { setTipoDoc(it.Cod_Tipo); setSerie(seriePorDefecto(series, it.Cod_Tipo)) }}
                            onClear={() => { setTipoDoc(""); setSerie("") }}
                            icon={FileText}
                            accent="violet"
                            title="Tipo de documento"
                            description="Factura, boleta o nota"
                        />
                        <ComboTile
                            label="Serie"
                            required
                            value={serie}
                            items={seriesOrdenadas}
                            getKey={(i) => i.Nro_Serie}
                            getLabel={(i) => `Serie ${i.Nro_Serie}`}
                            getSub={(i) => {
                                const doc = tiposDocumento.find((t) => t.Cod_Tipo === i.tipoDocumento)?.Descripcion
                                return `${doc ?? "Sin tipo"}${i.docElectronico ? " · electrónica" : ""}`
                            }}
                            loading={series.length === 0}
                            onSelect={(it) => setSerie(it.Nro_Serie)}
                            onClear={() => setSerie("")}
                            icon={Hash}
                            accent="violet"
                            title="Serie"
                            description={tipoDoc ? "Serie del comprobante" : "Elige primero el documento"}
                        />
                        <Campo label="Número">
                            <Input
                                value={loadingNumero ? "Calculando..." : numeroTexto}
                                placeholder={serie ? "" : "Elige la serie"}
                                disabled
                                className="bg-muted font-mono"
                            />
                        </Campo>
                        <Campo label="Fecha (*)">
                            <Input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
                        </Campo>
                    </div>

                    <ComboTile
                        label="Cliente"
                        required
                        value={codCliente}
                        items={clientes}
                        getKey={(i) => i.codigo}
                        getLabel={(i) => i.Nombre ?? ""}
                        getSub={(i) => `${i.codigo}${i.RUC ? ` · RUC ${i.RUC}` : ""}`}
                        onSelect={(it) => setCodCliente(it.codigo)}
                        onClear={() => setCodCliente("")}
                        icon={User}
                        accent="blue"
                        title="Cliente"
                        description="Buscar por código, nombre o RUC"
                        placeholder="Buscar cliente por código, nombre o RUC..."
                        pageSize={30}
                    />

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <ComboTile
                            label="Vendedor"
                            required
                            value={codVendedor}
                            items={vendedoresReal}
                            getKey={(i) => i.Codigo_Vend || i.codigo}
                            getLabel={(i) => `${i.Nombres || i.nombres} ${i.Apellidos || i.apellidos}`}
                            onSelect={(it) => setCodVendedor(it.Codigo_Vend || it.codigo)}
                            onClear={() => setCodVendedor("")}
                            icon={UserCheck}
                            accent="blue"
                            title="Vendedor"
                            description="Responsable de la venta"
                        />
                        <ComboTile
                            label="Condición"
                            required
                            value={condicion}
                            items={condicionesReal}
                            getKey={(i) => i.CodigoCondicion}
                            getLabel={(i) => i.Descripcion}
                            onSelect={(it) => setCondicion(it.CodigoCondicion)}
                            onClear={() => setCondicion("")}
                            icon={CalendarClock}
                            accent="violet"
                            title="Condición de pago"
                            description="Contado o crédito"
                        />
                        <ComboTile
                            label="Operación"
                            required
                            value={operacion}
                            items={operaciones}
                            getKey={(i) => i.Codigo_Op}
                            getLabel={(i) => i.Operacion}
                            loading={operaciones.length === 0}
                            onSelect={(it) => setOperacion(it.Codigo_Op)}
                            onClear={() => setOperacion("")}
                            icon={ArrowLeftRight}
                            accent="violet"
                            title="Operación"
                            description="Tipo de operación"
                        />
                        <ComboTile
                            label="Moneda"
                            required
                            value={moneda}
                            items={monedas}
                            getKey={(i) => i.value}
                            getLabel={(i) => i.label}
                            onSelect={(it) => setMoneda(it.value)}
                            onClear={() => setMoneda("")}
                            icon={Coins}
                            accent="blue"
                            title="Moneda"
                            description="Soles o dólares"
                        />
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <ComboTile
                            label="IGV"
                            required
                            value={tasaIgv === null ? "" : String(tasaIgv)}
                            items={tasasIgv}
                            getKey={(i) => String(i.Tasa)}
                            getLabel={(i) => `${(i.Tasa * 100).toFixed(2)}%`}
                            getSub={(i) => (i.Tasa === 0 ? "Exonerado / inafecto" : "Tasa IGV")}
                            loading={tasasIgv.length === 0}
                            onSelect={(it) => setTasaIgv(it.Tasa)}
                            onClear={() => setTasaIgv(null)}
                            icon={Percent}
                            accent="blue"
                            title="Tasa de IGV"
                            description="Impuesto aplicado"
                        />
                        <div className="flex min-w-0 flex-col gap-1.5">
                            <Label className="text-sm font-semibold text-foreground">Días crédito</Label>
                            <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/50 p-2.5">
                                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-200 dark:bg-slate-800">
                                    <CalendarClock className="h-4 w-4 text-slate-600 dark:text-slate-300" />
                                </div>
                                <div className="min-w-0">
                                    <p className="text-sm font-semibold leading-tight text-foreground">{diasCredito} {Number(diasCredito) === 1 ? "día" : "días"}</p>
                                    <p className="text-xs text-muted-foreground">Según la condición</p>
                                </div>
                            </div>
                        </div>
                        {/* reg ventas encabezado.Observaciones es varchar(100) */}
                        <div className="flex min-w-0 flex-col gap-1.5 sm:col-span-2">
                            <div className="flex items-center justify-between">
                                <Label htmlFor="observaciones" className="text-sm font-semibold text-foreground">Observaciones</Label>
                                <span className={cn("text-xs tabular-nums", observaciones.length >= MAX_OBS - 10 ? "font-semibold text-amber-600 dark:text-amber-400" : "text-muted-foreground")}>
                                    {observaciones.length}/{MAX_OBS}
                                </span>
                            </div>
                            <div className="relative">
                                <MessageSquareText className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                                <textarea
                                    id="observaciones"
                                    value={observaciones}
                                    maxLength={MAX_OBS}
                                    rows={2}
                                    onChange={(e) => setObservaciones(e.target.value)}
                                    placeholder="Notas del comprobante (opcional)"
                                    className="block w-full resize-none rounded-xl border border-border bg-background py-2.5 pl-9 pr-3 text-sm leading-relaxed text-foreground shadow-sm transition-colors placeholder:text-muted-foreground hover:border-blue-300 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:hover:border-blue-800"
                                />
                            </div>
                        </div>
                    </div>

                    {esNotaCreditoDebito && (
                        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 dark:border-amber-900/60 dark:bg-amber-950/30">
                            <p className="mb-3 text-xs font-bold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                                Documento referencia de Nota de Crédito / Débito
                            </p>
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                                <ComboTile
                                    label="Documento"
                                    value={tipoDocOriginal}
                                    items={tiposDocumento.filter((t) => t.Cod_Tipo === DOC_FACTURA || t.Cod_Tipo === DOC_BOLETA)}
                                    getKey={(i) => i.Cod_Tipo}
                                    getLabel={(i) => i.Descripcion}
                                    onSelect={(it) => setTipoDocOriginal(it.Cod_Tipo)}
                                    onClear={() => setTipoDocOriginal("")}
                                    icon={FileText}
                                    accent="violet"
                                    title="Documento origen"
                                    description="Factura o boleta"
                                />
                                <Campo label="Fecha">
                                    <Input type="date" value={fechaDocOriginal} onChange={(e) => setFechaDocOriginal(e.target.value)} />
                                </Campo>
                                <Campo label="Serie">
                                    <Input value={serieDocOriginal} onChange={(e) => setSerieDocOriginal(e.target.value)} />
                                </Campo>
                                <Campo label="Número">
                                    <Input value={numeroDocOriginal} onChange={(e) => setNumeroDocOriginal(e.target.value)} />
                                </Campo>
                            </div>
                        </div>
                    )}
                    </fieldset>
                </CardContent>
            </Card>

            {/* ── Detalle ── */}
            <Card className="shadow-md">
                <CardHeader className="border-b border-border bg-muted p-4 md:p-5">
                    <div className="flex items-center justify-between gap-3">
                        <CardTitle className="text-base">Detalle de items</CardTitle>
                        <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-semibold text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
                            {itemsConProducto} {itemsConProducto === 1 ? "item" : "items"}
                        </span>
                    </div>
                </CardHeader>
                <CardContent className="flex flex-col gap-4 p-4 md:p-6">
                    {/* Almacén: obligatorio antes de poder buscar/agregar productos */}
                    <div className={cn(
                        "flex flex-col gap-3 rounded-xl border p-3 sm:flex-row sm:items-center sm:justify-between",
                        selectedAlmacen ? "border-emerald-200 bg-emerald-50 dark:border-emerald-900/60 dark:bg-emerald-950/30" : "border-amber-300 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/30",
                    )}>
                        <div className="flex min-w-0 items-center gap-3">
                            <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full", selectedAlmacen ? "bg-emerald-600" : "bg-amber-500")}>
                                <Building2 className="h-5 w-5 text-white" />
                            </div>
                            <div className="min-w-0">
                                <p className={cn("text-sm font-semibold", selectedAlmacen ? "text-emerald-900 dark:text-emerald-200" : "text-amber-900 dark:text-amber-200")}>
                                    {selectedAlmacen ? `${selectedAlmacen.Codigo_Alm} - ${selectedAlmacen.Descripcion}` : "Selecciona el almacén"}
                                </p>
                                <p className={cn("text-xs", selectedAlmacen ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400")}>
                                    {selectedAlmacen ? "Almacén de despacho de esta venta" : "Chimbote / Trujillo — necesario para buscar y agregar items"}
                                </p>
                            </div>
                        </div>
                        <Button type="button" size="sm" variant="outline" onClick={solicitarCambioAlmacen} disabled={bloqueado} className="shrink-0 bg-background">
                            <Building2 className="mr-2 h-4 w-4" /> {selectedAlmacen ? "Cambiar almacén" : "Seleccionar almacén"}
                        </Button>
                    </div>

                    {/* Sin almacén el detalle queda deshabilitado (fieldset deshabilita todos los controles internos) */}
                    <fieldset disabled={!selectedAlmacen || bloqueado} className={cn("m-0 flex min-w-0 flex-col gap-3 border-0 p-0", !selectedAlmacen && "opacity-50")}>
                        {detalle.map((l, idx) => {
                            const importe = Number(l.Cantidad || 0) * Number(l.PU || 0)
                            const [codigoArt, ...resto] = l.Articulo.split(" - ")
                            const nombreArt = resto.join(" - ")
                            return (
                                <div key={idx} className="rounded-xl border border-border bg-background p-3 shadow-sm transition-colors hover:border-blue-300 dark:hover:border-blue-800 md:p-4">
                                    {/* Fila 1: producto + afecto + eliminar */}
                                    <div className="flex flex-col gap-3 md:flex-row md:items-center">
                                        <div className="flex min-w-0 flex-1 items-center gap-3">
                                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold text-muted-foreground">{idx + 1}</span>
                                            {esLineaFlete(l) ? (
                                                <div className="flex min-w-0 flex-1 items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-2.5 dark:border-amber-900/60 dark:bg-amber-950/30">
                                                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-500">
                                                        <Truck className="h-4 w-4 text-white" />
                                                    </div>
                                                    <div className="min-w-0 flex-1">
                                                        <p className="truncate text-sm font-semibold text-amber-900 dark:text-amber-200">{NOMBRE_FLETE}</p>
                                                        <p className="truncate font-mono text-xs text-amber-600 dark:text-amber-400">{COD_ARTICULO_FLETE} · Servicio (sin stock)</p>
                                                    </div>
                                                </div>
                                            ) : (
                                            <button
                                                type="button"
                                                onClick={() => abrirBuscadorItem(idx)}
                                                className={cn(
                                                    "flex min-w-0 flex-1 items-center gap-3 rounded-xl border p-2.5 text-left transition-colors disabled:cursor-not-allowed",
                                                    l.idArticulo
                                                        ? "border-violet-200 bg-violet-50 hover:bg-violet-100 dark:border-violet-900/60 dark:bg-violet-950/30"
                                                        : "border-dashed border-border hover:border-violet-400 hover:bg-violet-50/50 dark:hover:bg-violet-950/20",
                                                )}
                                            >
                                                <div className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full", l.idArticulo ? "bg-violet-600" : "bg-violet-100 dark:bg-violet-900/40")}>
                                                    <Package className={cn("h-4 w-4", l.idArticulo ? "text-white" : "text-violet-600 dark:text-violet-400")} />
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    {l.idArticulo ? (
                                                        <>
                                                            <p className="truncate text-sm font-semibold text-violet-900 dark:text-violet-200">{nombreArt || l.Articulo}</p>
                                                            <p className="truncate font-mono text-xs text-violet-600 dark:text-violet-400">{codigoArt}</p>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <p className="text-sm font-semibold text-foreground">Buscar producto</p>
                                                            <p className="text-xs text-muted-foreground">Por código o nombre en el almacén seleccionado</p>
                                                        </>
                                                    )}
                                                </div>
                                                <span className="hidden shrink-0 text-xs font-medium text-violet-600 dark:text-violet-400 sm:inline">
                                                    {l.idArticulo ? "Cambiar" : <Search className="h-4 w-4" />}
                                                </span>
                                            </button>
                                            )}
                                        </div>
                                        <div className="flex items-center justify-between gap-2 md:justify-end">
                                            <button
                                                type="button"
                                                onClick={() => cambiarAfecto(idx, !l.Afecto)}
                                                title="Afecto al IGV"
                                                className={cn(
                                                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed",
                                                    l.Afecto
                                                        ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-400"
                                                        : "border-border bg-muted text-muted-foreground hover:bg-muted/70",
                                                )}
                                            >
                                                <span className={cn("h-2 w-2 rounded-full", l.Afecto ? "bg-emerald-500" : "bg-muted-foreground/50")} />
                                                {l.Afecto ? "Afecto IGV" : "No afecto"}
                                            </button>
                                            <Button type="button" variant="ghost" size="icon" className="h-9 w-9 shrink-0 text-red-600 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/40" onClick={() => quitarLinea(idx)} aria-label="Quitar item">
                                                <Trash2 className="h-4 w-4" />
                                            </Button>
                                        </div>
                                    </div>

                                    {/* Fila 2 y 3: cantidad, precio y lote / cuenta, centro de costos e importe, en 3 columnas iguales */}
                                    {/* Hasta elegir el producto no se puede tocar nada de la línea */}
                                    <fieldset
                                        disabled={!l.idArticulo}
                                        title={!l.idArticulo ? "Primero elige el producto" : undefined}
                                        className="mt-3 grid min-w-0 grid-cols-2 gap-3 border-0 p-0 md:pl-10 lg:grid-cols-3 lg:items-stretch disabled:pointer-events-none disabled:opacity-50"
                                    >
                                        {l.Producto && (
                                            <div className="col-span-2 lg:col-span-3">
                                                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Precio de venta</p>
                                                <PriceSelector
                                                    selectedProduct={l.Producto}
                                                    priceType={l.TipoPrecio ?? "contado"}
                                                    onPriceTypeChange={(pt) => setLinea(idx, { TipoPrecio: pt, PUTexto: undefined, PU: precioDe(l.Producto!, pt, l.PU) })}
                                                    priceEdit={l.TipoPrecio === "custom" ? (l.PUTexto ?? l.PU) : 0}
                                                    onPriceEditChange={(v) => setLinea(idx, { TipoPrecio: "custom", PUTexto: String(v), PU: Number(v) || 0 })}
                                                    // Al salir del campo queda con dos decimales (7.6 → 7.60)
                                                    onPriceEditBlur={(e) => {
                                                        const n = Math.round((parseFloat(e.target.value) || 0) * 100) / 100
                                                        setLinea(idx, { TipoPrecio: "custom", PUTexto: n.toFixed(2), PU: n })
                                                    }}
                                                    currency={monedas.find((m) => m.value === moneda) || null}
                                                />
                                            </div>
                                        )}
                                        <div className="flex min-w-0 flex-col gap-1.5">
                                            <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Cantidad</Label>
                                            <Input
                                                type="number"
                                                inputMode="numeric"
                                                min={1}
                                                step={1}
                                                value={l.Cantidad}
                                                onKeyDown={(e) => { if ([".", ",", "-", "e", "E", "+"].includes(e.key)) e.preventDefault() }}
                                                onChange={(e) => {
                                                    // Cantidad en unidades enteras (sin decimales ni negativos)
                                                    const n = Math.floor(Number(e.target.value))
                                                    setLinea(idx, { Cantidad: Number.isFinite(n) && n > 0 ? n : 0 })
                                                }}
                                                className="h-[62px] text-right font-mono text-base"
                                            />
                                        </div>
                                        <div className="flex min-w-0 flex-col gap-1.5">
                                            <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{l.Afecto ? "PU con IGV" : "PU sin IGV"} ({simbolo})</Label>
                                            <Input type="number" min={0} step="0.01" value={l.PU} onChange={(e) => setLinea(idx, { PU: Number(e.target.value), PUTexto: undefined, ...(l.Producto ? { TipoPrecio: "custom" as PriceType } : {}) })} className="h-[62px] text-right font-mono text-base" />
                                        </div>
                                        <div className="col-span-2 flex min-w-0 flex-col gap-1.5 lg:col-span-1">
                                            {esLineaFlete(l) ? (
                                                <>
                                                    <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Lote</Label>
                                                    <div className="flex min-h-[62px] items-center rounded-xl border border-dashed border-border px-4 text-xs text-muted-foreground">
                                                        No aplica (servicio)
                                                    </div>
                                                </>
                                            ) : (
                                            <>
                                            <ComboTile
                                                label="Lote"
                                                compacto
                                                enLinea
                                                value={l.Lote}
                                                items={l.Lotes ?? []}
                                                getKey={(i) => i.Lote}
                                                getLabel={(i) => `Lote ${i.Lote}`}
                                                getSub={(i) => i.Saldo === null
                                                    ? "Lote guardado · sin saldo actual"
                                                    : `${i.VctoItem ? `Vence ${fechaCorta(i.VctoItem)}` : "Sin vencimiento"} · Disponible ${i.Disponible ?? Number(i.Saldo)}${i.Separado ? ` · Separado en pedidos ${i.Separado}` : ""}`}
                                                loading={l.Lotes === null}
                                                onSelect={(it) => setLinea(idx, { Lote: it.Lote })}
                                                onClear={() => setLinea(idx, { Lote: "" })}
                                                icon={Package}
                                                accent="violet"
                                                title="Lote"
                                                description={!l.idArticulo ? "Elige primero el producto" : l.Lotes?.length === 0 ? "Sin lotes con saldo" : "Vence primero arriba"}
                                            />
                                            {(() => {
                                                const elegido = l.Lotes?.find((x) => x.Lote === l.Lote)
                                                const crudo = elegido?.Disponible ?? elegido?.Saldo
                                                const saldo = crudo === null || crudo === undefined ? NaN : Number(crudo)
                                                return ide === null && Number.isFinite(saldo) && l.Cantidad > saldo ? (
                                                    <p className="text-xs font-medium text-amber-600 dark:text-amber-400">La cantidad supera lo disponible del lote ({saldo}).</p>
                                                ) : null
                                            })()}
                                            </>
                                            )}
                                        </div>
                                        <div className="col-span-2 lg:col-span-1">
                                            <ComboTile
                                                label="Cuenta contable"
                                                compacto
                                                enLinea
                                                value={l.CuentaContab}
                                                items={cuentas}
                                                getKey={(i) => String(i.IdCtaContable)}
                                                getLabel={(i) => i.Descricpion}
                                                getSub={(i) => i.Cod_Contab}
                                                loading={loadingCuentas}
                                                onSelect={(it) => setLinea(idx, { CuentaContab: String(it.IdCtaContable), CuentaManual: true })}
                                                onClear={() => setLinea(idx, { CuentaContab: "" })}
                                                confirmarCambio={l.CuentaManual ? undefined : {
                                                    titulo: "¿Cambiar la cuenta contable?",
                                                    descripcion: `Se asignó automáticamente la cuenta ${COD_CUENTA_AFECTA} de ventas afectas. Si la cambias, ya no se ajustará sola.`,
                                                }}
                                                icon={BookOpen}
                                                accent="blue"
                                                title="Cuenta contable"
                                                description="Cuenta de ventas"
                                            />
                                        </div>
                                        <div className="col-span-2 lg:col-span-1">
                                            <ComboTile
                                                label="Centro de costos"
                                                compacto
                                                enLinea
                                                value={l.CentroCostos}
                                                items={centrosCosto}
                                                getKey={(i) => i.Cod_CC}
                                                getLabel={(i) => i.Descripcion}
                                                loading={centrosCosto.length === 0}
                                                onSelect={(it) => setLinea(idx, { CentroCostos: it.Cod_CC, CentroManual: true })}
                                                onClear={() => setLinea(idx, { CentroCostos: "" })}
                                                confirmarCambio={{
                                                    titulo: "¿Cambiar el centro de costos?",
                                                    descripcion: `Por defecto va ${COD_CENTRO_POR_DEFECTO} ADMINISTRACION. ¿Seguro que esta línea va a otro centro de costos?`,
                                                }}
                                                icon={Target}
                                                accent="violet"
                                                title="Centro de costos"
                                                description="Sucursal"
                                            />
                                        </div>
                                        <div className="col-span-2 flex min-w-0 flex-col gap-1.5 lg:col-span-1">
                                            <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Importe</Label>
                                            <div className="flex min-h-[62px] flex-1 items-center justify-end rounded-xl border border-blue-100 bg-blue-50 px-4 dark:border-blue-900/60 dark:bg-blue-950/30">
                                                <span className="font-mono text-lg font-bold text-blue-800 dark:text-blue-200">{simbolo} {fmt(importe)}</span>
                                            </div>
                                        </div>
                                    </fieldset>
                                </div>
                            )
                        })}

                        <div className="flex flex-col gap-3 sm:flex-row">
                            <button
                                type="button"
                                onClick={agregarLinea}
                                className="group flex flex-1 items-center justify-center gap-3 rounded-xl border-2 border-dashed border-blue-200 p-4 text-sm font-semibold text-blue-600 transition-colors hover:border-blue-400 hover:bg-blue-50/60 disabled:cursor-not-allowed dark:border-blue-900/60 dark:text-blue-400 dark:hover:border-blue-700 dark:hover:bg-blue-950/20"
                            >
                                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-600 text-white shadow-sm transition-transform group-hover:scale-110 group-disabled:scale-100">
                                    <Plus className="h-4 w-4" />
                                </span>
                                Agregar otro item
                            </button>
                            <button
                                type="button"
                                onClick={agregarFlete}
                                disabled={detalle.some(esLineaFlete)}
                                title={detalle.some(esLineaFlete) ? "El comprobante ya tiene flete" : "Agregar flete como ítem (servicio, afecto a IGV)"}
                                className="group flex flex-1 items-center justify-center gap-3 rounded-xl border-2 border-dashed border-amber-300 p-4 text-sm font-semibold text-amber-700 transition-colors hover:border-amber-400 hover:bg-amber-50/60 disabled:cursor-not-allowed disabled:opacity-50 dark:border-amber-900/60 dark:text-amber-400 dark:hover:border-amber-700 dark:hover:bg-amber-950/20"
                            >
                                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-500 text-white shadow-sm transition-transform group-hover:scale-110 group-disabled:scale-100">
                                    <Truck className="h-4 w-4" />
                                </span>
                                Agregar flete
                            </button>
                        </div>
                    </fieldset>
                </CardContent>
            </Card>

            {/* ── Acciones ── */}
            <Card className="overflow-hidden shadow-md">
                {/* Acciones: Guardar / Imprimir a la izquierda, Limpiar a la derecha */}
                <div className="flex flex-col-reverse gap-2 bg-muted/40 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-col gap-2 sm:flex-row">
                        <Button type="button" onClick={handleGuardar} disabled={guardando || abriendo || bloqueado} className="bg-blue-600 font-semibold shadow-sm hover:bg-blue-700 sm:min-w-[140px]">
                            {guardando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                            {guardando ? "Guardando..." : ide !== null ? "Guardar cambios" : "Guardar"}
                        </Button>
                        <Button type="button" variant="outline" onClick={() => setPreviewOpen(true)} className="border-blue-200 text-blue-700 hover:bg-blue-50 hover:text-blue-800 dark:border-blue-900/60 dark:text-blue-400 dark:hover:bg-blue-950/40 sm:min-w-[140px]">
                            <Printer className="mr-2 h-4 w-4" /> Imprimir
                        </Button>
                    </div>
                    <div className="flex flex-col gap-2 sm:flex-row">
                        {ide !== null && !soloLectura && (
                            <Button type="button" variant="outline" onClick={() => setConfirmEliminarOpen(true)} disabled={eliminando || guardando} className="border-red-300 bg-red-600 text-white hover:bg-red-700 hover:text-white sm:min-w-[140px]">
                                {eliminando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
                                {eliminando ? "Eliminando..." : "Eliminar"}
                            </Button>
                        )}
                        <Button type="button" variant="outline" onClick={() => setConfirmLimpiarOpen(true)} className="border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40 sm:min-w-[140px]">
                            <Eraser className="mr-2 h-4 w-4" /> Limpiar
                        </Button>
                    </div>
                </div>
            </Card>

            <EmisionExitosa
                datos={emitido}
                onCerrar={() => { setEmitido(null); reiniciarFormulario(); setRecargaNumero((n) => n + 1) }}
            />

            {/* Confirmaciones animadas */}
            <ConfirmacionAnimada
                open={confirmLimpiarOpen}
                onOpenChange={setConfirmLimpiarOpen}
                icon={Eraser}
                titulo="¿Limpiar el comprobante?"
                descripcion={`Se borrarán la cabecera, el almacén y los ${itemsConProducto} ${itemsConProducto === 1 ? "item" : "items"} del detalle. Esta acción no se puede deshacer.`}
                textoConfirmar="Sí, limpiar todo"
                onConfirm={limpiarFormulario}
            />
            <ConfirmacionAnimada
                open={confirmEliminarOpen}
                onOpenChange={setConfirmEliminarOpen}
                icon={Trash2}
                titulo="¿Eliminar el comprobante?"
                descripcion={`Se borrará ${serie}-${numeroTexto} junto con su registro en el libro de ventas, la cuenta del cliente, el asiento contable y el movimiento de kardex. No se anula: se elimina y no se puede deshacer.${serieElectronica
                    ? ` ATENCIÓN: la serie ${serie} es electrónica. Si el comprobante ya se envió a SUNAT, borrarlo aquí no lo anula allá: corresponde comunicación de baja o nota de crédito.`
                    : ""}`}
                textoConfirmar="Sí, eliminar"
                onConfirm={eliminarComprobante}
            />
            <Dialog open={buscarOpen} onOpenChange={setBuscarOpen}>
                <DialogContent className="flex max-h-[90vh] max-w-4xl flex-col gap-4">
                    <DialogHeader>
                        <DialogTitle>Buscar comprobante</DialogTitle>
                        <DialogDescription>Comprobantes de venta registrados desde Access o desde esta pantalla.</DialogDescription>
                    </DialogHeader>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
                        <Campo label="Desde">
                            <Input type="date" value={buscarDesde} onChange={(e) => setBuscarDesde(e.target.value)} />
                        </Campo>
                        <Campo label="Hasta">
                            <Input type="date" value={buscarHasta} onChange={(e) => setBuscarHasta(e.target.value)} />
                        </Campo>
                        <Campo label="Documento">
                            <select
                                value={buscarTipo}
                                onChange={(e) => setBuscarTipo(e.target.value)}
                                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                            >
                                <option value="">Todos</option>
                                {tiposDocumento.map((t) => <option key={t.Cod_Tipo} value={t.Cod_Tipo}>{t.Descripcion}</option>)}
                            </select>
                        </Campo>
                        <Button type="button" onClick={buscarComprobantes} disabled={buscando} className="bg-blue-600 hover:bg-blue-700">
                            {buscando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />} Buscar
                        </Button>
                    </div>
                    {resultados !== null && (
                        <Input value={buscarTexto} onChange={(e) => setBuscarTexto(e.target.value)} placeholder="Filtrar por serie-número, código o nombre del cliente..." />
                    )}
                    <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-border">
                        {resultados === null ? (
                            <p className="p-6 text-center text-sm text-muted-foreground">Elige el rango de fechas y presiona Buscar.</p>
                        ) : resultadosFiltrados.length === 0 ? (
                            <p className="p-6 text-center text-sm text-muted-foreground">No se encontraron comprobantes.</p>
                        ) : (
                            <table className="w-full text-sm">
                                <thead className="sticky top-0 bg-muted text-xs uppercase text-muted-foreground">
                                    <tr>
                                        <th className="px-3 py-2 text-left">Fecha</th>
                                        <th className="px-3 py-2 text-left">Comprobante</th>
                                        <th className="px-3 py-2 text-left">Cliente</th>
                                        <th className="px-3 py-2 text-right">Total</th>
                                        <th className="px-3 py-2 text-left">Origen</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {resultadosFiltrados.map((r) => (
                                        <tr
                                            key={r.Ide}
                                            onClick={() => !abriendo && abrirComprobante(r.Ide)}
                                            className="cursor-pointer border-t border-border hover:bg-blue-50 dark:hover:bg-blue-950/30"
                                        >
                                            <td className="whitespace-nowrap px-3 py-2">{fechaCorta(r.Fecha)}</td>
                                            <td className="whitespace-nowrap px-3 py-2">
                                                <span className="font-medium">{r.DocumentoDescripcion ?? r.TipoDocumento}</span>{" "}
                                                <span className="font-mono">{r.Serie}-{String(r.Numero).padStart(6, "0")}</span>
                                            </td>
                                            <td className="px-3 py-2">
                                                <p className="truncate">{r.ClienteNombre ?? ""}</p>
                                                <p className="font-mono text-xs text-muted-foreground">{r.CodigoClie}</p>
                                            </td>
                                            <td className="whitespace-nowrap px-3 py-2 text-right font-mono">
                                                {r.Moneda === "USD" ? "US$" : "S/"} {fmt(Number(r.Total))}
                                            </td>
                                            <td className="whitespace-nowrap px-3 py-2 text-xs">
                                                {r.Origen === null ? "Access" : r.Origen === ORIGEN_WEB ? "Web" : "Otro proceso"}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                    </div>
                    {abriendo && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Abriendo comprobante...</p>}
                </DialogContent>
            </Dialog>
            <ConfirmacionAnimada
                open={confirmAlmacenOpen}
                onOpenChange={setConfirmAlmacenOpen}
                icon={Building2}
                titulo="¿Cambiar de almacén?"
                descripcion={`Si cambias de almacén se limpiará el detalle del pedido (${itemsConProducto} ${itemsConProducto === 1 ? "item" : "items"}), porque los productos y su stock dependen del almacén.`}
                textoConfirmar="Sí, cambiar almacén"
                onConfirm={() => setAlmacenModalOpen(true)}
            />

            <ComprobantePreviewModal open={previewOpen} onOpenChange={setPreviewOpen} data={previewData} />

            {/* Modales reusados tal cual del modulo Tomar Pedido */}
            <AlmacenModal
                open={almacenModalOpen}
                onOpenChange={setAlmacenModalOpen}
                almacenes={almacenes}
                selectedAlmacen={selectedAlmacen}
                onSelectAlmacen={(alm) => {
                    // Cambio real de almacén → el detalle del almacén anterior ya no aplica
                    if (selectedAlmacen && alm.IdAlmacen !== selectedAlmacen.IdAlmacen) {
                        setDetalle([lineaVacia(centroPorAlmacen(alm, centrosCosto), cuentaPorDefecto(true, cuentas))])
                        toast({ title: "Almacén cambiado", description: `Detalle limpiado. Ahora despachando desde ${alm.Descripcion}.` })
                    }
                    setSelectedAlmacen(alm)
                    setAlmacenModalOpen(false)
                }}
                loading={loadingAlmacenes}
            />
            <ProductSearchDialog
                open={productSearchOpen}
                onOpenChange={setProductSearchOpen}
                searchQuery={productSearchQuery}
                onSearchQueryChange={handleSearchQueryChange}
                filteredProducts={filteredProducts}
                onProductSelect={handleProductSelect}
                currency={monedas.find((m) => m.value === moneda) || null}
                loadingProducts={loadingProducts}
                // Los precios se eligen al seleccionar el producto, no hace falta verlos aquí.
                mostrarPrecios={false}
            />
        </div>
    )
}

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div className="flex min-w-0 flex-col gap-1.5">
            <Label className="text-sm font-semibold text-foreground">{label}</Label>
            {children}
        </div>
    )
}

function TotalCard({ label, hint, valor, destacado = false }: { label: string; hint: string; valor: string; destacado?: boolean }) {
    return (
        <div className={cn("rounded-xl border p-4", destacado
            ? "border-transparent bg-gradient-to-br from-blue-600 to-blue-800 text-white shadow-sm"
            : "border-border bg-muted/40")}>
            <div className="flex items-baseline justify-between gap-2">
                <span className={cn("text-xs font-bold uppercase tracking-wide", destacado ? "text-white" : "text-foreground")}>{label}</span>
                <span className={cn("truncate text-[11px]", destacado ? "text-blue-100" : "text-muted-foreground")}>{hint}</span>
            </div>
            <div className={cn("mt-2 font-mono text-xl font-bold", destacado ? "text-white" : "text-blue-700 dark:text-blue-400")}>{valor}</div>
        </div>
    )
}

// Combo con el mismo diseño de Cliente Cobranza: tarjeta con ícono que abre
// el buscador (InlineAutocomplete variant="tile") y, una vez elegido, tarjeta
// de color con el valor seleccionado y botón "Cambiar".
const TILE_ACCENTS = {
    blue: { card: "border-blue-200 bg-blue-50 dark:border-blue-900/60 dark:bg-blue-950/30", badge: "bg-blue-600", title: "text-blue-900 dark:text-blue-200", sub: "text-blue-600 dark:text-blue-400", button: "text-blue-600 border-blue-200 hover:bg-blue-100 dark:border-blue-900/60", itemBadge: "bg-blue-100 dark:bg-blue-900/40", itemIcon: "text-blue-600 dark:text-blue-400" },
    violet: { card: "border-violet-200 bg-violet-50 dark:border-violet-900/60 dark:bg-violet-950/30", badge: "bg-violet-600", title: "text-violet-900 dark:text-violet-200", sub: "text-violet-600 dark:text-violet-400", button: "text-violet-600 border-violet-200 hover:bg-violet-100 dark:border-violet-900/60", itemBadge: "bg-violet-100 dark:bg-violet-900/40", itemIcon: "text-violet-600 dark:text-violet-400" },
}

function ComboTile<T>({
    label, required, value, items, getKey, getLabel, getSub, onSelect, onClear,
    icon: Icon, accent = "blue", title, description, placeholder, loading, pageSize, confirmarCambio, compacto = false, enLinea = false,
}: {
    label: string
    required?: boolean
    value: string
    items: T[]
    getKey: (item: T) => string
    getLabel: (item: T) => string
    getSub?: (item: T) => string
    onSelect: (item: T) => void
    onClear: () => void
    icon: React.ComponentType<{ className?: string }>
    accent?: keyof typeof TILE_ACCENTS
    title: string
    description: string
    placeholder?: string
    loading?: boolean
    pageSize?: number
    /** Si se pasa, "Cambiar" pide confirmacion antes de liberar el valor */
    confirmarCambio?: { titulo: string; descripcion: string }
    /** Para columnas angostas: "Cambiar" pasa a ícono y el texto usa todo el ancho. */
    compacto?: boolean
    /** Dentro de una línea del detalle: etiqueta chica y la misma altura que los campos de al lado. */
    enLinea?: boolean
}) {
    const [search, setSearch] = useState("")
    const [confirmOpen, setConfirmOpen] = useState(false)
    const liberar = () => { setSearch(""); onClear() }
    const colors = TILE_ACCENTS[accent]
    const selected = items.find((i) => getKey(i) === value)
    const subDe = getSub ?? getKey

    const filtrados = useMemo(() => {
        const q = search.trim().toLowerCase()
        if (!q) return items
        // Hay registros sin nombre o sin código (null): se comparan como texto vacío.
        const texto = (v: unknown) => String(v ?? "").toLowerCase()
        return items.filter((i) => texto(getLabel(i)).includes(q) || texto(subDe(i)).includes(q))
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [items, search])

    return (
        <div className={cn("flex min-w-0 flex-col gap-1.5", enLinea && "h-full")}>
            <Label className={enLinea ? "text-xs font-semibold uppercase tracking-wide text-muted-foreground" : "text-sm font-semibold text-foreground"}>
                {label} {required && <span className="text-red-500">*</span>}
            </Label>
            {selected ? (
                <div className={cn("flex items-center gap-2 rounded-xl border p-2.5", enLinea && "min-h-[62px] flex-1", colors.card)}>
                    <div className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full", colors.badge)}>
                        <Icon className="h-4 w-4 text-white" />
                    </div>
                    <div className="min-w-0 flex-1">
                        <p className={cn("break-words text-sm font-semibold leading-tight", !enLinea && "line-clamp-2", colors.title)} title={getLabel(selected)}>{getLabel(selected)}</p>
                        <p className={cn("truncate font-mono text-xs", colors.sub)}>{subDe(selected)}</p>
                    </div>
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => (confirmarCambio ? setConfirmOpen(true) : liberar())}
                        title="Cambiar"
                        aria-label="Cambiar"
                        className={cn("h-7 shrink-0 bg-background text-xs", compacto ? "w-7 p-0" : "px-2.5", colors.button)}
                    >
                        {compacto ? <RefreshCw className="h-3.5 w-3.5" /> : "Cambiar"}
                    </Button>
                </div>
            ) : (
                <InlineAutocomplete<T>
                    variant="tile"
                    tileAccent={accent}
                    tileIcon={Icon}
                    tileTitle={title}
                    tileDescription={description}
                    placeholder={placeholder ?? `Buscar ${label.toLowerCase()}...`}
                    value={search}
                    onValueChange={setSearch}
                    items={filtrados}
                    loading={loading}
                    pageSize={pageSize}
                    getKey={getKey}
                    getItemLabel={getLabel}
                    onSelect={onSelect}
                    emptyMessage="No se encontraron resultados"
                    idleMessage="Sin opciones disponibles"
                    // La lista puede ser más ancha que el botón y el texto baja de línea: se lee completo.
                    contentClassName="min-w-[340px] max-w-[calc(100vw-2rem)]"
                    renderItem={(i) => (
                        <div className="flex items-center gap-3 px-3 py-2.5">
                            <div className={cn("shrink-0 rounded-full p-2", colors.itemBadge)}>
                                <Icon className={cn("h-4 w-4", colors.itemIcon)} />
                            </div>
                            <div className="min-w-0 flex-1">
                                <p className="break-words text-sm font-semibold leading-snug text-foreground">{getLabel(i)}</p>
                                <p className="font-mono text-xs text-muted-foreground">{subDe(i)}</p>
                            </div>
                        </div>
                    )}
                />
            )}
            {confirmarCambio && (
                <ConfirmacionAnimada
                    open={confirmOpen}
                    onOpenChange={setConfirmOpen}
                    icon={Icon}
                    tono="aviso"
                    titulo={confirmarCambio.titulo}
                    descripcion={confirmarCambio.descripcion}
                    textoConfirmar="Sí, cambiar"
                    onConfirm={liberar}
                />
            )}
        </div>
    )
}

// Aviso de comprobante emitido: cuenta 10 segundos y al aceptar (o al terminar)
// se cierra para seguir con otra hoja en blanco.
const SEGUNDOS_AVISO = 10

function EmisionExitosa({ datos, onCerrar }: {
    datos: { documento: string; numero: string; total: string; editado: boolean } | null
    onCerrar: () => void
}) {
    const [restan, setRestan] = useState(SEGUNDOS_AVISO)
    const cerrar = useRef(onCerrar)
    cerrar.current = onCerrar

    useEffect(() => {
        if (!datos) return
        setRestan(SEGUNDOS_AVISO)
        const t = setInterval(() => setRestan((n) => n - 1), 1000)
        return () => clearInterval(t)
    }, [datos])

    useEffect(() => {
        if (datos && restan <= 0) cerrar.current()
    }, [datos, restan])

    return (
        <AlertDialog open={!!datos} onOpenChange={(v) => { if (!v) onCerrar() }}>
            <AlertDialogContent className="max-w-md overflow-hidden">
                <div className="flex flex-col items-center gap-3 pt-2 text-center">
                    <div className="relative flex h-16 w-16 items-center justify-center">
                        <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400/40" />
                        <span className="relative flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-950/60">
                            <CheckCircle2 className="h-8 w-8 text-emerald-600 dark:text-emerald-400" />
                        </span>
                    </div>
                    <AlertDialogHeader className="items-center space-y-1.5 sm:text-center">
                        <AlertDialogTitle className="text-center text-lg">
                            {datos?.editado ? "Cambios guardados" : "Emitido exitosamente"}
                        </AlertDialogTitle>
                        <AlertDialogDescription className="text-center">
                            {datos?.documento} <span className="font-mono font-semibold text-foreground">{datos?.numero}</span>{" "}
                            {datos?.editado ? "ha sido actualizada" : "ha sido emitida exitosamente"}.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <p className="font-mono text-2xl font-bold text-emerald-700 dark:text-emerald-400">{datos?.total}</p>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-emerald-500 transition-[width] duration-1000 ease-linear"
                             style={{ width: `${(Math.max(restan, 0) / SEGUNDOS_AVISO) * 100}%` }} />
                    </div>
                    <p className="text-xs text-muted-foreground">
                        El formulario se limpiará en <b className="tabular-nums text-foreground">{Math.max(restan, 0)}</b> s para registrar otra donación.
                    </p>
                </div>
                <AlertDialogFooter className="sm:justify-center">
                    <AlertDialogAction onClick={onCerrar} className="min-w-[160px] bg-emerald-600 hover:bg-emerald-700">
                        Aceptar
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    )
}

// Confirmación con ícono animado (onda + balanceo), usada para Limpiar y
// para Cambiar almacén.
function ConfirmacionAnimada({
    open, onOpenChange, icon: Icon, titulo, descripcion, textoConfirmar, onConfirm, tono = "peligro",
}: {
    open: boolean
    onOpenChange: (open: boolean) => void
    icon: React.ComponentType<{ className?: string }>
    titulo: string
    descripcion: string
    textoConfirmar: string
    onConfirm: () => void
    /** peligro (rojo): borra datos · aviso (ámbar): cambia un valor asignado automáticamente */
    tono?: "peligro" | "aviso"
}) {
    const c = tono === "aviso"
        ? { onda: "bg-amber-400/40", fondo: "bg-amber-100 dark:bg-amber-950/60", icono: "text-amber-600 dark:text-amber-400", boton: "bg-amber-500 hover:bg-amber-600" }
        : { onda: "bg-red-400/40", fondo: "bg-red-100 dark:bg-red-950/60", icono: "text-red-600 dark:text-red-400", boton: "bg-red-600 hover:bg-red-700" }
    return (
        <AlertDialog open={open} onOpenChange={onOpenChange}>
            <AlertDialogContent className="max-w-md overflow-hidden">
                <div className="flex flex-col items-center gap-3 pt-2 text-center">
                    <div className="relative flex h-16 w-16 items-center justify-center">
                        <span className={cn("absolute inset-0 animate-ping rounded-full", c.onda)} />
                        <span className={cn("relative flex h-16 w-16 items-center justify-center rounded-full", c.fondo)}>
                            <Icon className={cn("h-7 w-7 animate-[wiggle_0.9s_ease-in-out_infinite]", c.icono)} />
                        </span>
                    </div>
                    <AlertDialogHeader className="items-center sm:text-center">
                        <AlertDialogTitle>{titulo}</AlertDialogTitle>
                        <AlertDialogDescription>{descripcion}</AlertDialogDescription>
                    </AlertDialogHeader>
                </div>
                <AlertDialogFooter className="gap-2 sm:justify-center">
                    <AlertDialogCancel className="mt-0">Cancelar</AlertDialogCancel>
                    <AlertDialogAction onClick={onConfirm} className={cn("text-white", c.boton)}>
                        {textoConfirmar}
                    </AlertDialogAction>
                </AlertDialogFooter>
                <style>{`@keyframes wiggle { 0%,100% { transform: rotate(0deg) } 25% { transform: rotate(-14deg) } 75% { transform: rotate(14deg) } }`}</style>
            </AlertDialogContent>
        </AlertDialog>
    )
}
