'use client'

import { useCallback, useEffect, useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ChevronLeft, ChevronRight, ImageIcon, RefreshCw, Search, Upload } from "lucide-react"
import apiClient from "@/app/api/client"
import { useAuth } from "@/context/authContext"
import { PriceService } from "@/app/services/price/PriceService"
import { ArticuloImagenModal, ProductoImagen } from "@/components/lista-precios-lote/ArticuloImagenModal"
import { urlArchivo } from "@/lib/urlArchivo"
import { toast } from "@/app/hooks/useToast"

interface Props {
    onOpenModalChange: (fn: () => void) => void
}

interface Articulo {
    codigo: string
    nombre: string
    presentacion: string
    laboratorio: string
}

type Filtro = "todos" | "sin" | "con"

const POR_PAGINA = 20
const sinTildes = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()

/** Deja una fila por código (el listado puede repetir un artículo por lote o almacén). */
function leerArticulos(filas: any[]): Articulo[] {
    const porCodigo = new Map<string, Articulo>()
    for (const f of filas) {
        const codigo = String(f?.Codigo_Art ?? f?.prod_codigo ?? f?.codigo ?? "").trim()
        if (!codigo || porCodigo.has(codigo)) continue
        porCodigo.set(codigo, {
            codigo,
            nombre: String(f?.NombreItem ?? f?.prod_descripcion ?? f?.nombre ?? "").trim(),
            presentacion: String(f?.presentacion ?? f?.prod_presentacion ?? "").trim(),
            laboratorio: String(f?.Descripcion ?? f?.DescripcionLinea ?? f?.laboratorio ?? "").trim(),
        })
    }
    return [...porCodigo.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))
}

const lista = (res: any): any[] => {
    const d = res?.data?.data?.data ?? res?.data?.data ?? res?.data ?? []
    return Array.isArray(d) ? d.flat() : []
}

