'use client'

import React, { useState } from 'react'
import ExcelJS from 'exceljs'
import { FileSpreadsheet, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { toast } from '@/app/hooks/useToast'
import { FilaInforme } from '@/app/types/informes-contables-types'
import { agruparPorCliente, ANCHOS, COLUMNAS, DatosDocsEmitidos, EMPRESA, RUC, suma, texto } from '@/app/utils/docs-emitidos'
import { fmtFecha } from '@/components/contabilidad/informes/formato'

const ULTIMA = COLUMNAS.length
const FUENTE = { name: 'Arial', size: 10 }
const MONTO = '#,##0.00'

/** Fecha real de Excel (se puede ordenar y filtrar), sin corrimiento por zona horaria. */
const fecha = (v: unknown) => {
    const [a, m, d] = texto(v).slice(0, 10).split('-').map(Number)
    return a && m && d ? new Date(Date.UTC(a, m - 1, d)) : null
}

/** Mismo formato impreso del Access "Documentos emitidos por vendedor". */
export function armarExcelDocsEmitidos({ vendedor, nombreVendedor, desde, hasta, filas }: DatosDocsEmitidos): ExcelJS.Workbook {
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('Documentos emitidos', { views: [{ showGridLines: false }] })
    ANCHOS.forEach((w, i) => { ws.getColumn(i + 1).width = w })

    const linea = (valor: ExcelJS.CellValue, fuente: Partial<ExcelJS.Font> = {}, centrada = false) => {
        const r = ws.addRow([valor])
        r.getCell(1).font = { ...FUENTE, ...fuente }
        if (centrada) {
            ws.mergeCells(r.number, 1, r.number, ULTIMA)
            r.getCell(1).alignment = { horizontal: 'center' }
        }
        return r
    }
    /** Etiqueta en negrita y su valor, en la misma celda. */
    const dato = (etiqueta: string, valor: string): ExcelJS.CellRichTextValue => ({
        richText: [
            { text: `${etiqueta}  `, font: { ...FUENTE, bold: true } },
            { text: valor, font: FUENTE },
        ],
    })
    const saldos = (fs: FilaInforme[]) => {
        const r = ws.addRow([])
        ;['SaldoSoles', 'SaldoDolares'].forEach((campo, i) => {
            const c = r.getCell(ULTIMA - 1 + i)
            c.value = suma(fs, campo)
            c.numFmt = MONTO
            c.font = { ...FUENTE, bold: true }
        })
    }

    linea(EMPRESA)
    linea(RUC)
    linea(null)
    linea('Documentos emitidos por vendedor', { size: 16 }, true).height = 22
    linea(`${vendedor}   ${nombreVendedor}`, { size: 13, bold: true }, true).height = 18
    linea(`${fmtFecha(desde)} - ${fmtFecha(hasta)}`, {}, true)
    linea(null)
    const cabecera = ws.addRow(COLUMNAS)
    cabecera.eachCell((c, i) => {
        c.font = { ...FUENTE, bold: true }
        c.alignment = { horizontal: i > 5 ? 'right' : 'center' }
    })

    for (const { docs, ...c } of agruparPorCliente(filas)) {
        linea(dato('Cliente:', `${c.ruc}   ${c.nombre}`))
        const zona = linea(dato('Zona:', c.zona))
        zona.getCell(1).alignment = { indent: 1 }
        zona.getCell(4).value = dato('Telefono:', c.telefono)
        linea(dato('Dirección:', c.direccion)).getCell(1).alignment = { indent: 1 }
        for (const d of docs) {
            const r = ws.addRow([
                fecha(d.Fecha), fecha(d.FechaVcto), texto(d.Documento), texto(d.NroDoc), texto(d.Moneda),
                Number(d.Provision) || 0, Number(d.Amortizacion) || 0, Number(d.SaldoSoles) || 0, Number(d.SaldoDolares) || 0,
            ])
            r.eachCell({ includeEmpty: true }, (cel, i) => {
                cel.font = FUENTE
                cel.alignment = { horizontal: i > 5 ? 'right' : 'center' }
                if (i <= 2) cel.numFmt = 'dd/mm/yyyy'
                if (i > 5) cel.numFmt = MONTO
            })
        }
        saldos(docs)
    }
    saldos(filas)

    ws.pageSetup = {
        paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0,
        printTitlesRow: `${cabecera.number}:${cabecera.number}`,
        margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
    }
    ws.headerFooter = { oddFooter: '&R&8Página &P de &N' }
    return wb
}

export function ExportarDocsEmitidosExcel({ datos, nombreArchivo }: { datos: DatosDocsEmitidos | null; nombreArchivo: string }) {
    const [cargando, setCargando] = useState(false)

    const exportar = async () => {
        if (!datos?.filas.length) return
        setCargando(true)
        try {
            const buf = await armarExcelDocsEmitidos(datos).xlsx.writeBuffer()
            const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
            const a = document.createElement('a')
            a.href = url
            a.download = `${nombreArchivo}.xlsx`
            a.click()
            setTimeout(() => URL.revokeObjectURL(url), 1000)
        } catch (e) {
            console.error(e)
            toast({ title: 'Error', description: 'No se pudo generar el Excel.', variant: 'destructive' })
        } finally {
            setCargando(false)
        }
    }

    return (
        <Button data-guia="exportar-excel" variant="outline" className="w-full sm:w-auto" onClick={exportar} disabled={!datos?.filas.length || cargando}>
            {cargando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileSpreadsheet className="mr-2 h-4 w-4" />} Excel
        </Button>
    )
}
