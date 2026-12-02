'use client'

import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
    AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Loader2, ReceiptText, Wallet, Landmark, Check } from 'lucide-react'
import { toast } from '@/app/hooks/useToast'
import { useAuth } from '@/context/authContext'
import { SaldoProveedoresService } from '@/app/services/reportes/SaldoProveedoresService'
import type { SaldoProvDocumento } from '@/app/types/saldo-proveedores-types'

const money = (v: number) => Number(v ?? 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const hoy = () => new Date().toLocaleDateString('en-CA')

type Banco = { codigo: string; descripcion: string; numeroCuenta: string; moneda: string }

export function CancelarLetraDialog({
    letra, onCerrar, onPagado,
}: {
    letra:    SaldoProvDocumento | null
    onCerrar: () => void
    onPagado: () => void
}) {
    const { user } = useAuth()
    const usuario = (user as any)?.idUsuarioWeb ?? null

    const [fecha, setFecha]   = useState(hoy())
    const [via, setVia]       = useState<'caja' | 'banco'>('caja')
    const [banco, setBanco]   = useState('')
    const [obs, setObs]       = useState('')
    const [bancos, setBancos] = useState<Banco[]>([])
    const [guardando, setGuardando] = useState(false)
    const [confirmar, setConfirmar] = useState(false)

    const abierto = !!letra
    const saldo = Number(letra?.Saldo ?? 0)

    useEffect(() => {
        if (!abierto) return
        setFecha(hoy()); setVia('caja'); setBanco(''); setObs('')
    }, [abierto, letra?.Serie, letra?.Numero])

    // Las cuentas de banco se cargan una vez, al elegir "Bancos".
    useEffect(() => {
        if (via !== 'banco' || bancos.length) return
        SaldoProveedoresService.bancos().then(setBancos).catch(() => setBancos([]))
    }, [via, bancos.length])

    const bancoSel = useMemo(() => bancos.find(b => b.codigo === banco), [bancos, banco])
    const contraparte = via === 'caja'
        ? 'Caja Nuevos Soles'
        : (bancoSel ? bancoSel.descripcion : 'Cuenta de banco')
    const sinBancos = via === 'banco' && !bancos.length

    const pagar = async () => {
        if (!letra) return
        setGuardando(true)
        try {
            const r = await SaldoProveedoresService.letraPagar({
                codProv: letra.CodProveedor, serie: letra.Serie, numero: letra.Numero,
                fecha, via, banco: via === 'banco' ? banco : null, observaciones: obs || null, usuario,
            })
            toast({ title: 'Letra cancelada', description: r?.mensaje || 'Se registró el pago y el asiento.' })
            onPagado()
            onCerrar()
        } catch (e: any) {
            toast({
                title: 'No se pudo cancelar',
                description: e?.response?.data?.message || 'Error al registrar el pago de la letra.',
                variant: 'destructive',
            })
        } finally {
            setGuardando(false)
        }
    }

    const puedeGuardar = saldo > 0.005 && !!fecha && (via === 'caja' || !!banco) && !guardando

    return (
        <>
        <Dialog open={abierto} onOpenChange={(v) => { if (!v) onCerrar() }}>
            <DialogContent
                className="max-w-2xl gap-0 overflow-hidden p-0 duration-300 data-[state=open]:zoom-in-95 data-[state=open]:slide-in-from-bottom-4"
                closeClassName="text-white/80 hover:text-white">
                <div className="bg-gradient-to-br from-blue-600 to-violet-600 px-6 py-4 text-white">
                    <DialogHeader className="space-y-1 text-left">
                        <DialogTitle className="flex items-center gap-2.5 text-white">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/15 ring-1 ring-white/25">
                                <ReceiptText className="h-5 w-5" />
                            </span>
                            Cancelar letra · LETR {letra?.Serie}-{letra?.Numero}
                        </DialogTitle>
                        <DialogDescription className="text-blue-50/90">
                            {letra ? `${letra.NombreProveedor ?? letra.CodProveedor}${letra.FechaVcto ? ` · vence ${new Date(letra.FechaVcto).toLocaleDateString('es-PE', { timeZone: 'UTC' })}` : ''}` : ''}
                        </DialogDescription>
                    </DialogHeader>
                </div>

                <div className="grid gap-4 p-6 pt-5">
                    <div className="grid grid-cols-3 gap-3 rounded-md border bg-muted/40 p-3 text-sm">
                        <Resumen etiqueta="Importe de la letra" valor={`S/ ${money(saldo)}`} />
                        <Resumen etiqueta="Moneda" valor={letra?.Moneda ?? 'S/.'} />
                        <Resumen etiqueta="Saldo a cancelar" valor={`S/ ${money(saldo)}`} tono="text-blue-700 dark:text-blue-400" />
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="grid gap-1.5">
                            <Label>Fecha de pago</Label>
                            <Input type="date" value={fecha} onChange={e => setFecha(e.target.value)} className="h-11 rounded-xl" />
                        </div>
                        <div className="grid gap-1.5">
                            <Label>Importe a cancelar</Label>
                            <Input value={`S/ ${money(saldo)}`} readOnly className="h-11 rounded-xl bg-muted/50"
                                   title="Se cancela la letra completa" />
                        </div>
                    </div>

                    <div className="grid gap-1.5">
                        <Label>¿Cómo se paga?</Label>
                        <div className="inline-flex w-fit gap-1 rounded-xl border bg-muted/50 p-1">
                            <button type="button" aria-pressed={via === 'caja'} onClick={() => setVia('caja')}
                                    className={`flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium transition-colors ${via === 'caja' ? 'bg-background text-blue-600 shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>
                                <Wallet className="h-4 w-4" /> Caja
                            </button>
                            <button type="button" aria-pressed={via === 'banco'} onClick={() => setVia('banco')}
                                    className={`flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium transition-colors ${via === 'banco' ? 'bg-background text-blue-600 shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>
                                <Landmark className="h-4 w-4" /> Bancos
                            </button>
                        </div>
                    </div>

                    {via === 'banco' && (
                        <div className="grid gap-1.5">
                            <Label>Cuenta de banco</Label>
                            <select value={banco} onChange={e => setBanco(e.target.value)}
                                    className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm">
                                <option value="">Elegir cuenta…</option>
                                {bancos.map(b => (
                                    <option key={b.codigo} value={b.codigo}>{b.descripcion} · {b.numeroCuenta} ({b.moneda})</option>
                                ))}
                            </select>
                            {sinBancos && <p className="text-xs text-amber-600">No hay cuentas de banco configuradas. Usa Caja o configura una cuenta.</p>}
                        </div>
                    )}

                    <div className="grid gap-1.5">
                        <Label>Observación</Label>
                        <Input value={obs} onChange={e => setObs(e.target.value)} placeholder="Opcional (Nº de operación)" className="h-11 rounded-xl" />
                    </div>

                    {/* Vista del asiento que se generará */}
                    <div className="overflow-hidden rounded-xl border border-emerald-300/60 dark:border-emerald-900">
                        <div className="flex items-center gap-2 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                            <Check className="h-3.5 w-3.5" /> Asiento que se generará (referencial) · cuadra
                        </div>
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="text-left text-[11px] uppercase text-muted-foreground">
                                    <th className="px-3 py-1.5 font-medium">Cuenta</th>
                                    <th className="px-3 py-1.5 font-medium">Descripción</th>
                                    <th className="px-3 py-1.5 text-right font-medium">Debe</th>
                                    <th className="px-3 py-1.5 text-right font-medium">Haber</th>
                                </tr>
                            </thead>
                            <tbody className="tabular-nums">
                                <tr className="border-t">
                                    <td className="px-3 py-1.5 font-mono text-xs">4230101</td>
                                    <td className="px-3 py-1.5">Letras por pagar</td>
                                    <td className="px-3 py-1.5 text-right">{money(saldo)}</td>
                                    <td className="px-3 py-1.5 text-right text-muted-foreground">—</td>
                                </tr>
                                <tr className="border-t">
                                    <td className="px-3 py-1.5 font-mono text-xs">{via === 'caja' ? '1010101' : '—'}</td>
                                    <td className="px-3 py-1.5">{contraparte}</td>
                                    <td className="px-3 py-1.5 text-right text-muted-foreground">—</td>
                                    <td className="px-3 py-1.5 text-right">{money(saldo)}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>

                    <div className="flex items-center justify-end gap-2">
                        <Button variant="ghost" size="sm" onClick={onCerrar}>Cerrar</Button>
                        <Button size="sm" className="gap-1.5 bg-emerald-600 hover:bg-emerald-700"
                                disabled={!puedeGuardar} onClick={() => setConfirmar(true)}>
                            {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                            Registrar pago
                        </Button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>

        <AlertDialog open={confirmar} onOpenChange={setConfirmar}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Confirmar cancelación de la letra</AlertDialogTitle>
                    <AlertDialogDescription>
                        Se cancelará la letra <b>{letra?.Serie}-{letra?.Numero}</b> por <b>S/ {money(saldo)}</b> con pago por <b>{via === 'caja' ? 'caja' : 'banco'}</b>.
                        Se registrará la amortización y su asiento contable. Esta acción escribe en producción.
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction className="bg-emerald-600 hover:bg-emerald-700"
                                       onClick={() => { setConfirmar(false); pagar() }}>
                        Sí, registrar pago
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
