'use client'

import { useCallback, useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Loader2, AlertCircle, Plus, Trash2, Save, Wallet } from "lucide-react"
import { toast } from "@/app/hooks/useToast"
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
    AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { ComprasService } from "@/app/services/contabilidad/ContabilidadService"
import type {
    ComprasPagosDatos, ComprasPagoPayload,
} from "@/app/types/contabilidad-types"

const money = (v: number) =>
    Number(v ?? 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const selectCls = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm disabled:opacity-60"

type FilaPago = ComprasPagoPayload & { key: string }

let secuencia = 0
const nuevaKey = () => `n${++secuencia}`

export function PagosDialog({
    abierto, onCerrar, clave, titulo, onGuardado, ocultarEliminar = false,
}: {
    abierto:     boolean
    onCerrar:    () => void
    clave:       number | null
    titulo:      string
    onGuardado?: () => void
    /** Oculta el botón de eliminar pagos (p. ej. al abrirlo desde Saldo de Proveedores). */
    ocultarEliminar?: boolean
}) {
    const [datos, setDatos]       = useState<ComprasPagosDatos | null>(null)
    const [filas, setFilas]       = useState<FilaPago[]>([])
    const [cargando, setCargando] = useState(false)
    const [guardando, setGuardando] = useState(false)
    const [error, setError]       = useState<string | null>(null)

    const cargar = useCallback(async (c: number) => {
        setCargando(true); setError(null)
        try {
            const d = await ComprasService.pagosObtener(c)
            setDatos(d)
            setFilas(d.pagos.map(p => ({
                key:           `p${p.idregcompraspagos}`,
                id:            p.idregcompraspagos,
                fecha:         String(p.compFechapago ?? '').slice(0, 10),
                tipoPago:      p.compTipopago ?? '',
                centroCosto:   p.compCentroCosto,
                observaciones: p.compObservaciones,
                importe:       Number(p.compImporte ?? 0),
                eliminar:      false,
            })))
        } catch (e: any) {
            setError(e?.response?.data?.message || "No se pudieron cargar los pagos.")
            setDatos(null); setFilas([])
        } finally {
            setCargando(false)
        }
    }, [])

    useEffect(() => {
        if (abierto && clave) cargar(clave)
    }, [abierto, clave, cargar])

    const setCampo = (key: string, campo: keyof ComprasPagoPayload, valor: unknown) =>
        setFilas(fs => fs.map(f => f.key === key ? { ...f, [campo]: valor } as FilaPago : f))

    const agregar = () => setFilas(fs => [...fs, {
        key: nuevaKey(), id: null,
        fecha: new Date().toLocaleDateString('en-CA'),
        tipoPago: datos?.tiposPago?.[0]?.Cod_Tipo_Amort ?? '',
        centroCosto: null, observaciones: null, importe: 0, eliminar: false,
    }])

    const quitar = (f: FilaPago) => f.id === null
        ? setFilas(fs => fs.filter(x => x.key !== f.key))
        : setCampo(f.key, 'eliminar', !f.eliminar)

    const vivas    = filas.filter(f => !f.eliminar)
    const sumaPagos = vivas.reduce((a, f) => a + Number(f.importe || 0), 0)
    const total    = Number(datos?.cabecera?.ImporteTotal ?? 0)
    const yaPagado = Number(datos?.cabecera?.SumaDeAmortizacion ?? 0)   // amortizado en kardex (TODAS las vías)
    const saldo    = total - sumaPagos
    const excede   = sumaPagos - total > 0.005
    // Pagos a cuenta ya registrados por este módulo (los que se listan abajo).
    const pagosACuentaCargados = (datos?.pagos ?? []).reduce((a, p) => a + Number(p.compImporte || 0), 0)
    const saldoReal    = total - yaPagado                               // pendiente real (todo lo pagado, venga de donde venga)
    const porOtrasVias = Math.max(0, yaPagado - pagosACuentaCargados)   // pagado por caja/bancos/diario/canje, no listado aquí
    const yaPagadoTotal = total > 0.005 && saldoReal <= 0.01

    const [confirmGuardar, setConfirmGuardar] = useState(false)

    const guardar = async () => {
        if (!clave) return
        setGuardando(true)
        try {
            await ComprasService.pagosGuardar(clave, filas.map(({ key, ...p }) => p))
            toast({ title: "Pagos guardados", description: "Se recentralizó el documento." })
            onGuardado?.()
            await cargar(clave)
        } catch (e: any) {
            toast({
                title: "Error",
                description: e?.response?.data?.message || "No se pudieron guardar los pagos.",
                variant: "destructive",
            })
        } finally {
            setGuardando(false)
        }
    }

    return (
        <>
        <Dialog open={abierto} onOpenChange={(v) => { if (!v) onCerrar() }}>
            <DialogContent
                className="max-w-4xl gap-0 overflow-hidden p-0 duration-300 data-[state=open]:zoom-in-95 data-[state=open]:slide-in-from-bottom-4"
                closeClassName="text-white/80 hover:text-white">
                <div className="bg-gradient-to-br from-blue-600 to-violet-600 px-6 py-4 text-white">
                    <DialogHeader className="space-y-1 text-left">
                        <DialogTitle className="flex items-center gap-2.5 text-white">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/15 ring-1 ring-white/25">
                                <Wallet className="h-5 w-5" />
                            </span>
                            Cancelar documento · {titulo}
                        </DialogTitle>
                        <DialogDescription className="text-blue-50/90">
                            {datos?.cabecera
                                ? `${datos.cabecera.Proveedor ?? datos.cabecera.Cod_Prov} · ${datos.cabecera.Moneda === 'NSO' ? 'S/' : datos.cabecera.Moneda} ${money(total)}`
                                : 'Registra el pago de este documento a crédito.'}
                        </DialogDescription>
                    </DialogHeader>
                </div>

                <div className="grid gap-4 p-6 pt-5">
                {cargando ? (
                    <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" /> Cargando…
                    </div>
                ) : error ? (
                    <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>{error}</span>
                    </div>
                ) : (
                    <>
                        {yaPagado > 0.005 && (
                            <div className={`flex items-start gap-2 rounded-md border px-3 py-2 text-sm ${
                                yaPagadoTotal
                                    ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200'
                                    : 'border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-200'}`}>
                                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                                <span>
                                    {yaPagadoTotal
                                        ? <><b>Este documento ya está pagado</b> (S/ {money(yaPagado)} amortizado). No registres otro pago, salvo que sepas que falta algo.</>
                                        : <>Ya pagado <b>S/ {money(yaPagado)}</b> · saldo pendiente real <b>S/ {money(saldoReal)}</b>.</>}
                                    {porOtrasVias > 0.01 && <> Incluye <b>S/ {money(porOtrasVias)}</b> por caja, bancos, diario o canje a letras, que no se listan abajo.</>}
                                </span>
                            </div>
                        )}

                        <div className="grid grid-cols-2 gap-3 rounded-md border bg-muted/40 p-3 text-sm sm:grid-cols-4">
                            <Resumen etiqueta="Importe total" valor={money(total)} />
                            <Resumen etiqueta="Ya pagado (todas las vías)" valor={money(yaPagado)} />
                            <Resumen etiqueta="Saldo pendiente real" valor={money(saldoReal)}
                                     tono={yaPagadoTotal ? 'text-emerald-700 dark:text-emerald-400' : ''} />
                            <Resumen etiqueta="Pagos a cuenta en edición" valor={money(sumaPagos)} />
                        </div>

                        {excede && (
                            <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                                <AlertCircle className="h-4 w-4" />
                                Los pagos superan el importe del documento.
                            </div>
                        )}

                        <div className="max-h-[42vh] overflow-auto rounded-md border">
                            <table className="w-full text-sm">
                                <thead className="sticky top-0 bg-muted/60 backdrop-blur">
                                    <tr className="text-left text-xs text-muted-foreground">
                                        <th className="px-2 py-2 font-medium">Fecha</th>
                                        <th className="px-2 py-2 font-medium">Tipo de pago</th>
                                        <th className="px-2 py-2 font-medium">Centro de costos</th>
                                        <th className="px-2 py-2 font-medium">Observaciones</th>
                                        <th className="px-2 py-2 text-right font-medium">Importe</th>
                                        <th className="w-10 px-2 py-2" />
                                    </tr>
                                </thead>
                                <tbody>
                                    {filas.length === 0 ? (
                                        <tr><td colSpan={6} className="py-8 text-center text-sm text-muted-foreground">
                                            Sin pagos registrados. Agregá el primero.
                                        </td></tr>
                                    ) : filas.map(f => (
                                        <tr key={f.key} className={`border-t ${f.eliminar ? 'bg-red-50/60 opacity-60' : ''}`}>
                                            <td className="px-2 py-1.5">
                                                <Input type="date" className="h-9" value={f.fecha} disabled={f.eliminar}
                                                       onChange={e => setCampo(f.key, 'fecha', e.target.value)} />
                                            </td>
                                            <td className="px-2 py-1.5">
                                                <select className={selectCls} value={f.tipoPago} disabled={f.eliminar}
                                                        onChange={e => setCampo(f.key, 'tipoPago', e.target.value)}>
                                                    <option value="">Elegir</option>
                                                    {(datos?.tiposPago ?? []).map(t => (
                                                        <option key={t.Cod_Tipo_Amort} value={t.Cod_Tipo_Amort}>{t.Descripcion}</option>
                                                    ))}
                                                </select>
                                            </td>
                                            <td className="px-2 py-1.5">
                                                <select className={selectCls} value={f.centroCosto ?? ''} disabled={f.eliminar}
                                                        onChange={e => setCampo(f.key, 'centroCosto', e.target.value ? Number(e.target.value) : null)}>
                                                    <option value="">—</option>
                                                    {(datos?.centrosCosto ?? []).map(cc => (
                                                        <option key={cc.idCentroCostos} value={cc.idCentroCostos}>{cc.Descripcion}</option>
                                                    ))}
                                                </select>
                                            </td>
                                            <td className="px-2 py-1.5">
                                                <Input className="h-9" value={f.observaciones ?? ''} disabled={f.eliminar}
                                                       onChange={e => setCampo(f.key, 'observaciones', e.target.value)} />
                                            </td>
                                            <td className="px-2 py-1.5">
                                                <Input type="number" step="0.01" className="h-9 text-right tabular-nums"
                                                       value={f.importe} disabled={f.eliminar}
                                                       onChange={e => setCampo(f.key, 'importe', Number(e.target.value))} />
                                            </td>
                                            <td className="px-2 py-1.5">
                                                {(!ocultarEliminar || f.id === null) && (
                                                <Button variant="ghost" size="icon" className="h-9 w-9"
                                                        title={f.id === null ? 'Quitar' : f.eliminar ? 'No eliminar' : 'Eliminar al guardar'}
                                                        onClick={() => quitar(f)}>
                                                    <Trash2 className={`h-4 w-4 ${f.eliminar ? 'text-muted-foreground' : 'text-red-600'}`} />
                                                </Button>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <Button variant="outline" size="sm" className="gap-1.5" onClick={agregar}>
                                <Plus className="h-4 w-4" /> Agregar pago
                            </Button>
                            <div className="ml-auto flex items-center gap-2">
                                <Button variant="ghost" size="sm" onClick={onCerrar}>Cerrar</Button>
                                <Button size="sm" className="gap-1.5 bg-emerald-600 hover:bg-emerald-700"
                                        onClick={() => setConfirmGuardar(true)} disabled={guardando}>
                                    {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                                    Guardar pagos
                                </Button>
                            </div>
                        </div>
                    </>
                )}
                </div>
            </DialogContent>
        </Dialog>

        <AlertDialog open={confirmGuardar} onOpenChange={setConfirmGuardar}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Guardar los pagos a cuenta</AlertDialogTitle>
                    <AlertDialogDescription>
                        Quedan {vivas.length} pago{vivas.length !== 1 ? 's' : ''} por {money(sumaPagos)}
                        {filas.some(f => f.eliminar) && <>, y se borran {filas.filter(f => f.eliminar).length} marcado{filas.filter(f => f.eliminar).length !== 1 ? 's' : ''}</>}.
                        Al guardar se vuelve a armar el asiento del documento con estos pagos.
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction className="bg-emerald-600 hover:bg-emerald-700"
                                       onClick={() => { setConfirmGuardar(false); guardar() }}>
                        Sí, guardar pagos
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
        </>
    )
}

function Resumen({ etiqueta, valor, tono = '' }: { etiqueta: string; valor: string; tono?: string }) {
    return (
        <div className="flex min-w-0 flex-col">
            <span className="text-[11px] text-muted-foreground">{etiqueta}</span>
            <span className={`font-semibold tabular-nums ${tono}`}>{valor}</span>
        </div>
    )
}
