'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, Landmark, PiggyBank, Wallet } from 'lucide-react'
import apiClient from '@/app/api/client'
import { CatalogosBanco } from '@/app/types/planilla-types'
import { fmtFecha, fmtMoney } from '@/lib/planilla.helper'
import {
    ConciliacionPlanilla, DepositoPlanilla, EstadoExcedente, ObservacionContable, ReglaExcedente, VoucherConciliado,
} from '@/lib/conciliacionPlanilla'

/** Depósitos de la planilla, la observación para Contabilidad y si el servidor acepta excedentes no aplicables. */
export interface InfoDepositos {
    depositos:   DepositoPlanilla[]
    observacion: ObservacionContable | null
    regla:       ReglaExcedente | null
}

/** GET /planilla-cobranza/:id/depositos con la observación contable y la regla del excedente no aplicable. */
export async function obtenerInfoDepositos(idPlanilla: number): Promise<InfoDepositos> {
    const d = (await apiClient.get(`/planilla-cobranza/${idPlanilla}/depositos`)).data?.data ?? {}
    return { depositos: d.depositos ?? [], observacion: d.observacion_contable ?? null, regla: d.excedente_no_aplicable ?? null }
}

/** Depósitos (vouchers) de la planilla con sus aplicaciones, anticipo y observación. null mientras carga o si falló. */
export function useInfoDepositosPlanilla(idPlanilla: number, recargar?: unknown) {
    const [info, setInfo] = useState<InfoDepositos | null>(null)
    useEffect(() => {
        let vigente = true
        obtenerInfoDepositos(idPlanilla)
            .then(r => { if (vigente) setInfo(r) })
            .catch(() => { if (vigente) setInfo(null) })
        return () => { vigente = false }
    }, [idPlanilla, recargar])
    return info
}

/** Depósitos (vouchers) de la planilla con sus aplicaciones y su anticipo. null mientras carga o si falló. */
export function useDepositosPlanilla(idPlanilla: number, recargar?: unknown) {
    return useInfoDepositosPlanilla(idPlanilla, recargar)?.depositos ?? null
}

const ESTADO: Record<EstadoExcedente, { texto: string; clase: string }> = {
    sin_excedente:       { texto: 'Cubierto por completo',                      clase: 'text-muted-foreground' },
    anticipo_registrado: { texto: 'Anticipo registrado en Libro Caja',          clase: 'text-emerald-700 dark:text-emerald-400' },
    anticipo_pendiente:  { texto: 'Anticipo: se registra al aceptar en Libro Caja', clase: 'text-amber-700 dark:text-amber-400' },
    diferencia_vendedor: { texto: 'Diferencia: el depósito del vendedor debe cubrir solo cobros', clase: 'text-red-700 dark:text-red-400' },
    importe_desconocido: { texto: 'Voucher sin importe registrado',              clase: 'text-amber-700 dark:text-amber-400' },
    no_aplicable_registrado: { texto: 'Excedente no aplicable (redondeo del depósito): registrado en Libro Caja', clase: 'text-sky-700 dark:text-sky-400' },
    no_aplicable_pendiente:  { texto: 'Excedente no aplicable (redondeo del depósito): se registra al aceptar en Libro Caja', clase: 'text-sky-700 dark:text-sky-400' },
}

const esRedondeo = (v: VoucherConciliado) => v.estado === 'no_aplicable_registrado' || v.estado === 'no_aplicable_pendiente'
/** Nombre corto del excedente: sin aplicar (vendedor), no aplicable (cta 7590102) o anticipo (saldo a favor del cliente). */
const nombreExcedente = (v: VoucherConciliado) => v.estado === 'diferencia_vendedor' ? 'sin aplicar' : esRedondeo(v) ? 'no aplicable' : 'anticipo'

