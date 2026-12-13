'use client'

import { useEffect, useState } from 'react'
import { Landmark, PiggyBank } from 'lucide-react'
import apiClient from '@/app/api/client'
import { PlanillaDetalle } from '@/app/types/planilla-types'
import { fmtFecha, fmtMoney } from '@/lib/planilla.helper'

/** Anticipo (13 OP, cuenta 122) con que Libro Caja registró el sobrante de un depósito del cliente. */
interface AnticipoDeposito {
    documento:  string
    fecha:      string | null
    importe:    number
    usado:      number
    disponible: number
}

interface DepositoPlanilla {
    id_deposito:      number
    numero_operacion: string | null
    fecha_deposito:   string | null
    importe:          number | null
    aplicado:         number
    por_distribuir:   number | null
    titular:          'CLIENTE' | 'VENDEDOR'
    nombre_cliente:   string | null
    aplicaciones:     { id_detalle: number; importe_aplicado: number }[]
    anticipo:         AnticipoDeposito | null
}

const EPS = 0.005

/**
 * Depósitos (vouchers) que respaldan la planilla y en qué terminó cada uno: lo aplicado a facturas y, si el depósito es
 * del CLIENTE y sobró, su saldo a favor. Contablemente ese sobrante es un anticipo (cuenta 122): Libro Caja lo registra
 * como documento 13 OP al aceptar el último cobro del depósito, y se descuenta cuando se usa en otra factura.
 */
export default function DepositosPlanilla({ idPlanilla, detalle, recargar }: {
    idPlanilla: number
    detalle:    PlanillaDetalle[]
    /** Cambia cuando hay que volver a consultar (p. ej. tras aceptar cobros en caja). */
    recargar?:  unknown
}) {
    const [depositos, setDepositos] = useState<DepositoPlanilla[] | null>(null)

    useEffect(() => {
        let vigente = true
        apiClient.get(`/planilla-cobranza/${idPlanilla}/depositos`)
            .then(res => { if (vigente) setDepositos(res.data?.data?.depositos ?? []) })
            .catch(() => { if (vigente) setDepositos(null) })
        return () => { vigente = false }
    }, [idPlanilla, recargar])

    if (!depositos?.length) return null

    const enPlanilla = new Set(detalle.map(d => d.id_detalle))
    const docDe = (id: number) => {
        const r = detalle.find(d => d.id_detalle === id)
        return r ? `${r.serie ?? ''}-${r.numero_doc ?? ''}` : `registro ${id}`
    }
    const saldoFavorTotal = depositos.reduce((s, d) =>
        s + (d.titular === 'CLIENTE' && (d.por_distribuir ?? 0) > EPS ? (d.por_distribuir ?? 0) : 0), 0)

    return (
        <div className="overflow-hidden rounded-2xl border bg-background">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-slate-200/80 px-4 py-2 dark:bg-slate-800">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    <Landmark className="h-3.5 w-3.5" /> Depósitos de la planilla
                </p>
                {saldoFavorTotal > EPS && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                        <PiggyBank className="h-3 w-3" /> Saldo a favor de clientes: {fmtMoney(saldoFavorTotal)}
                    </span>
                )}
            </div>

            <div className="overflow-x-auto">
                <table className="w-full text-xs">
                    <thead className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    <tr className="border-b">
                        <th className="px-3 py-2 text-left font-semibold">N° operación</th>
                        <th className="px-3 py-2 text-left font-semibold">Fecha</th>
                        <th className="px-3 py-2 text-left font-semibold">Depositó</th>
                        <th className="px-3 py-2 text-right font-semibold">Importe</th>
                        <th className="px-3 py-2 text-left font-semibold">Aplicado a</th>
                        <th className="px-3 py-2 text-right font-semibold">Saldo a favor</th>
                        <th className="px-3 py-2 text-left font-semibold">Anticipo (cta 122)</th>
                    </tr>
                    </thead>
                    <tbody className="divide-y">
                    {depositos.map(d => {
                        const sobra = d.por_distribuir ?? 0
                        const esCliente = d.titular === 'CLIENTE'
                        return (
                            <tr key={d.id_deposito} className="align-top">
                                <td className="px-3 py-2 font-mono font-semibold text-foreground">{d.numero_operacion || '—'}</td>
                                <td className="px-3 py-2 whitespace-nowrap">{fmtFecha(d.fecha_deposito)}</td>
                                <td className="px-3 py-2">
                                    {esCliente
                                        ? <><span className="font-semibold text-foreground">Cliente</span>{d.nombre_cliente && <span className="block text-[11px] text-muted-foreground">{d.nombre_cliente}</span>}</>
                                        : <span className="text-muted-foreground">Vendedor</span>}
                                </td>
                                <td className="px-3 py-2 text-right font-mono font-semibold text-foreground">{d.importe === null ? '—' : fmtMoney(d.importe)}</td>
                                <td className="px-3 py-2">
                                    <ul className="space-y-0.5">
                                        {d.aplicaciones.map(a => (
                                            <li key={a.id_detalle} className="whitespace-nowrap">
                                                <span className="font-mono">{docDe(a.id_detalle)}</span>
                                                <span className="text-muted-foreground"> · {fmtMoney(a.importe_aplicado)}</span>
                                                {!enPlanilla.has(a.id_detalle) && <span className="text-muted-foreground"> (otra planilla)</span>}
                                            </li>
                                        ))}
                                    </ul>
                                </td>
                                <td className={`px-3 py-2 text-right font-mono font-bold ${esCliente && sobra > EPS ? 'text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground'}`}>
                                    {esCliente && sobra > EPS ? fmtMoney(sobra) : '—'}
                                </td>
                                <td className="px-3 py-2">
                                    {d.anticipo ? (
                                        <div>
                                            <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">{d.anticipo.documento}</span>
                                            <span className="block text-[11px] text-muted-foreground">
                                                Registrado {fmtFecha(d.anticipo.fecha)} por {fmtMoney(d.anticipo.importe)}
                                                {d.anticipo.usado > EPS && <> · usado {fmtMoney(d.anticipo.usado)}</>}
                                                {' · '}disponible {fmtMoney(d.anticipo.disponible)}
                                            </span>
                                        </div>
                                    ) : esCliente && sobra > EPS ? (
                                        <span className="text-[11px] text-amber-700 dark:text-amber-400">
                                            Se registrará al aceptar sus cobros en Libro Caja
                                        </span>
                                    ) : <span className="text-muted-foreground">—</span>}
                                </td>
                            </tr>
                        )
                    })}
                    </tbody>
                </table>
            </div>
        </div>
    )
}
