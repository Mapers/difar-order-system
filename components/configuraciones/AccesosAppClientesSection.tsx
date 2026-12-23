'use client'

import { useCallback, useEffect, useMemo, useState } from "react"
import { AlertTriangle, CheckCircle, Loader2, Phone, RefreshCcw, Search, ShieldOff, Smartphone, UserCheck, XCircle } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
    AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import apiClient from "@/app/api/client"
import { Switch } from "@/components/ui/switch"
import { toast } from "@/app/hooks/useToast"

/**
 * Accesos a la app/web de clientes (cliente.difar.click). Solo en Configuraciones: aprueban los mismos roles que
 * cambian la línea de crédito (el backend exige ese menú). Muestra quién pidió el acceso junto a la ficha del
 * cliente del maestro para comparar antes de aprobar.
 */
interface Acceso {
    id_cliente_usuario: number
    ruc: string
    nombre: string
    cargo: string | null
    telefono: string
    activo: number
    creado_en: string | null
    id_solicitud: number | null
    estado_solicitud: string | null
    fecha_solicitud: string | null
    razon_social: string | null
    representante_legal: string | null
    telefono_ficha: string | null
    correo: string | null
    direccion: string | null
    condicion: string | null
    linea_credito: string | number | null
    vendedor: string | null
    zona: string | null
    otros_usuarios_activos: number
}

type Filtro = "pendiente" | "activo" | "todos"
type Accion = { tipo: "aprobar" | "rechazar" | "retirar"; acceso: Acceso }

const FILTROS: { id: Filtro; texto: string }[] = [
    { id: "pendiente", texto: "Pendientes" },
    { id: "activo", texto: "Con acceso" },
    { id: "todos", texto: "Todos" },
]

const ACCION: Record<Accion["tipo"], { titulo: string; boton: string; ok: string; ruta: (a: Acceso) => string; cuerpo: (a: Acceso) => object | undefined }> = {
    aprobar: { titulo: "Aprobar acceso", boton: "Aprobar", ok: "Acceso aprobado. Ya puede ingresar con su RUC.", ruta: (a) => `/cliente-app/admin/altas/${a.id_solicitud}/aprobar`, cuerpo: (a) => ({ ruc: a.ruc }) },
    rechazar: { titulo: "Rechazar acceso", boton: "Rechazar", ok: "Solicitud rechazada.", ruta: (a) => `/cliente-app/admin/altas/${a.id_solicitud}/rechazar`, cuerpo: (a) => ({ ruc: a.ruc }) },
    retirar: { titulo: "Retirar acceso", boton: "Retirar acceso", ok: "Acceso retirado. Ya no podrá ingresar.", ruta: (a) => `/cliente-app/admin/usuarios/${a.id_cliente_usuario}/baja`, cuerpo: () => undefined },
}

