'use client'

/**
 * Visor y editor de la foto de un comprobante, como en la app de vendedores (`VisorAdjunto` y `EditorComprobante`):
 * ver en grande con zoom, "Escribir / resaltar" (texto que se mueve y se edita, resaltador, deshacer) y "Quitar".
 */

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, FileText, Hand, Highlighter, Loader2, Minus, PencilLine, Plus, Trash2, Type, Undo2, X } from 'lucide-react'
import { toast } from '@/app/hooks/useToast'

interface Punto { x: number; y: number }
/** Un texto sobre la imagen. Posición y tamaño relativos a la imagen (0..1): sale igual a cualquier resolución. */
interface Texto { texto: string; pos: Punto; color: string; tamano: number }
/** Un trazo del resaltador (puntos relativos a la imagen). */
interface Trazo { puntos: Punto[] }

const COLORES = ['#D32F2F', '#1565C0', '#111111']
const FUENTE = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'

function lineasDe(ctx: CanvasRenderingContext2D, texto: string, max: number): string[] {
    const lineas: string[] = []
    let actual = ''
    for (const palabra of texto.split(/\s+/)) {
        const prueba = actual ? `${actual} ${palabra}` : palabra
        if (actual && ctx.measureText(prueba).width > max) { lineas.push(actual); actual = palabra } else actual = prueba
    }
    if (actual) lineas.push(actual)
    return lineas.length ? lineas : ['']
}

function medir(ctx: CanvasRenderingContext2D, t: Texto, ancho: number) {
    const px = t.tamano * ancho
    ctx.font = `700 ${px}px ${FUENTE}`
    const lineas = lineasDe(ctx, t.texto, ancho * 0.9)
    const w = Math.max(...lineas.map(l => ctx.measureText(l).width))
    const altoLinea = px * 1.2
    return { px, lineas, w, h: altoLinea * lineas.length, altoLinea }
}

/** Dibuja las marcas en un lienzo de `ancho` x `alto` píxeles (la pantalla y el JPG final usan lo mismo). */
function pintarMarcas(ctx: CanvasRenderingContext2D, ancho: number, alto: number, trazos: Trazo[], textos: Texto[]) {
    ctx.save()
    ctx.strokeStyle = 'rgba(255, 230, 0, 0.4)'
    ctx.lineWidth = ancho * 0.035
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    for (const t of trazos) {
        if (t.puntos.length === 0) continue
        ctx.beginPath()
        ctx.moveTo(t.puntos[0].x * ancho, t.puntos[0].y * alto)
        for (const p of t.puntos.slice(1)) ctx.lineTo(p.x * ancho, p.y * alto)
        if (t.puntos.length === 1) ctx.lineTo(t.puntos[0].x * ancho + 0.01, t.puntos[0].y * alto)
        ctx.stroke()
    }
    for (const t of textos) {
        const m = medir(ctx, t, ancho)
        const x = t.pos.x * ancho - m.w / 2
        const y = t.pos.y * alto - m.h / 2
        // Fondo blanco translúcido para que se lea sobre cualquier papel.
        const pad = ancho * 0.008
        ctx.fillStyle = 'rgba(255, 255, 255, 0.8)'
        ctx.beginPath()
        ctx.roundRect(x - pad, y - pad, m.w + pad * 2, m.h + pad * 2, pad)
        ctx.fill()
        ctx.fillStyle = t.color
        ctx.textBaseline = 'top'
        m.lineas.forEach((l, i) => ctx.fillText(l, x, y + i * m.altoLinea + m.px * 0.1))
    }
    ctx.restore()
}

function cargar(url: string) {
    return new Promise<HTMLImageElement>((ok, mal) => {
        const img = new Image()
        img.onload = () => ok(img)
        img.onerror = () => mal(new Error('imagen'))
        img.src = url
    })
}

