'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { FileSearch, Info, Users, ChevronsUpDown, Check, Loader2 } from 'lucide-react'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { cn } from '@/lib/utils'
import apiClient from '@/app/api/client'
import { toast } from '@/app/hooks/useToast'
import { ColumnaInforme, FilaInforme, GrupoInforme } from '@/app/types/informes-contables-types'
import { TablaInforme } from '@/components/contabilidad/informes/TablaInforme'
import { ExportarDocsEmitidosExcel } from '@/components/reporte/exportDocsEmitidosExcel'
import { ExportarDocsEmitidosPdf } from '@/components/reporte/exportDocsEmitidosPdf'
import { AvisoInforme } from '@/components/contabilidad/informes/AvisoInforme'
import { fmtFecha } from '@/components/contabilidad/informes/formato'

/**
 * Documentos Emitidos por Vendedor.
 * Reemplaza el menú Access "Informes de Vendedores › DocEmitidos" (query DocsEmitidos).
 * Hereda el diseño del módulo de Contabilidad (mismos componentes de informes).
 */

interface Vendedor { Codigo_Vend: string; Nombres?: string; Apellidos?: string; Estado?: string }

// Columnas de las filas (igual que el Access; el cliente va en la cabecera del grupo).
const COLUMNAS: ColumnaInforme[] = [
    { campo: 'Fecha', titulo: 'Emisión', tipo: 'fecha' },
    { campo: 'FechaVcto', titulo: 'Vcto', tipo: 'fecha' },
    { campo: 'Documento', titulo: 'Doc', tipo: 'mono', movil: 'titulo' },
    { campo: 'NroDoc', titulo: 'Nro Doc', tipo: 'mono', movil: 'subtitulo' },
    { campo: 'Moneda', titulo: 'M', tipo: 'mono' },
    { campo: 'Provision', titulo: 'Provisión', tipo: 'monto', total: true, moneda: '' },
    { campo: 'Amortizacion', titulo: 'Amortización', tipo: 'monto', total: true, moneda: '' },
    { campo: 'SaldoSoles', titulo: 'Saldo S/.', tipo: 'monto', total: true, moneda: '', movil: 'importe' },
    { campo: 'SaldoDolares', titulo: 'Saldo US$', tipo: 'monto', total: true, moneda: '' },
]

const suma = (fs: FilaInforme[], campo: string) =>
    Math.round(fs.reduce((a, f) => a + Number(f[campo] || 0), 0) * 100) / 100

// Agrupación por cliente (cabecera RUC/Nombre/Zona/Teléfono/Dirección + subtotal), como el Access.
const GRUPO_CLIENTE: GrupoInforme = {
    clave: f => String(f.CodigoClie ?? ''),
    titulo: f => {
        const rs = f.RazonSocial && f.RazonSocial !== f.Cliente ? ` - ${f.RazonSocial}` : ''
        const zona = f.Zona ? `  ·  Zona: ${f.Zona}` : ''
        const tel = f.Telefono ? `  ·  Tel: ${f.Telefono}` : ''
        const dir = f.Direccion ? `  ·  ${f.Direccion}` : ''
        return `${f.RUC ?? ''}  ${f.Cliente ?? ''}${rs}${zona}${tel}${dir}`
    },
    subtotal: fs => ({
        texto: 'Subtotal cliente',
        valores: {
            Provision: suma(fs, 'Provision'), Amortizacion: suma(fs, 'Amortizacion'),
            SaldoSoles: suma(fs, 'SaldoSoles'), SaldoDolares: suma(fs, 'SaldoDolares'),
        },
    }),
}

const hoy = () => new Date().toISOString().slice(0, 10)

