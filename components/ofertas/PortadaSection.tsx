'use client'

import { useCallback, useEffect, useRef, useState } from "react"
import { ArrowDown, ArrowUp, Eye, EyeOff, ImagePlus, Loader2, Monitor, Pencil, Plus, Smartphone, Trash2, X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
    AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import apiClient from "@/app/api/client"
import { toast } from "@/app/hooks/useToast"

/**
 * Presentación de la portada de la web de clientes: imágenes de la empresa que abren los carteles del Inicio,
 * antes de las ofertas. Quedan hasta que se cambien, al tocarlas no hacen nada y siempre debe haber al menos
 * una activa (lo cuida el backend). API: /api/portada (SQL 06).
 */
interface Imagen {
    id: number
    titulo: string
    imagen_url: string
    imagen_movil_url: string | null
    orden: number
    activo: number
    modificado_por: string | null
    creado_por: string | null
}

interface Formulario {
    id: number | null
    titulo: string
    activo: boolean
    imagen: File | null
    movil: File | null
    previaImagen: string | null
    previaMovil: string | null
    quitarMovil: boolean
}

const mensajeDe = (e: any, porDefecto: string) => e?.response?.data?.message || porDefecto
const PESO_MAXIMO = 4 * 1024 * 1024

export default function PortadaSection() {
    const [imagenes, setImagenes] = useState<Imagen[]>([])
    const [cargando, setCargando] = useState(true)
    const [falta, setFalta] = useState<string | null>(null)
    const [form, setForm] = useState<Formulario | null>(null)
    const [guardando, setGuardando] = useState(false)
    const [ocupado, setOcupado] = useState<number | null>(null)
    const [borrar, setBorrar] = useState<Imagen | null>(null)
    const enviando = useRef(false)

    const cargar = useCallback(async () => {
        setCargando(true)
        try {
            const res = await apiClient.get("/portada")
            setImagenes(res.data?.data ?? [])
            setFalta(null)
        } catch (e: any) {
            setFalta(e?.response?.status === 503 ? mensajeDe(e, "") : null)
            if (e?.response?.status !== 503) toast({ title: "No se pudo cargar la portada", description: mensajeDe(e, "Inténtalo de nuevo."), variant: "destructive" })
        } finally {
            setCargando(false)
        }
    }, [])

    useEffect(() => { cargar() }, [cargar])

    const activas = imagenes.filter((i) => Number(i.activo) === 1)

    const abrir = (i?: Imagen) => setForm({
        id: i?.id ?? null,
        titulo: i?.titulo ?? "",
        activo: i ? Number(i.activo) === 1 : true,
        imagen: null,
        movil: null,
        previaImagen: i?.imagen_url ?? null,
        previaMovil: i?.imagen_movil_url ?? null,
        quitarMovil: false,
    })

    const elegir = (campo: "imagen" | "movil", archivo: File | undefined) => {
        if (!archivo || !form) return
        if (!/^image\/(jpe?g|png|webp)$/i.test(archivo.type)) return toast({ title: "Usa una imagen JPG, PNG o WEBP", variant: "destructive" })
        if (archivo.size > PESO_MAXIMO) return toast({ title: "La imagen pesa más de 4 MB", variant: "destructive" })
        const url = URL.createObjectURL(archivo)
        setForm(campo === "imagen" ? { ...form, imagen: archivo, previaImagen: url } : { ...form, movil: archivo, previaMovil: url, quitarMovil: false })
    }

    const guardar = async () => {
        if (!form || enviando.current) return
        if (!form.titulo.trim()) return toast({ title: "Escribe un nombre para la imagen", variant: "destructive" })
        if (!form.id && !form.imagen) return toast({ title: "Sube la imagen de presentación", variant: "destructive" })
        enviando.current = true
        setGuardando(true)
        try {
            const datos = new FormData()
            datos.append("datos", JSON.stringify({ titulo: form.titulo.trim(), activo: form.activo, quitar_imagen_movil: form.quitarMovil }))
            if (form.imagen) datos.append("imagen", form.imagen)
            if (form.movil) datos.append("imagen_movil", form.movil)
            if (form.id) await apiClient.put(`/portada/${form.id}`, datos)
            else await apiClient.post("/portada", datos)
            toast({ title: form.id ? "Imagen actualizada" : "Imagen agregada a la portada" })
            setForm(null)
            await cargar()
        } catch (e) {
            toast({ title: "No se pudo guardar", description: mensajeDe(e, "Inténtalo de nuevo."), variant: "destructive" })
        } finally {
            enviando.current = false
            setGuardando(false)
        }
    }

    const cambiarActivo = async (i: Imagen) => {
        setOcupado(i.id)
        try {
            await apiClient.put(`/portada/${i.id}`, { titulo: i.titulo, activo: Number(i.activo) !== 1 })
            await cargar()
        } catch (e) {
            toast({ title: "No se pudo cambiar", description: mensajeDe(e, "Inténtalo de nuevo."), variant: "destructive" })
        } finally {
            setOcupado(null)
        }
    }

    const mover = async (indice: number, paso: -1 | 1) => {
        const otro = indice + paso
        if (otro < 0 || otro >= activas.length) return
        const orden = activas.map((i) => i.id)
        ;[orden[indice], orden[otro]] = [orden[otro], orden[indice]]
        setOcupado(activas[indice].id)
        try {
            await apiClient.put("/portada/orden", { ids: orden })
            await cargar()
        } catch (e) {
            toast({ title: "No se pudo ordenar", description: mensajeDe(e, "Inténtalo de nuevo."), variant: "destructive" })
        } finally {
            setOcupado(null)
        }
    }

    const confirmarBorrar = async () => {
        if (!borrar) return
        setOcupado(borrar.id)
        try {
            await apiClient.delete(`/portada/${borrar.id}`)
            toast({ title: "Imagen quitada de la portada" })
            await cargar()
        } catch (e) {
            toast({ title: "No se pudo quitar", description: mensajeDe(e, "Inténtalo de nuevo."), variant: "destructive" })
        } finally {
            setOcupado(null)
            setBorrar(null)
        }
    }

    const ocultas = imagenes.filter((i) => Number(i.activo) !== 1)

    return (
        <section className="rounded-xl border bg-card p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                    <h2 className="text-lg font-semibold">Presentación de la portada</h2>
                    <p className="text-sm text-muted-foreground">
                        Imágenes de la empresa que abren los carteles del Inicio, antes de las ofertas. Al tocarlas no hacen nada.
                        Siempre debe quedar al menos una activa.
                    </p>
                </div>
                <Button variant="outline" onClick={() => abrir()} disabled={!!falta}><Plus className="mr-2 h-4 w-4" />Agregar imagen</Button>
            </div>

            {falta ? (
                <p className="mt-4 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-400">{falta}</p>
            ) : cargando && imagenes.length === 0 ? (
                <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                    {[0, 1].map((n) => <Skeleton key={n} className="aspect-[16/5] rounded-lg" />)}
                </div>
            ) : imagenes.length === 0 ? (
                <p className="mt-4 rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
                    Aún no hay imágenes: la web muestra una presentación de DIFAR por defecto. Agrega la de la empresa con “Agregar imagen”.
                </p>
            ) : (
                <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                    {[...activas, ...ocultas].map((i) => {
                        const activa = Number(i.activo) === 1
                        const pos = activas.findIndex((a) => a.id === i.id)
                        return (
                            <div key={i.id} className={`overflow-hidden rounded-lg border ${activa ? "" : "opacity-60"}`}>
                                <div className="relative aspect-[16/5] bg-muted">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src={i.imagen_url} alt={i.titulo} className="h-full w-full object-cover" />
                                    {activa && <span className="absolute left-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-xs font-semibold text-white">{pos + 1}</span>}
                                    {i.imagen_movil_url && (
                                        <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[11px] text-white">
                                            <Smartphone className="h-3 w-3" /> con versión celular
                                        </span>
                                    )}
                                </div>
                                <div className="flex items-center gap-2 p-2.5">
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-sm font-medium">{i.titulo}</p>
                                        <Badge variant={activa ? "default" : "secondary"} className="mt-1">{activa ? "Activa" : "Oculta"}</Badge>
                                    </div>
                                    {ocupado === i.id && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
                                    {activa && (
                                        <>
                                            <Button size="icon" variant="ghost" className="h-8 w-8" disabled={pos === 0 || ocupado != null} onClick={() => mover(pos, -1)} aria-label="Subir"><ArrowUp className="h-4 w-4" /></Button>
                                            <Button size="icon" variant="ghost" className="h-8 w-8" disabled={pos === activas.length - 1 || ocupado != null} onClick={() => mover(pos, 1)} aria-label="Bajar"><ArrowDown className="h-4 w-4" /></Button>
                                        </>
                                    )}
                                    <Button size="icon" variant="ghost" className="h-8 w-8" disabled={ocupado != null} onClick={() => cambiarActivo(i)} aria-label={activa ? "Ocultar" : "Mostrar"} title={activa ? "Ocultar" : "Mostrar"}>
                                        {activa ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                    </Button>
                                    <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => abrir(i)} aria-label="Editar"><Pencil className="h-4 w-4" /></Button>
                                    <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive" disabled={ocupado != null} onClick={() => setBorrar(i)} aria-label="Quitar"><Trash2 className="h-4 w-4" /></Button>
                                </div>
                            </div>
                        )
                    })}
                </div>
            )}

            <Dialog open={!!form} onOpenChange={(v) => !v && !guardando && setForm(null)}>
                <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
                    <DialogHeader>
                        <DialogTitle>{form?.id ? "Editar imagen de presentación" : "Nueva imagen de presentación"}</DialogTitle>
                        <DialogDescription>Se muestra al inicio de los carteles de la web de clientes. Al tocarla no hace nada.</DialogDescription>
                    </DialogHeader>
                    {form && (
                        <div className="grid gap-4">
                            <div className="grid gap-1.5">
                                <Label htmlFor="portada-titulo">Nombre</Label>
                                <Input id="portada-titulo" maxLength={120} value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} placeholder="Ej.: Somos DIFAR, 20 años distribuyendo salud" />
                                <p className="text-xs text-muted-foreground">También lo leen los lectores de pantalla en lugar de la imagen.</p>
                            </div>

                            <div className="grid gap-1.5">
                                <Label className="flex items-center gap-1.5"><Monitor className="h-4 w-4" />Imagen para computadora</Label>
                                <SelectorImagen previa={form.previaImagen} proporcion="aspect-[16/5]" texto="1920 × 600 px · deja lo importante en el centro" onElegir={(f) => elegir("imagen", f)} />
                            </div>

                            <div className="grid gap-1.5">
                                <Label className="flex items-center gap-1.5"><Smartphone className="h-4 w-4" />Imagen para celular (opcional)</Label>
                                <div className="flex items-start gap-3">
                                    <div className="w-48">
                                        <SelectorImagen previa={form.quitarMovil ? null : form.previaMovil} proporcion="aspect-[6/5]" texto="1080 × 900 px" onElegir={(f) => elegir("movil", f)} />
                                    </div>
                                    {!form.quitarMovil && form.previaMovil && (
                                        <Button variant="ghost" size="sm" onClick={() => setForm({ ...form, movil: null, previaMovil: null, quitarMovil: !!form.id })}><X className="mr-1 h-4 w-4" />Quitar</Button>
                                    )}
                                </div>
                                <p className="text-xs text-muted-foreground">Sin ella, en el celular se recorta la de computadora por el centro.</p>
                            </div>

                            <div className="flex items-center justify-between rounded-lg border p-3">
                                <div>
                                    <p className="text-sm font-medium">Activa</p>
                                    <p className="text-xs text-muted-foreground">Las ocultas no se muestran a los clientes.</p>
                                </div>
                                <Switch checked={form.activo} onCheckedChange={(v) => setForm({ ...form, activo: v })} />
                            </div>
                        </div>
                    )}
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setForm(null)} disabled={guardando}>Cancelar</Button>
                        <Button onClick={guardar} disabled={guardando}>{guardando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Guardar</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <AlertDialog open={!!borrar} onOpenChange={(v) => !v && setBorrar(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>¿Quitar “{borrar?.titulo}” de la portada?</AlertDialogTitle>
                        <AlertDialogDescription>La imagen se borra. Si solo quieres dejar de mostrarla un tiempo, ocúltala.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancelar</AlertDialogCancel>
                        <AlertDialogAction onClick={confirmarBorrar}>Quitar</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </section>
    )
}

function SelectorImagen({ previa, proporcion, texto, onElegir }: { previa: string | null; proporcion: string; texto: string; onElegir: (f: File | undefined) => void }) {
    return (
        <label className={`relative flex ${proporcion} cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-dashed bg-muted/40 transition hover:border-primary`}>
            {previa ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={previa} alt="" className="h-full w-full object-cover" />
            ) : (
                <span className="flex flex-col items-center gap-1 px-2 text-center text-xs text-muted-foreground">
                    <ImagePlus className="h-6 w-6" />
                    Elegir imagen · {texto}
                </span>
            )}
            {previa && <span className="absolute bottom-1.5 right-1.5 rounded-full bg-black/60 px-2 py-0.5 text-[11px] text-white">Cambiar</span>}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { onElegir(e.target.files?.[0]); e.target.value = "" }} />
        </label>
    )
}
