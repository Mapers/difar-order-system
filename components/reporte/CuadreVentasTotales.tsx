import React from "react"
import { AlertTriangle, CheckCircle2 } from "lucide-react"
import { cn } from "@/lib/utils"
import { cuentaUtilidad, cuentaVentas, totalResumen, type PasoCuenta, type VentasTotalesData } from "@/components/reporte/ventasTotalesTipos"

const fmt = (n: number) => n.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const caja = "rounded-lg border border-border bg-background p-4 shadow-sm"
const ambar = "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200"

/** Una suma como en papel: signo, concepto con su explicación y monto. */
function Cuenta({ numero, titulo, pasos }: { numero: number; titulo: string; pasos: PasoCuenta[] }) {
    return (
        <div className={caja}>
            <h3 className="text-sm font-bold text-foreground">{numero}. {titulo}</h3>
            <dl className="mt-2">
                {pasos.map((p, i) => {
                    const signo = p.esTotal ? '=' : p.monto < 0 ? '−' : i === 0 ? '' : '+'
                    return (
                        <div key={p.clave} className={cn("flex items-start gap-2 py-2", p.esTotal
                            ? "border-t-2 border-foreground/40 font-bold" : "border-b border-border last:border-0")}>
                            <span className={cn("w-4 shrink-0 text-center font-mono text-sm", signo === '−' && "text-red-700 dark:text-red-400")} aria-hidden>{signo}</span>
                            <dt className="min-w-0 flex-1 text-sm text-foreground">
                                {p.texto}
                                <span className="block text-xs font-normal text-muted-foreground">{p.nota}</span>
                            </dt>
                            <dd className={cn("whitespace-nowrap font-mono text-sm", signo === '−' && "text-red-700 dark:text-red-400")}>
                                {p.esTotal ? `S/ ${fmt(p.monto)}` : fmt(Math.abs(p.monto))}
                            </dd>
                        </div>
                    )
                })}
            </dl>
        </div>
    )
}

/** Qué se suma y qué se resta para llegar a las ventas y a la utilidad, y si cuadra con las otras pantallas. */
export function CuadreVentasTotales({ data }: { data: VentasTotalesData }) {
    const { Cuadre: cuadre } = data
    const filas = [...data.Resumen.filter(f => f.Ventas || f.Costo), totalResumen(data)]

    return (
        <div className="space-y-4">
            {data.CostoFaltante > 0 && (
                <div className={cn("flex items-start gap-2 rounded-lg border p-3 text-sm", ambar)}>
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <p><b>La utilidad no es real.</b> Falta el costo de S/ {fmt(data.CostoFaltante)} en ventas.</p>
                </div>
            )}
            {cuadre ? (
                <div className={cn("flex items-start gap-2 rounded-lg border p-3 text-sm", cuadre.Cuadra
                    ? "border-green-200 bg-green-50 text-green-900 dark:border-green-900/50 dark:bg-green-950/30 dark:text-green-200"
                    : ambar)}>
                    {cuadre.Cuadra ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
                    <div className="min-w-0 flex-1">
                        {cuadre.Cuadra
                            ? <><b>Cuadra.</b> Coincide con {cuadre.ComparadoCon}.</>
                            : cuadre.SinAlmacen > 0 && <p><b>No se puede cuadrar.</b> {cuadre.SinAlmacen} factura(s) no tienen datos de almacén.</p>}
                        {cuadre.Diferencias.length > 0 && (
                            <p><b>Hay {cuadre.Diferencias.length} documento(s) por revisar.</b> Su salida de almacén no coincide con lo facturado:</p>
                        )}
                        {cuadre.Diferencias.length > 0 && (
                            <ul className="mt-2 space-y-1 text-xs">
                                {cuadre.Diferencias.map(d => (
                                    <li key={`${d.Tipo}-${d.Documento}`} className="flex justify-between gap-3">
                                        <span>{d.Detalle}</span>
                                        <span className="whitespace-nowrap font-mono">{fmt(d.Monto)}</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </div>
            ) : (
                <p className="text-xs text-muted-foreground">Para ver si cuadra con las otras pantallas, busca sin filtro de laboratorio: un comprobante puede tener varios.</p>
            )}

            <div className="grid gap-4 lg:grid-cols-2">
                <Cuenta numero={1} titulo="Cómo se llega a las ventas" pasos={cuentaVentas(data)} />
                <Cuenta numero={2} titulo="Cómo se llega a la utilidad" pasos={cuentaUtilidad(data)} />
            </div>

            <details className={caja}>
                <summary className="cursor-pointer text-sm font-bold text-foreground">Ver utilidad por tipo de venta (sin flete)</summary>
                <div className="mt-2 overflow-x-auto">
                    <table className="w-full min-w-[640px] text-sm">
                        <thead>
                            <tr className="border-b border-border text-right text-[11px] uppercase text-muted-foreground">
                                <th className="py-2 pr-3 text-left">Tipo</th>
                                <th className="px-3">Venta con IGV</th>
                                <th className="px-3">IGV declarado</th>
                                <th className="px-3">Venta neta</th>
                                <th className="px-3">Costo sin IGV</th>
                                <th className="pl-3">Utilidad</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filas.map(f => (
                                <tr key={f.Clave} className={cn("border-b border-border last:border-0", f.Clave === 'total' && "bg-muted/60 font-bold")}>
                                    <td className="py-2 pr-3 text-foreground">{f.Texto}</td>
                                    {[f.Ventas, f.Igv, f.VentaNeta, f.Costo, f.Utilidad].map((v, i) => (
                                        <td key={i} className={cn("px-3 text-right font-mono last:pr-0", v < 0 && "text-red-700 dark:text-red-400")}>{fmt(v)}</td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </details>
        </div>
    )
}