export default function ImagenesCatalogoSection({ onOpenModalChange }: Props) {
    const { user } = useAuth()
    const [articulos, setArticulos] = useState<Articulo[]>([])
    const [imagenes, setImagenes] = useState<Map<string, string>>(new Map())
    const [cargando, setCargando] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [busqueda, setBusqueda] = useState("")
    const [filtro, setFiltro] = useState<Filtro>("todos")
    const [pagina, setPagina] = useState(1)
    const [abierto, setAbierto] = useState<ProductoImagen | null>(null)

    // Esta sección no tiene "Nuevo Registro": la foto se sube desde cada producto.
    useEffect(() => { onOpenModalChange(() => {}) }, [onOpenModalChange])

    const cargar = useCallback(async () => {
        setCargando(true)
        setError(null)
        try {
            const [resArticulos, resImagenes] = await Promise.all([
                apiClient.get("/articulos"),
                PriceService.getImagenesArticulo(),
            ])
            setArticulos(leerArticulos(lista(resArticulos)))

            const mapa = new Map<string, string>()
            for (const fila of lista({ data: resImagenes })) {
                if (fila?.codigo_articulo && fila?.ruta) mapa.set(String(fila.codigo_articulo).trim(), String(fila.ruta))
            }
            setImagenes(mapa)
        } catch (e: any) {
            const mensaje = e?.response?.data?.message || "No se pudo cargar el listado de productos"
            setError(mensaje)
            toast({ title: "", description: mensaje, variant: "error" })
        } finally {
            setCargando(false)
        }
    }, [])

    useEffect(() => { cargar() }, [cargar])
    useEffect(() => { setPagina(1) }, [busqueda, filtro])

    const conFoto = useMemo(() => articulos.filter(a => imagenes.has(a.codigo)).length, [articulos, imagenes])

    const filtrados = useMemo(() => {
        const q = sinTildes(busqueda.trim())
        return articulos.filter(a => {
            const tiene = imagenes.has(a.codigo)
            if (filtro === "sin" && tiene) return false
            if (filtro === "con" && !tiene) return false
            if (!q) return true
            return [a.codigo, a.nombre, a.laboratorio, a.presentacion].some(x => sinTildes(x).includes(q))
        })
    }, [articulos, imagenes, busqueda, filtro])

    const paginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA))
    const visibles = filtrados.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA)

    const alCambiarImagen = (codigo: string, ruta: string | null) => {
        setImagenes(previo => {
            const copia = new Map(previo)
            if (ruta) copia.set(codigo, ruta)
            else copia.delete(codigo)
            return copia
        })
    }

    const abrir = (a: Articulo) => setAbierto({ codigo: a.codigo, descripcion: a.nombre, presentacion: a.presentacion })

    const filtros: { id: Filtro; texto: string; cantidad: number }[] = [
        { id: "todos", texto: "Todos", cantidad: articulos.length },
        { id: "sin", texto: "Sin foto", cantidad: articulos.length - conFoto },
        { id: "con", texto: "Con foto", cantidad: conFoto },
    ]

    return (
        <div className="space-y-4" data-guia="imagenes-catalogo">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="relative w-full lg:max-w-sm">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        value={busqueda}
                        onChange={e => setBusqueda(e.target.value)}
                        placeholder="Buscar por código, nombre o laboratorio"
                        className="pl-9"
                    />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {filtros.map(f => (
                        <Button
                            key={f.id}
                            type="button"
                            size="sm"
                            variant={filtro === f.id ? "default" : "outline"}
                            onClick={() => setFiltro(f.id)}
                            data-filtro={f.id}
                        >
                            {f.texto} <span className="ml-1.5 tabular-nums opacity-80">{f.cantidad}</span>
                        </Button>
                    ))}
                    <Button type="button" size="sm" variant="ghost" onClick={cargar} disabled={cargando} title="Actualizar">
                        <RefreshCw className={`h-4 w-4 ${cargando ? "animate-spin" : ""}`} />
                    </Button>
                </div>
            </div>

            <p className="text-xs text-muted-foreground">
                JPG, PNG o WEBP de hasta 2 MB. La foto se guarda con el código del producto y reemplaza a la anterior.
            </p>

            {cargando ? (
                <div className="space-y-2">
                    {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}
                </div>
            ) : error ? (
                <div className="rounded-lg border border-dashed p-8 text-center">
                    <p className="text-sm font-medium">{error}</p>
                    <Button type="button" size="sm" variant="outline" className="mt-3" onClick={cargar}>Reintentar</Button>
                </div>
            ) : visibles.length === 0 ? (
                <div className="rounded-lg border border-dashed p-8 text-center">
                    <ImageIcon className="mx-auto h-8 w-8 text-muted-foreground" />
                    <p className="mt-2 text-sm font-medium">No hay productos para mostrar</p>
                    <p className="text-xs text-muted-foreground">Cambia la búsqueda o el filtro.</p>
                </div>
            ) : (
                <div className="overflow-x-auto rounded-lg border">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead className="w-16">Foto</TableHead>
                                <TableHead>Código</TableHead>
                                <TableHead>Producto</TableHead>
                                <TableHead className="hidden md:table-cell">Laboratorio</TableHead>
                                <TableHead className="text-right">Acción</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {visibles.map(a => {
                                const url = urlArchivo(imagenes.get(a.codigo))
                                return (
                                    <TableRow key={a.codigo} data-codigo={a.codigo} className="hover:bg-muted/50">
                                        <TableCell>
                                            <button
                                                type="button"
                                                onClick={() => abrir(a)}
                                                title={url ? "Ver o cambiar la foto" : "Subir foto"}
                                                className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-md border bg-muted/40 transition hover:border-blue-400"
                                            >
                                                {url
                                                    ? <img src={url} alt={a.nombre || a.codigo} loading="lazy" className="h-full w-full object-cover" />
                                                    : <ImageIcon className="h-5 w-5 text-muted-foreground" />}
                                            </button>
                                        </TableCell>
                                        <TableCell className="font-mono text-xs">{a.codigo}</TableCell>
                                        <TableCell>
                                            <p className="text-sm font-medium">{a.nombre || "—"}</p>
                                            {a.presentacion && <p className="text-xs text-muted-foreground">{a.presentacion}</p>}
                                        </TableCell>
                                        <TableCell className="hidden text-sm md:table-cell">{a.laboratorio || "—"}</TableCell>
                                        <TableCell className="text-right">
                                            <div className="flex items-center justify-end gap-2">
                                                {!url && <Badge variant="outline" className="hidden sm:inline-flex">Sin foto</Badge>}
                                                <Button type="button" size="sm" variant="outline" onClick={() => abrir(a)}>
                                                    <Upload className="mr-1.5 h-3.5 w-3.5" /> {url ? "Cambiar" : "Subir"}
                                                </Button>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                )
                            })}
                        </TableBody>
                    </Table>
                </div>
            )}

            {!cargando && !error && filtrados.length > 0 && (
                <div className="flex items-center justify-between text-sm text-muted-foreground">
                    <span>{filtrados.length} producto(s)</span>
                    <div className="flex items-center gap-2">
                        <Button type="button" size="sm" variant="outline" disabled={pagina <= 1} onClick={() => setPagina(p => p - 1)}>
                            <ChevronLeft className="h-4 w-4" />
                        </Button>
                        <span className="tabular-nums">{pagina} / {paginas}</span>
                        <Button type="button" size="sm" variant="outline" disabled={pagina >= paginas} onClick={() => setPagina(p => p + 1)}>
                            <ChevronRight className="h-4 w-4" />
                        </Button>
                    </div>
                </div>
            )}

            <ArticuloImagenModal
                open={!!abierto}
                onOpenChange={(v) => { if (!v) setAbierto(null) }}
                producto={abierto}
                ruta={abierto ? (imagenes.get(abierto.codigo) ?? null) : null}
                puedeGestionar
                usuarioMod={user?.nombreCompleto}
                onImagenChange={alCambiarImagen}
            />
        </div>
    )
}