function BloqueVoucher({ v, banco, ajeno = false }: { v: VoucherConciliado; banco: string; ajeno?: boolean }) {
    const esCliente = v.titular === 'CLIENTE'
    const conExcedente = !ajeno && v.excedente > 0.004
    return (
        <tbody className="border-t-[1.5px] border-slate-300 first:border-t-0 dark:border-slate-700">
            <tr className="bg-slate-50/80 dark:bg-slate-900/40">
                <td colSpan={2} className="px-3 py-2">
                    <span className="font-mono text-[13px] font-bold text-foreground">Op. {v.numero_operacion || '—'}</span>
                    <span className="ml-2 text-muted-foreground">{[banco, fmtFecha(v.fecha)].filter(Boolean).join(' · ')}</span>
                    <span className={`ml-2 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${esCliente
                        ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200'
                        : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'}`}>
                        {esCliente ? `Depósito del cliente${v.nombre_cliente ? ` · ${v.nombre_cliente}` : ''}` : 'Depósito del vendedor'}
                    </span>
                    {ajeno && <span className="ml-2 text-[11px] text-emerald-700 dark:text-emerald-400">saldo a favor de una planilla anterior</span>}
                </td>
                <td className="px-3 py-2 text-right font-mono text-[13px] font-bold text-foreground">
                    {ajeno ? '' : v.importe === null ? '—' : fmtMoney(v.importe)}
                </td>
            </tr>
            {v.lineas.map(l => (
                <tr key={l.id_detalle} className="border-t border-dashed border-slate-200 dark:border-slate-800">
                    <td className="py-1.5 pl-8 pr-3 text-foreground">{l.cliente}</td>
                    <td className="px-3 py-1.5 font-mono">{l.documento}</td>
                    <td className="px-3 py-1.5 text-right font-mono">{fmtMoney(l.importe)}</td>
                </tr>
            ))}
            {conExcedente && (
                <tr className="border-t border-dashed border-slate-200 bg-emerald-50/60 dark:border-slate-800 dark:bg-emerald-950/20">
                    <td className="py-1.5 pl-8 pr-3">
                        <span className={`font-semibold ${ESTADO[v.estado].clase}`}>
                            {v.estado === 'diferencia_vendedor' ? 'Sin aplicar' : esRedondeo(v) ? 'Excedente no aplicable' : `Saldo a favor de ${v.nombre_cliente ?? 'el cliente'}`}
                        </span>
                        <span className="block text-[11px] text-muted-foreground">{ESTADO[v.estado].texto}</span>
                    </td>
                    <td className="px-3 py-1.5 font-mono">
                        {v.anticipo ? (
                            <>
                                <span className="font-semibold text-emerald-700 dark:text-emerald-400">{v.anticipo.documento}</span>
                                <span className="block text-[11px] text-muted-foreground">
                                    Cta 122{v.anticipo.usado > 0.004 && <> · usado {fmtMoney(v.anticipo.usado)}</>} · disponible {fmtMoney(v.anticipo.disponible)}
                                </span>
                            </>
                        ) : esRedondeo(v) ? (
                            <span className="font-semibold text-sky-700 dark:text-sky-400">
                                Cta {v.redondeo?.cuenta ?? '7590102'}
                                <span className="block text-[11px] font-normal text-muted-foreground">Ingresos por redondeo{v.estado === 'no_aplicable_pendiente' ? ' (por registrar)' : ''}</span>
                            </span>
                        ) : v.estado === 'anticipo_pendiente' ? <span className="text-muted-foreground">13 OP-{Number(v.numero_operacion) || v.numero_operacion} (por registrar)</span> : null}
                    </td>
                    <td className={`px-3 py-1.5 text-right font-mono font-bold ${ESTADO[v.estado].clase}`}>{fmtMoney(v.excedente)}</td>
                </tr>
            )}
            {!ajeno && v.importe !== null && (
                <tr className="border-t border-slate-200 dark:border-slate-800">
                    <td colSpan={2} className="py-1 pl-8 pr-3 text-[11px] text-muted-foreground">
                        Aplicado {fmtMoney(v.aplicado)}{conExcedente && <> + {nombreExcedente(v)} {fmtMoney(v.excedente)}</>}
                    </td>
                    <td className="px-3 py-1 text-right text-[11px]">
                        {v.estado === 'diferencia_vendedor'
                            ? <span className="inline-flex items-center gap-1 font-semibold text-red-700 dark:text-red-400"><AlertTriangle className="h-3 w-3" /> revisar</span>
                            : <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="h-3 w-3" /> cuadra</span>}
                    </td>
                </tr>
            )}
        </tbody>
    )
}

