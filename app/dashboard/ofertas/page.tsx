'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { BadgePercent, CalendarDays, Eye, EyeOff, Gift, ImagePlus, Loader2, Megaphone, Package, PackageX, Pencil, Plus, RefreshCcw, Search, Send, Tag, Trash2, Undo2, X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
    AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import apiClient from "@/app/api/client"
import { toast } from "@/app/hooks/useToast"
import PortadaSection from "@/components/ofertas/PortadaSection"
import EnConstruccion, { esEnConstruccion } from "@/components/EnConstruccion"

/**
 * Ofertas para la web de clientes (cliente.difar.click). Se crean en borrador; al publicarlas las ve el cliente
 * de la zona elegida (o de todas) mientras estén vigentes, y si "Mostrar como anuncio" está activo aparece en
 * una ventana al entrar. La oferta es un anuncio: no cambia el precio de los pedidos.
 */
type Tipo = "descuento" | "regalo" | "bonificacion" | "precio_especial" | "por_vencer"
type Estado = "borrador" | "publicada" | "vencida"

interface OfertaFila {
    id: number
    titulo: string
    descripcion: string | null
    tipo: Tipo
    dscto_pct: string | number | null
    monto_minimo: string | number | null
    regalo: string | null
    cod_articulo_regalo?: string | null
    cant_regalo?: number | null
    nombre_regalo?: string | null
    vigencia_desde: string | null
    vigencia_hasta: string | null
    condicion: string | null
    nombre_zona: string | null
    zona: number | null
    estado: Estado
    imagen_url: string | null
    mostrar_modal: number
    productos: number
    modificado_por: string | null
    creado_por: string | null
    /** SQL 10: lote por vencer sin unidades desde esta fecha ("aaaa-mm-dd hh:mm:ss"); desde el día siguiente ya no se ve en la web. */
    agotada_desde?: string | null
    oculta_en_web?: boolean
}

/** "25/12/2026 15:06" a partir de "2026-12-25 15:06:00". */
const fechaHora = (v: string) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(v)
    return m ? `${m[3]}/${m[2]}/${m[1]}${m[4] ? ` ${m[4]}:${m[5]}` : ""}` : v
}

interface Producto {
    cod_articulo: string
    nombre: string
    presentacion?: string | null
    cod_lote: string
    compra: string
    gratis: string
    precio_especial: string
    dscto_pct: string
}

interface Formulario {
    id: number | null
    /** Estado de la oferta que se edita (null = nueva). */
    estado: Estado | null
    titulo: string
    descripcion: string
    tipo: Tipo
    dscto_pct: string
    monto_minimo: string
    regalo: string
    /** Artículo del inventario que se regala (tipo regalo): entra al pedido web a precio 0. */
    regalo_articulo: { cod_articulo: string; nombre: string } | null
    cant_regalo: string
    vigencia_desde: string
    vigencia_hasta: string
    condicion_pago: string
    zona: string
    mostrar_modal: boolean
    imagen_url: string | null
    quitar_imagen: boolean
    productos: Producto[]
}

const TIPOS: Record<Tipo, { nombre: string; ayuda: string; icono: typeof Tag; color: string }> = {
    descuento: { nombre: "Descuento %", ayuda: "Ej.: 3% de descuento pagando al contado. Puedes limitarlo a algunos productos.", icono: BadgePercent, color: "bg-blue-50 text-blue-700 border-blue-200" },
    regalo: { nombre: "Regalo por compra", ayuda: "Ej.: por compras desde S/ 500 un ventilador. Elige el artículo del inventario: el pedido web lo agrega solo a S/ 0 si hay stock.", icono: Gift, color: "bg-pink-50 text-pink-700 border-pink-200" },
    bonificacion: { nombre: "Bonificación (N + M)", ayuda: "Ej.: compra 10 y recibe 1 gratis del mismo producto.", icono: Package, color: "bg-emerald-50 text-emerald-700 border-emerald-200" },
    precio_especial: { nombre: "Precio especial", ayuda: "Precio rebajado por producto mientras dure la oferta.", icono: Tag, color: "bg-amber-50 text-amber-700 border-amber-200" },
    por_vencer: { nombre: "Por vencer", ayuda: "Productos de un lote próximo a vencer, con su precio o descuento.", icono: CalendarDays, color: "bg-orange-50 text-orange-700 border-orange-200" },
}

const ESTADOS: Record<Estado, { texto: string; clase: string }> = {
    publicada: { texto: "Publicada", clase: "bg-green-50 text-green-700 border-green-200" },
    borrador: { texto: "Borrador", clase: "bg-slate-50 text-slate-700 border-slate-200" },
    vencida: { texto: "Vencida", clase: "bg-red-50 text-red-700 border-red-200" },
}

const FILTROS: { id: Estado | "todas"; texto: string }[] = [
    { id: "todas", texto: "Todas" },
    { id: "publicada", texto: "Publicadas" },
    { id: "borrador", texto: "Borradores" },
    { id: "vencida", texto: "Vencidas" },
]

const VACIO: Formulario = {
    id: null, estado: null, titulo: "", descripcion: "", tipo: "descuento", dscto_pct: "", monto_minimo: "", regalo: "",
    regalo_articulo: null, cant_regalo: "1",
    vigencia_desde: "", vigencia_hasta: "", condicion_pago: "", zona: "", mostrar_modal: true,
    imagen_url: null, quitar_imagen: false, productos: [],
}

