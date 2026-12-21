'use client'

/**
 * Formulario "Nuevo registro" de la planilla de cobranza. Es el mismo formulario de la app
 * (FormularioRegistroPlanilla de nueva_planilla.dart), portado campo por campo: mismos campos, mismas validaciones,
 * mismos avisos y mismos botones. La lógica sin React está en lib/registroPlanilla.ts.
 */

import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Calendar } from '@/components/ui/calendar'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { es } from 'date-fns/locale'
import {
    Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
    Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import {
    AlertCircle, Banknote, BadgeCheck, CheckCircle2, Eraser, Eye, FileText, Info, Landmark, Lightbulb,
    Link2, Loader2, Lock, LockOpen, PencilLine, PiggyBank, Plus, Receipt, ScanSearch, Search, Sparkles, Split,
    Upload, User, UserRound, X, ZoomIn,
    CalendarDays, Layers,
} from 'lucide-react'
import apiClient, { publicApi } from '@/app/api/client'
import { toast } from '@/app/hooks/useToast'
import { CatalogosBanco, NuevoDetalle, PlanillaCabecera, PlanillaDetalle, TipoComprobante } from '@/app/types/planilla-types'
import { fmtFecha, fmtMoney } from '@/lib/planilla.helper'
import { esExcedenteMinimo } from '@/lib/conciliacionPlanilla'
import { prepararParaEnvio, LIMITE_ENVIO_BYTES, MENSAJE_ARCHIVOS_PESADOS } from '@/lib/subida-archivos'
import { BuscadorClienteReporte, ClienteBusqueda } from '@/components/reporte/BuscadorClienteReporte'
import {
    DocumentoCliente, SeleccionarDocumentoModal, porCobrarDoc, yaCobradoDoc,
} from '@/components/contabilidad/planilla-cobranza/SeleccionarDocumentoModal'
import { SeleccionarReciboModal, ReciboDocumento, documentoRecibo } from '@/components/contabilidad/planilla-cobranza/SeleccionarReciboModal'
import { VisorArchivos } from '@/components/contabilidad/planilla-cobranza/VisorArchivos'
import { VisorAdjunto } from '@/components/contabilidad/planilla-cobranza/EditorComprobante'
import { unirImagenes } from '@/components/cobranza/unirImagenes'
import { ReciboCabecera } from '@/app/types/recibo-cliente-types'
import {
    CAMPOS_VOUCHER, CampoError, CampoVoucher, DatosVoucher, DepositoRegistro, DepositoServidor, DocKardex, Errores,
    EstadoLectura, MAX_FOTOS_RECIBO, MAX_VOUCHERS_POR_COBRO, ReciboEfectivo, Titular, VoucherCompartido,
    avisoErrores, avisoNoCubre, centimos, claveOp, compartidoDelServidor, cuentaPara, delCliente, depositosDistintos,
    difiereImporte, excedenteVouchers, faltanDeVoucher, fechaEnRango, medioBilletera, mismaOperacion, monto,
    normalizarLectura, quedanDe, rangoFechaDeposito, repartirCobro, validarRegistro,
} from '@/lib/registroPlanilla'

// --- Lo que entrega el formulario ---------------------------------------------------------------------------

/** Un registro más del mismo documento con OTRO depósito. */
export interface RegistroAdicional { registro: NuevoDetalle; files: File[] }

/** Lo que devuelve el formulario: el registro, sus vouchers y qué se hace con lo que sobra de los depósitos. */
export interface RegistroConVouchers {
    registro:             NuevoDetalle
    files:                File[]
    importeVoucher:       number | null
    adicionales:          RegistroAdicional[]
    depositos:            DepositoRegistro<File>[]
    reciboEfectivo:       ReciboEfectivo<File> | null
    /** El vendedor eligió usar en otra factura lo que sobra de los vouchers: se abre de inmediato el siguiente registro. */
    asignarExcedente:     boolean
    /** El vendedor marcó lo que sobra (hasta S/ 0.50) como excedente no aplicable: se declara al enviar la planilla. */
    excedenteNoAplicable: boolean
}

// --- Archivos (propio del navegador: tipos permitidos, tamaño y reducción de las fotos) ---------------------

const VOUCHER_ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf'
const esTipoPermitido = (f: File) =>
    /^(image\/(jpe?g|png|webp)|application\/pdf)$/i.test(f.type) || /\.(jpe?g|png|webp|pdf)$/i.test(f.name)
const esPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)
const VOUCHER_MAX_BYTES = 5 * 1024 * 1024
// Las fotos del celular pesan 6-8 MB. Se reducen antes de subirlas: con 1600 px el voucher se lee igual.
const VOUCHER_LADO_MAX = 1600

async function reducirImagen(file: File): Promise<File> {
    if (!file.type.startsWith('image/')) return file
    try {
        const bitmap = await createImageBitmap(file)
        const escala = Math.min(1, VOUCHER_LADO_MAX / Math.max(bitmap.width, bitmap.height))
        if (escala === 1 && file.size <= 1024 * 1024) { bitmap.close(); return file }
        const canvas = document.createElement('canvas')
        canvas.width  = Math.round(bitmap.width * escala)
        canvas.height = Math.round(bitmap.height * escala)
        const ctx = canvas.getContext('2d')
        if (!ctx) { bitmap.close(); return file }
        ctx.fillStyle = '#fff'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
        bitmap.close()
        const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/jpeg', 0.85))
        if (!blob || blob.size >= file.size) return file
        return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg', lastModified: Date.now() })
    } catch {
        return file
    }
}

/** Valida y reduce los archivos elegidos (tipo y 5 MB por archivo). */
async function filtrarArchivos(originales: File[]) {
    const validos: File[] = []
    for (const original of originales) {
        if (!esTipoPermitido(original)) {
            toast({ title: 'Archivo no permitido', description: `${original.name} no es JPG, PNG, WEBP ni PDF. Las fotos de iPhone (HEIC) hay que convertirlas antes.`, variant: 'warning' })
            continue
        }
        const file = await reducirImagen(original)
        if (esPdf(original) && file.size > LIMITE_ENVIO_BYTES) {
            toast({ title: 'Archivo muy pesado', description: `${file.name}: ${MENSAJE_ARCHIVOS_PESADOS}`, variant: 'warning' })
            continue
        }
        if (file.size > VOUCHER_MAX_BYTES) {
            toast({ title: 'Archivo muy pesado', description: `${file.name} pesa ${(file.size / 1024 / 1024).toFixed(1)} MB y el máximo es 5 MB.`, variant: 'warning' })
            continue
        }
        validos.push(file)
    }
    return validos
}

/** Lee un voucher con IA. Si no puede (archivo muy pesado, 422/503, sin conexión) devuelve datos vacíos. */
async function leerVoucherApi(file: File): Promise<DatosVoucher> {
    try {
        const [listo] = await prepararParaEnvio([file])
        const fd = new FormData()
        fd.append('voucher', listo)
        const res = await apiClient.post('/planilla-cobranza/leer-voucher', fd)
        return normalizarLectura(res.data?.data ?? {})
    } catch {
        return {}
    }
}

// --- Estado del formulario (los mismos datos que guarda el formulario de la app) -----------------------------

/** Un archivo elegido: `url` sirve para verlo en grande; `preview` solo si es imagen. */
interface Archivo { file: File; url: string; preview: string | null }