/** Junta la imagen con sus marcas en un JPG (a la resolución de la imagen, máximo 2000 px de ancho). */
async function componer(url: string, nombre: string, trazos: Trazo[], textos: Texto[]): Promise<File> {
    const img = await cargar(url)
    const escala = Math.min(1, 2000 / img.naturalWidth)
    const lienzo = document.createElement('canvas')
    lienzo.width = Math.round(img.naturalWidth * escala)
    lienzo.height = Math.round(img.naturalHeight * escala)
    const ctx = lienzo.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, lienzo.width, lienzo.height)
    ctx.drawImage(img, 0, 0, lienzo.width, lienzo.height)
    pintarMarcas(ctx, lienzo.width, lienzo.height, trazos, textos)
    const blob = await new Promise<Blob>((ok, mal) => lienzo.toBlob(b => b ? ok(b) : mal(new Error('jpg')), 'image/jpeg', 0.88))
    return new File([blob], `${nombre.replace(/\.[^.]+$/, '')}_editado.jpg`, { type: 'image/jpeg' })
}

type Herramienta = 'mover' | 'texto' | 'resaltar'

function Editor({ url, nombre, alCerrar }: { url: string; nombre: string; alCerrar: (editado: File | null) => void }) {
    const [textos, setTextos] = useState<Texto[]>([])
    const [trazos, setTrazos] = useState<Trazo[]>([])
    const [historial, setHistorial] = useState<(Texto | Trazo)[]>([])
    const [herramienta, setHerramienta] = useState<Herramienta>('mover')
    const [color, setColor] = useState(COLORES[0])
    const [proporcion, setProporcion] = useState<number | null>(null)
    const [guardando, setGuardando] = useState(false)
    const [zoom, setZoom] = useState(1)
    const [pedir, setPedir] = useState<{ inicial: string; responder: (t: string | null) => void } | null>(null)
    const [menu, setMenu] = useState<Texto | null>(null)
    const lienzo = useRef<HTMLCanvasElement>(null)
    const arrastrando = useRef<Texto | null>(null)
    const dibujando = useRef(false)
    const movido = useRef(false)

    useEffect(() => {
        cargar(url).then(i => setProporcion(i.naturalWidth / i.naturalHeight)).catch(() => setProporcion(3 / 4))
    }, [url])

    // El lienzo de marcas se repinta con cada cambio (mismo dibujo que el JPG final).
    useEffect(() => {
        const c = lienzo.current
        if (!c) return
        const r = c.getBoundingClientRect()
        const dpr = window.devicePixelRatio || 1
        c.width = Math.max(1, Math.round(r.width * dpr))
        c.height = Math.max(1, Math.round(r.height * dpr))
        const ctx = c.getContext('2d')!
        ctx.clearRect(0, 0, c.width, c.height)
        pintarMarcas(ctx, c.width, c.height, trazos, textos)
    })

    const pedirTexto = (inicial = '') => new Promise<string | null>(responder => setPedir({ inicial, responder }))

    const rel = (e: React.PointerEvent): Punto => {
        const r = lienzo.current!.getBoundingClientRect()
        return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }
    }
    const textoEn = (p: Punto): Texto | null => {
        const c = lienzo.current!
        const r = c.getBoundingClientRect()
        const ctx = c.getContext('2d')!
        for (const t of [...textos].reverse()) {
            const m = medir(ctx, t, r.width)
            const cx = t.pos.x * r.width, cy = t.pos.y * r.height
            if (Math.abs(p.x * r.width - cx) <= (m.w + 24) / 2 && Math.abs(p.y * r.height - cy) <= (m.h + 24) / 2) return t
        }
        return null
    }

    const alBajar = (e: React.PointerEvent) => {
        (e.target as Element).setPointerCapture?.(e.pointerId)
        movido.current = false
        const p = rel(e)
        if (herramienta === 'resaltar') {
            const t: Trazo = { puntos: [p] }
            dibujando.current = true
            setTrazos(a => [...a, t])
            setHistorial(a => [...a, t])
        } else if (herramienta === 'mover') arrastrando.current = textoEn(p)
    }
    const alMover = (e: React.PointerEvent) => {
        if (!dibujando.current && !arrastrando.current) return
        movido.current = true
        const p = rel(e)
        if (dibujando.current) setTrazos(a => { a[a.length - 1].puntos.push(p); return [...a] })
        else if (arrastrando.current) { arrastrando.current.pos = p; setTextos(a => [...a]) }
    }
    const alSoltar = async (e: React.PointerEvent) => {
        const eraTrazo = dibujando.current
        dibujando.current = false
        arrastrando.current = null
        if (eraTrazo || movido.current) return
        // Toque: sobre un texto abre sus opciones; con "Texto" pone uno nuevo ahí.
        const p = rel(e)
        const t = textoEn(p)
        if (t) return setMenu(t)
        if (herramienta !== 'texto') return
        const escrito = await pedirTexto()
        if (!escrito) return
        const nuevo: Texto = { texto: escrito, pos: p, color, tamano: 0.05 }
        setTextos(a => [...a, nuevo])
        setHistorial(a => [...a, nuevo])
        setHerramienta('mover') // listo para moverlo
    }

    const accionMenu = async (accion: 'editar' | 'mas' | 'menos' | 'quitar') => {
        const t = menu
        setMenu(null)
        if (!t) return
        const acotar = (v: number) => Math.min(0.15, Math.max(0.02, v))
        if (accion === 'editar') {
            const nuevo = await pedirTexto(t.texto)
            if (nuevo) { t.texto = nuevo; setTextos(a => [...a]) }
        } else if (accion === 'mas') { t.tamano = acotar(t.tamano * 1.25); setTextos(a => [...a]) }
        else if (accion === 'menos') { t.tamano = acotar(t.tamano / 1.25); setTextos(a => [...a]) }
        else { setTextos(a => a.filter(x => x !== t)); setHistorial(a => a.filter(x => x !== t)) }
    }

    const deshacer = () => {
        const u = historial[historial.length - 1]
        if (!u) return
        setHistorial(a => a.slice(0, -1))
        setTextos(a => a.filter(x => x !== u))
        setTrazos(a => a.filter(x => x !== u))
    }

    const guardar = async () => {
        // Sin marcas: se devuelve la imagen tal cual (no se recomprime).
        if (textos.length === 0 && trazos.length === 0) return alCerrar(null)
        setGuardando(true)
        try {
            alCerrar(await componer(url, nombre, trazos, textos))
        } catch {
            setGuardando(false)
            toast({ description: 'No se pudo guardar la imagen.' })
        }
    }

    const ayuda = herramienta === 'mover' ? 'Pellizca para hacer zoom · arrastra un texto para moverlo · tócalo para editarlo'
        : herramienta === 'texto' ? 'Toca donde quieres poner el texto' : 'Pasa el dedo sobre lo que quieres resaltar'

    const boton = (h: Herramienta, texto: string, Icono: typeof Hand) => (
        <button type="button" data-guia={`editor-${h}`} onClick={() => setHerramienta(h)}
                className={`flex flex-col items-center rounded-xl px-2 py-1.5 text-white ${herramienta === h ? 'bg-white/25' : ''}`}>
            <Icono className="h-5 w-5" />
            <span className="text-[11px]">{texto}</span>
        </button>
    )

    return (
        <div data-guia="editor-comprobante" className="fixed inset-0 z-[210] flex flex-col bg-black text-white">
            <div className="flex h-14 shrink-0 items-center gap-2 px-2">
                <button type="button" title="Atrás" onClick={() => alCerrar(null)} className="rounded-full p-2 hover:bg-white/10"><ArrowLeft className="h-5 w-5" /></button>
                <p className="flex-1 text-lg font-medium">Editar comprobante</p>
                <button type="button" data-guia="editor-deshacer" title="Deshacer" disabled={historial.length === 0} onClick={deshacer}
                        className="rounded-full p-2 hover:bg-white/10 disabled:opacity-40"><Undo2 className="h-5 w-5" /></button>
                <button type="button" data-guia="editor-guardar" disabled={guardando} onClick={guardar} className="px-3 py-2 text-sm font-bold">
                    {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Listo'}
                </button>
            </div>
            <div className="relative min-h-0 flex-1 overflow-auto">
                {proporcion == null ? (
                    <div className="flex h-full items-center justify-center"><Loader2 className="h-8 w-8 animate-spin" /></div>
                ) : (
                    <div className="flex min-h-full min-w-full items-center justify-center">
                        <div className="relative shrink-0" style={{ aspectRatio: String(proporcion), width: `min(${100 * zoom}%, calc((100vh - 11rem) * ${proporcion * zoom}))` }}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={url} alt="" draggable={false} className="absolute inset-0 h-full w-full select-none" />
                            <canvas ref={lienzo} data-guia="editor-lienzo" className="absolute inset-0 h-full w-full"
                                    style={{ touchAction: herramienta === 'mover' ? 'pan-x pan-y' : 'none', cursor: herramienta === 'resaltar' ? 'crosshair' : herramienta === 'texto' ? 'text' : 'grab' }}
                                    onPointerDown={alBajar} onPointerMove={alMover} onPointerUp={alSoltar} />
                        </div>
                    </div>
                )}
                {/* En la app el zoom es con los dedos; con ratón, estos botones. */}
                <div className="pointer-events-none fixed right-3 top-16 flex flex-col gap-1">
                    <button type="button" title="Acercar" onClick={() => setZoom(z => Math.min(6, z * 1.5))} className="pointer-events-auto rounded-full bg-white/15 p-2 hover:bg-white/25"><Plus className="h-4 w-4" /></button>
                    <button type="button" title="Alejar" onClick={() => setZoom(z => Math.max(1, z / 1.5))} className="pointer-events-auto rounded-full bg-white/15 p-2 hover:bg-white/25"><Minus className="h-4 w-4" /></button>
                </div>
            </div>
            <div className="shrink-0 bg-[#1A1A1A] px-2 py-2">
                <p className="text-center text-xs text-white/70">{ayuda}</p>
                <div className="mt-2 flex items-center justify-evenly">
                    {boton('mover', 'Mover / zoom', Hand)}
                    {boton('texto', 'Texto', Type)}
                    {boton('resaltar', 'Resaltar', Highlighter)}
                    {COLORES.map(c => (
                        <button key={c} type="button" title="Color del texto" onClick={() => setColor(c)}
                                className="h-7 w-7 rounded-full" style={{ background: c, border: color === c ? '3px solid #fff' : '1px solid rgba(255,255,255,.25)' }} />
                    ))}
                </div>
            </div>

            {pedir && <PedirTexto inicial={pedir.inicial} alResponder={t => { const r = pedir.responder; setPedir(null); r(t) }} />}
            {menu && (
                <div className="fixed inset-0 z-[230] flex items-end justify-center bg-black/50" onClick={() => setMenu(null)}>
                    <div className="w-full max-w-md rounded-t-2xl bg-background py-2 text-foreground" onClick={e => e.stopPropagation()}>
                        {([['editar', 'Cambiar texto', PencilLine], ['mas', 'Más grande', Plus], ['menos', 'Más chico', Minus]] as const).map(([a, t, I]) => (
                            <button key={a} type="button" onClick={() => accionMenu(a)} className="flex w-full items-center gap-4 px-5 py-3 text-left text-sm hover:bg-muted">
                                <I className="h-5 w-5" /> {t}
                            </button>
                        ))}
                        <button type="button" onClick={() => accionMenu('quitar')} className="flex w-full items-center gap-4 px-5 py-3 text-left text-sm text-red-600 hover:bg-muted">
                            <Trash2 className="h-5 w-5" /> Quitar
                        </button>
                    </div>
                </div>
            )}
        </div>
    )
}