const mensajeDe = (e: any, porDefecto: string) => e?.response?.data?.message || porDefecto
const dia = (v: string | null) => (v ? String(v).slice(0, 10) : "")
const fechaCorta = (v: string | null) => {
    const s = dia(v)
    if (!s) return null
    const [a, m, d] = s.split("-")
    return `${d}/${m}/${a}`
}
const num = (v: string | number | null | undefined) => (v === null || v === undefined || v === "" ? null : Number(v))
const soles = (v: string | number | null) => (num(v) == null ? "" : `S/ ${Number(v).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`)
const pct = (v: string | number | null) => (num(v) == null ? "" : `${Number(v).toLocaleString("es-PE", { maximumFractionDigits: 2 })}%`)

/** Lo que verá el cliente como resumen de la oferta. */
function resumen(o: Pick<OfertaFila, "tipo" | "dscto_pct" | "monto_minimo" | "regalo" | "productos" | "nombre_regalo" | "cant_regalo">) {
    switch (o.tipo) {
        case "descuento": return `${pct(o.dscto_pct) || "—"} de descuento`
        case "regalo": return `Desde ${soles(o.monto_minimo) || "—"}: ${o.nombre_regalo ? `${o.cant_regalo ?? 1} × ${o.nombre_regalo}` : o.regalo || "—"}`
        case "bonificacion": return `Compra y recibe gratis · ${o.productos} producto(s)`
        case "precio_especial": return `Precio especial · ${o.productos} producto(s)`
        case "por_vencer": return `Por vencer · ${o.productos} producto(s)`
    }
}

/** Lo mismo que exige el SP al publicar, para avisar antes de enviar. null = todo bien. */
function faltaEnOferta(f: Formulario): string | null {
    if (!f.titulo.trim()) return "Escribe el título de la oferta."
    if (f.vigencia_desde && f.vigencia_hasta && f.vigencia_hasta < f.vigencia_desde) return "La fecha “hasta” no puede ser anterior a la fecha “desde”."
    const n = (v: string) => Number(v)
    if (f.tipo === "descuento" && !(n(f.dscto_pct) > 0 && n(f.dscto_pct) <= 100)) return "Indica el porcentaje de descuento (entre 0.01 y 100)."
    if (f.tipo === "regalo" && !(n(f.monto_minimo) > 0)) return "Indica la compra mínima en S/."
    if (f.tipo === "regalo" && (!f.regalo_articulo || !(Number.isInteger(n(f.cant_regalo)) && n(f.cant_regalo) > 0))) return "Elige el artículo del inventario que se regala y su cantidad."
    if (f.tipo === "bonificacion") {
        if (f.productos.length === 0) return "Agrega al menos un producto con “compra N y recibe M gratis”."
        const malo = f.productos.find((p) => !(n(p.compra) > 0) || !(n(p.gratis) > 0))
        if (malo) return `Completa compra y gratis de ${malo.nombre}.`
    }
    if (f.tipo === "precio_especial") {
        if (f.productos.length === 0) return "Agrega al menos un producto con su precio especial."
        const malo = f.productos.find((p) => !(n(p.precio_especial) > 0))
        if (malo) return `Indica el precio especial de ${malo.nombre}.`
    }
    if (f.tipo === "por_vencer") {
        if (f.productos.length === 0) return "Agrega al menos un producto con su lote por vencer."
        const malo = f.productos.find((p) => !p.cod_lote.trim())
        if (malo) return `Indica el lote de ${malo.nombre}.`
    }
    return null
}

