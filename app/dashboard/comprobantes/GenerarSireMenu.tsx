'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { FileDown, ChevronDown, FileText, FileSpreadsheet, Loader2 } from 'lucide-react'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { addHours, format, parseISO } from 'date-fns'
import ExcelJS from 'exceljs'
import { toast } from '@/app/hooks/useToast'
import { Comprobante } from '@/app/types/order/order-interface'
import { esExportableARegistroVentas } from '@/app/utils/sunat'

interface FiltersComprobantes {
    fechaDesde: string
    fechaHasta: string
}

interface GenerarSireMenuProps {
    data: Comprobante[]
    filters?: FiltersComprobantes
}

const RUC_EMPRESA     = '20481321892'
const ENTIDAD_EMPRESA = 'DISTRIBUIDORA E IMPORTADORA FARMACEUTICA S.A.C.'

const CABECERA_XLSX = [
    '', 'RUC', 'ENTIDAD', 'PERIODO', '',
    'Fecha de emisión', 'Fecha Vcto/Pago', 'Tipo CP/Doc.', 'Serie del CDP',
    'Nro CP o Doc. Nro Inicial (Rango)', 'Nro Final (Rango)',
    'Tipo Doc Identidad', 'Nro Doc Identidad', 'Apellidos Nombres/ Razón Social',
    'Valor Facturado Exportación', 'BI Gravada', 'Dscto BI', 'IGV / IPM',
    'Dscto IGV / IPM', 'Mto Exonerado', 'Mto Inafecto', 'BI Grav IVAP', 'IVAP',
    'ICBPER', 'Otros Tributos', 'Total CP', 'Moneda', 'Tipo Cambio',
    'Fecha Emisión Doc Modificado', 'Tipo CP Modificado', 'Serie CP Modificado',
    'Nro CP Modificado', 'ID Proyecto Operadores Atribución', 'Tipo de Nota',
    'Est. Comp', 'Valor FOB Embarcado', 'Valor OP Gratuitas', 'Tipo Operación',
    'DAM / CP', 'CAR SUNAT', 'Column1', 'Column2',
]

const NUMEROS_CAMPO = [
    '', '1', '2', '3', '',
    '4', '5', '6', '', '7', '8',
    '9', '', '10',
    '11', '12', '', '13', '14', '15', '', '16', '17', '18', '', '19',
    '20', '21', '', '22', '23', '24', '', '25', '26', '27', '28', '29', '30', '31', '32', '33',
]

const n2 = (v: any) => {
    const x = Number(v)
    return isNaN(x) ? 0 : Number(x.toFixed(2))
}

// MySQL devuelve algunas columnas varchar con colación binaria como Buffer; al
// viajar como JSON llegan como { type:'Buffer', data:[...] } y String() da
// "[object Object]". Esto las decodifica de vuelta a texto.
const aTexto = (v: any): string => {
    if (v == null) return ''
    if (typeof v === 'object' && v.type === 'Buffer' && Array.isArray(v.data)) {
        return String.fromCharCode(...v.data)
    }
    return String(v)
}

const aFechaLocal = (v: string | null | undefined): Date | null => {
    if (!v) return null

    const iso = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (iso) {
        return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]), 12, 0, 0)
    }

    try {
        const d = addHours(parseISO(String(v)), 5)
        return isNaN(d.getTime()) ? null : d
    } catch { return null }
}

const fechaTxt = (v: string | null | undefined): string => {
    const d = aFechaLocal(v)
    return d ? format(d, 'dd/MM/yyyy') : ''
}

const fechaSerial = (v: string | null | undefined): number | '' => {
    const d = aFechaLocal(v)
    if (!d) return ''
    return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(1899, 11, 30)) / 86400000)
}

const tipoDocIdentidad = (numDoc: string | null | undefined): string => {
    const d = String(numDoc || '').trim()
    if (d.length === 11) return '6'
    if (d.length === 8)  return '1'
    return d ? '0' : '0'
}

const tipoCP = (t: any): string => String(t ?? '').padStart(2, '0')

const esNotaCredito = (c: Comprobante) => Number(c.tipo_comprobante) === 7

/** Periodo YYYYMM de una fecha ISO (yyyy-mm-dd); '' si no se puede derivar. */
const periodoDe = (v: string | null | undefined): string => {
    const m = String(v || '').match(/^(\d{4})-(\d{2})/)
    return m ? m[1] + m[2] : ''
}