/** Resumen que cuadra la planilla con los vouchers: depositado = aplicado + anticipos (+ diferencias). */
export function ResumenConciliacion({ c }: { c: ConciliacionPlanilla }) {
    const t = c.totales
    const items: { et: string; valor: number; clase: string; signo?: string }[] = [
        { et: 'Aplicado a facturas', valor: t.aplicadoVoucher, clase: 'text-foreground' },
        ...(t.anticipos > 0.004 ? [{ et: 'Anticipos generados (cta 122)', valor: t.anticipos, clase: 'text-emerald-700 dark:text-emerald-400', signo: '+' }] : []),
        ...(t.noAplicables > 0.004 ? [{ et: 'No aplicables (cta 7590102)', valor: t.noAplicables, clase: 'text-sky-700 dark:text-sky-400', signo: '+' }] : []),
        ...(t.diferencias > 0.004 ? [{ et: 'Sin aplicar (revisar)', valor: t.diferencias, clase: 'text-red-700 dark:text-red-400', signo: '+' }] : []),
    ]
    return (
        <div className="grid gap-3 lg:grid-cols-[1.1fr_2fr]">
            <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 dark:border-indigo-900 dark:bg-indigo-950/40">
                <p className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground"><Landmark className="h-3 w-3" /> Total depositado (vouchers)</p>
                <p className="mt-0.5 font-mono text-lg font-bold text-indigo-700 dark:text-indigo-300">{fmtMoney(t.depositado)}</p>
                {t.importeDesconocido && <p className="text-[11px] text-amber-700 dark:text-amber-400">Hay vouchers sin importe registrado</p>}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border bg-background px-4 py-2.5">
                {items.map(i => (
                    <div key={i.et} className="flex items-baseline gap-2">
                        {i.signo && <span className="text-muted-foreground">{i.signo}</span>}
                        <div>
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{i.et}</p>
                            <p className={`font-mono text-base font-bold ${i.clase}`}>{fmtMoney(i.valor)}</p>
                        </div>
                    </div>
                ))}
                <span className={`ml-auto inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${Math.abs(t.descuadre) < 0.005
                    ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:ring-emerald-800'
                    : 'bg-red-50 text-red-700 ring-1 ring-red-200 dark:bg-red-950 dark:text-red-300 dark:ring-red-800'}`}>
                    {Math.abs(t.descuadre) < 0.005
                        ? <><CheckCircle2 className="h-3.5 w-3.5" /> Cuadra con los vouchers</>
                        : <><AlertTriangle className="h-3.5 w-3.5" /> Descuadre {fmtMoney(t.descuadre)}</>}
                </span>
            </div>
            {(t.aplicadoSaldoFavor > 0.004 || t.sinDeposito > 0.004) && (
                <p className="text-xs text-muted-foreground lg:col-span-2">
                    Total cobrado {fmtMoney(t.cobrado)} = con vouchers {fmtMoney(t.aplicadoVoucher)}
                    {t.aplicadoSaldoFavor > 0.004 && <> + con saldo a favor de planillas anteriores {fmtMoney(t.aplicadoSaldoFavor)} (no entra al banco)</>}
                    {t.sinDeposito > 0.004 && <> + sin depósito {fmtMoney(t.sinDeposito)}</>}
                </p>
            )}
        </div>
    )
}