export default function OfertasPage() {
    const [ofertas, setOfertas] = useState<OfertaFila[]>([])
    const [cargando, setCargando] = useState(true)
    const [enConstruccion, setEnConstruccion] = useState(false)
    const [filtro, setFiltro] = useState<Estado | "todas">("todas")
    const [busqueda, setBusqueda] = useState("")
    const [zonas, setZonas] = useState<{ id: number; nombre: string }[]>([])
    const [condiciones, setCondiciones] = useState<{ codigo: string; nombre: string }[]>([])
    const [form, setForm] = useState<Formulario | null>(null)
    const [imagen, setImagen] = useState<File | null>(null)
    const [guardando, setGuardando] = useState(false)
    // Evita dos envíos por doble clic (el estado de React tarda un render en deshabilitar el botón).
    const enviando = useRef(false)
    const [confirmar, setConfirmar] = useState<{ accion: "publicar" | "retirar" | "eliminar"; oferta: OfertaFila } | null>(null)
    const [procesando, setProcesando] = useState(false)

    const cargar = useCallback(async () => {
        setCargando(true)
        try {
            const res = await apiClient.get("/ofertas")
            setOfertas(res.data?.data ?? [])
        } catch (e) {
            if (esEnConstruccion(e)) { setEnConstruccion(true); return }
            toast({ title: "Error", description: mensajeDe(e, "No se pudieron cargar las ofertas."), variant: "destructive" })
        } finally {
            setCargando(false)
        }
    }, [])

    useEffect(() => { cargar() }, [cargar])
    useEffect(() => {
        apiClient.get("/ofertas/catalogos")
            .then((r) => { setZonas(r.data?.data?.zonas ?? []); setCondiciones(r.data?.data?.condiciones ?? []) })
            .catch(() => { /* el formulario funciona sin estas listas: "Todas" */ })
    }, [])

    const visibles = useMemo(() => {
        const q = busqueda.trim().toLowerCase()
        return ofertas
            .filter((o) => filtro === "todas" || o.estado === filtro)
            .filter((o) => !q || [o.titulo, o.descripcion, o.regalo, o.nombre_zona].some((v) => String(v ?? "").toLowerCase().includes(q)))
    }, [ofertas, filtro, busqueda])

    const cuenta = (e: Estado) => ofertas.filter((o) => o.estado === e).length

    const abrirNueva = () => { setImagen(null); setForm({ ...VACIO }) }

    const abrirEdicion = async (o: OfertaFila) => {
        try {
            const r = await apiClient.get(`/ofertas/${o.id}`)
            const d = r.data?.data
            setImagen(null)
            setForm({
                id: d.id, estado: d.estado ?? null, titulo: d.titulo ?? "", descripcion: d.descripcion ?? "", tipo: d.tipo,
                dscto_pct: d.dscto_pct != null ? String(Number(d.dscto_pct)) : "",
                monto_minimo: d.monto_minimo != null ? String(Number(d.monto_minimo)) : "",
                regalo: d.regalo ?? "",
                regalo_articulo: d.cod_articulo_regalo ? { cod_articulo: d.cod_articulo_regalo, nombre: d.nombre_regalo ?? d.cod_articulo_regalo } : null,
                cant_regalo: d.cant_regalo != null ? String(d.cant_regalo) : "1",
                vigencia_desde: dia(d.vigencia_desde), vigencia_hasta: dia(d.vigencia_hasta),
                condicion_pago: d.condicion_pago ?? "", zona: d.zona != null ? String(d.zona) : "",
                mostrar_modal: !!Number(d.mostrar_modal), imagen_url: d.imagen_url, quitar_imagen: false,
                productos: (d.productos ?? []).map((p: any) => ({
                    cod_articulo: p.cod_articulo, nombre: p.nombre ?? p.cod_articulo, presentacion: p.presentacion,
                    cod_lote: p.cod_lote ?? "",
                    compra: p.cant_paga != null ? String(p.cant_paga) : "",
                    gratis: p.cant_paga != null && p.cant_lleva != null ? String(p.cant_lleva - p.cant_paga) : "",
                    precio_especial: p.precio_especial != null ? String(Number(p.precio_especial)) : "",
                    dscto_pct: p.dscto_pct != null ? String(Number(p.dscto_pct)) : "",
                })),
            })
        } catch (e) {
            toast({ title: "Error", description: mensajeDe(e, "No se pudo abrir la oferta."), variant: "destructive" })
        }
    }

    const guardar = async (publicarDespues: boolean) => {
        if (!form || enviando.current) return
        const falta = faltaEnOferta(form)
        if (falta) { toast({ title: "Falta un dato", description: falta, variant: "destructive" }); return }
        enviando.current = true
        setGuardando(true)
        let id = form.id
        try {
            const datos = {
                titulo: form.titulo, descripcion: form.descripcion, tipo: form.tipo,
                dscto_pct: form.dscto_pct, monto_minimo: form.monto_minimo,
                regalo: form.regalo.trim() || form.regalo_articulo?.nombre || "",
                cod_articulo_regalo: form.regalo_articulo?.cod_articulo ?? null, cant_regalo: form.cant_regalo,
                vigencia_desde: form.vigencia_desde || null, vigencia_hasta: form.vigencia_hasta || null,
                condicion_pago: form.condicion_pago || null, zona: form.zona || null,
                mostrar_modal: form.mostrar_modal, quitar_imagen: form.quitar_imagen && !imagen,
                productos: form.productos.map((p) => ({
                    cod_articulo: p.cod_articulo, cod_lote: p.cod_lote,
                    compra: form.tipo === "bonificacion" ? p.compra : null,
                    gratis: form.tipo === "bonificacion" ? p.gratis : null,
                    precio_especial: form.tipo === "precio_especial" || form.tipo === "por_vencer" ? p.precio_especial : null,
                    dscto_pct: form.tipo === "descuento" || form.tipo === "por_vencer" ? p.dscto_pct : null,
                })),
            }
            const cuerpo = new FormData()
            cuerpo.append("datos", JSON.stringify(datos))
            if (imagen) cuerpo.append("imagen", imagen)
            const cfg = { headers: { "Content-Type": "multipart/form-data" } }
            const r = id ? await apiClient.put(`/ofertas/${id}`, cuerpo, cfg) : await apiClient.post("/ofertas", cuerpo, cfg)
            const guardada = r.data?.data ?? {}
            id = Number(guardada.id_oferta) || id
            // Desde aquí el formulario edita ESTA oferta: si algo falla después, reintentar no crea otra.
            setImagen(null)
            setForm((f) => (f ? { ...f, id, estado: guardada.estado ?? f.estado ?? "borrador", imagen_url: guardada.imagen_url ?? null, quitar_imagen: false } : f))
        } catch (e) {
            toast({ title: "No se pudo guardar", description: mensajeDe(e, "Inténtalo de nuevo."), variant: "destructive" })
            enviando.current = false
            setGuardando(false)
            return
        }
        try {
            if (publicarDespues && id) {
                await apiClient.post(`/ofertas/${id}/publicar`)
                toast({ description: "Oferta publicada: ya la ven los clientes." })
            } else {
                toast({ description: form.id ? "Cambios guardados." : "Oferta guardada como borrador." })
            }
            setForm(null)
        } catch (e) {
            // Quedó guardada como borrador; el formulario sigue abierto sobre la misma oferta.
            toast({ title: "Guardada como borrador, pero no se pudo publicar", description: mensajeDe(e, "Inténtalo de nuevo."), variant: "destructive" })
        } finally {
            enviando.current = false
            setGuardando(false)
            await cargar()
        }
    }

    const ejecutar = async () => {
        if (!confirmar) return
        const { accion, oferta } = confirmar
        setProcesando(true)
        try {
            if (accion === "eliminar") await apiClient.delete(`/ofertas/${oferta.id}`)
            else await apiClient.post(`/ofertas/${oferta.id}/${accion}`)
            toast({ description: accion === "publicar" ? "Oferta publicada: ya la ven los clientes." : accion === "retirar" ? "Oferta retirada: los clientes ya no la ven." : "Oferta eliminada." })
            setConfirmar(null)
            await cargar()
        } catch (e) {
            toast({ title: "No se pudo completar", description: mensajeDe(e, "Inténtalo de nuevo."), variant: "destructive" })
        } finally {
            setProcesando(false)
        }
    }

    if (enConstruccion) {
        return (
            <div className="grid grid-cols-1 gap-6">
                <h1 className="text-3xl font-bold tracking-tight text-foreground">Ofertas</h1>
                <EnConstruccion detalle="Las ofertas para la web de clientes se habilitarán próximamente." />
            </div>
        )
    }

    return (
        <div className="grid grid-cols-1 gap-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div className="flex flex-col gap-1">
                    <h1 className="text-3xl font-bold tracking-tight text-foreground">Ofertas</h1>
                    <p className="text-muted-foreground">Publica promociones para los clientes en la web cliente.difar.click</p>
                </div>
                <Button onClick={abrirNueva}><Plus className="mr-2 h-4 w-4" />Nueva oferta</Button>
            </div>

            <PortadaSection />

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap gap-2">
                    {FILTROS.map((f) => (
                        <Button key={f.id} size="sm" variant={filtro === f.id ? "default" : "outline"} onClick={() => setFiltro(f.id)}>
                            {f.texto}
                            {f.id !== "todas" && cuenta(f.id) > 0 && <span className="ml-1.5 text-xs opacity-80">({cuenta(f.id)})</span>}
                        </Button>
                    ))}
                </div>
                <div className="flex gap-2">
                    <div className="relative min-w-0 flex-1 sm:w-72">
                        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                        <Input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar oferta" className="pl-8" />
                    </div>
                    <Button variant="outline" size="icon" onClick={cargar} disabled={cargando} aria-label="Actualizar">
                        <RefreshCcw className={`h-4 w-4 ${cargando ? "animate-spin" : ""}`} />
                    </Button>
                </div>
            </div>

            {cargando ? (
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-56 rounded-xl" />)}
                </div>
            ) : visibles.length === 0 ? (
                <div className="rounded-xl border border-dashed py-14 text-center">
                    <Megaphone className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
                    <p className="text-sm text-muted-foreground">{ofertas.length === 0 ? "Aún no hay ofertas. Crea la primera con “Nueva oferta”." : "No hay ofertas con este filtro."}</p>
                </div>
            ) : (
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {visibles.map((o) => {
                        const t = TIPOS[o.tipo]
                        const Icono = t.icono
                        const desde = fechaCorta(o.vigencia_desde)
                        const hasta = fechaCorta(o.vigencia_hasta)
                        return (
                            <div key={o.id} className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card shadow-sm">
                                {o.imagen_url ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img src={o.imagen_url} alt="" className="h-32 w-full object-cover" />
                                ) : (
                                    <div className={`flex h-20 items-center gap-2 border-b px-4 ${t.color}`}>
                                        <Icono className="h-6 w-6" /><span className="text-sm font-semibold">{t.nombre}</span>
                                    </div>
                                )}
                                <div className="flex flex-1 flex-col gap-2 p-4">
                                    <div className="flex items-start justify-between gap-2">
                                        <p className="min-w-0 font-semibold leading-snug text-foreground">{o.titulo}</p>
                                        <Badge variant="outline" className={`shrink-0 ${ESTADOS[o.estado].clase}`}>{ESTADOS[o.estado].texto}</Badge>
                                    </div>
                                    {o.agotada_desde && (
                                        <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
                                            <PackageX className="mt-0.5 h-4 w-4 shrink-0" />
                                            <p>
                                                <b>Agotada</b> el {fechaHora(o.agotada_desde)}: el lote ya no tiene unidades.{" "}
                                                {o.oculta_en_web ? "Ya no se ve en la web de clientes." : "Hoy se ve como agotada; desde mañana deja de verse sola."}
                                                {" "}Si cambias el lote por uno con stock, vuelve a mostrarse.
                                            </p>
                                        </div>
                                    )}
                                    <p className="text-sm font-medium text-foreground/80">{resumen(o)}</p>
                                    {o.descripcion && <p className="line-clamp-2 text-sm text-muted-foreground">{o.descripcion}</p>}
                                    <div className="mt-auto space-y-1 pt-2 text-xs text-muted-foreground">
                                        <p className="flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5" />
                                            {desde || hasta ? `${desde ? `Del ${desde}` : "Desde hoy"}${hasta ? ` al ${hasta}` : " · sin fecha de fin"}` : "Sin fecha de fin"}
                                        </p>
                                        <p>Zona: {o.nombre_zona || "Todas"}{o.condicion ? ` · ${o.condicion}` : ""}</p>
                                        <p className="flex items-center gap-1.5">
                                            {Number(o.mostrar_modal) ? <><Eye className="h-3.5 w-3.5" />Se anuncia al entrar</> : <><EyeOff className="h-3.5 w-3.5" />Solo en la lista de ofertas</>}
                                        </p>
                                    </div>
                                    <div className="flex flex-wrap gap-2 border-t pt-3">
                                        <Button size="sm" variant="outline" onClick={() => abrirEdicion(o)}><Pencil className="mr-1.5 h-3.5 w-3.5" />Editar</Button>
                                        {o.estado === "publicada" ? (
                                            <Button size="sm" variant="outline" onClick={() => setConfirmar({ accion: "retirar", oferta: o })}><Undo2 className="mr-1.5 h-3.5 w-3.5" />Retirar</Button>
                                        ) : (
                                            <Button size="sm" onClick={() => setConfirmar({ accion: "publicar", oferta: o })}><Send className="mr-1.5 h-3.5 w-3.5" />Publicar</Button>
                                        )}
                                        <Button size="sm" variant="ghost" className="ml-auto text-red-600 hover:text-red-700" onClick={() => setConfirmar({ accion: "eliminar", oferta: o })} aria-label="Eliminar">
                                            <Trash2 className="h-4 w-4" />
                                        </Button>
                                    </div>
                                </div>
                            </div>
                        )
                    })}
                </div>
            )}

            {form && (
                <FormularioOferta
                    form={form} setForm={setForm} imagen={imagen} setImagen={setImagen}
                    zonas={zonas} condiciones={condiciones} guardando={guardando}
                    onGuardar={guardar} onCerrar={() => !guardando && setForm(null)}
                />
            )}

            <AlertDialog open={!!confirmar} onOpenChange={(v) => !v && !procesando && setConfirmar(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>
                            {confirmar?.accion === "publicar" ? "Publicar oferta" : confirmar?.accion === "retirar" ? "Retirar oferta" : "Eliminar oferta"}
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            {confirmar?.accion === "publicar" && <>“{confirmar.oferta.titulo}” la verán los clientes de {confirmar.oferta.nombre_zona || "todas las zonas"} mientras esté vigente.</>}
                            {confirmar?.accion === "retirar" && <>“{confirmar.oferta.titulo}” deja de verse en la web de clientes y vuelve a borrador.</>}
                            {confirmar?.accion === "eliminar" && <>“{confirmar.oferta.titulo}” se eliminará{confirmar.oferta.estado === "publicada" ? " y los clientes dejarán de verla" : ""}.</>}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={procesando}>Cancelar</AlertDialogCancel>
                        <AlertDialogAction
                            disabled={procesando}
                            className={confirmar?.accion === "eliminar" ? "bg-red-600 hover:bg-red-700" : undefined}
                            onClick={(e) => { e.preventDefault(); ejecutar() }}
                        >
                            {procesando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            {confirmar?.accion === "publicar" ? "Publicar" : confirmar?.accion === "retirar" ? "Retirar" : "Eliminar"}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    )
}

function FormularioOferta({ form, setForm, imagen, setImagen, zonas, condiciones, guardando, onGuardar, onCerrar }: {
    form: Formulario
    setForm: React.Dispatch<React.SetStateAction<Formulario | null>>
    imagen: File | null
    setImagen: (f: File | null) => void
    zonas: { id: number; nombre: string }[]
    condiciones: { codigo: string; nombre: string }[]
    guardando: boolean
    onGuardar: (publicar: boolean) => void
    onCerrar: () => void
}) {
    const cambiar = (c: Partial<Formulario>) => setForm((f) => (f ? { ...f, ...c } : f))
    const archivo = useRef<HTMLInputElement>(null)
    const vistaPrevia = useMemo(() => (imagen ? URL.createObjectURL(imagen) : null), [imagen])
    useEffect(() => () => { if (vistaPrevia) URL.revokeObjectURL(vistaPrevia) }, [vistaPrevia])
    const imagenActual = vistaPrevia ?? (form.quitar_imagen ? null : form.imagen_url)

    const conProductos = form.tipo !== "regalo"
    const productosObligatorios = form.tipo === "bonificacion" || form.tipo === "precio_especial" || form.tipo === "por_vencer"

    const elegirImagen = (f: File | undefined) => {
        if (!f) return
        if (!/^image\/(jpe?g|png|webp)$/i.test(f.type)) { toast({ description: "Usa una imagen JPG, PNG o WEBP.", variant: "destructive" }); return }
        if (f.size > 3 * 1024 * 1024) { toast({ description: "La imagen pesa más de 3 MB.", variant: "destructive" }); return }
        setImagen(f)
    }

    const cambiarProducto = (i: number, c: Partial<Producto>) =>
        cambiar({ productos: form.productos.map((p, j) => (j === i ? { ...p, ...c } : p)) })

    return (
        <Dialog open onOpenChange={(v) => !v && onCerrar()}>
            <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>{form.id ? `Editar oferta #${form.id}` : "Nueva oferta"}</DialogTitle>
                    <DialogDescription>
                        {form.estado === "publicada"
                            ? "Está publicada: los cambios se ven de inmediato en la web de clientes."
                            : form.id ? "Es un borrador: los clientes no la ven hasta que la publiques." : "Se guarda como borrador. Los clientes la ven solo cuando la publicas."}
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-5">
                    <div className="space-y-2">
                        <Label>Tipo de oferta</Label>
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                            {(Object.keys(TIPOS) as Tipo[]).map((t) => {
                                const Icono = TIPOS[t].icono
                                return (
                                    <button
                                        key={t} type="button" onClick={() => cambiar({ tipo: t })}
                                        className={`flex flex-col items-center gap-1 rounded-lg border p-2 text-center text-xs font-medium transition ${form.tipo === t ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted"}`}
                                    >
                                        <Icono className="h-5 w-5" />{TIPOS[t].nombre}
                                    </button>
                                )
                            })}
                        </div>
                        <p className="text-xs text-muted-foreground">{TIPOS[form.tipo].ayuda}</p>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-1.5 sm:col-span-2">
                            <Label htmlFor="titulo">Título *</Label>
                            <Input id="titulo" maxLength={150} value={form.titulo} onChange={(e) => cambiar({ titulo: e.target.value })} placeholder="Ej.: 3% de descuento pagando al contado" />
                        </div>
                        <div className="space-y-1.5 sm:col-span-2">
                            <Label htmlFor="descripcion">Descripción</Label>
                            <Textarea id="descripcion" maxLength={500} rows={2} value={form.descripcion} onChange={(e) => cambiar({ descripcion: e.target.value })} placeholder="Condiciones, stock limitado, cómo acceder…" />
                        </div>

                        {form.tipo === "descuento" && (
                            <div className="space-y-1.5">
                                <Label htmlFor="pct">Descuento (%) *</Label>
                                <Input id="pct" type="number" min="0.01" max="100" step="0.01" value={form.dscto_pct} onChange={(e) => cambiar({ dscto_pct: e.target.value })} placeholder="3" />
                            </div>
                        )}
                        {form.tipo === "regalo" && (
                            <>
                                <div className="space-y-1.5">
                                    <Label htmlFor="monto">Compra mínima (S/) *</Label>
                                    <Input id="monto" type="number" min="0.01" step="0.01" value={form.monto_minimo} onChange={(e) => cambiar({ monto_minimo: e.target.value })} placeholder="500" />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="cant-regalo">Cantidad que se regala *</Label>
                                    <Input id="cant-regalo" type="number" min="1" step="1" value={form.cant_regalo} onChange={(e) => cambiar({ cant_regalo: e.target.value })} placeholder="1" />
                                </div>
                                <div className="space-y-1.5 sm:col-span-2">
                                    <Label>Artículo que se regala *</Label>
                                    <ArticuloRegalo valor={form.regalo_articulo} onElegir={(a) => cambiar({ regalo_articulo: a })} />
                                </div>
                                <div className="space-y-1.5 sm:col-span-2">
                                    <Label htmlFor="regalo">Texto para el cliente (opcional)</Label>
                                    <Input id="regalo" maxLength={150} value={form.regalo} onChange={(e) => cambiar({ regalo: e.target.value })} placeholder={form.regalo_articulo?.nombre ?? "Ventilador de pie"} />
                                </div>
                            </>
                        )}

                        <div className="space-y-1.5">
                            <Label htmlFor="desde">Vigente desde</Label>
                            <Input id="desde" type="date" value={form.vigencia_desde} onChange={(e) => cambiar({ vigencia_desde: e.target.value })} />
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="hasta">Hasta</Label>
                            <Input id="hasta" type="date" value={form.vigencia_hasta} onChange={(e) => cambiar({ vigencia_hasta: e.target.value })} />
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="zona">Zona</Label>
                            <select id="zona" value={form.zona} onChange={(e) => cambiar({ zona: e.target.value })} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                                <option value="">Todas las zonas</option>
                                {zonas.map((z) => <option key={z.id} value={z.id}>{z.nombre}</option>)}
                            </select>
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="cond">Condición de pago (se muestra al cliente)</Label>
                            <select id="cond" value={form.condicion_pago} onChange={(e) => cambiar({ condicion_pago: e.target.value })} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                                <option value="">Cualquiera</option>
                                {condiciones.map((c) => <option key={c.codigo} value={c.codigo}>{c.nombre}</option>)}
                            </select>
                        </div>
                    </div>

                    <div className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center">
                        <div className="flex h-24 w-full shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted sm:w-40">
                            {imagenActual
                                // eslint-disable-next-line @next/next/no-img-element
                                ? <img src={imagenActual} alt="" className="h-full w-full object-cover" />
                                : <ImagePlus className="h-6 w-6 text-muted-foreground" />}
                        </div>
                        <div className="min-w-0 flex-1 space-y-2">
                            <p className="text-sm font-medium">Imagen del anuncio (opcional)</p>
                            <p className="text-xs text-muted-foreground">JPG, PNG o WEBP hasta 3 MB. Medida recomendada 1600 × 450 px: es el banner de la portada del Inicio. Sin imagen se arma un banner con el tipo de oferta y la foto del producto.</p>
                            <div className="flex flex-wrap gap-2">
                                <input ref={archivo} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { elegirImagen(e.target.files?.[0]); e.target.value = "" }} />
                                <Button type="button" size="sm" variant="outline" onClick={() => archivo.current?.click()}><ImagePlus className="mr-1.5 h-3.5 w-3.5" />{imagenActual ? "Cambiar" : "Elegir imagen"}</Button>
                                {imagenActual && <Button type="button" size="sm" variant="ghost" onClick={() => { setImagen(null); cambiar({ quitar_imagen: true }) }}><X className="mr-1.5 h-3.5 w-3.5" />Quitar</Button>}
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
                        <div>
                            <p className="text-sm font-medium">Mostrar como anuncio al entrar</p>
                            <p className="text-xs text-muted-foreground">El cliente la ve en una ventana al abrir la web, con el botón “Ver oferta”.</p>
                        </div>
                        <Switch checked={form.mostrar_modal} onCheckedChange={(v) => cambiar({ mostrar_modal: v })} />
                    </div>

                    {conProductos && (
                        <ProductosOferta form={form} obligatorio={productosObligatorios} onCambiar={cambiarProducto}
                            onAgregar={(p) => cambiar({ productos: [...form.productos, p] })}
                            onQuitar={(i) => cambiar({ productos: form.productos.filter((_, j) => j !== i) })} />
                    )}
                </div>

                <DialogFooter className="gap-2 sm:gap-0">
                    <Button variant="outline" onClick={onCerrar} disabled={guardando}>Cancelar</Button>
                    {form.estado === "publicada" ? (
                        <Button onClick={() => onGuardar(false)} disabled={guardando}>
                            {guardando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Guardar cambios
                        </Button>
                    ) : (
                        <>
                            <Button variant="secondary" onClick={() => onGuardar(false)} disabled={guardando}>
                                {guardando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{form.id ? "Guardar cambios" : "Guardar borrador"}
                            </Button>
                            <Button onClick={() => onGuardar(true)} disabled={guardando}>
                                <Send className="mr-2 h-4 w-4" />Guardar y publicar
                            </Button>
                        </>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}

/** Lote del inventario (todos los almacenes): unidades vendibles = stock físico sin vencer (GET /ofertas/lotes). */
interface LoteInventario {
    lote: string
    vence: string | null
    unidades: number
    vencido: boolean
}

const mesAnio = (iso: string | null) => (iso ? `${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "sin fecha")

/** Aviso del lote elegido para una oferta por vencer: el pedido web solo la aplica si el lote tiene unidades. */
function avisoLote(codLote: string, lotes: LoteInventario[] | "error" | undefined): string | null {
    const lote = codLote.trim()
    if (!lote || !lotes || lotes === "error") return null
    const l = lotes.find((x) => x.lote === lote)
    if (!l) return "Ese lote no está en el inventario: la oferta saldrá agotada en la web y no se aplicará."
    if (l.vencido) return "Ese lote ya venció: la oferta saldrá agotada en la web y no se aplicará."
    if (l.unidades <= 0) return "Ese lote no tiene stock físico: la oferta saldrá agotada en la web y no se aplicará."
    return null
}

function ProductosOferta({ form, obligatorio, onCambiar, onAgregar, onQuitar }: {
    form: Formulario
    obligatorio: boolean
    onCambiar: (i: number, c: Partial<Producto>) => void
    onAgregar: (p: Producto) => void
    onQuitar: (i: number) => void
}) {
    const [q, setQ] = useState("")
    const [resultados, setResultados] = useState<{ cod_articulo: string; nombre: string }[]>([])
    const [buscando, setBuscando] = useState(false)

    useEffect(() => {
        const texto = q.trim()
        if (texto.length < 2) { setResultados([]); return }
        const t = setTimeout(async () => {
            setBuscando(true)
            try {
                const r = await apiClient.get("/ofertas/productos", { params: { q: texto } })
                setResultados(r.data?.data ?? [])
            } catch {
                setResultados([])
            } finally {
                setBuscando(false)
            }
        }, 300)
        return () => clearTimeout(t)
    }, [q])

    const yaEsta = new Set(form.productos.map((p) => p.cod_articulo))
    const tipo = form.tipo

    // Lotes de cada producto (solo por vencer): para sugerir el lote y advertir si no tiene unidades.
    const [lotes, setLotes] = useState<Record<string, LoteInventario[] | "error">>({})
    const pedidos = useRef(new Set<string>())
    useEffect(() => {
        if (tipo !== "por_vencer") return
        for (const { cod_articulo } of form.productos) {
            if (pedidos.current.has(cod_articulo)) continue
            pedidos.current.add(cod_articulo)
            apiClient.get("/ofertas/lotes", { params: { cod_articulo } })
                .then((r) => setLotes((m) => ({ ...m, [cod_articulo]: r.data?.data ?? [] })))
                .catch(() => setLotes((m) => ({ ...m, [cod_articulo]: "error" })))
        }
    }, [tipo, form.productos])

    return (
        <div className="space-y-3 rounded-lg border p-3">
            <div>
                <p className="text-sm font-medium">Productos {obligatorio ? "*" : "(opcional)"}</p>
                <p className="text-xs text-muted-foreground">
                    {tipo === "descuento" && "Sin productos, el descuento aplica a toda la compra en la web."}
                    {tipo === "bonificacion" && "Indica cuántas unidades compra y cuántas recibe gratis."}
                    {tipo === "precio_especial" && "Indica el precio especial de cada producto."}
                    {tipo === "por_vencer" && "Indica el lote y su precio o descuento."}
                </p>
            </div>
            <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar producto por nombre o código" className="pl-8" />
                {buscando && <Loader2 className="absolute right-2.5 top-2.5 h-4 w-4 animate-spin text-muted-foreground" />}
                {resultados.length > 0 && (
                    <div className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-md border bg-popover shadow-md">
                        {resultados.map((r) => (
                            <button
                                key={r.cod_articulo} type="button" disabled={yaEsta.has(r.cod_articulo)}
                                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-muted disabled:opacity-50"
                                onClick={() => {
                                    onAgregar({ cod_articulo: r.cod_articulo, nombre: r.nombre, cod_lote: "", compra: tipo === "bonificacion" ? "10" : "", gratis: tipo === "bonificacion" ? "1" : "", precio_especial: "", dscto_pct: "" })
                                    setQ(""); setResultados([])
                                }}
                            >
                                <span className="min-w-0 truncate">{r.nombre}</span>
                                <span className="shrink-0 font-mono text-xs text-muted-foreground">{yaEsta.has(r.cod_articulo) ? "agregado" : r.cod_articulo}</span>
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {form.productos.length > 0 && (
                <div className="divide-y rounded-md border">
                    {form.productos.map((p, i) => {
                        const delProducto = lotes[p.cod_articulo]
                        const aviso = tipo === "por_vencer" ? avisoLote(p.cod_lote, delProducto) : null
                        return (
                        <div key={p.cod_articulo} className="p-2">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium">{p.nombre}</p>
                                <p className="font-mono text-xs text-muted-foreground">{p.cod_articulo}{p.presentacion ? ` · ${p.presentacion}` : ""}</p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                {tipo === "bonificacion" && (
                                    <>
                                        <span className="text-xs text-muted-foreground">Compra</span>
                                        <Input type="number" min="1" className="h-8 w-16" value={p.compra} onChange={(e) => onCambiar(i, { compra: e.target.value })} />
                                        <span className="text-xs text-muted-foreground">+ gratis</span>
                                        <Input type="number" min="1" className="h-8 w-16" value={p.gratis} onChange={(e) => onCambiar(i, { gratis: e.target.value })} />
                                    </>
                                )}
                                {tipo === "por_vencer" && (
                                    <>
                                        <Input
                                            placeholder="Lote" maxLength={30} className={`h-8 w-28 ${aviso ? "border-amber-500 focus-visible:ring-amber-500" : ""}`}
                                            list={`lotes-${p.cod_articulo}`} value={p.cod_lote} onChange={(e) => onCambiar(i, { cod_lote: e.target.value })}
                                        />
                                        {Array.isArray(delProducto) && (
                                            <datalist id={`lotes-${p.cod_articulo}`}>
                                                {delProducto.filter((l) => !l.vencido).map((l) => (
                                                    <option key={l.lote} value={l.lote}>{`vence ${mesAnio(l.vence)} · ${l.unidades} u.`}</option>
                                                ))}
                                            </datalist>
                                        )}
                                    </>
                                )}
                                {(tipo === "precio_especial" || tipo === "por_vencer") && (
                                    <Input type="number" min="0.01" step="0.01" placeholder="Precio S/" className="h-8 w-24" value={p.precio_especial} onChange={(e) => onCambiar(i, { precio_especial: e.target.value })} />
                                )}
                                {(tipo === "descuento" || tipo === "por_vencer") && (
                                    <Input type="number" min="0.01" max="100" step="0.01" placeholder="% dscto" className="h-8 w-20" value={p.dscto_pct} onChange={(e) => onCambiar(i, { dscto_pct: e.target.value })} />
                                )}
                                <Button type="button" size="icon" variant="ghost" className="h-8 w-8" onClick={() => onQuitar(i)} aria-label="Quitar producto"><X className="h-4 w-4" /></Button>
                            </div>
                        </div>
                        {aviso && <p role="alert" className="mt-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">{aviso}</p>}
                        {tipo === "por_vencer" && !aviso && p.cod_lote.trim() && Array.isArray(delProducto) && (() => {
                            const l = delProducto.find((x) => x.lote === p.cod_lote.trim())
                            return l ? <p className="mt-1.5 text-xs text-muted-foreground">Vence {mesAnio(l.vence)} · {l.unidades} unidades disponibles</p> : null
                        })()}
                        </div>
                        )
                    })}
                </div>
            )}
        </div>
    )
}

/** Buscador de un artículo del inventario (el regalo por compra mínima). */
function ArticuloRegalo({ valor, onElegir }: {
    valor: { cod_articulo: string; nombre: string } | null
    onElegir: (a: { cod_articulo: string; nombre: string } | null) => void
}) {
    const [q, setQ] = useState("")
    const [resultados, setResultados] = useState<{ cod_articulo: string; nombre: string }[]>([])
    const [buscando, setBuscando] = useState(false)

    useEffect(() => {
        const texto = q.trim()
        if (texto.length < 2) { setResultados([]); return }
        const t = setTimeout(async () => {
            setBuscando(true)
            try {
                const r = await apiClient.get("/ofertas/productos", { params: { q: texto } })
                setResultados(r.data?.data ?? [])
            } catch {
                setResultados([])
            } finally {
                setBuscando(false)
            }
        }, 300)
        return () => clearTimeout(t)
    }, [q])

    if (valor) {
        return (
            <div className="flex items-center gap-2 rounded-md border p-2">
                <Gift className="h-4 w-4 shrink-0 text-pink-600" />
                <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{valor.nombre}</p>
                    <p className="font-mono text-xs text-muted-foreground">{valor.cod_articulo}</p>
                </div>
                <Button type="button" size="sm" variant="ghost" onClick={() => onElegir(null)}><X className="mr-1.5 h-3.5 w-3.5" />Cambiar</Button>
            </div>
        )
    }
    return (
        <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar artículo por nombre o código (ventilador, canasta…)" className="pl-8" />
            {buscando && <Loader2 className="absolute right-2.5 top-2.5 h-4 w-4 animate-spin text-muted-foreground" />}
            {resultados.length > 0 && (
                <div className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-md border bg-popover shadow-md">
                    {resultados.map((r) => (
                        <button
                            key={r.cod_articulo} type="button"
                            className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
                            onClick={() => { onElegir(r); setQ(""); setResultados([]) }}
                        >
                            <span className="min-w-0 truncate">{r.nombre}</span>
                            <span className="shrink-0 font-mono text-xs text-muted-foreground">{r.cod_articulo}</span>
                        </button>
                    ))}
                </div>
            )}
            <p className="mt-1 text-xs text-muted-foreground">Debe tener stock en el almacén: si no hay, el pedido sale sin el regalo y Facturación ve el aviso en la nota.</p>
        </div>
    )
}