export default function DocsEmitidosVendedorPage() {
    const [vendedores, setVendedores] = useState<Vendedor[]>([])
    const [vendedor, setVendedor] = useState<string>('')
    const [abierto, setAbierto] = useState(false)
    const [desde, setDesde] = useState<string>(hoy())
    const [hasta, setHasta] = useState<string>(hoy())
    const [filas, setFilas] = useState<FilaInforme[] | null>(null)
    // Lo que se consultó: si luego cambian los filtros, el reporte sigue diciendo de quién es.
    const [consultado, setConsultado] = useState({ vendedor: '', desde: hoy(), hasta: hoy() })
    const [cargando, setCargando] = useState(false)
    const [aviso, setAviso] = useState<string | null>(null)

    useEffect(() => {
        (async () => {
            try {
                const res = await apiClient.get('/usuarios/listar/vendedores')
                const lista: Vendedor[] = res.data?.data?.data || res.data?.data || []
                setVendedores(lista.filter(v => (v.Estado ?? 'A') !== 'I'))
            } catch (e) { console.error('Error cargando vendedores', e) }
        })()
    }, [])

    const vendSel = useMemo(() => vendedores.find(v => v.Codigo_Vend === vendedor), [vendedores, vendedor])
    const nombreVend = (v?: Vendedor) => v ? `${v.Codigo_Vend} — ${[v.Nombres, v.Apellidos].filter(Boolean).join(' ')}`.trim() : ''

    const consultar = async () => {
        if (!vendedor) { setAviso('Elige un vendedor para consultar.'); return }
        if (!desde || !hasta) { setAviso('Elige el rango de fechas (desde y hasta).'); return }
        if (desde > hasta) { setAviso('La fecha "desde" no puede ser mayor que la "hasta".'); return }
        setAviso(null); setCargando(true)
        try {
            const res = await apiClient.post('/reportes/docs-emitidos', { vendedor, desde, hasta })
            setFilas((res.data?.data as FilaInforme[]) ?? [])
            setConsultado({ vendedor, desde, hasta })
        } catch (e) {
            console.error('Error consultando DocEmitidos', e)
            toast({ title: 'Error', description: 'No se pudo obtener el reporte.', variant: 'destructive' })
            setFilas([])
        } finally { setCargando(false) }
    }

    const vendConsultado = vendedores.find(v => v.Codigo_Vend === consultado.vendedor)
    const periodo = `Del ${fmtFecha(consultado.desde)} al ${fmtFecha(consultado.hasta)}${vendConsultado ? ` · ${nombreVend(vendConsultado)}` : ''}`
    const nombreArchivo = ['docs-emitidos', consultado.vendedor, consultado.desde, consultado.hasta].filter(Boolean).join('_')
    const datos = filas && {
        ...consultado, filas,
        nombreVendedor: [vendConsultado?.Nombres, vendConsultado?.Apellidos].filter(Boolean).join(', '),
    }
    const totalSaldo = filas ? filas.reduce((a, f) => a + Number(f.SaldoSoles || 0), 0) : 0
    const kpis = filas ? [
        { t: 'Documentos', v: filas.length.toLocaleString('en-US') },
        { t: 'Saldo total', v: 'S/ ' + totalSaldo.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) },
    ] : []

    return (
        <div className="grid grid-cols-1 gap-6 p-0 md:p-2">
            <div className="flex flex-col gap-2">
                <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-foreground">Documentos Emitidos por Vendedor</h1>
                <p className="text-sm md:text-base text-muted-foreground">
                    Documentos emitidos por vendedor en un rango de fechas, con su provisión, amortización y saldo pendiente (S/) — agrupados por cliente, solo los que tienen saldo.
                </p>
            </div>

            <Card className="shadow-md overflow-hidden">
                <CardHeader className="bg-muted border-b border-border p-4 gap-3">
                    <div className="flex items-start gap-2 text-sm text-muted-foreground">
                        <Info className="h-4 w-4 mt-0.5 shrink-0 text-blue-600" />
                        <span>Documentos emitidos del vendedor en el rango elegido. <span className="text-xs">(Access: Informes de Vendedores › DocEmitidos)</span></span>
                    </div>

                    <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-end">
                        {/* Vendedor */}
                        <div className="flex flex-col gap-1">
                            <label className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Vendedor</label>
                            <Popover open={abierto} onOpenChange={setAbierto}>
                                <PopoverTrigger asChild>
                                    <Button variant="outline" role="combobox" className="h-9 w-[280px] justify-between font-normal">
                                        <span className="flex items-center gap-2 truncate">
                                            <Users className="h-4 w-4 shrink-0 text-blue-600" />
                                            <span className="truncate">{vendSel ? nombreVend(vendSel) : 'Elige un vendedor…'}</span>
                                        </span>
                                        <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
                                    </Button>
                                </PopoverTrigger>
                                <PopoverContent className="w-[320px] p-0" align="start">
                                    <Command>
                                        <CommandInput placeholder="Buscar vendedor…" />
                                        <CommandList>
                                            <CommandEmpty>Sin resultados.</CommandEmpty>
                                            <CommandGroup>
                                                {vendedores.map(v => (
                                                    <CommandItem key={v.Codigo_Vend} value={nombreVend(v)}
                                                                 onSelect={() => { setVendedor(v.Codigo_Vend); setAbierto(false) }}>
                                                        <Check className={cn('mr-2 h-4 w-4', vendedor === v.Codigo_Vend ? 'opacity-100' : 'opacity-0')} />
                                                        {nombreVend(v)}
                                                    </CommandItem>
                                                ))}
                                            </CommandGroup>
                                        </CommandList>
                                    </Command>
                                </PopoverContent>
                            </Popover>
                        </div>

                        {/* Rango de fechas */}
                        <div className="flex flex-col gap-1">
                            <label className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Desde</label>
                            <input type="date" value={desde} onChange={e => { setDesde(e.target.value); setAviso(null) }}
                                   className="h-9 rounded-md border border-input bg-background px-3 text-sm" />
                        </div>
                        <div className="flex flex-col gap-1">
                            <label className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Hasta</label>
                            <input type="date" value={hasta} onChange={e => { setHasta(e.target.value); setAviso(null) }}
                                   className="h-9 rounded-md border border-input bg-background px-3 text-sm" />
                        </div>

                        <Button onClick={consultar} disabled={cargando} className="h-9 bg-blue-600 hover:bg-blue-700">
                            {cargando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileSearch className="mr-2 h-4 w-4" />}
                            Consultar
                        </Button>

                        <div className="flex items-end gap-2 md:ml-auto">
                            <ExportarDocsEmitidosPdf nombreArchivo={nombreArchivo} datos={datos} />
                            <ExportarDocsEmitidosExcel nombreArchivo={nombreArchivo} datos={datos} />
                        </div>
                    </div>

                    <AvisoInforme texto={aviso} onCerrar={() => setAviso(null)} />
                </CardHeader>

                <CardContent className="p-0">
                    {!filas && !cargando && (
                        <div className="flex flex-col items-center gap-2 py-14 text-muted-foreground">
                            <FileSearch className="h-10 w-10 opacity-40" />
                            <p className="text-sm">Elige el vendedor y el rango de fechas, y pulsa <b>Consultar</b>.</p>
                        </div>
                    )}
                    {filas && (
                        <>
                            <div className="grid grid-cols-2 gap-3 p-3 md:p-4">
                                {kpis.map(k => (
                                    <div key={k.t} className="rounded-lg border border-border p-3 md:p-4">
                                        <p className="text-[10px] md:text-[11px] uppercase tracking-wider text-muted-foreground">{k.t}</p>
                                        <p className="mt-1 text-lg md:text-2xl font-bold text-foreground">{k.v}</p>
                                    </div>
                                ))}
                            </div>
                            {filas.length === 0
                                ? <p className="px-4 pb-8 pt-2 text-center text-sm text-muted-foreground">No hay documentos para {periodo}.</p>
                                : <div className="border-t border-border">
                                    <p className="px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground bg-muted/40 border-b">{periodo}</p>
                                    <TablaInforme columnas={COLUMNAS} filas={filas} moneda="S/" grupos={[GRUPO_CLIENTE]} />
                                </div>}
                        </>
                    )}
                </CardContent>
            </Card>
        </div>
    )
}