/**
 * Conciliación de vouchers: cada depósito con las facturas que cubre y su excedente. Si el depósito es del CLIENTE,
 * el excedente es su saldo a favor (anticipo, cuenta 122); si es del VENDEDOR no debe haber excedente.
 */
export default function DepositosPlanilla({ conciliacion, bancos }: {
    conciliacion: ConciliacionPlanilla
    bancos:       CatalogosBanco[]
}) {
    const c = conciliacion
    if (!c.vouchers.length && !c.saldosFavorUsados.length) return null
    const banco = (cod: string | null) => bancos.find(b => b.CodigoEntidadFinanciera === cod)?.DescripcionEntidadFinanciera ?? ''

    return (
        <div className="overflow-hidden rounded-2xl border bg-background">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-slate-200/80 px-4 py-2 dark:bg-slate-800">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    <Landmark className="h-3.5 w-3.5" /> Conciliación de vouchers
                </p>
                {c.totales.noAplicables > 0.004 && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-sky-300 bg-sky-50 px-2.5 py-0.5 text-[11px] font-bold text-sky-700 dark:border-sky-800 dark:bg-sky-950 dark:text-sky-300"
                          title="Centavos de más que el vendedor declaró no aplicables (redondeo del depósito en agente o banco), con las facturas canceladas: van a la cuenta 7590102, no son saldo a favor">
                        Excedente no aplicable: {fmtMoney(c.totales.noAplicables)} → cta 7590102
                    </span>
                )}
                {c.totales.anticipos > 0.004 && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                        <PiggyBank className="h-3 w-3" /> Anticipos de clientes: {fmtMoney(c.totales.anticipos)}
                    </span>
                )}
            </div>
            {c.observacionContable && (
                <div className="border-b border-sky-200 bg-sky-50 px-4 py-2.5 text-xs dark:border-sky-900 dark:bg-sky-950/40">
                    <p className="font-semibold text-sky-800 dark:text-sky-300">
                        Observación del vendedor para Contabilidad · excedente no aplicable {fmtMoney(c.observacionContable.total)}
                    </p>
                    <p className="mt-0.5 text-foreground">{c.observacionContable.observacion}</p>
                </div>
            )}
            <div className="overflow-x-auto">
                <table className="w-full text-xs">
                    <thead className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    <tr className="border-b">
                        <th className="px-3 py-2 text-left font-semibold">Voucher / cliente</th>
                        <th className="px-3 py-2 text-left font-semibold">Documento</th>
                        <th className="px-3 py-2 text-right font-semibold">Importe</th>
                    </tr>
                    </thead>
                    {c.vouchers.map(v => <BloqueVoucher key={v.id_deposito} v={v} banco={banco(v.cod_banco)} />)}
                    {c.saldosFavorUsados.map(v => <BloqueVoucher key={`a-${v.id_deposito}`} v={v} banco={banco(v.cod_banco)} ajeno />)}
                    {c.sinDeposito.length > 0 && (
                        <tbody className="border-t-[1.5px] border-slate-300 dark:border-slate-700">
                        <tr className="bg-amber-50/70 dark:bg-amber-950/20">
                            <td colSpan={3} className="px-3 py-2 font-semibold text-amber-800 dark:text-amber-300">
                                <Wallet className="mr-1.5 inline h-3.5 w-3.5" /> Cobros sin depósito
                            </td>
                        </tr>
                        {c.sinDeposito.map(l => (
                            <tr key={l.id_detalle} className="border-t border-dashed border-slate-200 dark:border-slate-800">
                                <td className="py-1.5 pl-8 pr-3 text-foreground">{l.cliente}</td>
                                <td className="px-3 py-1.5 font-mono">{l.documento}</td>
                                <td className="px-3 py-1.5 text-right font-mono">{fmtMoney(l.importe)}</td>
                            </tr>
                        ))}
                        </tbody>
                    )}
                </table>
            </div>
        </div>
    )
}
