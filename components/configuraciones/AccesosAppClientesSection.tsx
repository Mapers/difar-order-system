'use client'

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { AlertTriangle, CheckCircle, Loader2, Phone, RefreshCcw, RotateCcw, Search, ShieldOff, Smartphone, UserCheck, UserPlus, XCircle } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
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
 * 25/12/2026 (backend SQL 09): registrar un usuario directamente y reactivar a uno retirado o rechazado. Solo clientes
 * del maestro (decisión DIFAR 18/12/2026): si el RUC no está, se registra primero en Clientes > Nuevo cliente.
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
    eliminado?: number
    eliminado_por?: string | null
    eliminado_en?: string | null
    creado_por?: string | null
}

type Filtro = "pendiente" | "activo" | "todos" | "retirado"
type Accion = { tipo: "aprobar" | "rechazar" | "retirar" | "reactivar"; acceso: Acceso }

const FILTROS: { id: Filtro; texto: string }[] = [
    { id: "pendiente", texto: "Pendientes" },
    { id: "activo", texto: "Con acceso" },
    { id: "todos", texto: "Todos" },
    { id: "retirado", texto: "Retirados" },
]

const ACCION: Record<Accion["tipo"], { titulo: string; boton: string; ok: string; ruta: (a: Acceso) => string; cuerpo: (a: Acceso) => object | undefined }> = {
    aprobar: { titulo: "Aprobar acceso", boton: "Aprobar", ok: "Acceso aprobado. Ya puede ingresar con su RUC.", ruta: (a) => `/cliente-app/admin/altas/${a.id_solicitud}/aprobar`, cuerpo: (a) => ({ ruc: a.ruc }) },
    rechazar: { titulo: "Rechazar acceso", boton: "Rechazar", ok: "Solicitud rechazada.", ruta: (a) => `/cliente-app/admin/altas/${a.id_solicitud}/rechazar`, cuerpo: (a) => ({ ruc: a.ruc }) },
    retirar: { titulo: "Retirar acceso", boton: "Retirar acceso", ok: "Acceso retirado. Ya no podrá ingresar.", ruta: (a) => `/cliente-app/admin/usuarios/${a.id_cliente_usuario}/baja`, cuerpo: () => undefined },
    reactivar: { titulo: "Reactivar acceso", boton: "Reactivar", ok: "Acceso reactivado. Ya puede ingresar con su RUC.", ruta: (a) => `/cliente-app/admin/usuarios/${a.id_cliente_usuario}/reactivar`, cuerpo: () => undefined },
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
    const [registrando, setRegistrando] = useState(false)
    const [pendientesTotal, setPendientesTotal] = useState(0)

    useEffect(() => { onOpenModalChange(null) }, [onOpenModalChange])

    // Los retirados y rechazados se piden aparte (estado=retirado); el resto sale de la lista de vigentes.
    const verRetirados = filtro === "retirado"
    const cargar = useCallback(async () => {
        setCargando(true)
        try {
            const res = await apiClient.get("/cliente-app/admin/accesos", { params: verRetirados ? { estado: "retirado" } : undefined })
            const filas: Acceso[] = res.data?.data ?? []
            setAccesos(filas)
            if (!verRetirados) setPendientesTotal(filas.filter((a) => !Number(a.activo)).length)
        } catch (e) {
            toast({ title: "Error", description: mensajeDe(e, "No se pudieron cargar los accesos."), variant: "destructive" })
        } finally {
            setCargando(false)
        }
    }, [verRetirados])

    useEffect(() => { cargar() }, [cargar])

    const pendientes = pendientesTotal
    const visibles = useMemo(() => {
        const q = busqueda.trim().toLowerCase()
        return accesos
            .filter((a) => filtro === "todos" || filtro === "retirado" || (filtro === "pendiente" ? !Number(a.activo) : !!Number(a.activo)))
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
            <div className="flex flex-col gap-3 2xl:flex-row 2xl:items-center 2xl:justify-between">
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
                <div className="flex flex-wrap gap-2 sm:flex-nowrap">
                    <div className="relative min-w-0 flex-1 sm:w-72">
                        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                        <Input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="RUC, razón social, nombre o celular" className="pl-8" />
                    </div>
                    <Button variant="outline" size="icon" onClick={cargar} disabled={cargando} aria-label="Actualizar">
                        <RefreshCcw className={`h-4 w-4 ${cargando ? "animate-spin" : ""}`} />
                    </Button>
                    <Button onClick={() => setRegistrando(true)} className="shrink-0">
                        <UserPlus className="mr-1.5 h-4 w-4" /> Registrar acceso
                    </Button>
                </div>
            </div>

            {cargando ? (
                <div className="grid gap-4 lg:grid-cols-2">
                    {Array.from({ length: 2 }).map((_, i) => <Skeleton key={i} className="h-64 rounded-xl" />)}
                </div>
            ) : visibles.length === 0 ? (
                <div className="rounded-xl border border-dashed py-12 text-center text-sm text-muted-foreground">
                    {filtro === "pendiente" ? "No hay solicitudes de acceso pendientes." : filtro === "retirado" ? "No hay accesos retirados ni rechazados." : "No hay accesos para mostrar."}
                </div>
            ) : (
                <div className="grid gap-4 lg:grid-cols-2">
                    {visibles.map((a) => {
                        const activo = !!Number(a.activo)
                        const retirado = !!Number(a.eliminado)
                        const rechazado = retirado && a.estado_solicitud === "rechazado" && !activo
                        const enMaestro = !!a.razon_social
                        return (
                            <div key={a.id_cliente_usuario} className="min-w-0 rounded-xl border bg-card p-4 shadow-sm space-y-3">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="font-semibold text-foreground truncate">{a.razon_social || "RUC no figura en el maestro de clientes"}</p>
                                        <p className="font-mono text-xs text-muted-foreground">RUC {a.ruc}</p>
                                    </div>
                                    {retirado ? (
                                        <Badge variant="outline" className="bg-red-50 text-red-700 border-red-200 shrink-0">{rechazado ? "Rechazado" : "Retirado"}</Badge>
                                    ) : activo ? (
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
                                    <Dato etiqueta={a.id_solicitud ? "Solicitado" : "Registrado"} valor={fecha(a.fecha_solicitud ?? a.creado_en)} />
                                    {!a.id_solicitud && a.creado_por && a.creado_por !== "cliente_app" && <Dato etiqueta="Registrado por" valor={a.creado_por} />}
                                    {retirado && <Dato etiqueta={rechazado ? "Rechazado" : "Retirado"} valor={`${fecha(a.eliminado_en ?? null)}${a.eliminado_por ? ` · ${a.eliminado_por}` : ""}`} />}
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
                                    {retirado ? (
                                        <Button size="sm" className="bg-green-600 hover:bg-green-700" disabled={!enMaestro} onClick={() => setAccion({ tipo: "reactivar", acceso: a })}
                                            title={enMaestro ? undefined : "El RUC no está en el maestro de clientes"}>
                                            <RotateCcw className="mr-1.5 h-4 w-4" /> Reactivar
                                        </Button>
                                    ) : activo ? (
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
                            {accion?.tipo === "retirar" && <>{accion.acceso.nombre} ya no podrá ingresar a la app como <b>{accion.acceso.razon_social || accion.acceso.ruc}</b>. Su sesión abierta se cierra al instante.</>}
                            {accion?.tipo === "reactivar" && <>{accion.acceso.nombre} ({celular(accion.acceso.telefono)}) vuelve a tener acceso como <b>{accion.acceso.razon_social || accion.acceso.ruc}</b>: ingresa con su RUC y el código que le llega por WhatsApp.</>}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={enviando}>Cancelar</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={(e) => { e.preventDefault(); confirmar() }}
                            disabled={enviando}
                            className={accion?.tipo === "aprobar" || accion?.tipo === "reactivar" ? "bg-green-600 hover:bg-green-700" : "bg-red-600 hover:bg-red-700"}
                        >
                            {enviando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            {accion ? ACCION[accion.tipo].boton : ""}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <RegistrarAcceso abierto={registrando} onCerrar={() => setRegistrando(false)}
                onRegistrado={async () => {
                    setRegistrando(false)
                    setFiltro("activo")
                    // Desde "Retirados" el cambio de filtro ya recarga la lista de vigentes; desde los demás filtros, no.
                    if (!verRetirados) await cargar()
                }} />
        </div>
    )
}

interface Ficha {
    ruc: string
    codigo: string
    razon_social: string
    representante_legal: string | null
    direccion: string | null
    condicion: string | null
    linea_credito: string | number | null
    vendedor: string | null
    usuarios_activos: number
    usuarios_pendientes: number
}

/**
 * Registrar un acceso (SQL 09): se busca el RUC en el maestro; si no está, se indica registrarlo primero como cliente.
 * El usuario queda activo al instante e ingresa con su RUC y el código por WhatsApp a ese celular.
 */
function RegistrarAcceso({ abierto, onCerrar, onRegistrado }: { abierto: boolean; onCerrar: () => void; onRegistrado: () => void }) {
    const [ruc, setRuc] = useState("")
    const [ficha, setFicha] = useState<Ficha | null>(null)
    const [noEnMaestro, setNoEnMaestro] = useState(false)
    const [buscando, setBuscando] = useState(false)
    const [nombre, setNombre] = useState("")
    const [telefono, setTelefono] = useState("")
    const [cargo, setCargo] = useState("")
    const [guardando, setGuardando] = useState(false)
    const [error, setError] = useState("")

    useEffect(() => {
        if (!abierto) { setRuc(""); setFicha(null); setNoEnMaestro(false); setNombre(""); setTelefono(""); setCargo(""); setError("") }
    }, [abierto])

    const rucLimpio = ruc.replace(/\D/g, "")
    const celularLimpio = telefono.replace(/\D/g, "").slice(-9)
    const puedeGuardar = !!ficha && nombre.trim().length > 0 && /^9\d{8}$/.test(celularLimpio) && !guardando

    const buscar = async () => {
        setError(""); setFicha(null); setNoEnMaestro(false)
        if (!/^\d{11}$/.test(rucLimpio)) { setError("Ingresa un RUC de 11 dígitos."); return }
        setBuscando(true)
        try {
            const res = await apiClient.get(`/cliente-app/admin/clientes/${rucLimpio}/ficha`)
            setFicha(res.data?.data ?? null)
        } catch (e: any) {
            if (e?.response?.status === 404) setNoEnMaestro(true)
            else setError(mensajeDe(e, "No se pudo consultar el RUC."))
        } finally {
            setBuscando(false)
        }
    }

    const guardar = async () => {
        if (!ficha) return
        setGuardando(true); setError("")
        try {
            await apiClient.post("/cliente-app/admin/usuarios", { ruc: rucLimpio, nombre: nombre.trim(), telefono: celularLimpio, cargo: cargo.trim() || null })
            toast({ description: `Acceso registrado para ${ficha.razon_social}. Ya puede ingresar con su RUC.` })
            onRegistrado()
        } catch (e) {
            setError(mensajeDe(e, "No se pudo registrar el acceso."))
        } finally {
            setGuardando(false)
        }
    }

    return (
        <Dialog open={abierto} onOpenChange={(v) => { if (!v && !guardando) onCerrar() }}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>Registrar acceso a la app de clientes</DialogTitle>
                    <DialogDescription>Solo para clientes del maestro. La persona ingresa con el RUC y un código que le llega por WhatsApp a su celular.</DialogDescription>
                </DialogHeader>

                <div className="space-y-4">
                    <div className="space-y-1.5">
                        <Label htmlFor="reg-ruc">RUC del cliente</Label>
                        <div className="flex gap-2">
                            <Input id="reg-ruc" inputMode="numeric" maxLength={11} value={ruc} placeholder="20XXXXXXXXX"
                                onChange={(e) => { setRuc(e.target.value); setFicha(null); setNoEnMaestro(false) }}
                                onKeyDown={(e) => { if (e.key === "Enter") buscar() }} />
                            <Button type="button" variant="outline" onClick={buscar} disabled={buscando}>
                                {buscando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                                <span className="ml-1.5">Buscar</span>
                            </Button>
                        </div>
                    </div>

                    {noEnMaestro && (
                        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
                            <p className="flex items-center gap-2 font-semibold"><AlertTriangle className="h-4 w-4 shrink-0" /> Este RUC no es cliente de DIFAR</p>
                            <p className="mt-1">Solo los clientes del maestro pueden tener acceso. Regístralo primero como cliente y luego vuelve a registrar su acceso.</p>
                            <Button asChild size="sm" variant="outline" className="mt-2">
                                <Link href="/dashboard/clientes">Ir a Clientes › Nuevo cliente</Link>
                            </Button>
                        </div>
                    )}

                    {ficha && (
                        <>
                            <div className="rounded-lg bg-muted/60 p-3">
                                <p className="font-semibold text-foreground">{ficha.razon_social}</p>
                                <Dato etiqueta="Vendedor" valor={ficha.vendedor} />
                                <Dato etiqueta="Condición" valor={ficha.condicion} />
                                <Dato etiqueta="Línea de crédito" valor={soles(ficha.linea_credito)} />
                                {(Number(ficha.usuarios_activos) > 0 || Number(ficha.usuarios_pendientes) > 0) && (
                                    <p className="mt-1 text-xs text-muted-foreground">
                                        Ya tiene {ficha.usuarios_activos} con acceso{Number(ficha.usuarios_pendientes) > 0 ? ` y ${ficha.usuarios_pendientes} pendiente(s)` : ""}.
                                        Si registras un celular que está pendiente, se aprueba su solicitud.
                                    </p>
                                )}
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2">
                                <div className="space-y-1.5 sm:col-span-2">
                                    <Label htmlFor="reg-nombre">Nombre de la persona</Label>
                                    <Input id="reg-nombre" maxLength={120} value={nombre} onChange={(e) => setNombre(e.target.value)} />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="reg-cel">Celular (WhatsApp)</Label>
                                    <Input id="reg-cel" inputMode="tel" value={telefono} placeholder="9XX XXX XXX" onChange={(e) => setTelefono(e.target.value)} />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="reg-cargo">Cargo (opcional)</Label>
                                    <Input id="reg-cargo" maxLength={30} value={cargo} placeholder="Dueño, químico…" onChange={(e) => setCargo(e.target.value)} />
                                </div>
                            </div>
                        </>
                    )}

                    {error && <p className="text-sm text-red-600">{error}</p>}
                </div>

                <DialogFooter>
                    <Button variant="outline" onClick={onCerrar} disabled={guardando}>Cancelar</Button>
                    <Button onClick={guardar} disabled={!puedeGuardar} className="bg-green-600 hover:bg-green-700">
                        {guardando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Registrar acceso
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}

/**
 * Switch "Comisión por pedidos web" (decisión DIFAR 22/12/2026: por ahora NO reciben comisión). Se guarda en
 * cliente_web_config (backend SQL 07). Sin el SQL 07 instalado no se muestra. Cada pedido web guarda el valor que
 * tenía al crearse (backend SQL 08): cambiarlo no afecta a los pedidos anteriores.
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
            toast({ description: nuevo ? "Los pedidos web nuevos generarán comisión al vendedor." : "Los pedidos web nuevos no generarán comisión." })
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
                    Si está activo, los pedidos que el cliente hace en la web cuentan para la comisión de su vendedor
                    (venta y cobranza). Vale para los pedidos que se hagan desde que lo cambias; los anteriores no cambian.
                </p>
            </div>
            <Switch checked={valor} disabled={guardando} onCheckedChange={cambiar} aria-label="Comisión por pedidos web" />
        </div>
    )
}
