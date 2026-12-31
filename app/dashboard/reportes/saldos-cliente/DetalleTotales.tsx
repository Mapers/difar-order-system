import { useMemo, useState } from "react"
import { AlertTriangle, CheckCircle2, ChevronDown, Gift, HelpCircle, Search, Wallet, type LucideIcon } from "lucide-react"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { esSoles, fueraDeAccess, porRevisar } from "./agrupar"

const monto = (n: number, simbolo = 'S/') =>
    `${simbolo} ${n.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

interface Fila { cliente: string; ruc: string; doc: any }
interface Tarjeta { id: string; titulo: string; nota: string; icono: LucideIcon; color: string; filas: Fila[]; lista: boolean }

const numeroDoc = ({ doc }: Fila) => `${doc.EsAnticipo ? 'Anticipo' : doc.TipoDocumento} ${doc.SerieDoc}-${doc.NumeroDoc}`

const sumar = (filas: Fila[]) =>
    Math.round(filas.reduce((s, f) => s + (esSoles(f.doc) ? Number(f.doc.Saldo) || 0 : 0), 0) * 100) / 100

/** Observaciones frente a Access: una tarjeta por monto; al tocarla se ven sus documentos. */
export function DetalleTotales({ data }: { data: any }) {
    const [activa, setActiva] = useState<string | null>(null)
    const [texto, setTexto] = useState('')

    const tarjetas = useMemo<Tarjeta[]>(() => {
        const filas: Fila[] = (data?.Clientes || []).flatMap((c: any) => (c.vendedores || []).flatMap((v: any) =>
            (v.documentos || []).map((doc: any) => ({ cliente: String(c.Cliente ?? ''), ruc: String(c.RUC ?? ''), doc }))))
        const todas: Tarjeta[] = [
            { id: 'facturacion', titulo: 'Facturación', nota: 'Igual que Access', icono: CheckCircle2, lista: false,
              color: 'text-blue-700 dark:text-blue-300', filas: filas.filter(f => !f.doc.SinEfectoTributario && !fueraDeAccess(f.doc)) },
            { id: 'donacion', titulo: 'Donación', nota: 'Access no lo incluye', icono: Gift, lista: true,
              color: 'text-amber-700 dark:text-amber-300', filas: filas.filter(f => f.doc.SinEfectoTributario) },
            { id: 'identificar', titulo: 'Por identificar', nota: 'Sin zona, vendedor o moneda', icono: HelpCircle, lista: true,
              color: 'text-red-700 dark:text-red-300', filas: filas.filter(f => fueraDeAccess(f.doc)) },
            { id: 'anticipos', titulo: 'Anticipos', nota: 'Saldo a favor del cliente', icono: Wallet, lista: true,
              color: 'text-emerald-700 dark:text-emerald-300', filas: filas.filter(f => f.doc.EsAnticipo) },
            { id: 'revisar', titulo: 'Por revisar', nota: 'Datos incompletos en el kardex', icono: AlertTriangle, lista: true,
              color: 'text-red-700 dark:text-red-300', filas: filas.filter(f => porRevisar(f.doc)) },
        ]
        return todas.filter(t => t.filas.length > 0)
    }, [data])

    const observadas = tarjetas.filter(t => t.lista)
    if (!observadas.length) return null

    const abierta = observadas.find(t => t.id === activa)
    const buscado = texto.trim().toLowerCase()
    const visibles = abierta?.filas.filter(f => !buscado || `${f.cliente} ${f.ruc} ${numeroDoc(f)}`.toLowerCase().includes(buscado)) ?? []
    const revisar = tarjetas.find(t => t.id === 'revisar')?.filas.length ?? 0

    return (
        <details className="group rounded-lg border border-border bg-background">
            <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-semibold text-foreground">
                <ChevronDown className="h-4 w-4 -rotate-90 transition-transform group-open:rotate-0" />
                Ver detalle: observaciones frente a Access
                {revisar > 0 && <span className="text-xs font-medium text-red-700 dark:text-red-300">{revisar} por revisar</span>}
            </summary>
            <div className="space-y-4 border-t border-border p-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                    {tarjetas.map(({ id, titulo, nota, icono: Icono, color, filas, lista }) => {
                        const elegida = activa === id
                        const contenido = (
                            <>
                                <span className={cn("flex items-center gap-1.5 text-xs font-semibold", color)}>
                                    <Icono className="h-4 w-4 shrink-0" /> {titulo}
                                    {lista && <ChevronDown className={cn("ml-auto h-4 w-4 text-muted-foreground transition-transform", elegida && "rotate-180")} />}
                                </span>
                                <span className="mt-1.5 block whitespace-nowrap text-lg font-bold text-foreground">{monto(sumar(filas))}</span>
                                <span className="mt-0.5 block text-xs text-muted-foreground">{filas.length} documento{filas.length !== 1 ? 's' : ''}</span>
                                <span className="block text-xs text-muted-foreground">{nota}</span>
                            </>
                        )
                        const clase = "flex flex-col justify-start rounded-xl border p-3.5 text-left"
                        return lista ? (
                            <button key={id} type="button" aria-expanded={elegida}
                                    onClick={() => { setActiva(elegida ? null : id); setTexto('') }}
                                    className={cn(clase, "transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                        elegida ? "border-blue-500 bg-muted" : "border-border bg-background hover:bg-muted/60")}>
                                {contenido}
                            </button>
                        ) : <div key={id} className={cn(clase, "border-border bg-muted/40")}>{contenido}</div>
                    })}
                </div>

                {abierta && (
                    <div className="overflow-hidden rounded-xl border border-border">
                        <div className="flex flex-col gap-2 border-b border-border bg-muted/40 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                            <p className="text-sm font-semibold text-foreground">
                                {abierta.titulo}
                                <span className="ml-2 text-xs font-normal text-muted-foreground">
                                    {visibles.length} de {abierta.filas.length} · {monto(sumar(visibles))}
                                </span>
                            </p>
                            {abierta.filas.length > 5 && (
                                <div className="relative sm:w-72">
                                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                    <Input value={texto} onChange={e => setTexto(e.target.value)} aria-label={`Buscar en ${abierta.titulo}`}
                                           placeholder="Cliente, RUC o documento" className="h-9 bg-background pl-8" />
                                </div>
                            )}
                        </div>
                        <ul className="max-h-80 divide-y divide-border overflow-auto text-sm">
                            {visibles.map((f, i) => {
                                const motivo = porRevisar(f.doc)
                                return (
                                    <li key={`${f.ruc}-${numeroDoc(f)}-${i}`} className="flex items-center justify-between gap-3 px-3.5 py-2">
                                        <div className="min-w-0">
                                            <p className="font-medium text-foreground">{f.cliente}</p>
                                            <p className="text-xs text-muted-foreground">{numeroDoc(f)} · RUC {f.ruc}{motivo ? ` · ${motivo}` : ''}</p>
                                        </div>
                                        <p className="shrink-0 whitespace-nowrap font-semibold text-foreground">
                                            {monto(Number(f.doc.Saldo) || 0, esSoles(f.doc) ? 'S/' : 'US$')}
                                        </p>
                                    </li>
                                )
                            })}
                            {visibles.length === 0 && <li className="px-3.5 py-6 text-center text-muted-foreground">Ningún documento coincide con la búsqueda.</li>}
                        </ul>
                    </div>
                )}
            </div>
        </details>
    )
}