function PedirTexto({ inicial, alResponder }: { inicial: string; alResponder: (t: string | null) => void }) {
    const [v, setV] = useState(inicial)
    return (
        <div className="fixed inset-0 z-[240] flex items-center justify-center bg-black/50 p-4">
            <form className="w-full max-w-sm rounded-2xl bg-background p-5 text-foreground shadow-xl" onSubmit={e => { e.preventDefault(); alResponder(v.trim()) }}>
                <p className="text-lg font-semibold">Texto en la imagen</p>
                <input data-guia="editor-texto-campo" autoFocus maxLength={80} value={v} onChange={e => setV(e.target.value)}
                       placeholder="Ej: Pagado el 04/10 · Op. 123456"
                       className="mt-3 w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:border-sky-500" />
                <p className="mt-1 text-right text-xs text-muted-foreground">{v.length}/80</p>
                <div className="mt-3 flex justify-end gap-2">
                    <button type="button" onClick={() => alResponder(null)} className="rounded-md px-3 py-2 text-sm font-medium text-sky-700 hover:bg-muted">Cancelar</button>
                    <button type="submit" data-guia="editor-texto-ok" className="rounded-md bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700">Listo</button>
                </div>
            </form>
        </div>
    )
}

export interface AdjuntoVisor { url: string; nombre: string; esImagen: boolean }