function armarFila(c: Comprobante, cuo: number, periodo: string) {
    const esNC = esNotaCredito(c)

    const anulado  = Boolean(c.anulado)
    // El bonificado (operación gratuita) NO va en la base imponible ni en el IGV:
    // se declara aparte en "Valor OP Gratuitas". La base/IGV son solo lo gravado,
    // igual que el Registro de Ventas. Así base + IGV = Total del comprobante.
    const gratuito = n2((c as any).total_gratuito)
    // NC que modifica un comprobante de un PERIODO ANTERIOR: SUNAT exige BI Gravada
    // e IGV en 0, y el importe va en "Dscto BI" y "Dscto IGV / IPM" (así lo trae la
    // propuesta oficial de SUNAT). Las del mismo periodo van normal en BI/IGV, y las
    // anuladas van todo en 0.
    const esNCpasada = esNC && periodoDe(c.ref_fecha) !== '' && periodoDe(c.ref_fecha) < periodo

    const baseGrav = anulado ? 0 : n2(c.total_gravada)
    const igvGrav  = anulado ? 0 : n2(c.total_igv)

    const biGravada = esNCpasada ? 0 : baseGrav
    const igvIpm    = esNCpasada ? 0 : igvGrav
    const dsctoBI   = esNCpasada ? baseGrav : 0
    const dsctoIGV  = esNCpasada ? igvGrav  : 0
    const total     = anulado ? 0 : n2(c.total)
    const exonerado = anulado ? 0 : n2((c as any).total_exonerada)
    const inafecto  = anulado ? 0 : n2((c as any).total_inafecta)

    return {
        ruc:            RUC_EMPRESA,
        entidad:        ENTIDAD_EMPRESA,
        periodo,
        cuo:            String(cuo),
        fechaEmision:   c.fecha_envio ?? c.fecha_emision,
        fechaVcto:      '',
        tipoCP:         tipoCP(c.tipo_comprobante),
        serie:          c.serie ?? '',
        numero:         c.numero ?? '',
        numeroFinal:    '',
        tipoDocIdent:   tipoDocIdentidad(c.cliente_numdoc),
        nroDocIdent:    c.cliente_numdoc ?? '',
        cliente:        c.cliente_denominacion ?? '',
        valorExport:    0,
        biGravada,
        dsctoBI,
        igvIpm,
        dsctoIGV,
        exonerado,
        inafecto,
        isc:            0,
        biIvap:         0,
        ivap:           0,
        icbper:         0,
        otrosTributos:  0,
        total,
        moneda:         Number(c.moneda) === 2 ? 'USD' : 'PEN',
        tipoCambio:     '',
        fechaDocMod:    esNC ? (c.ref_fecha ?? '') : '',
        tipoCPMod:      esNC && c.ref_serie ? '01' : '',
        serieCPMod:     esNC ? (c.ref_serie ?? '') : '',
        nroCPMod:       esNC ? (c.ref_numero ?? '') : '',
        idProyecto:     '',
        tipoNota:       esNC ? aTexto((c as any).motivo_sunat) : '',
        estComp:        '1',
        valorFob:       0,
        valorGratuitas: anulado ? 0 : gratuito,
        tipoOperacion:  '101',
        dam:            '',
        carSunat:       '',
    }
}