/** Otro voucher del registro (voucher 2, 3...): su foto y sus propios datos; va en su propio registro. */
interface Extra {
    id:         string
    archivo:    Archivo
    lectura:    DatosVoucher
    banco:      string | null
    fecha:      string | null
    operacion:  string
    importe:    string
    bloqueados: CampoVoucher[]
}
/** Fecha del depósito, como en la app: se toca y se elige en un calendario; la leída del voucher queda con candado. */
function CampoFecha({ guia, valor, min, max, bloqueado, error, onCambio }: {
    guia: string; valor: string | null; min: string; max: string; bloqueado: boolean; error: boolean; onCambio: (f: string | null) => void
}) {
    const [abierto, setAbierto] = useState(false)
    const aFecha = (iso: string) => { const [a, m, d] = iso.split('-').map(Number); return new Date(a, m - 1, d) }
    const aIso = (f: Date) => `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`
    const elegida = valor ? aFecha(valor) : undefined
    return (
        <Popover open={abierto} onOpenChange={a => { if (!bloqueado) setAbierto(a) }}>
            <PopoverTrigger asChild>
                <button type="button" data-guia={guia} data-valor={valor ?? ''} disabled={bloqueado}
                        className={`flex h-10 w-full items-center gap-2 rounded-md border border-input px-3 text-left font-mono text-sm
                            ${bloqueado ? CLASE_BLOQUEADO : 'bg-background'} ${error ? CLASE_ERROR : ''}`}>
                    <CalendarDays className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="flex-1">{valor ? fmtFecha(valor) : '—'}</span>
                    {bloqueado && valor && <Lock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
                </button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
                <Calendar mode="single" locale={es} selected={elegida} defaultMonth={elegida ?? new Date()}
                          fromDate={aFecha(min)} toDate={aFecha(max)} captionLayout="dropdown-buttons"
                          onSelect={f => { if (f) { onCambio(aIso(f)); setAbierto(false) } }} />
            </PopoverContent>
        </Popover>
    )
}

/** La fecha leída del voucher (bloqueada) vale tal cual; la escrita a mano, solo dentro del rango del selector de la app. */
const fechaUsable = (f: string | null, leida: boolean) => leida ? (f && /^\d{4}-\d{2}-\d{2}$/.test(f) ? f : null) : fechaEnRango(f)
const fechaExtra = (x: Extra) => fechaUsable(x.fecha, x.bloqueados.includes('fecha'))
const faltanExtra = (x: Extra) => faltanDeVoucher({ banco: x.banco, fecha: fechaExtra(x), operacion: x.operacion, importe: x.importe })

interface Estado {
    codigoCliente:  string | null
    nombreCliente:  string
    clienteSel:     ClienteBusqueda | null
    tipo:           string | null
    serie:          string
    numero:         string
    importe:        string
    numRecibo:      string
    cobrado:        string
    banco:          string | null
    fecha:          string | null
    operacion:      string
    vouchers:       Archivo[]
    efectivo:       boolean
    fotosRecibo:    Archivo[]
    compartido:     VoucherCompartido<File> | null
    titular:        Titular | null
    saldosFavor:    DepositoServidor[]
    docElegido:     boolean
    docKardex:      DocKardex | null
    guardando:      boolean
    errorServidor:  string | null
    recibo:         { cab: ReciboCabecera; doc: ReciboDocumento } | null
    lectura:        EstadoLectura | null
    bloqueados:     CampoVoucher[]
    importeVoucher: string
    datosLeidos:    DatosVoucher | null
    extras:         Extra[]
    leyendoExtras:  number
    errores:        Errores
}

const sinErrores = (e: Errores, ...ks: CampoError[]): Errores => {
    if (!ks.some(k => e[k])) return e
    const n = { ...e }
    ks.forEach(k => delete n[k])
    return n
}
const totalSaldoFavor = (a: Estado) => a.saldosFavor.reduce((t, d) => t + (Number(d.por_distribuir) || 0), 0)
/** Lo que aporta el voucher 1: su importe o, si es un voucher compartido, lo que aún queda de ese depósito. */
const disponibleVoucher1 = (a: Estado) => a.compartido ? quedanDe(a.compartido) : (monto(a.importeVoucher) ?? 0)
/** Total de los depósitos del registro (saldo a favor + voucher 1 + extras): el importe cobrado no puede ser mayor. */
const totalDepositos = (a: Estado) => totalSaldoFavor(a) + disponibleVoucher1(a) + a.extras.reduce((s, x) => s + (monto(x.importe) ?? 0), 0)
/** Solo saldo a favor: sin voucher nuevo ni datos bancarios escritos (no se piden banco, fecha ni operación). */
const soloSaldoFavor = (a: Estado) =>
    a.saldosFavor.length > 0 && a.vouchers.length === 0 && a.extras.length === 0 && !a.compartido && !a.banco && !a.operacion.trim()
/** Operaciones de los depósitos que el registro ya usa: ese dinero no se ofrece además como saldo a favor. */
const operacionesEnUso = (a: Estado) =>
    new Set([a.operacion, ...a.extras.map(x => x.operacion), a.compartido?.numero_operacion ?? ''].map(claveOp).filter(Boolean))
const excedenteDe = (a: Estado) => excedenteVouchers({
    efectivo: a.efectivo, hayVoucher1: a.vouchers.length > 0, cobrado: monto(a.cobrado),
    totalDepositos: totalDepositos(a), totalSaldoFavor: totalSaldoFavor(a),
})
const fecha1De = (a: Estado) => fechaUsable(a.fecha, a.bloqueados.includes('fecha'))
const faltanVoucher1 = (a: Estado) => faltanDeVoucher({ banco: a.banco, fecha: fecha1De(a), operacion: a.operacion, importe: a.importeVoucher })
const topeKardex = (a: Estado) => a.docKardex && a.docElegido ? a.docKardex.porCobrar : Infinity

/** Quita lo que se había leído del voucher anterior (y suelta el depósito compartido). */
function soltarLectura(a: Estado): Partial<Estado> {
    return {
        datosLeidos:    null,
        banco:          a.bloqueados.includes('banco') ? null : a.banco,
        fecha:          a.bloqueados.includes('fecha') ? null : a.fecha,
        operacion:      a.bloqueados.includes('operacion') ? '' : a.operacion,
        importeVoucher: '',
        bloqueados:     [],
        compartido:     null,
    }
}

// --- Piezas ------------------------------------------------------------------------------------------------

const ETIQUETA = 'flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground'
const CLASE_BLOQUEADO = 'bg-muted/60 font-medium read-only:cursor-not-allowed disabled:opacity-100 disabled:cursor-not-allowed'
const CLASE_ERROR = 'border-red-500 focus-visible:ring-red-300'

function ErrorCampo({ msg, guia }: { msg?: string; guia?: string }) {
    if (!msg) return null
    return <p data-guia={guia} className="text-[11px] leading-snug text-red-600 dark:text-red-400">{msg}</p>
}

/** Pregunta del formulario con un (i) a la derecha: la explicación sale en un diálogo, no ocupa el formulario. */
export function PreguntaConAyuda({ texto, clave, ayuda }: { texto: string; clave: string; ayuda: string[] }) {
    const [abierto, setAbierto] = useState(false)
    return (
        <div className="flex items-center gap-1">
            <p className="flex-1 text-sm font-bold leading-tight text-foreground">{texto}</p>
            <button type="button" data-guia={clave} title="¿Qué es esto?" onClick={() => setAbierto(true)}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sky-600 hover:bg-sky-50 dark:hover:bg-sky-950/40">
                <Info className="h-5 w-5" />
            </button>
            <Dialog open={abierto} onOpenChange={setAbierto}>
                <DialogContent className="max-w-md" data-guia={`${clave}-dialogo`}>
                    <DialogHeader className="items-center text-center">
                        <Info className="mx-auto h-7 w-7 text-sky-600" />
                        <DialogTitle className="text-center">{texto.replace(' *', '')}</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-2 text-sm">{ayuda.map(t => <p key={t}>{t}</p>)}</div>
                    <DialogFooter><Button className="bg-sky-600 text-white hover:bg-sky-700" onClick={() => setAbierto(false)}>Entendido</Button></DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    )
}

/** Cómo va la lectura del voucher: leyendo con IA, leído o por completar a mano. */
function EstadoLecturaVoucher({ estado }: { estado: EstadoLectura }) {
    const [texto, clase] = estado === 'leyendo' ? ['Leyendo con IA…', 'text-violet-700 dark:text-violet-300']
        : estado === 'leido' ? ['Leído del voucher', 'text-violet-700 dark:text-violet-300']
        : ['Completa a mano lo que falta', 'text-amber-700 dark:text-amber-400']
    return (
        <p data-guia={`lectura-${estado}`} className={`mt-2 flex items-center gap-1.5 text-xs font-semibold ${clase}`}>
            {estado === 'leyendo' ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                : estado === 'leido' ? <Sparkles className="h-4 w-4" /> : <PencilLine className="h-4 w-4" />}
            {texto}
        </p>
    )
}

/** Título de cada voucher: su foto (para verla en grande), su número, su estado y quitarlo. */
function CabeceraComprobante({ numero, archivo, estado, onQuitar, onVer }: {
    numero: number; archivo: Archivo; estado?: React.ReactNode; onQuitar?: () => void; onVer: () => void
}) {
    return (
        <div data-guia={`comprobante-${numero}-cabecera`} className="flex items-start gap-3 pb-3 pt-1">
            <button type="button" data-guia={`comprobante-${numero}-foto`} onClick={onVer}
                    className="relative flex h-[120px] w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-muted">
                {archivo.preview
                    ? <>
                        <img src={archivo.preview} alt={archivo.file.name} className="h-full w-full object-cover" />
                        <ZoomIn className="absolute bottom-1 right-1 h-4 w-4 text-white drop-shadow" />
                    </>
                    : <FileText className="h-7 w-7 text-red-600" />}
            </button>
            <div className="min-w-0 flex-1">
                <p className="text-sm font-extrabold">Voucher {numero}</p>
                <p className="text-xs text-muted-foreground">Toca la foto para verla en grande.</p>
                {estado}
            </div>
            {onQuitar && (
                <button type="button" title="Quitar este voucher" onClick={onQuitar}
                        data-guia={numero === 1 ? 'quitar-voucher-1' : `quitar-deposito-extra-${numero - 2}`}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30">
                    <X className="h-5 w-5" />
                </button>
            )}
        </div>
    )
}

/** Campos del depósito (banco, fecha, operación e importe del voucher): los del voucher 1 y los de cada voucher extra. */
function CamposDeposito({
    guia, bancos, descBancoExtra, banco, fecha, operacion, importe, conImporte, fijo, leyendo = false, errores = {}, onBanco, onFecha, onOperacion, onImporte,
}: {
    guia: string
    bancos: CatalogosBanco[]
    descBancoExtra?: string
    banco: string | null; fecha: string | null; operacion: string; importe: string
    conImporte: boolean
    fijo: (c: CampoVoucher) => boolean
    leyendo?: boolean
    errores?: Errores
    onBanco: (v: string) => void; onFecha: (v: string | null) => void; onOperacion: (v: string) => void; onImporte: (v: string) => void
}) {
    const rango = rangoFechaDeposito()
    const candado = (c: CampoVoucher) => fijo(c) ? <Lock className="h-2.5 w-2.5" /> : null
    const bloq = (c: CampoVoucher) => fijo(c) || leyendo
    return (
        <div className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${conImporte ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
            <div className="flex flex-col gap-1.5">
                <label className={ETIQUETA}>{candado('banco')}Banco (C/B) <span className="text-red-500">*</span></label>
                <Select value={banco ?? ''} onValueChange={onBanco} disabled={bloq('banco')}>
                    <SelectTrigger data-guia={`${guia}-banco`} className={`h-10 ${bloq('banco') ? CLASE_BLOQUEADO : 'bg-background'} ${errores.banco ? CLASE_ERROR : ''}`}>
                        <SelectValue placeholder="Elige el banco" />
                    </SelectTrigger>
                    <SelectContent>
                        {bancos.map(b => <SelectItem key={b.CodigoEntidadFinanciera} value={b.CodigoEntidadFinanciera}>{b.DescripcionEntidadFinanciera}</SelectItem>)}
                        {/* Si el banco no está en el catálogo, igual se muestra. */}
                        {banco && !bancos.some(b => b.CodigoEntidadFinanciera === banco) && <SelectItem value={banco}>{descBancoExtra || banco}</SelectItem>}
                    </SelectContent>
                </Select>
                <ErrorCampo msg={errores.banco} />
            </div>
            <div className="flex flex-col gap-1.5">
                <label className={ETIQUETA}>{fijo('fecha') && fecha ? <Lock className="h-2.5 w-2.5" /> : null}Fecha depósito <span className="text-red-500">*</span></label>
                <CampoFecha guia={`${guia}-fecha`} valor={fecha} min={rango.min} max={rango.max} bloqueado={bloq('fecha')}
                            error={!!errores.fecha} onCambio={onFecha} />
                <ErrorCampo msg={errores.fecha} />
            </div>
            <div className="flex flex-col gap-1.5">
                <label className={ETIQUETA}>{candado('operacion')}N° operación <span className="text-red-500">*</span></label>
                <Input data-guia={`${guia}-operacion`} placeholder="14009921" value={operacion} onChange={e => onOperacion(e.target.value)}
                       readOnly={bloq('operacion')}
                       className={`h-10 font-mono placeholder:text-muted-foreground/50 ${bloq('operacion') ? CLASE_BLOQUEADO : 'bg-background'} ${errores.operacion ? CLASE_ERROR : ''}`} />
                <ErrorCampo msg={errores.operacion} />
            </div>
            {conImporte && (
                <div className="flex flex-col gap-1.5">
                    <label className={ETIQUETA}>{candado('importe')}Importe del voucher S/ <span className="text-red-500">*</span></label>
                    <Input data-guia={`${guia}-importe-voucher`} inputMode="decimal" placeholder="0.00" value={importe} onChange={e => onImporte(e.target.value)}
                           readOnly={bloq('importe')}
                           className={`h-10 font-mono placeholder:text-muted-foreground/50 ${bloq('importe') ? CLASE_BLOQUEADO : 'bg-background'}`} />
                </div>
            )}
        </div>
    )
}

/** Cuadro de los depósitos cargados: cada voucher con su importe, el total, el importe cobrado y lo que sobra o falta. */
function TotalComprobantes({ importes, cobrado }: { importes: number[]; cobrado: number }) {
    const total = importes.reduce((s, x) => s + x, 0)
    const diferencia = (centimos(total) - centimos(cobrado)) / 100
    const fila = (k: string, v: string, o: { guia?: string; fuerte?: boolean; clase?: string } = {}) => (
        <div key={k} className={`flex justify-between gap-3 py-0.5 text-sm ${o.fuerte ? 'font-extrabold' : 'font-medium'} ${o.clase ?? ''}`}>
            <span>{k}</span><span data-guia={o.guia} className={o.fuerte ? '' : 'font-semibold'}>{v}</span>
        </div>
    )
    return (
        <div data-guia="total-comprobantes" className="mt-3 rounded-xl bg-sky-100/70 px-3.5 py-3 dark:bg-sky-950/40">
            {importes.map((x, i) => fila(`Voucher ${i + 1}`, fmtMoney(x), { guia: `importe-voucher-${i + 1}` }))}
            <div className="my-1.5 border-t border-sky-200 dark:border-sky-900" />
            {fila('Total de depósitos', fmtMoney(total), { guia: 'total-comprobantes-monto', fuerte: true })}
            {cobrado > 0 && <>
                {fila('Importe cobrado', fmtMoney(cobrado))}
                {diferencia > 0
                    ? fila(esExcedenteMinimo(diferencia) ? 'Excedente (otra factura, saldo o no aplicable)' : 'Excedente (para otra factura)', fmtMoney(diferencia), { guia: 'excedente-monto', clase: 'text-amber-700 dark:text-amber-400' })
                    : diferencia < 0 ? fila('Falta cubrir', fmtMoney(-diferencia), { guia: 'falta-monto', clase: 'text-red-600 dark:text-red-400' }) : null}
            </>}
        </div>
    )
}

/**
 * Saldo a favor del cliente elegido (depósitos suyos con importe sin aplicar, de cualquier vendedor): "Usar" lo aplica
 * a esta factura sin subir el voucher de nuevo.
 */
function SaldoFavorCliente({ cliente, recargar, bancos, enUso, aplicados, onUsar, onQuitar }: {
    cliente: string; recargar: unknown; bancos: CatalogosBanco[]; enUso: Set<string>; aplicados: Set<number>
    onUsar: (d: DepositoServidor) => void; onQuitar: (d: DepositoServidor) => void
}) {
    const [lista, setLista] = useState<DepositoServidor[]>([])
    useEffect(() => {
        let vivo = true
        apiClient.get('/planilla-cobranza/saldo-favor', { params: { cliente } })
            .then(res => { const l = res.data?.data?.saldos; if (vivo) setLista(Array.isArray(l) ? l : []) })
            // Servidor anterior (sin la ruta) o sin conexión: sin saldo a favor que mostrar.
            .catch(() => { if (vivo) setLista([]) })
        return () => { vivo = false }
    }, [cliente, recargar])
    // Solo los que se pueden aplicar: con importe, banco y fecha del depósito.
    const saldos = lista.filter(d => d.importe != null && !!d.cod_banco && !isNaN(Date.parse(String(d.fecha_deposito ?? '')))
        && !enUso.has(claveOp(d.numero_operacion)))
    if (saldos.length === 0) return null
    const desc = (cod?: string | null) => bancos.find(b => b.CodigoEntidadFinanciera === cod)?.DescripcionEntidadFinanciera
    return (
        <div data-guia="saldo-favor-cliente" className="space-y-2.5">
            {saldos.map(d => (
                <div key={d.id_deposito} data-guia={`saldo-favor-${d.numero_operacion}`}
                     className="rounded-xl border border-emerald-600/45 bg-emerald-600/[0.08] px-3 pb-1.5 pt-2.5">
                    <p className="flex items-center gap-2 text-sm font-extrabold">
                        <PiggyBank className="h-5 w-5 shrink-0 text-emerald-700" />
                        Saldo a favor del cliente: {fmtMoney(d.por_distribuir ?? 0)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                        {[desc(d.cod_banco) ?? d.cod_banco ?? '', `Op. ${d.numero_operacion}`,
                          ...(d.fecha_deposito ? [fmtFecha(d.fecha_deposito)] : []),
                          ...(d.importe != null ? [`depósito ${fmtMoney(d.importe)}`] : []),
                          ...(d.numero_planilla ? [`planilla ${d.numero_planilla}`] : [])].filter(Boolean).join(' · ')}
                    </p>
                    <div className="flex items-center justify-end gap-1">
                        {aplicados.has(d.id_deposito) ? (
                            <>
                                <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                                <span data-guia={`saldo-favor-aplicado-${d.numero_operacion}`} className="text-xs font-bold text-emerald-700">Aplicado a esta factura</span>
                                <Button type="button" variant="ghost" size="sm" className="h-8 px-2 text-sky-700" data-guia={`quitar-saldo-favor-${d.numero_operacion}`} onClick={() => onQuitar(d)}>Quitar</Button>
                            </>
                        ) : (
                            <Button type="button" variant="ghost" size="sm" className="h-8 gap-1 px-2 text-sky-700" data-guia={`usar-saldo-favor-${d.numero_operacion}`} onClick={() => onUsar(d)}>
                                <CheckCircle2 className="h-4 w-4" /> Usar en esta factura
                            </Button>
                        )}
                    </div>
                </div>
            ))}
        </div>
    )
}

// --- Formulario --------------------------------------------------------------------------------------------

interface Props {
    tiposComprobante:  TipoComprobante[]
    bancos:            CatalogosBanco[]
    /** Administración crea la planilla a nombre de un vendedor: clientes y recibos son los de ese vendedor. */
    modoAdmin:         boolean
    codigoVendedor:    string
    clientesVendedor?: ClienteBusqueda[]
    idUsuarioWeb?:     number | null
    planilla:          PlanillaCabecera
    /** Registros ya agregados a la planilla. */
    registros:         PlanillaDetalle[]
    /** Depósitos de la planilla según el servidor (con lo aplicado y lo que queda). */
    depositosServidor: DepositoServidor[]
    /** Arranca con el voucher de un depósito que ya se usó en otro registro. */
    compartido?:       VoucherCompartido<File> | null
    /** Otra factura del mismo cliente pagada con un recibo en efectivo ya registrado. */
    reciboEfectivo?:   ReciboEfectivo<File> | null
    /** Guarda el registro: devuelve el motivo si el servidor lo rechaza (se muestra aquí y no se pierde lo escrito) o null. */
    alGuardar:         (r: RegistroConVouchers) => Promise<string | null>
    /** El registro ya se guardó. */
    alListo:           (r: RegistroConVouchers) => void
    /** Cierra el formulario del voucher compartido o del recibo en efectivo sin agregar otra factura. */
    alCerrar?:         () => void
    /** La planilla se está enviando. */
    ocupado?:          boolean
    /** Avisa si el registro tiene algo escrito (en la app el formulario abierto tapa la planilla). */
    alHayDatos?:       (hay: boolean) => void
}

export default function FormularioRegistro({
    tiposComprobante, bancos, modoAdmin, codigoVendedor, clientesVendedor, idUsuarioWeb, planilla, registros, depositosServidor,
    compartido = null, reciboEfectivo = null, alGuardar, alListo, alCerrar, ocupado = false, alHayDatos,
}: Props) {
    const urls = useRef<string[]>([])
    const vivo = useRef(true)
    useEffect(() => {
        vivo.current = true
        return () => { vivo.current = false; urls.current.forEach(u => URL.revokeObjectURL(u)); urls.current = [] }
    }, [])
    const archivoDe = (file: File): Archivo => {
        const url = URL.createObjectURL(file)
        urls.current.push(url)
        return { file, url, preview: esPdf(file) ? null : url }
    }
    const descBanco = (cod?: string | null) => bancos.find(b => b.CodigoEntidadFinanciera === cod)?.DescripcionEntidadFinanciera

    /** Usa un depósito ya registrado (sus datos quedan bloqueados) y propone lo que queda de él. */
    const tomarCompartido = (a: Estado, c: VoucherCompartido<File>, vouchers: Archivo[]): Partial<Estado> => {
        const tope = Math.min(quedanDe(c), topeKardex(a))
        return {
            compartido: c, vouchers,
            banco: c.cod_banco, fecha: c.fecha_deposito, operacion: c.numero_operacion, importeVoucher: c.importe.toFixed(2),
            bloqueados: [...CAMPOS_VOUCHER], lectura: 'leido',
            ...(c.titular ? { titular: c.titular } : {}),
            // Si es del cliente, el cliente queda fijo: ese depósito solo paga sus facturas.
            ...(delCliente(c) && c.codigo_cliente ? { codigoCliente: c.codigo_cliente, nombreCliente: c.nombre_cliente ?? a.nombreCliente, clienteSel: null } : {}),
            ...(tope > 0.009 ? { cobrado: tope.toFixed(2) } : {}),
        }
    }

    const sRef = useRef<Estado>(null as unknown as Estado)
    const [s, setS] = useState<Estado>(() => {
        let a: Estado = {
            codigoCliente: reciboEfectivo?.codigo_cliente ?? null, nombreCliente: reciboEfectivo?.nombre_cliente ?? '', clienteSel: null,
            tipo: null, serie: '', numero: '', importe: '', numRecibo: reciboEfectivo?.numero ?? '', cobrado: '',
            banco: null, fecha: null, operacion: '', vouchers: [],
            // Efectivo: el vendedor entrega el dinero en la empresa y sustenta con la foto del recibo de cobranza.
            efectivo: !!reciboEfectivo, fotosRecibo: (reciboEfectivo?.fotos ?? []).map(archivoDe),
            compartido: null, titular: compartido?.titular ?? null, saldosFavor: [], docElegido: false, docKardex: null,
            guardando: false, errorServidor: null, recibo: null, lectura: null, bloqueados: [], importeVoucher: '',
            datosLeidos: null, extras: [], leyendoExtras: 0, errores: {},
        }
        if (compartido) a = { ...a, ...tomarCompartido(a, compartido, compartido.files.map(archivoDe)) }
        sRef.current = a
        return a
    })
    /** Como `setState` de la app: el cambio queda aplicado al instante (lo leen las lecturas que terminan después). */
    const pon = (p: Partial<Estado> | ((a: Estado) => Partial<Estado>)) => {
        const a = sRef.current
        const n = { ...a, ...(typeof p === 'function' ? p(a) : p) }
        sRef.current = n
        setS(n)
    }
    /** Cada lectura lleva un número: si el voucher cambió mientras se leía, la respuesta vieja se descarta. */
    const lecturaN = useRef(0)
    const registrosRef = useRef(registros); registrosRef.current = registros
    const depositosRef = useRef(depositosServidor); depositosRef.current = depositosServidor

    const aviso = (texto: string) => { if (texto) toast({ description: texto }) }
    const bloqueado = (c: CampoVoucher) => s.bloqueados.includes(c)

    /** El cliente no se cambia: viene de un recibo importado, del recibo en efectivo que cubre otra factura o de un depósito del cliente. */
    const clienteFijo = !!s.recibo || !!reciboEfectivo || delCliente(s.compartido)

    // --- Saldo a favor del cliente -----------------------------------------------------------------------------
    const usarSaldoFavor = (d: DepositoServidor) => pon(a => {
        if (a.saldosFavor.some(x => x.id_deposito === d.id_deposito)) return {}
        if (operacionesEnUso(a).has(claveOp(d.numero_operacion))) return {}
        const saldosFavor = [...a.saldosFavor, d]
        const n: Partial<Estado> = { saldosFavor, errores: sinErrores(a.errores, 'banco', 'fecha', 'operacion', 'titular', 'cobrado') }
        // Sin vouchers cargados aún: se propone lo que cubre el saldo (sin pasar lo que falta cobrar del documento).
        if (a.vouchers.length === 0 && a.extras.length === 0) {
            const tope = Math.min(totalSaldoFavor({ ...a, saldosFavor }), topeKardex(a))
            if (tope > 0.009) n.cobrado = tope.toFixed(2)
        }
        return n
    })
    const quitarSaldoFavor = (d: DepositoServidor) => pon(a => ({ saldosFavor: a.saldosFavor.filter(x => x.id_deposito !== d.id_deposito) }))

    // --- Recibo de cuenta (opcional, solo en efectivo) ----------------------------------------------------------
    const [reciboModal, setReciboModal] = useState(false)
    const importarRecibo = (cab: ReciboCabecera, doc: ReciboDocumento) => {
        const numero = cab.prefijo ? `${cab.prefijo}-${cab.numero_recibo}` : String(cab.numero_recibo)
        pon(a => ({
            recibo: { cab, doc },
            errores: sinErrores(a.errores, 'recibo', 'cliente', 'tipo', 'importe', 'cobrado'),
            codigoCliente: cab.ruc_cliente || cab.cod_cliente, nombreCliente: cab.nombre_cliente, clienteSel: null,
            docElegido: true,
            tipo: doc.tipo_documento || a.tipo, serie: doc.serie, numero: doc.numero_doc,
            importe: Number(doc.saldo_documento ?? doc.importe).toFixed(2),
            numRecibo: numero, cobrado: Number(doc.importe).toFixed(2),
        }))
        aviso(`Recibo importado: ${numero} · ${documentoRecibo(doc)}`)
    }
    const quitarRecibo = (a: Estado): Partial<Estado> => ({
        recibo: null, codigoCliente: null, nombreCliente: '', clienteSel: null, docElegido: false, tipo: null,
        serie: '', numero: '', importe: '', numRecibo: '',
        cobrado: a.compartido && quedanDe(a.compartido) > 0.009 ? quedanDe(a.compartido).toFixed(2) : '',
    })

    /**
     * Cambia cómo pagó el cliente. Lo del otro medio se descarta: en efectivo no hay vouchers ni datos bancarios; en
     * depósito no hay recibo de cobranza (ni su foto).
     */
    const cambiarMedio = (efectivo: boolean) => {
        if (efectivo === sRef.current.efectivo) return
        lecturaN.current++
        pon(a => ({
            efectivo,
            ...(efectivo
                ? { ...soltarLectura(a), lectura: null, vouchers: [], extras: [], banco: null, fecha: null, operacion: '' }
                : { fotosRecibo: [], recibo: null, numRecibo: '' }),
            errores: sinErrores(a.errores, 'banco', 'fecha', 'operacion', 'recibo', 'fotoRecibo'),
        }))
    }

    // --- Vouchers ----------------------------------------------------------------------------------------------
    const [incompleto, setIncompleto] = useState(false)

    /**
     * El voucher leído es un depósito que ya respalda registros de la planilla (mismo banco y N° de operación): no es
     * un depósito nuevo, se usa lo que queda de él. Lo usado sale del servidor (incluye otras planillas) o, si aún no
     * responde, de los registros de la planilla. null si no se usó.
     */
    const yaUsadoEnPlanilla = (a: Estado, d: DatosVoucher): VoucherCompartido<File> | null => {
        const op = (d.numero_operacion ?? '').trim()
        if (!op || a.compartido) return null
        const mismoBanco = (b?: string | null) => !d.cod_banco || !b || b === d.cod_banco
        const srv = depositosRef.current.find(x => mismaOperacion(x.numero_operacion, op) && mismoBanco(x.cod_banco))
        const local = registrosRef.current
            .filter(r => mismaOperacion(r.numero_operacion, op) && mismoBanco(r.cod_banco))
            .reduce((t, r) => t + (Number(r.importe_cobrado) || 0), 0)
        const files = a.vouchers.map(v => v.file)
        if (srv && (Number(srv.aplicado) || 0) >= local) {
            const c = compartidoDelServidor(srv, descBanco, files)
            if (c) return c
        }
        const importe = srv?.importe ?? d.importe
        if (local <= 0.009 || importe == null || !d.fecha || !d.cod_banco) return null
        return {
            files, cod_banco: d.cod_banco, desc_banco: descBanco(d.cod_banco), fecha_deposito: d.fecha, numero_operacion: op,
            importe: Number(importe), asignado: local, titular: srv?.titular ?? null, codigo_cliente: srv?.codigo_cliente,
            nombre_cliente: srv?.nombre_cliente, medio: medioBilletera(srv?.medio_pago) ?? d.medio_pago ?? null,
        }
    }

    /** Lo leído del voucher 1 queda bloqueado; lo que falta se completa a mano. */
    const aplicarLectura = (d: DatosVoucher) => {
        pon(a => {
            const bloqueados: CampoVoucher[] = [
                ...(d.cod_banco ? ['banco' as const] : []), ...(d.fecha ? ['fecha' as const] : []),
                ...(d.numero_operacion ? ['operacion' as const] : []), ...(d.importe != null ? ['importe' as const] : []),
            ]
            return {
                bloqueados, datosLeidos: d,
                ...(d.cod_banco ? { banco: d.cod_banco } : {}),
                ...(d.fecha ? { fecha: d.fecha } : {}),
                ...(d.numero_operacion ? { operacion: d.numero_operacion } : {}),
                ...(d.importe != null ? { importeVoucher: d.importe.toFixed(2) } : {}),
                errores: sinErrores(a.errores, ...(bloqueados as CampoError[])),
                lectura: bloqueados.length === 4 ? 'leido' : 'manual',
            }
        })
        const c = yaUsadoEnPlanilla(sRef.current, d)
        if (c) {
            pon(a => tomarCompartido(a, c, a.vouchers))
            aviso(quedanDe(c) > 0.009
                ? `Este voucher ya se usó en la planilla (${fmtMoney(c.asignado)}): solo quedan ${fmtMoney(quedanDe(c))} de él.`
                : `Este voucher ya se usó completo en la planilla (${fmtMoney(c.asignado)}): no le queda saldo.`)
            return
        }
        // "No pudimos leer todo el voucher": completar a mano o subir otra foto.
        if (sRef.current.lectura === 'manual') setIncompleto(true)
    }

    const leerVoucher = (v: Archivo, preparada?: DatosVoucher) => {
        const n = ++lecturaN.current
        pon(a => ({ ...soltarLectura(a), lectura: 'leyendo' }))
        if (preparada) return aplicarLectura(preparada)
        leerVoucherApi(v.file).then(d => { if (vivo.current && n === lecturaN.current) aplicarLectura(d) })
    }

    /** El primer voucher extra pasa a ser el voucher 1 con lo que ya tenía (leído o escrito a mano). */
    const promoverExtra = () => {
        lecturaN.current++
        pon(a => {
            const x = a.extras[0]
            return {
                ...soltarLectura(a),
                extras: a.extras.slice(1), vouchers: [x.archivo], datosLeidos: x.lectura,
                banco: x.banco, fecha: x.fecha, operacion: x.operacion, importeVoucher: x.importe, bloqueados: [...x.bloqueados],
                lectura: faltanExtra(x).length === 0 ? 'leido' : 'manual',
            }
        })
    }

    const cambioVouchers = (lista: Archivo[], preparada?: DatosVoucher) => {
        const a = sRef.current
        const antes = a.vouchers[0]
        const v = lista[0]
        // Se quitó el voucher 1 y hay otros: el siguiente pasa a ser el voucher 1 (no se pierde lo cargado).
        if (!v && a.extras.length > 0) return promoverExtra()
        pon({ vouchers: lista })
        if (v === antes) return
        if (!v) {
            lecturaN.current++
            pon(x => ({ ...soltarLectura(x), lectura: null }))
            return
        }
        leerVoucher(v, preparada)
    }

    /**
     * Vouchers elegidos (una o varias fotos o PDF): la IA lee cada uno por separado. Sin voucher todavía, el primero
     * queda como voucher 1; todos los demás se SUMAN como vouchers aparte (no reemplazan al anterior). El mismo voucher
     * cargado dos veces cuenta una sola vez.
     */
    const alElegirVarias = async (hojas: Archivo[]) => {
        const sinVoucher = sRef.current.vouchers.length === 0
        const n = sinVoucher ? ++lecturaN.current : lecturaN.current
        pon(a => sinVoucher ? { lectura: 'leyendo' } : { leyendoExtras: a.leyendoExtras + 1 })
        let lecturas: DatosVoucher[]
        try {
            lecturas = await Promise.all(hojas.map(h => leerVoucherApi(h.file)))
        } finally {
            if (vivo.current && !sinVoucher) pon(a => ({ leyendoExtras: a.leyendoExtras - 1 }))
        }
        if (!vivo.current || (sinVoucher && n !== lecturaN.current)) return
        // Distintos entre sí y distintos de los ya cargados.
        const a = sRef.current
        const previos = sinVoucher ? [] : [
            ...(a.vouchers.length > 0 ? [{ numero_operacion: a.operacion.trim(), importe: monto(a.importeVoucher) }] : []),
            ...a.extras.map(x => ({ numero_operacion: x.operacion.trim(), importe: monto(x.importe) })),
        ]
        const d = depositosDistintos([...previos, ...lecturas])
        const nuevos = d.unicos.filter(i => i >= previos.length).map(i => i - previos.length)
        let agregados = 0
        if (nuevos.length > 0) {
            let resto = nuevos
            if (sinVoucher) {
                cambioVouchers([hojas[nuevos[0]]], lecturas[nuevos[0]])
                resto = nuevos.slice(1)
            }
            agregados = nuevos.length
            pon(x => ({
                extras: [...x.extras, ...resto.map((i): Extra => {
                    const l = lecturas[i]
                    return {
                        id: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`, archivo: hojas[i], lectura: l,
                        banco: l.cod_banco ?? null, fecha: l.fecha ?? null, operacion: l.numero_operacion ?? '',
                        importe: l.importe != null ? l.importe.toFixed(2) : '',
                        bloqueados: [
                            ...(l.cod_banco ? ['banco' as const] : []), ...(l.fecha ? ['fecha' as const] : []),
                            ...(l.numero_operacion ? ['operacion' as const] : []), ...(l.importe != null ? ['importe' as const] : []),
                        ],
                    }
                })],
            }))
        } else if (sinVoucher) {
            pon({ lectura: null })
        }
        const repetidos = hojas.length - nuevos.length
        const f = sRef.current
        const total = f.extras.length + (f.vouchers.length === 0 ? 0 : 1)
        aviso([
            ...(agregados > 0 && total > 1 ? [`${total} vouchers: revisa los datos de cada uno. Total de depósitos: ${fmtMoney(totalDepositos(f))}.`] : []),
            ...(repetidos > 0 ? [`${repetidos} hoja${repetidos === 1 ? '' : 's'} repetida${repetidos === 1 ? '' : 's'} (mismo voucher): no se ${repetidos === 1 ? 'agregó' : 'agregaron'}.`] : []),
        ].join(' '))
    }

    const inputVoucher = useRef<HTMLInputElement>(null)
    const inputRecibo = useRef<HTMLInputElement>(null)
    const inputUnir = useRef<HTMLInputElement>(null)
    const puedeSumar = s.vouchers.length + s.extras.length < MAX_VOUCHERS_POR_COBRO
    const [leyendoVarias, setLeyendoVarias] = useState(false)

    /** Archivos elegidos para "Comprobantes de pago": cada uno se suma como otro voucher; no reemplaza al anterior. */
    const alElegirVouchers = async (originales: File[]) => {
        const validos = await filtrarArchivos(originales)
        if (validos.length === 0 || !vivo.current) return
        const a = sRef.current
        const hojas = validos.map(archivoDe)
        if (hojas.length === 1 && a.vouchers.length === 0) return cambioVouchers(hojas)
        // Mientras se leen, no se puede subir otro (como la app).
        setLeyendoVarias(true)
        try { await alElegirVarias(hojas) } finally { if (vivo.current) setLeyendoVarias(false) }
    }

    /** Suma fotos al recibo validando la cantidad (como `_sumar` de la app). */
    const sumarFotosRecibo = (nuevas: File[]) => pon(a => {
        const lista = [...a.fotosRecibo]
        for (const f of nuevas) {
            if (lista.length >= MAX_FOTOS_RECIBO) { aviso(`Máximo ${MAX_FOTOS_RECIBO} vouchers por registro.`); break }
            lista.push(archivoDe(f))
        }
        return { fotosRecibo: lista, errores: sinErrores(a.errores, 'fotoRecibo') }
    })
    const [uniendoFotos, setUniendoFotos] = useState(false)
    const [preguntaUnir, setPreguntaUnir] = useState<{ n: number; responder: (unir: boolean | null) => void } | null>(null)
    const unirFotos = async (fotos: File[]) => {
        setUniendoFotos(true)
        const temporales = fotos.map(f => URL.createObjectURL(f))
        try {
            const r = await unirImagenes(temporales, 'vertical')
            if (vivo.current) sumarFotosRecibo([new File([r.archivo], 'comprobante_unido.jpg', { type: 'image/jpeg' })])
        } catch {
            aviso('No se pudieron unir las imágenes.')
        } finally {
            temporales.forEach(u => URL.revokeObjectURL(u))
            if (vivo.current) setUniendoFotos(false)
        }
    }
    /** Varias fotos a la vez: se pregunta si van en una sola imagen o por separado; "Unir varias fotos" siempre une. */
    const alElegirFotosRecibo = async (originales: File[], preguntar = true) => {
        if (uniendoFotos) return
        const validos = await filtrarArchivos(originales)
        if (validos.length === 0 || !vivo.current) return
        if (validos.length === 1 || validos.some(esPdf)) return sumarFotosRecibo(validos)
        const libres = MAX_FOTOS_RECIBO - sRef.current.fotosRecibo.length
        let unir = true
        if (preguntar && libres >= validos.length) {
            const r = await new Promise<boolean | null>(responder => setPreguntaUnir({ n: validos.length, responder }))
            if (r == null || !vivo.current) return
            unir = r
        }
        if (!unir) return sumarFotosRecibo(validos)
        await unirFotos(validos)
    }
    /** Foto del recibo abierta en grande: se puede escribir o resaltar sobre ella, o quitarla. */
    const [fotoAbierta, setFotoAbierta] = useState<number | null>(null)
    const cerrarFoto = (editado: File | null) => {
        const i = fotoAbierta
        setFotoAbierta(null)
        if (i == null || !editado) return
        pon(a => ({ fotosRecibo: a.fotosRecibo.map((f, k) => k === i ? archivoDe(editado) : f) }))
    }
    const quitarFoto = () => {
        const i = fotoAbierta
        setFotoAbierta(null)
        if (i != null) pon(a => ({ fotosRecibo: a.fotosRecibo.filter((_, k) => k !== i) }))
    }

    // --- Limpiar -----------------------------------------------------------------------------------------------
    const hayDatos = !!s.recibo || s.vouchers.length > 0 || s.fotosRecibo.length > 0 || !!s.nombreCliente
        || [s.serie, s.numero, s.importe, s.numRecibo, s.cobrado, s.operacion].some(Boolean) || !!s.banco || !!s.fecha
    const [limpiarOpen, setLimpiarOpen] = useState(false)
    useEffect(() => { alHayDatos?.(hayDatos) }, [hayDatos]) // eslint-disable-line react-hooks/exhaustive-deps
    const limpiar = () => {
        lecturaN.current++
        pon(a => {
            const b = { ...a, ...quitarRecibo(a) }
            return {
                ...quitarRecibo(a), ...soltarLectura(b), lectura: null, vouchers: [], fotosRecibo: [], extras: [],
                banco: null, fecha: null, operacion: '', titular: null, saldosFavor: [], errores: {},
            }
        })
    }

    // --- Cliente y documento -----------------------------------------------------------------------------------
    const elegirCliente = (c: ClienteBusqueda | null) => pon(a => ({
        errores: sinErrores(a.errores, 'cliente'),
        clienteSel: c, codigoCliente: c ? (c.RUC || c.codigo) : null, nombreCliente: c?.Nombre ?? '',
        // El saldo a favor es del cliente anterior. Al cambiar de cliente se limpia el documento.
        saldosFavor: [], docElegido: false, docKardex: null, errorServidor: null, tipo: null, serie: '', numero: '', importe: '',
    }))

    // "Cambiar" abre el buscador; el cliente actual se mantiene hasta elegir otro (como la app).
    const [cambiandoCliente, setCambiandoCliente] = useState(false)

    const [docModal, setDocModal] = useState(false)
    const verDocumentos = () => {
        if (!sRef.current.codigoCliente) return aviso('Primero elige el cliente para poder buscar sus documentos.')
        setDocModal(true)
    }
    const alElegirDocumento = (doc: DocumentoCliente) => {
        const kardex: DocKardex = {
            porCobrar: porCobrarDoc(doc), yaCobrado: yaCobradoDoc(doc),
            reservas: (doc.reservas ?? []).map(r => ({ id_planilla: r.id_planilla, numero_planilla: String(r.numero_planilla ?? ''), estado: String(r.estado ?? ''), importe: Number(r.importe) || 0 })),
        }
        pon(a => {
            // Se propone lo que falta cobrar del documento (sin pasar de lo que queda del voucher compartido).
            const tope = Math.min(kardex.porCobrar, a.compartido ? quedanDe(a.compartido) : Infinity)
            return {
                docElegido: true, docKardex: kardex, errorServidor: null,
                errores: sinErrores(a.errores, 'tipo', 'importe', 'cobrado'),
                tipo: doc.Tipo_Doc, serie: doc.SerieDoc, numero: doc.NumeroDoc, importe: Number(doc.saldo_pendiente).toFixed(2),
                ...(tope > 0.009 && (a.compartido || !a.cobrado.trim()) ? { cobrado: tope.toFixed(2) } : {}),
            }
        })
        aviso(`Documento cargado: ${doc.Abre_Doc || doc.Tipo_Doc} ${doc.SerieDoc}-${doc.NumeroDoc}`)
    }
    const quitarDocumento = () => pon({ docElegido: false, docKardex: null, tipo: null, serie: '', numero: '', importe: '' })

    // --- Agregar -----------------------------------------------------------------------------------------------
    const validar = (a: Estado) => validarRegistro({
        nombreCliente: a.nombreCliente, tipo: a.tipo, importe: monto(a.importe), cobrado: monto(a.cobrado),
        efectivo: a.efectivo, soloSaldoFavor: soloSaldoFavor(a), banco: a.banco, fecha: fecha1De(a), operacion: a.operacion,
        titular: a.titular, numRecibo: a.numRecibo, hayRecibo: !!a.recibo, fotosRecibo: a.fotosRecibo.length,
        docKardex: a.docElegido ? a.docKardex : null,
    })

    /** Entrega el registro: lo guarda y solo termina si el servidor lo acepta. */
    const entregar = async (res: RegistroConVouchers) => {
        pon({ guardando: true, errorServidor: null })
        const motivo = await alGuardar(res)
        if (!vivo.current) return
        if (motivo == null) return alListo(res)
        pon({ guardando: false, errorServidor: motivo })
    }

    /** "Se generarán N registros": varios depósitos de una misma factura, uno por registro. */
    const [varios, setVarios] = useState<{ documento: string; cliente: string; registros: NuevoDetalle[]; excedente: number; delCliente: boolean; responder: (si: boolean) => void } | null>(null)
    const confirmarVarios = (d: { documento: string; cliente: string; registros: NuevoDetalle[]; excedente: number; delCliente: boolean }) =>
        new Promise<boolean>(responder => setVarios({ ...d, responder }))

    const t = (v: string | null | undefined) => (v == null || !v.trim()) ? undefined : v.trim()

    /** Cobro en efectivo: sin banco, fecha, operación ni vouchers; el sustento es el recibo de cobranza (número + foto). */
    const listoEfectivo = async () => {
        const a = sRef.current
        const errores = validar(a)
        if (Object.keys(errores).length > 0) {
            pon({ errores })
            return aviso(avisoErrores(errores))
        }
        const fotos = a.fotosRecibo.map(f => f.file)
        const registro: NuevoDetalle = {
            codigo_cliente: t(a.codigoCliente), nombre_cliente: a.nombreCliente.trim(), tipo_documento: a.tipo!,
            serie: t(a.serie), numero_doc: t(a.numero), importe: monto(a.importe)!, numero_recibo: t(a.numRecibo),
            importe_cobrado: monto(a.cobrado)!, medio_cobro: 'EFECTIVO',
        }
        await entregar({
            registro, files: fotos, importeVoucher: null, adicionales: [], depositos: [], asignarExcedente: false, excedenteNoAplicable: false,
            reciboEfectivo: { numero: a.numRecibo.trim(), fotos, codigo_cliente: a.codigoCliente, nombre_cliente: a.nombreCliente },
        })
    }

    const listo = async (o: { asignarExcedente?: boolean; noAplicable?: boolean } = {}) => {
        const a = sRef.current
        if (a.guardando || ocupado) return
        if (a.efectivo) return listoEfectivo()
        if (a.lectura === 'leyendo' || a.leyendoExtras > 0) return aviso('Leyendo el voucher: espera a que termine la lectura.')
        if (a.vouchers.length > 0 && faltanVoucher1(a).length > 0) {
            return aviso(`Voucher${a.extras.length === 0 ? '' : ' 1'} incompleto: completa ${faltanVoucher1(a).join(', ')}.`)
        }
        for (let i = 0; i < a.extras.length; i++) {
            const faltan = faltanExtra(a.extras[i])
            if (faltan.length > 0) return aviso(`Voucher ${i + 2}: completa ${faltan.join(', ')}.`)
        }
        const errores = validar(a)
        if (Object.keys(errores).length > 0) {
            pon({ errores })
            return aviso(avisoErrores(errores))
        }
        const importe = monto(a.importe)!
        const cobrado = monto(a.cobrado)!
        const total = totalDepositos(a)
        // Regla: con vouchers, solo se acepta si los depósitos cubren el importe cobrado (mayor o igual).
        if ((a.vouchers.length > 0 || a.saldosFavor.length > 0) && centimos(total) < centimos(cobrado)) {
            pon({ errores: { ...a.errores, cobrado: 'Los depósitos no cubren el importe cobrado.' } })
            return aviso(avisoNoCubre({ haySaldoFavor: a.saldosFavor.length > 0, hayExtras: a.extras.length > 0, totalDepositos: total, cobrado }))
        }
        // Saldo a favor (depósito ya registrado, sin foto nueva): no se puede usar más de lo que queda de él.
        if (a.compartido && a.vouchers.length === 0 && centimos(cobrado) > centimos(quedanDe(a.compartido))) {
            const q = fmtMoney(quedanDe(a.compartido))
            pon({ errores: { ...a.errores, cobrado: `Del depósito solo quedan ${q}.` } })
            return aviso(`Del depósito Op. ${a.compartido.numero_operacion} solo quedan ${q}: corrige el importe cobrado.`)
        }
        // El cobro se reparte en orden: saldo a favor, voucher 1 y los demás; cada uno aporta hasta su importe y solo los
        // que se usan generan un registro. Lo que sobra NO se aplica a este documento.
        const enUso = operacionesEnUso(a)
        const { deSaldo, aplica1, usados } = repartirCobro({
            cobradoCent: centimos(cobrado),
            saldos: a.saldosFavor.map(d => ({ clave: claveOp(d.numero_operacion), cent: centimos(d.por_distribuir ?? 0) })),
            enUso, soloSaldoFavor: soloSaldoFavor(a), hayVoucher1: a.vouchers.length > 0,
            disponible1Cent: centimos(disponibleVoucher1(a)), extrasCent: a.extras.map(x => centimos(monto(x.importe) ?? 0)),
        })
        const fecha1 = fecha1De(a)
        const titularEnviado = a.titular ?? undefined
        const medio1 = a.compartido ? (a.compartido.medio ?? undefined) : a.datosLeidos?.medio_pago
        const impDeposito1 = a.compartido?.importe ?? monto(a.importeVoucher)
        const base = {
            codigo_cliente: t(a.codigoCliente), nombre_cliente: a.nombreCliente.trim(), tipo_documento: a.tipo!,
            serie: t(a.serie), numero_doc: t(a.numero), importe, numero_recibo: t(a.numRecibo),
        }
        const registro: NuevoDetalle = {
            ...base,
            importe_cobrado:  aplica1 / 100,
            cod_banco:        t(a.banco),
            cod_bco:          a.banco && !a.compartido ? cuentaPara(a.datosLeidos, a.banco) : undefined,
            // Yape / Plin: el registro y su depósito quedan con ese medio (no como depósito bancario).
            medio_cobro:      t(medio1),
            desc_banco:       descBanco(a.banco),
            fecha_deposito:   fecha1 ?? undefined,
            numero_operacion: t(a.operacion),
            // Importe del voucher (o del depósito compartido): el servidor controla su saldo entre registros y planillas.
            importe_deposito: impDeposito1 != null && impDeposito1 > 0 ? impDeposito1 : undefined,
            titular_deposito: titularEnviado,
        }
        const adicionales: RegistroAdicional[] = usados.map(u => {
            const x = a.extras[u.i]
            const imp = monto(x.importe)
            return {
                registro: {
                    ...base,
                    importe_cobrado:  u.cent / 100,
                    cod_banco:        t(x.banco),
                    cod_bco:          x.banco ? cuentaPara(x.lectura, x.banco) : undefined,
                    medio_cobro:      x.lectura.medio_pago,
                    desc_banco:       descBanco(x.banco),
                    fecha_deposito:   fechaExtra(x) ?? undefined,
                    numero_operacion: t(x.operacion),
                    importe_deposito: imp != null && imp > 0 ? imp : undefined,
                    titular_deposito: titularEnviado,
                },
                files: [x.archivo.file],
            }
        })
        // Los depósitos de este registro (usados o no): después de agregar se ofrece asignar lo que sobre de cada uno.
        const depositos: DepositoRegistro<File>[] = [
            ...(a.vouchers.length > 0 && a.banco && fecha1 && a.operacion.trim() ? [{
                files: a.vouchers.map(v => v.file), cod_banco: a.banco, desc_banco: descBanco(a.banco), fecha: fecha1,
                operacion: a.operacion.trim(), importe: a.compartido?.importe ?? monto(a.importeVoucher) ?? 0,
                titular: a.titular, codigo_cliente: a.codigoCliente, nombre_cliente: a.nombreCliente, medio: medio1 ?? null,
            }] : []),
            ...a.extras.map(x => ({
                files: [x.archivo.file], cod_banco: x.banco!, desc_banco: descBanco(x.banco), fecha: fechaExtra(x)!,
                operacion: x.operacion.trim(), importe: monto(x.importe)!, titular: a.titular, codigo_cliente: a.codigoCliente,
                nombre_cliente: a.nombreCliente, medio: x.lectura.medio_pago ?? null,
            })),
        ]
        // Un registro por depósito: saldo a favor (sin foto nueva: el voucher ya está en el servidor), voucher 1 (si se
        // usa) y los vouchers extra.
        const porSaldo: RegistroAdicional[] = deSaldo.map(u => {
            const d = a.saldosFavor[u.i]
            const f = String(d.fecha_deposito ?? '')
            return {
                registro: {
                    ...base,
                    importe_cobrado:  u.cent / 100,
                    cod_banco:        t(d.cod_banco),
                    desc_banco:       descBanco(d.cod_banco),
                    fecha_deposito:   t(f.length >= 10 ? f.slice(0, 10) : f),
                    numero_operacion: t(d.numero_operacion),
                    importe_deposito: d.importe != null && Number(d.importe) > 0 ? Number(d.importe) : undefined,
                    titular_deposito: 'CLIENTE',
                    medio_cobro:      medioBilletera(d.medio_pago) ?? undefined,
                },
                files: [],
            }
        })
        const todos: RegistroAdicional[] = [
            ...porSaldo,
            ...(aplica1 > 0 ? [{ registro, files: a.vouchers.map(v => v.file) }] : []),
            ...adicionales,
        ]
        if (todos.length === 0) return aviso('Ingresa el importe cobrado.')
        const [principal, ...resto] = todos
        const excedente = excedenteDe(a)
        // Varios depósitos: antes de crear, se muestra cómo se reparte el cobro y el excedente que queda sin aplicar.
        if (resto.length > 0) {
            const tipo = tiposComprobante.find(x => x.codigo === registro.tipo_documento)?.descripcion
            const documento = `${(tipo ?? 'documento').toLowerCase()} ${[registro.serie, registro.numero_doc].filter(x => (x ?? '').trim()).join('-')}`
            const si = await confirmarVarios({ documento, cliente: registro.nombre_cliente, registros: todos.map(x => x.registro), excedente, delCliente: a.titular === 'CLIENTE' })
            if (!si || !vivo.current) return
        }
        await entregar({
            registro: principal.registro, files: principal.files,
            importeVoucher: a.vouchers.length === 0 ? null : monto(a.importeVoucher),
            adicionales: resto, depositos, reciboEfectivo: null,
            asignarExcedente: !!o.asignarExcedente && centimos(total) > centimos(cobrado),
            excedenteNoAplicable: !!o.noAplicable && esExcedenteMinimo(excedente),
        })
    }

    // --- Lo que se ve ------------------------------------------------------------------------------------------
    const excedente = excedenteDe(s)
    const cobradoN = monto(s.cobrado) ?? 0
    const difiere = difiereImporte({ hayVoucher1: s.vouchers.length > 0, totalDepositos: totalDepositos(s), cobrado: monto(s.cobrado) })
    const leyendo = s.lectura === 'leyendo'
    const candadoDoc = s.docElegido ? <Lock className="h-2.5 w-2.5" /> : null
    const [visor, setVisor] = useState<{ archivos: Archivo[]; titulo: string; indice: number } | null>(null)
    const ver = (archivos: Archivo[], titulo: string, indice = 0) => setVisor({ archivos, titulo, indice })
    const ocupadoForm = s.guardando || ocupado

    const camposDeposito1 = (
        <CamposDeposito
            guia="registro" bancos={bancos} descBancoExtra={s.compartido?.desc_banco}
            banco={s.banco} fecha={s.fecha} operacion={s.operacion} importe={s.importeVoucher}
            conImporte={s.vouchers.length > 0} fijo={bloqueado} leyendo={leyendo} errores={s.errores}
            onBanco={v => pon(a => ({ banco: v, errores: sinErrores(a.errores, 'banco') }))}
            onFecha={v => pon(a => ({ fecha: v, errores: sinErrores(a.errores, 'fecha') }))}
            onOperacion={v => pon(a => ({ operacion: v, errores: sinErrores(a.errores, 'operacion') }))}
            onImporte={v => pon({ importeVoucher: v })}
        />
    )

    return (
        <div data-guia="formulario-registro" className="space-y-4">
            <VisorAdjunto
                adjunto={fotoAbierta != null && s.fotosRecibo[fotoAbierta]
                    ? { url: s.fotosRecibo[fotoAbierta].url, nombre: s.fotosRecibo[fotoAbierta].file.name, esImagen: !esPdf(s.fotosRecibo[fotoAbierta].file) } : null}
                alCerrar={cerrarFoto} alQuitar={quitarFoto} />
            <Dialog open={!!preguntaUnir} onOpenChange={o => { if (!o && preguntaUnir) { const r = preguntaUnir.responder; setPreguntaUnir(null); r(null) } }}>
                <DialogContent className="max-w-sm" data-guia="pregunta-unir-fotos">
                    <DialogHeader>
                        <DialogTitle>{preguntaUnir?.n} imágenes</DialogTitle>
                        <DialogDescription>¿Las unes en una sola imagen (una debajo de otra) o las agregas por separado?</DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="gap-2">
                        <Button variant="ghost" onClick={() => { const r = preguntaUnir!.responder; setPreguntaUnir(null); r(false) }}>Por separado</Button>
                        <Button data-guia="unir-hojas" onClick={() => { const r = preguntaUnir!.responder; setPreguntaUnir(null); r(true) }}>Unir en una</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
            <SeleccionarReciboModal
                open={reciboModal} onOpenChange={setReciboModal}
                idUsuarioWeb={modoAdmin ? undefined : idUsuarioWeb}
                codVendedor={modoAdmin ? codigoVendedor || undefined : undefined}
                codCliente={s.codigoCliente || undefined}
                onImportar={importarRecibo}
            />
            <SeleccionarDocumentoModal
                open={docModal} onOpenChange={setDocModal} codCliente={s.codigoCliente ?? ''}
                // Sin filtrar por vendedor: se cobra lo que debe el cliente, aunque lo haya vendido otro código.
                soloVigentes={false} consolidar agrupado planillaEnCurso={planilla.numero_planilla}
                onSelect={alElegirDocumento}
            />
            <VisorArchivos
                archivos={(visor?.archivos ?? []).map(a => ({ url: a.url, nombre: a.file.name, titulo: visor?.titulo ?? '', esPdf: esPdf(a.file) }))}
                indice={visor ? visor.indice : null}
                onIndice={i => setVisor(v => v && i != null ? { ...v, indice: i } : null)}
            />

            {/* "No pudimos leer todo el voucher": completar a mano o subir otra foto. */}
            <Dialog open={incompleto && s.vouchers.length > 0 && s.lectura === 'manual'} onOpenChange={v => { if (!v) setIncompleto(false) }}>
                <DialogContent className="max-w-sm" data-guia="voucher-incompleto" onOpenAutoFocus={e => e.preventDefault()}>
                    <DialogHeader className="items-center text-center">
                        <ScanSearch className="mx-auto h-9 w-9 text-amber-600" />
                        <DialogTitle className="text-center">No pudimos leer todo el voucher</DialogTitle>
                        <DialogDescription className="text-left">
                            {s.bloqueados.length === 0
                                ? 'La foto no se ve con claridad o no parece un comprobante de pago.'
                                : faltanVoucher1(s).includes('banco')
                                    ? 'No logramos identificar a qué banco pertenece este comprobante.'
                                    : 'Algunos datos no se ven con claridad en la foto.'}
                            {' '}No te preocupes: puedes completarlos a mano.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-1 text-sm">
                        {s.bloqueados.length > 0 && (
                            <p>Leímos: {CAMPOS_VOUCHER.filter(bloqueado).map(c => c === 'operacion' ? 'n° de operación' : c).join(', ')}</p>
                        )}
                        <p className="font-semibold">Falta completar: {faltanVoucher1(s).join(', ')}</p>
                    </div>
                    <DialogFooter className="gap-2">
                        <Button variant="ghost" data-guia="voucher-otra-foto" onClick={() => { setIncompleto(false); cambioVouchers([]) }}>Subir otra foto</Button>
                        <Button data-guia="voucher-a-mano" className="bg-sky-600 text-white hover:bg-sky-700" onClick={() => setIncompleto(false)}>Completar a mano</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Varios depósitos de una misma factura: un registro por depósito. */}
            <Dialog open={!!varios} onOpenChange={v => { if (!v && varios) { varios.responder(false); setVarios(null) } }}>
                <DialogContent className="max-w-md" data-guia="confirmar-varios-registros">
                    <DialogHeader className="items-center text-center">
                        <div data-guia="icono-separacion" className="mx-auto mb-1 flex h-16 w-16 items-center justify-center rounded-full border border-sky-300 bg-gradient-to-br from-sky-100 to-sky-50 dark:border-sky-800 dark:from-sky-950 dark:to-sky-900/40">
                            <Split className="h-8 w-8 rotate-180 text-sky-600" />
                        </div>
                        <DialogTitle className="text-center">
                            {varios?.registros.length === 1 ? 'Se generará 1 registro' : `Se generarán ${varios?.registros.length ?? 0} registros`}
                        </DialogTitle>
                        {varios && (
                            <DialogDescription className="text-left">
                                {varios.registros.length === 1
                                    ? `Asociado a la ${varios.documento} de ${varios.cliente}:`
                                    : `Asociados a la ${varios.documento} de ${varios.cliente}, uno por cada depósito:`}
                            </DialogDescription>
                        )}
                    </DialogHeader>
                    {varios && (
                        <div className="space-y-1.5">
                            {varios.registros.map((x, i) => (
                                <div key={i} className="flex items-start gap-2 text-sm">
                                    <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-sky-100 text-xs font-extrabold text-sky-700 dark:bg-sky-950 dark:text-sky-300">{i + 1}</span>
                                    <span className="min-w-0 font-semibold">
                                        {x.desc_banco ?? x.cod_banco ?? ''} · {fmtFecha(x.fecha_deposito)} · Op. {x.numero_operacion ?? ''} · {fmtMoney(x.importe_cobrado)}
                                    </span>
                                </div>
                            ))}
                            <p className="pt-1.5 text-sm font-extrabold">
                                Total cobrado: {fmtMoney(varios.registros.reduce((s2, x) => s2 + x.importe_cobrado, 0))}
                            </p>
                            {varios.excedente > 0.009 && (
                                <p data-guia="aviso-excedente-varios" className="mt-2.5 rounded-lg bg-orange-50 p-2.5 text-sm font-semibold text-amber-700 dark:bg-amber-950/30 dark:text-amber-400">
                                    {varios.delCliente
                                        ? `Excedente de los depósitos: ${fmtMoney(varios.excedente)}. No se aplica a este documento: queda a favor de ${varios.cliente} (otra factura suya ahora o más adelante).`
                                        : `Excedente de los depósitos: ${fmtMoney(varios.excedente)}. No se aplica a este documento; al agregar podrás asignarlo a otra factura.`}
                                </p>
                            )}
                        </div>
                    )}
                    <DialogFooter className="gap-2">
                        <Button variant="ghost" onClick={() => { varios?.responder(false); setVarios(null) }}>Cancelar</Button>
                        <Button data-guia="si-varios-registros" className="bg-sky-600 text-white hover:bg-sky-700"
                                onClick={() => { varios?.responder(true); setVarios(null) }}>
                            {varios?.registros.length === 1 ? 'Generar 1 registro' : `Generar ${varios?.registros.length ?? 0} registros`}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={limpiarOpen} onOpenChange={setLimpiarOpen}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Eraser className="h-5 w-5 text-amber-600" /> ¿Limpiar el registro?
                        </DialogTitle>
                        <DialogDescription>
                            Se borrará todo lo que llenaste en este registro: cliente, documento, recibo, importe cobrado,
                            datos del depósito y los vouchers subidos.
                            <br /><br />
                            Los registros que ya agregaste a la planilla no se tocan.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="gap-2">
                        <Button variant="ghost" onClick={() => setLimpiarOpen(false)}>Cancelar</Button>
                        <Button data-guia="confirmar-limpiar" className="bg-amber-600 text-white hover:bg-amber-700" onClick={() => { limpiar(); setLimpiarOpen(false) }}>Sí, limpiar</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <div className="flex items-center gap-2">
                <p className="flex-1 text-base font-extrabold text-foreground">Nuevo registro</p>
                <Button type="button" variant="ghost" size="sm" data-guia="registro-limpiar" className="gap-1.5 text-sky-700"
                        disabled={!hayDatos || ocupadoForm} onClick={() => setLimpiarOpen(true)}>
                    <Eraser className="h-4 w-4" /> Limpiar
                </Button>
                {alCerrar && (
                    <Button type="button" variant="ghost" size="icon" title="Cerrar" data-guia="registro-cerrar" disabled={ocupadoForm} onClick={alCerrar}>
                        <X className="h-5 w-5" />
                    </Button>
                )}
            </div>

            {s.compartido && (
                <div data-guia="aviso-voucher-compartido" className="flex items-center gap-2.5 rounded-xl border border-sky-400/60 bg-sky-50 p-3 dark:border-sky-900 dark:bg-sky-950/30">
                    <Link2 className="h-5 w-5 shrink-0 text-sky-600" />
                    <div className="min-w-0 flex-1">
                        <p className="text-sm font-extrabold">Voucher compartido · quedan {fmtMoney(quedanDe(s.compartido))}</p>
                        <p className="text-xs text-muted-foreground">
                            {s.compartido.desc_banco ?? s.compartido.cod_banco} · Op. {s.compartido.numero_operacion} · depósito {fmtMoney(s.compartido.importe)}, ya registrado {fmtMoney(s.compartido.asignado)}
                        </p>
                    </div>
                </div>
            )}

            {/* --- Datos del documento --- */}
            <div className="overflow-hidden rounded-xl border border-border bg-background shadow-sm">
                <p className="border-b border-border bg-gradient-to-r from-sky-50 via-blue-50/60 to-transparent px-5 py-3 text-sm font-bold text-sky-900 dark:from-sky-950/40 dark:via-blue-950/20 dark:text-sky-100">Datos del documento</p>
                <div className="space-y-4 p-4 sm:p-5">
                    <div className="flex flex-col gap-1.5" data-guia="registro-cliente">
                        <label className={ETIQUETA}><User className="h-3 w-3" /> Buscar cliente (nombre o RUC/DNI) <span className="text-red-500">*</span></label>
                        {clienteFijo || (s.nombreCliente && !s.clienteSel && !cambiandoCliente) ? (
                            <div className="flex min-h-[50px] items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 p-2.5 dark:border-blue-900 dark:bg-blue-950/40">
                                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-600"><User className="h-4 w-4 text-white" /></div>
                                <div className="min-w-0 flex-1">
                                    <p className="truncate text-sm font-semibold leading-tight text-blue-900 dark:text-blue-100">{s.nombreCliente}</p>
                                    {s.codigoCliente && <p className="truncate text-xs text-blue-600 dark:text-blue-300">{s.codigoCliente}</p>}
                                </div>
                                {clienteFijo
                                    ? <Lock className="h-4 w-4 shrink-0 text-blue-600" />
                                    : <Button type="button" variant="ghost" size="sm" className="h-8 text-blue-700" onClick={() => setCambiandoCliente(true)}>Cambiar</Button>}
                            </div>
                        ) : (
                            <div className={s.errores.cliente ? 'rounded-xl ring-2 ring-red-400' : ''}>
                                <BuscadorClienteReporte
                                    valor={cambiandoCliente ? null : s.clienteSel} onChange={c => { if (c) { setCambiandoCliente(false); elegirCliente(c) } else setCambiandoCliente(true) }}
                                    clientes={modoAdmin ? (clientesVendedor ?? []) : undefined}
                                    descripcion={modoAdmin ? `Clientes del vendedor ${codigoVendedor}` : undefined}
                                />
                                {cambiandoCliente && s.nombreCliente && (
                                    <button type="button" data-guia="mantener-cliente" onClick={() => setCambiandoCliente(false)}
                                            className="mt-1.5 text-xs font-medium text-blue-700 hover:underline">
                                        Mantener a {s.nombreCliente}
                                    </button>
                                )}
                            </div>
                        )}
                        <ErrorCampo msg={s.errores.cliente} guia="error-cliente" />
                    </div>

                    <div className="grid grid-cols-2 gap-3 md:grid-cols-12">
                        <div className="col-span-2 flex flex-col gap-1.5 md:col-span-4">
                            <label className={ETIQUETA}>{candadoDoc}T/D <span className="text-red-500">*</span></label>
                            <div className="flex gap-2">
                                <Select value={s.tipo ?? ''} disabled={s.docElegido}
                                        onValueChange={v => pon(a => ({ tipo: v, errores: sinErrores(a.errores, 'tipo') }))}>
                                    <SelectTrigger data-guia="registro-tipo" className={`h-10 min-w-0 flex-1 bg-background ${s.docElegido ? CLASE_BLOQUEADO : ''} ${s.errores.tipo ? CLASE_ERROR : ''}`}><SelectValue placeholder="T/D" /></SelectTrigger>
                                    <SelectContent>
                                        {tiposComprobante.map(x => <SelectItem key={x.codigo} value={x.codigo}>{x.descripcion}</SelectItem>)}
                                        {/* Si el registro trae un tipo que no está en el catálogo, igual se muestra. */}
                                        {s.tipo && !tiposComprobante.some(x => x.codigo === s.tipo) && <SelectItem value={s.tipo}>{s.tipo}</SelectItem>}
                                    </SelectContent>
                                </Select>
                                <Button type="button" variant="outline" data-guia="ver-documentos" disabled={!!s.recibo} onClick={verDocumentos}
                                        className="h-10 shrink-0 gap-1.5 border-sky-300 text-sky-700 hover:bg-sky-50">
                                    <Eye className="h-4 w-4" /> Documentos
                                </Button>
                            </div>
                            <ErrorCampo msg={s.errores.tipo} />
                        </div>
                        <div className="flex flex-col gap-1.5 md:col-span-2">
                            <label className={ETIQUETA}>{candadoDoc}Serie</label>
                            <Input data-guia="registro-serie" placeholder="02" value={s.serie} readOnly={s.docElegido} onChange={e => pon({ serie: e.target.value })}
                                   className={`h-10 font-mono placeholder:text-muted-foreground/50 ${s.docElegido ? CLASE_BLOQUEADO : 'bg-background'}`} />
                        </div>
                        <div className="flex flex-col gap-1.5 md:col-span-3">
                            <label className={ETIQUETA}>{candadoDoc}N° documento</label>
                            <Input data-guia="registro-numero" placeholder="10737" value={s.numero} readOnly={s.docElegido} onChange={e => pon({ numero: e.target.value })}
                                   className={`h-10 font-mono placeholder:text-muted-foreground/50 ${s.docElegido ? CLASE_BLOQUEADO : 'bg-background'}`} />
                        </div>
                        <div className="col-span-2 flex flex-col gap-1.5 md:col-span-3">
                            <label className={ETIQUETA}>{candadoDoc}Importe S/ <span className="text-red-500">*</span></label>
                            <Input data-guia="registro-importe" inputMode="decimal" placeholder="0.00" value={s.importe} readOnly={s.docElegido}
                                   onChange={e => pon(a => ({ importe: e.target.value, errores: sinErrores(a.errores, 'importe') }))}
                                   className={`h-10 text-right font-mono font-semibold placeholder:text-muted-foreground/50 ${s.docElegido ? CLASE_BLOQUEADO : 'bg-background'} ${s.errores.importe ? CLASE_ERROR : ''}`} />
                            <ErrorCampo msg={s.errores.importe} />
                        </div>
                    </div>
                    {s.docElegido && !s.recibo && (
                        <button type="button" data-guia="quitar-documento" onClick={quitarDocumento}
                                className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-xs font-medium text-sky-700 hover:bg-sky-50 dark:text-sky-300 dark:hover:bg-sky-950/40">
                            <LockOpen className="h-3.5 w-3.5" /> Quitar documento (para escribirlo a mano)
                        </button>
                    )}
                </div>
            </div>

            {/* --- Liquidación de cobranza --- */}
            <div className="overflow-hidden rounded-xl border border-border bg-background shadow-sm">
                <p className="border-b border-border bg-gradient-to-r from-emerald-50 via-teal-50/60 to-transparent px-5 py-3 text-sm font-bold text-emerald-900 dark:from-emerald-950/40 dark:via-teal-950/20 dark:text-emerald-100">Liquidación de cobranza</p>
                <div className="space-y-4 p-4 sm:p-5">
                    {/* Tarjeta que agrupa las preguntas del pago: cómo pagó el cliente y quién hizo el depósito. */}
                    <div data-guia="tarjeta-pago" className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 px-3 pb-3 pt-1 dark:border-slate-800 dark:bg-slate-900/40">
                        <PreguntaConAyuda texto="¿Cómo se realizó el pago?" clave="ayuda-medio-cobro" ayuda={[
                            'Depósito / Yape: el cliente pagó a la cuenta de DIFAR (depósito, Yape, Plin o transferencia). El sustento es el voucher o la captura.',
                            'Efectivo: entregas el dinero en la empresa. El sustento es el recibo de cobranza que llenaste a mano (su N° y su foto).',
                        ]} />
                        <div data-guia="medio-cobro" className="grid grid-cols-2 gap-2">
                            {([[false, 'Depósito / Yape', Landmark, 'medio-deposito'], [true, 'Efectivo', Banknote, 'medio-efectivo']] as const).map(([k, txt, Icono, guia]) => (
                                <Button key={guia} type="button" variant={s.efectivo === k ? 'default' : 'outline'} data-guia={guia} aria-pressed={s.efectivo === k}
                                        disabled={ocupadoForm || !!s.compartido || !!reciboEfectivo}
                                        onClick={() => cambiarMedio(k)}
                                        className={`h-11 gap-1.5 ${s.efectivo === k ? 'bg-sky-600 text-white hover:bg-sky-700' : ''}`}>
                                    <Icono className="h-4 w-4" /> {txt}
                                </Button>
                            ))}
                        </div>
                        {!s.efectivo && (
                            <div data-guia="registro-titular" className="pt-1">
                                <PreguntaConAyuda texto="¿Quién hizo el depósito? *" clave="ayuda-titular" ayuda={[
                                    'El cliente: él depositó, yapeó o plineó a DIFAR. Ese depósito solo paga facturas de este cliente; lo que sobre queda como saldo a favor de él para otra factura suya (la puede usar cualquier vendedor).',
                                    'Yo (vendedor): tú depositaste o yapeaste lo que cobraste. Puedes repartirlo entre facturas de uno o varios clientes; solo tú puedes usarlo.',
                                ]} />
                                <div className="grid grid-cols-2 gap-2">
                                    {([['CLIENTE', 'El cliente', UserRound], ['VENDEDOR', 'Yo (vendedor)', BadgeCheck]] as const).map(([k, txt, Icono]) => (
                                        <Button key={k} type="button" variant={s.titular === k ? 'default' : 'outline'} data-guia={`titular-${k.toLowerCase()}`} aria-pressed={s.titular === k}
                                                // Un depósito ya registrado conserva su titular.
                                                disabled={ocupadoForm || !!s.compartido}
                                                onClick={() => pon(a => ({ titular: k, errores: sinErrores(a.errores, 'titular') }))}
                                                className={`h-11 gap-1.5 ${s.titular === k ? 'bg-sky-600 text-white hover:bg-sky-700' : ''}`}>
                                            <Icono className="h-4 w-4" /> {txt}
                                        </Button>
                                    ))}
                                </div>
                                <div className="pt-1"><ErrorCampo msg={s.errores.titular} guia="error-titular" /></div>
                            </div>
                        )}
                    </div>

                    {!s.efectivo && !!s.codigoCliente && (
                        <SaldoFavorCliente
                            cliente={s.codigoCliente} recargar={registros.length} bancos={bancos}
                            enUso={operacionesEnUso(s)} aplicados={new Set(s.saldosFavor.map(d => d.id_deposito))}
                            onUsar={usarSaldoFavor} onQuitar={quitarSaldoFavor}
                        />
                    )}

                    {/* El recibo de cobranza solo sustenta el EFECTIVO; en depósito / Yape no se pide. */}
                    {s.efectivo && (
                        <>
                            <div data-guia="registro-recibo" className={`rounded-xl border p-3 ${s.recibo ? 'border-sky-400/50' : 'border-border'}`}>
                                <div className="flex items-center gap-2.5">
                                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-600 dark:bg-sky-950 dark:text-sky-400"><Receipt className="h-4 w-4" /></span>
                                    <div className="min-w-0">
                                        <p className="text-sm font-bold leading-tight">Recibo de cuenta (opcional)</p>
                                        <p className="text-xs text-muted-foreground">Si lo eliges, el cliente, el documento y el importe cobrado salen del recibo</p>
                                    </div>
                                </div>
                                <div className="mt-2.5 flex items-center gap-2">
                                    <div className="min-w-0 flex-1">
                                        {s.recibo ? (
                                            <>
                                                <p className="flex items-center gap-1 text-sm font-extrabold text-sky-700 dark:text-sky-300">
                                                    <Lock className="h-3.5 w-3.5 shrink-0" /> <span data-guia="recibo-elegido" className="truncate">{s.numRecibo}</span>
                                                </p>
                                                <p className="truncate text-xs">{documentoRecibo(s.recibo.doc)}</p>
                                            </>
                                        ) : <p className="text-sm text-muted-foreground">Selecciona un recibo emitido</p>}
                                    </div>
                                    {s.recibo?.cab.ruta_pdf && (
                                        <Button type="button" variant="ghost" size="icon" asChild title="Ver PDF del recibo" className="shrink-0 text-sky-700">
                                            <a href={`${publicApi}${s.recibo.cab.ruta_pdf}`} target="_blank" rel="noreferrer"><Eye className="h-4 w-4" /></a>
                                        </Button>
                                    )}
                                    {s.recibo && (
                                        <Button type="button" variant="ghost" size="icon" title="Quitar recibo" data-guia="quitar-recibo" className="shrink-0 text-red-600"
                                                onClick={() => pon(quitarRecibo)}>
                                            <X className="h-4 w-4" />
                                        </Button>
                                    )}
                                    <Button type="button" variant="outline" data-guia="buscar-recibo" onClick={() => setReciboModal(true)}
                                            className="h-10 shrink-0 gap-1.5 border-sky-300 text-sky-700 hover:bg-sky-50">
                                        <Search className="h-4 w-4" /> {s.recibo ? 'Cambiar' : 'Buscar'}
                                    </Button>
                                </div>
                            </div>
                            {!s.recibo && (
                                <div className="flex flex-col gap-1.5">
                                    <label className={ETIQUETA}>{reciboEfectivo ? <Lock className="h-2.5 w-2.5" /> : null}Recibo de cobranza N° <span className="text-red-500">*</span></label>
                                    <Input data-guia="registro-recibo-manual" placeholder="B/34752" value={s.numRecibo} readOnly={!!reciboEfectivo}
                                           onChange={e => pon(a => ({ numRecibo: e.target.value, errores: sinErrores(a.errores, 'recibo') }))}
                                           className={`h-10 font-mono placeholder:text-muted-foreground/50 ${reciboEfectivo ? CLASE_BLOQUEADO : 'bg-background'} ${s.errores.recibo ? CLASE_ERROR : ''}`} />
                                    <ErrorCampo msg={s.errores.recibo} />
                                </div>
                            )}
                        </>
                    )}

                    <div className="flex flex-col gap-1.5">
                        <label className={ETIQUETA}>{s.recibo ? <Lock className="h-2.5 w-2.5" /> : null}Importe cobrado S/ <span className="text-red-500">*</span></label>
                        <Input data-guia="registro-cobrado" inputMode="decimal" placeholder={s.recibo ? 'Sale del recibo' : '0.00'} value={s.cobrado} readOnly={!!s.recibo}
                               onChange={e => pon(a => ({ cobrado: e.target.value, errores: sinErrores(a.errores, 'cobrado'), errorServidor: null }))}
                               className={`h-10 font-mono placeholder:text-muted-foreground/50 sm:max-w-xs ${s.recibo ? CLASE_BLOQUEADO : 'bg-background'} ${s.errores.cobrado ? CLASE_ERROR : ''}`} />
                        <ErrorCampo msg={s.errores.cobrado} guia="error-cobrado" />
                        {s.docKardex && s.docElegido && (
                            <p className="text-[11px] text-muted-foreground">Por cobrar del documento: {fmtMoney(s.docKardex.porCobrar)}</p>
                        )}
                        {/* Sugerencia: lo que sobra del voucher se puede usar en otra factura (no se aplica solo). */}
                        {excedente > 0.009 && (
                            <p data-guia="aviso-excedente" className="flex items-start gap-1 pt-0.5 text-xs leading-snug text-sky-700 dark:text-sky-400">
                                <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                <span>
                                    {s.titular === 'CLIENTE'
                                        ? `Sobran ${fmtMoney(excedente)} del depósito del cliente: puedes usarlos en otra factura de `
                                            + `${s.nombreCliente || 'este cliente'}. Si no, quedan como saldo a favor de él`
                                            + `${esExcedenteMinimo(excedente) ? ' o, si es redondeo del agente o banco, márcalos como excedente no aplicable' : ''}.`
                                        : s.titular === 'VENDEDOR' && esExcedenteMinimo(excedente)
                                        ? `Sobran ${fmtMoney(excedente)} del voucher: úsalos en otra factura o, si ya no se pueden aplicar `
                                            + '(redondeo del depósito), márcalos como excedente no aplicable.'
                                        : `Sobran ${fmtMoney(excedente)} del voucher: puedes usarlos en otra factura del mismo u otro cliente `
                                            + '("Agregar y usar…"). Si no, quedan en "Saldo de vouchers por asignar" de la planilla.'}
                                </span>
                            </p>
                        )}
                        {/* Solo si los vouchers NO alcanzan; el excedente se ve en el total y en el botón de asignarlo. */}
                        {!s.efectivo && difiere != null && difiere < cobradoN && (
                            <p data-guia="voucher-difiere" className="flex items-start gap-1 pt-0.5 text-xs leading-snug text-amber-700 dark:text-amber-400">
                                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                <span>
                                    {s.compartido ? 'Del voucher quedan' : s.extras.length > 0 ? 'Los comprobantes suman' : 'El voucher dice'} S/ {difiere.toFixed(2)}{' '}
                                    {s.recibo ? 'y el recibo dice' : 'y el importe cobrado es'} S/ {cobradoN.toFixed(2)}.
                                </span>
                            </p>
                        )}
                    </div>

                    {s.efectivo ? (
                        <div className="space-y-2">
                            <p className="text-sm font-bold">Foto del recibo de cobranza</p>
                            <p className="text-xs text-muted-foreground">Sube la foto del recibo que llenaste a mano: es el sustento del efectivo que entregas en la empresa.</p>
                            <input ref={inputRecibo} data-guia="input-foto-recibo" type="file" accept={VOUCHER_ACCEPT} multiple className="hidden"
                                   onChange={e => { const f = Array.from(e.target.files || []); e.target.value = ''; alElegirFotosRecibo(f) }} />
                            <input ref={inputUnir} data-guia="input-unir-fotos" type="file" accept="image/*" multiple className="hidden"
                                   onChange={e => { const f = Array.from(e.target.files || []); e.target.value = ''; alElegirFotosRecibo(f, false) }} />
                            {s.fotosRecibo.length > 0 && (
                                <>
                                    <div data-guia="fotos-recibo" className="flex flex-wrap gap-2.5">
                                        {s.fotosRecibo.map((f, i) => (
                                            <button key={f.url} type="button" data-guia={`adjunto-${i}`} onClick={() => setFotoAbierta(i)}
                                                    className="relative flex h-[88px] w-[88px] items-center justify-center overflow-hidden rounded-xl border bg-muted">
                                                {f.preview ? (
                                                    <>
                                                        <img src={f.preview} alt={f.file.name} className="h-full w-full object-cover" />
                                                        <ZoomIn className="absolute bottom-1 right-1 h-[18px] w-[18px] text-white drop-shadow" />
                                                    </>
                                                ) : (
                                                    <span className="flex flex-col items-center px-1 text-center">
                                                        <FileText className="h-6 w-6 text-red-600" />
                                                        <span className="line-clamp-2 text-[10px] leading-tight">{f.file.name}</span>
                                                    </span>
                                                )}
                                            </button>
                                        ))}
                                    </div>
                                    <p className="text-xs text-muted-foreground">Toca una imagen para verla en grande, hacer zoom o escribir sobre ella.</p>
                                </>
                            )}
                            {uniendoFotos && <div className="h-0.5 w-full animate-pulse rounded bg-sky-500" />}
                            <div className="flex flex-wrap gap-2">
                                <Button type="button" variant="outline" data-guia="subir-foto-recibo" className="h-11 gap-1.5 border-dashed border-sky-300 text-sky-700 hover:bg-sky-50"
                                        disabled={ocupadoForm || uniendoFotos || s.fotosRecibo.length >= MAX_FOTOS_RECIBO} onClick={() => inputRecibo.current?.click()}>
                                    <Upload className="h-4 w-4" /> Subir foto del recibo
                                </Button>
                                <Button type="button" variant="outline" data-guia="unir-imagenes" className="h-11 gap-1.5"
                                        disabled={ocupadoForm || uniendoFotos || s.fotosRecibo.length >= MAX_FOTOS_RECIBO} onClick={() => inputUnir.current?.click()}>
                                    <Layers className="h-4 w-4" /> Unir varias fotos
                                </Button>
                            </div>
                            <ErrorCampo msg={s.errores.fotoRecibo} guia="error-foto-recibo" />
                        </div>
                    ) : (
                        <div className="space-y-2">
                            <p className="text-sm font-bold">Comprobantes de pago</p>
                            <p className="flex items-center gap-1 text-xs text-muted-foreground">
                                <Sparkles className="h-3.5 w-3.5 text-violet-600" /> Banco, fecha y operación se leen del voucher
                            </p>
                            <input ref={inputVoucher} type="file" accept={VOUCHER_ACCEPT} multiple className="hidden"
                                   onChange={e => { const f = Array.from(e.target.files || []); e.target.value = ''; alElegirVouchers(f) }} />
                            {/* Cada foto que se agrega (una o varias) se suma como otro voucher; no reemplaza al anterior. */}
                            <Button type="button" variant="outline" data-guia="subir-voucher" disabled={!puedeSumar || ocupadoForm || leyendoVarias} onClick={() => inputVoucher.current?.click()}
                                    className="h-12 w-full gap-2 border-2 border-dashed border-sky-300 text-sky-700 hover:bg-sky-50">
                                <Upload className="h-4 w-4" /> {s.vouchers.length === 0 ? 'Subir voucher (una o varias fotos, o PDF)' : 'Subir otro voucher'}
                            </Button>
                            {/* Con voucher, su estado va en su propio recuadro. */}
                            {s.lectura && s.vouchers.length === 0 && <EstadoLecturaVoucher estado={s.lectura} />}
                            {s.leyendoExtras > 0 && <EstadoLecturaVoucher estado="leyendo" />}
                        </div>
                    )}

                    {!s.efectivo && (s.vouchers.length > 0 ? (
                        <div data-guia="deposito-voucher-1" className="rounded-xl border border-sky-400/50 bg-sky-500/[0.06] px-3 pb-3.5 pt-2.5">
                            <CabeceraComprobante numero={1} archivo={s.vouchers[0]} onVer={() => ver(s.vouchers, 'Voucher 1')}
                                                 onQuitar={ocupadoForm ? undefined : () => cambioVouchers([])}
                                                 estado={s.lectura ? <EstadoLecturaVoucher estado={s.lectura} /> : null} />
                            {camposDeposito1}
                        </div>
                    ) : camposDeposito1)}

                    {!s.efectivo && s.extras.length > 0 && (
                        <>
                            <div data-guia="otros-depositos" className="space-y-4">
                                {s.extras.map((x, i) => {
                                    const faltan = faltanExtra(x)
                                    const cambia = (p: Partial<Extra>) => pon(a => ({ extras: a.extras.map(e => e.id === x.id ? { ...e, ...p } : e) }))
                                    return (
                                        <div key={x.id} data-guia={`deposito-extra-${i}`} className="rounded-xl border border-sky-400/50 bg-sky-500/[0.06] px-3 pb-3.5 pt-2.5">
                                            <CabeceraComprobante numero={i + 2} archivo={x.archivo} onVer={() => ver([x.archivo], `Voucher ${i + 2}`)}
                                                                 onQuitar={ocupadoForm ? undefined : () => pon(a => ({ extras: a.extras.filter(e => e.id !== x.id) }))}
                                                                 estado={faltan.length === 0
                                                                     ? <p className="mt-1.5 text-xs font-semibold text-violet-700 dark:text-violet-300">Leído del voucher</p>
                                                                     : <p data-guia={`extra-faltan-${i}`} className="mt-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">Completa a mano: {faltan.join(', ')}</p>} />
                                            <CamposDeposito
                                                guia={`extra-${i}`} bancos={bancos} banco={x.banco} fecha={x.fecha} operacion={x.operacion} importe={x.importe}
                                                conImporte fijo={c => x.bloqueados.includes(c)}
                                                onBanco={v => cambia({ banco: v })} onFecha={v => cambia({ fecha: v })}
                                                onOperacion={v => cambia({ operacion: v })} onImporte={v => cambia({ importe: v })}
                                            />
                                        </div>
                                    )
                                })}
                            </div>
                            <TotalComprobantes importes={[disponibleVoucher1(s), ...s.extras.map(x => monto(x.importe) ?? 0)]} cobrado={cobradoN} />
                        </>
                    )}

                    {/* Lo que el servidor rechazó: el formulario sigue con lo escrito para corregirlo. */}
                    {s.errorServidor && (
                        <div data-guia="registro-error-servidor" className="flex items-start gap-2 rounded-xl border border-red-400/60 bg-red-500/[0.08] p-3">
                            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                            <div className="min-w-0">
                                <p className="text-sm font-extrabold text-red-600 dark:text-red-400">No se agregó el registro</p>
                                <p className="text-xs">{s.errorServidor}</p>
                            </div>
                        </div>
                    )}

                    {s.guardando ? (
                        <div className="flex justify-center py-2"><Loader2 className="h-7 w-7 animate-spin text-sky-600" /></div>
                    ) : excedente > 0.009 ? (
                        <div className="space-y-2">
                            {/* Lo que sobra de los vouchers se decide aquí mismo: otra factura (del mismo u otro cliente) o dejarlo. */}
                            <Button type="button" data-guia="registro-listo-excedente" disabled={ocupadoForm} onClick={() => listo({ asignarExcedente: true })}
                                    className="h-auto min-h-11 w-full gap-2 whitespace-normal bg-sky-600 text-white hover:bg-sky-700">
                                <Split className="h-4 w-4 shrink-0" />
                                {s.titular === 'CLIENTE'
                                    ? `Agregar y usar S/ ${excedente.toFixed(2)} en otra factura del cliente`
                                    : `Agregar y usar S/ ${excedente.toFixed(2)} en otra factura`}
                            </Button>
                            {/* Lo que sobra de un depósito del vendedor no se puede dejar: se usa en otra factura de esta planilla. */}
                            {s.titular !== 'VENDEDOR' ? (
                                <>
                                    <Button type="button" variant="outline" data-guia="registro-listo" disabled={ocupadoForm} onClick={() => listo()}
                                            className="h-auto min-h-10 w-full whitespace-normal">
                                        {s.titular === 'CLIENTE' ? `Agregar y dejar S/ ${excedente.toFixed(2)} a favor del cliente` : 'Agregar sin usar el excedente'}
                                    </Button>
                                    {/* Hasta S/ 0.50 que ya no se aplica (redondeo del agente o banco): no queda a favor del cliente. */}
                                    {s.titular === 'CLIENTE' && esExcedenteMinimo(excedente) && (
                                        <Button type="button" variant="outline" data-guia="registro-listo-no-aplicable" disabled={ocupadoForm} onClick={() => listo({ noAplicable: true })}
                                                className="h-auto min-h-10 w-full whitespace-normal">
                                            Agregar: S/ {excedente.toFixed(2)} como excedente no aplicable
                                        </Button>
                                    )}
                                </>
                            ) : esExcedenteMinimo(excedente) ? (
                                // Un mínimo que ya no se puede aplicar (redondeo del depósito) se declara al enviar la planilla.
                                <Button type="button" variant="outline" data-guia="registro-listo" disabled={ocupadoForm} onClick={() => listo({ noAplicable: true })}
                                        className="h-auto min-h-10 w-full whitespace-normal">
                                    Agregar: S/ {excedente.toFixed(2)} como excedente no aplicable
                                </Button>
                            ) : (
                                <p data-guia="excedente-vendedor-obligatorio" className="pt-1 text-center text-xs text-muted-foreground">
                                    Lo que sobra de tu depósito debe aplicarse a otra factura antes de enviar la planilla.
                                </p>
                            )}
                        </div>
                    ) : (
                        <Button type="button" data-guia="agregar-registro" disabled={ocupadoForm} onClick={() => listo()}
                                className="h-11 w-full gap-2 bg-sky-600 text-white hover:bg-sky-700">
                            <Plus className="h-4 w-4" /> Agregar registro a la planilla
                        </Button>
                    )}
                </div>
            </div>
        </div>
    )
}