/**
 * Vista previa a pantalla completa de un adjunto: "Escribir / resaltar" abre el editor, "Quitar" lo saca.
 * `alCerrar` recibe el archivo editado (o `null` si no cambió); `alQuitar`, cuando se quita.
 */
export function VisorAdjunto({ adjunto, alCerrar, alQuitar }: {
    adjunto: AdjuntoVisor | null
    alCerrar: (editado: File | null) => void
    alQuitar: () => void
}) {
    const [editado, setEditado] = useState<{ file: File; url: string } | null>(null)
    const [editando, setEditando] = useState(false)
    useEffect(() => { setEditado(null); setEditando(false) }, [adjunto?.url])
    useEffect(() => () => { if (editado) URL.revokeObjectURL(editado.url) }, [editado])
    if (!adjunto || typeof document === 'undefined') return null
    const url = editado?.url ?? adjunto.url
    return createPortal(
        <div data-guia="visor-adjunto" className="fixed inset-0 z-[200] flex flex-col bg-black text-white">
            <div className="flex h-14 shrink-0 items-center gap-2 px-2">
                {/* Atrás guarda lo editado (no se pierde lo que escribió). */}
                <button type="button" title="Atrás" onClick={() => alCerrar(editado?.file ?? null)} className="rounded-full p-2 hover:bg-white/10"><X className="h-5 w-5" /></button>
                <p className="min-w-0 flex-1 truncate text-lg font-medium">{adjunto.nombre}</p>
                <button type="button" data-guia="visor-quitar" title="Quitar" onClick={alQuitar} className="rounded-full p-2 hover:bg-white/10"><Trash2 className="h-5 w-5" /></button>
            </div>
            <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto">
                {adjunto.esImagen
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={url} alt={adjunto.nombre} className="max-h-full max-w-full object-contain" />
                    : <div className="flex flex-col items-center gap-3"><FileText className="h-16 w-16" /><p>PDF adjunto</p></div>}
            </div>
            {adjunto.esImagen && (
                <div className="flex shrink-0 gap-2.5 px-4 pb-3 pt-2">
                    <button type="button" data-guia="visor-editar" onClick={() => setEditando(true)}
                            className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full border border-white/40 text-sm font-medium hover:bg-white/10">
                        <PencilLine className="h-4 w-4" /> Escribir / resaltar
                    </button>
                    <button type="button" data-guia="visor-listo" onClick={() => alCerrar(editado?.file ?? null)}
                            className="h-11 flex-1 rounded-full bg-sky-600 text-sm font-semibold hover:bg-sky-700">Listo</button>
                </div>
            )}
            {editando && (
                <Editor url={url} nombre={adjunto.nombre} alCerrar={f => {
                    setEditando(false)
                    if (f) setEditado({ file: f, url: URL.createObjectURL(f) })
                }} />
            )}
        </div>,
        document.body,
    )
}