export function GenerarSireMenu({ data = [], filters }: GenerarSireMenuProps) {
    const [loadingTxt, setLoadingTxt] = useState(false)
    const [loadingXls, setLoadingXls] = useState(false)

    const periodo = (() => {
        if (filters?.fechaDesde) {
            const [a, m] = filters.fechaDesde.split('-')
            if (a && m) return `${a}${m}`
        }
        const d = new Date()
        return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}`
    })()

    const exportables = data.filter(esExportableARegistroVentas)

    const filas = () => exportables.map((c, i) => armarFila(c, i + 1, periodo))

    const sinDatos = () => {
        if (exportables.length === 0) {
            toast({
                title: 'Sin datos',
                description: 'No hay comprobantes válidos en la tabla para generar.',
                variant: 'warning',
            })
            return true
        }
        return false
    }

    const descargar = (contenido: Blob, nombre: string) => {
        const link = document.createElement('a')
        link.href = window.URL.createObjectURL(contenido)
        link.download = nombre
        link.click()
        window.URL.revokeObjectURL(link.href)
    }

    const generarTxt = () => {
        if (sinDatos() || loadingTxt) return
        setLoadingTxt(true)
        try {
            const lineas = filas().map(f => [
                f.ruc, f.entidad, f.periodo, f.cuo,
                fechaTxt(f.fechaEmision), f.fechaVcto,
                f.tipoCP, f.serie, f.numero, f.numeroFinal,
                f.tipoDocIdent, f.nroDocIdent, f.cliente,
                f.valorExport, f.biGravada, f.dsctoBI, f.igvIpm, f.dsctoIGV,
                f.exonerado, f.inafecto, f.isc, f.biIvap, f.ivap, f.icbper,
                f.otrosTributos, f.total,
                f.moneda, f.tipoCambio,
                fechaTxt(f.fechaDocMod), f.tipoCPMod, f.serieCPMod, f.nroCPMod,
                f.idProyecto, f.tipoNota, f.estComp,
                f.valorFob, f.valorGratuitas, f.tipoOperacion,
                f.dam, f.carSunat, '',
            ].join('|'))

            const contenido = lineas.join('\r\n') + '\r\n'
            const nombre = `LE${RUC_EMPRESA}${periodo}00140400021112.txt`
            descargar(new Blob([contenido], { type: 'text/plain;charset=utf-8' }), nombre)
        } catch (error) {
            console.error('Error al generar el TXT:', error)
            toast({ title: 'Error', description: 'No se pudo generar el archivo TXT.', variant: 'destructive' })
        } finally {
            setLoadingTxt(false)
        }
    }

    const generarXlsx = async () => {
        if (sinDatos() || loadingXls) return
        setLoadingXls(true)
        try {
            const wb = new ExcelJS.Workbook()
            wb.creator = ENTIDAD_EMPRESA
            const ws = wb.addWorksheet('Registro de Ventas')

            ws.addRow(CABECERA_XLSX)
            ws.addRow(NUMEROS_CAMPO)
            ws.getRow(1).font = { bold: true }
            ws.getRow(2).font = { bold: true, size: 9 }

            for (const f of filas()) {
                // NOTA: el Archivo de Reemplazo de SUNAT (42 columnas) NO lleva columna
                // ISC; va directo de Mto Inafecto a BI Grav IVAP. Incluirla corría Total,
                // Moneda y todo lo demás una columna. (El TXT PLE sí lleva ISC.)
                const row = ws.addRow([
                    Number(f.cuo), f.ruc, f.entidad, f.periodo, '',
                    fechaSerial(f.fechaEmision), f.fechaVcto,
                    Number(f.tipoCP), f.serie, f.numero, f.numeroFinal,
                    Number(f.tipoDocIdent), f.nroDocIdent, f.cliente,
                    f.valorExport, f.biGravada, f.dsctoBI, f.igvIpm, f.dsctoIGV,
                    f.exonerado, f.inafecto, f.biIvap, f.ivap, f.icbper,
                    f.otrosTributos, f.total,
                    f.moneda, f.tipoCambio,
                    fechaSerial(f.fechaDocMod), f.tipoCPMod, f.serieCPMod, f.nroCPMod,
                    f.idProyecto, f.tipoNota, f.estComp,
                    f.valorFob, f.valorGratuitas,
                    '',
                    f.dam, f.carSunat, '', '',
                ])
                // Mostrar las fechas como fecha (si no, Excel muestra el nro de serie 46356).
                row.getCell(6).numFmt  = 'dd/mm/yyyy'   // Fecha de emisión
                row.getCell(29).numFmt = 'dd/mm/yyyy'   // Fecha Doc Modificado
            }

            ws.columns.forEach(col => { col.width = 18 })

            const buffer = await wb.xlsx.writeBuffer()
            descargar(
                new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
                `Archivo_de_Reemplazo_Registro_de_Ventas_${periodo}.xlsx`
            )
        } catch (error) {
            console.error('Error al generar el XLSX:', error)
            toast({ title: 'Error', description: 'No se pudo generar el archivo Excel.', variant: 'destructive' })
        } finally {
            setLoadingXls(false)
        }
    }

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button variant="outline" className="flex items-center gap-2">
                    <FileDown className="h-4 w-4" />
                    Exportar SIRE
                    <ChevronDown className="h-4 w-4 opacity-50" />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                    Registro de Ventas — SUNAT
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                    onSelect={(e: Event) => { e.preventDefault(); generarTxt() }}
                    disabled={loadingTxt}
                    className="cursor-pointer gap-2"
                >
                    {loadingTxt ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
                    {loadingTxt ? 'Generando TXT...' : 'Archivo TXT (PLE)'}
                </DropdownMenuItem>
                <DropdownMenuItem
                    onSelect={(e: Event) => { e.preventDefault(); generarXlsx() }}
                    disabled={loadingXls}
                    className="cursor-pointer gap-2"
                >
                    {loadingXls ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
                    {loadingXls ? 'Generando Excel...' : 'Archivo de Reemplazo (XLSX)'}
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    )
}