const soles = (v: string | number | null) =>
    v == null || v === "" ? "—" : `S/ ${Number(v).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const fecha = (v: string | null) => {
    if (!v) return "—"
    const d = new Date(v)
    return Number.isNaN(d.getTime()) ? v : d.toLocaleString("es-PE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })
}

const celular = (t: string) => t.replace(/(\d{3})(\d{3})(\d{3})/, "$1 $2 $3")
const mensajeDe = (e: any, porDefecto: string) => e?.response?.data?.message || porDefecto

function Dato({ etiqueta, valor }: { etiqueta: string; valor: React.ReactNode }) {
    return (
        <div className="flex justify-between gap-3 py-1 text-sm">
            <span className="text-muted-foreground shrink-0">{etiqueta}</span>
            <span className="text-right font-medium text-foreground break-words min-w-0">{valor || "—"}</span>
        </div>
    )
}

export default function AccesosAppClientesSection({ onOpenModalChange }: { onOpenModalChange: (fn: (() => void) | null) => void }) {
    const [accesos, setAccesos] = useState<Acceso[]>([])
    const [cargando, setCargando] = useState(true)
    const [filtro, setFiltro] = useState<Filtro>("pendiente")
    const [busqueda, setBusqueda] = useState("")
    const [accion, setAccion] = useState<Accion | null>(null)
    const [enviando, setEnviando] = useState(false)

    useEffect(() => { onOpenModalChange(null) }, [onOpenModalChange])

    const cargar = useCallback(async () => {
        setCargando(true)
        try {
            const res = await apiClient.get("/cliente-app/admin/accesos")
            setAccesos(res.data?.data ?? [])
        } catch (e) {
            toast({ title: "Error", description: mensajeDe(e, "No se pudieron cargar los accesos."), variant: "destructive" })
        } finally {
            setCargando(false)
        }
    }, [])

    useEffect(() => { cargar() }, [cargar])

    const pendientes = accesos.filter((a) => !Number(a.activo)).length
    const visibles = useMemo(() => {
        const q = busqueda.trim().toLowerCase()
        return accesos
            .filter((a) => filtro === "todos" || (filtro === "pendiente" ? !Number(a.activo) : !!Number(a.activo)))
            .filter((a) => !q || [a.ruc, a.razon_social, a.nombre, a.telefono].some((v) => String(v ?? "").toLowerCase().includes(q)))
    }, [accesos, filtro, busqueda])

    const confirmar = async () => {
        if (!accion) return
        const cfg = ACCION[accion.tipo]
        setEnviando(true)
        try {
            await apiClient.post(cfg.ruta(accion.acceso), cfg.cuerpo(accion.acceso))
            toast({ description: cfg.ok })
            setAccion(null)
            await cargar()
        } catch (e) {
            toast({ title: "No se pudo completar", description: mensajeDe(e, "Inténtalo de nuevo."), variant: "destructive" })
        } finally {
            setEnviando(false)
        }
    }

    return (
        <div className="min-w-0 space-y-4">
            <SwitchComisionWeb />
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap gap-2">
                    {FILTROS.map((f) => (
                        <Button key={f.id} size="sm" variant={filtro === f.id ? "default" : "outline"} onClick={() => setFiltro(f.id)}>
                            {f.texto}
                            {f.id === "pendiente" && pendientes > 0 && (
                                <Badge className="ml-2 bg-amber-500 hover:bg-amber-500 text-white">{pendientes}</Badge>
                            )}
                        </Button>
                    ))}
                </div>
                <div className="flex gap-2">
                    <div className="relative min-w-0 flex-1 sm:w-72">
                        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                        <Input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="RUC, razón social, nombre o celular" className="pl-8" />
                    </div>
                    <Button variant="outline" size="icon" onClick={cargar} disabled={cargando} aria-label="Actualizar">
                        <RefreshCcw className={`h-4 w-4 ${cargando ? "animate-spin" : ""}`} />
                    </Button>
                </div>
            </div>

            {cargando ? (
                <div className="grid gap-4 lg:grid-cols-2">
                    {Array.from({ length: 2 }).map((_, i) => <Skeleton key={i} className="h-64 rounded-xl" />)}
                </div>
            ) : visibles.length === 0 ? (
                <div className="rounded-xl border border-dashed py-12 text-center text-sm text-muted-foreground">
                    {filtro === "pendiente" ? "No hay solicitudes de acceso pendientes." : "No hay accesos para mostrar."}
                </div>
            ) : (
                <div className="grid gap-4 lg:grid-cols-2">
                    {visibles.map((a) => {
                        const activo = !!Number(a.activo)
                        const enMaestro = !!a.razon_social
                        return (
                            <div key={a.id_cliente_usuario} className="min-w-0 rounded-xl border bg-card p-4 shadow-sm space-y-3">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="font-semibold text-foreground truncate">{a.razon_social || "RUC no figura en el maestro de clientes"}</p>
                                        <p className="font-mono text-xs text-muted-foreground">RUC {a.ruc}</p>
                                    </div>
                                    {activo ? (
                                        <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200 shrink-0">Con acceso</Badge>
                                    ) : (
                                        <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200 shrink-0">Pendiente</Badge>
                                    )}
                                </div>

                                <div className="rounded-lg bg-muted/60 p-3">
                                    <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                        <Smartphone className="h-3.5 w-3.5" /> Quién pide el acceso
                                    </p>
                                    <Dato etiqueta="Nombre" valor={a.nombre} />
                                    <Dato etiqueta="Cargo" valor={a.cargo} />
                                    <Dato etiqueta="Celular" valor={<a href={`tel:${a.telefono}`} className="text-blue-600 hover:underline">{celular(a.telefono)}</a>} />
                                    <Dato etiqueta="Solicitado" valor={fecha(a.fecha_solicitud ?? a.creado_en)} />
                                </div>

                                <div className="px-1">
                                    <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                        <UserCheck className="h-3.5 w-3.5" /> Ficha del cliente (maestro)
                                    </p>
                                    {enMaestro ? (
                                        <>
                                            <Dato etiqueta="Representante legal" valor={a.representante_legal} />
                                            <Dato etiqueta="Teléfono registrado" valor={a.telefono_ficha && <span className="inline-flex items-center gap-1"><Phone className="h-3 w-3" />{a.telefono_ficha}</span>} />
                                            <Dato etiqueta="Correo" valor={a.correo} />
                                            <Dato etiqueta="Dirección" valor={a.direccion} />
                                            <Dato etiqueta="Condición" valor={a.condicion} />
                                            <Dato etiqueta="Línea de crédito" valor={soles(a.linea_credito)} />
                                            <Dato etiqueta="Vendedor" valor={a.vendedor} />
                                            <Dato etiqueta="Zona" valor={a.zona} />
                                        </>
                                    ) : (
                                        <p className="flex items-center gap-2 text-sm text-red-600">
                                            <AlertTriangle className="h-4 w-4 shrink-0" /> Este RUC no está en el maestro de clientes.
                                        </p>
                                    )}
                                    {Number(a.otros_usuarios_activos) > 0 && (
                                        <p className="mt-2 text-xs text-muted-foreground">
                                            Este cliente ya tiene {a.otros_usuarios_activos} {Number(a.otros_usuarios_activos) === 1 ? "usuario" : "usuarios"} con acceso.
                                        </p>
                                    )}
                                </div>

                                <div className="flex flex-wrap justify-end gap-2 border-t pt-3">
                                    {activo ? (
                                        <Button variant="outline" size="sm" className="text-red-600 hover:text-red-700" onClick={() => setAccion({ tipo: "retirar", acceso: a })}>
                                            <ShieldOff className="mr-1.5 h-4 w-4" /> Retirar acceso
                                        </Button>
                                    ) : a.id_solicitud ? (
                                        <>
                                            <Button variant="outline" size="sm" className="text-red-600 hover:text-red-700" onClick={() => setAccion({ tipo: "rechazar", acceso: a })}>
                                                <XCircle className="mr-1.5 h-4 w-4" /> Rechazar
                                            </Button>
                                            <Button size="sm" className="bg-green-600 hover:bg-green-700" disabled={!enMaestro} onClick={() => setAccion({ tipo: "aprobar", acceso: a })}>
                                                <CheckCircle className="mr-1.5 h-4 w-4" /> Aprobar
                                            </Button>
                                        </>
                                    ) : (
                                        <span className="text-xs text-muted-foreground">Sin solicitud asociada</span>
                                    )}
                                </div>
                            </div>
                        )
                    })}
                </div>
            )}

            <AlertDialog open={!!accion} onOpenChange={(v) => { if (!v && !enviando) setAccion(null) }}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{accion ? ACCION[accion.tipo].titulo : ""}</AlertDialogTitle>
                        <AlertDialogDescription>
                            {accion?.tipo === "aprobar" && <>{accion.acceso.nombre} ({celular(accion.acceso.telefono)}) podrá ingresar a la app como <b>{accion.acceso.razon_social}</b>: verá su crédito, documentos y podrá hacer pedidos.</>}
                            {accion?.tipo === "rechazar" && <>Se rechaza la solicitud de {accion.acceso.nombre} para <b>{accion.acceso.razon_social || accion.acceso.ruc}</b>. Podrá volver a pedirlo más adelante.</>}
                            {accion?.tipo === "retirar" && <>{accion.acceso.nombre} ya no podrá ingresar a la app como <b>{accion.acceso.razon_social || accion.acceso.ruc}</b>.</>}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={enviando}>Cancelar</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={(e) => { e.preventDefault(); confirmar() }}
                            disabled={enviando}
                            className={accion?.tipo === "aprobar" ? "bg-green-600 hover:bg-green-700" : "bg-red-600 hover:bg-red-700"}
                        >
                            {enviando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            {accion ? ACCION[accion.tipo].boton : ""}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    )
}

/**
 * Switch "Comisión por pedidos web" (decisión DIFAR 22/12/2026: por ahora NO reciben comisión). Se guarda en
 * cliente_web_config (backend SQL 07). Sin el SQL 07 instalado no se muestra.
 */
function SwitchComisionWeb() {
    const [valor, setValor] = useState<boolean | null>(null)
    const [guardando, setGuardando] = useState(false)

    useEffect(() => {
        apiClient.get("/cliente-app/admin/config")
            .then((res) => {
                const fila = (res.data?.data ?? []).find((f: { clave: string }) => f.clave === "comision_pedidos_web")
                setValor(fila ? String(fila.valor) === "1" : null)
            })
            .catch(() => setValor(null))
    }, [])

    if (valor === null) return null

    const cambiar = async (nuevo: boolean) => {
        setGuardando(true)
        try {
            await apiClient.put("/cliente-app/admin/config/comision_pedidos_web", { valor: nuevo ? "1" : "0" })
            setValor(nuevo)
            toast({ description: nuevo ? "Los pedidos web generarán comisión al vendedor." : "Los pedidos web no generan comisión." })
        } catch (e) {
            toast({ title: "No se pudo guardar", description: mensajeDe(e, "Inténtalo de nuevo."), variant: "destructive" })
        } finally {
            setGuardando(false)
        }
    }

    return (
        <div className="flex items-center justify-between gap-4 rounded-lg border bg-muted/30 px-4 py-3">
            <div className="min-w-0">
                <p className="text-sm font-semibold">Comisión por pedidos web</p>
                <p className="text-xs text-muted-foreground">
                    Si está activo, los pedidos que el cliente hace en la web cuentan para la comisión de su vendedor.
                </p>
            </div>
            <Switch checked={valor} disabled={guardando} onCheckedChange={cambiar} aria-label="Comisión por pedidos web" />
        </div>
    )
}
