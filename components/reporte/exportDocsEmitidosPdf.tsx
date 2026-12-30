'use client'

import React, { useState } from 'react'
import { StandardFonts } from 'pdf-lib'
import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { sanitizarPdf, truncarPdf } from '@/components/reporte/pdfCabecera'
import { crearPdfReporte, hexARgb, OpcionesPdfReporte } from '@/components/reporte/pdfOpciones'
import { PdfVistaPreviaDialog } from '@/components/reporte/PdfVistaPreviaDialog'
import { fmtFecha, fmtMonto } from '@/components/contabilidad/informes/formato'
import { agruparPorCliente, ANCHOS, COLUMNAS, DatosDocsEmitidos, EMPRESA, RUC, suma, texto } from '@/app/utils/docs-emitidos'

const DEFECTO: OpcionesPdfReporte = { titulo: 'Documentos emitidos por vendedor', nota: '', color: '#000000', tamanoLetra: 'normal' }

const ANCHO = 841.89, ALTO = 595.28, MARGEN = 36
const LETRA = 10
const RENGLON = 15
const UTIL = ANCHO - MARGEN * 2
const UNIDAD = UTIL / ANCHOS.reduce((a, b) => a + b, 0)
/** Borde izquierdo de cada columna. */
const X = ANCHOS.map((_, i) => MARGEN + ANCHOS.slice(0, i).reduce((a, b) => a + b, 0) * UNIDAD)

/** Mismo formato impreso del Access (y del Excel): blanco y negro, cliente en tres líneas y saldos en negrita. */
export async function generarDocsEmitidosPdf(d: DatosDocsEmitidos, op: OpcionesPdfReporte): Promise<Uint8Array> {
    const pdf = await crearPdfReporte(op.tamanoLetra)
    const font = await pdf.embedFont(StandardFonts.Helvetica)
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
    const color = hexARgb(op.color)
    const negro = hexARgb('#000000')
    let page = pdf.addPage([ANCHO, ALTO])
    let y = ALTO - MARGEN - 8

    const escribir = (t: string, x: number, f = font, size = LETRA, c = negro) =>
        page.drawText(sanitizarPdf(t), { x, y, size, font: f, color: c })
    const centrar = (t: string, size: number, f = font, c = negro) => {
        const corto = truncarPdf(t, UTIL, size, f)
        page.drawText(corto, { x: (ANCHO - f.widthOfTextAtSize(corto, size)) / 2, y, size, font: f, color: c })
    }
    /** Textos y montos en su columna: los primeros centrados, los importes a la derecha. */
    const celda = (t: string, i: number, f = font, c = negro) => {
        const ancho = ANCHOS[i] * UNIDAD
        const corto = truncarPdf(t, ancho - 4, LETRA, f)
        const largo = f.widthOfTextAtSize(corto, LETRA)
        page.drawText(corto, { x: i > 4 ? X[i] + ancho - largo : X[i] + (ancho - largo) / 2, y, size: LETRA, font: f, color: c })
    }
    const dato = (etiqueta: string, valor: string, x: number, hasta: number) => {
        escribir(etiqueta, x, bold)
        const inicio = x + bold.widthOfTextAtSize(etiqueta, LETRA) + 6
        escribir(truncarPdf(valor, hasta - inicio, LETRA, font), inicio)
    }
    const cabecera = () => { COLUMNAS.forEach((t, i) => celda(t, i, bold, color)); y -= RENGLON + 1 }
    /** Pasa de hoja si no entran `renglones` más. */
    const asegurar = (renglones: number) => {
        if (y - (renglones - 1) * RENGLON >= MARGEN) return
        page = pdf.addPage([ANCHO, ALTO])
        y = ALTO - MARGEN - 8
        cabecera()
    }
    const saldos = (soles: number, dolares: number) => {
        celda(fmtMonto(soles), 7, bold)
        celda(fmtMonto(dolares), 8, bold)
        y -= RENGLON
    }

    escribir(EMPRESA, MARGEN); y -= RENGLON - 1
    escribir(RUC, MARGEN); y -= RENGLON * 2
    centrar(op.titulo, 16, font, color); y -= 19
    centrar(`${d.vendedor}   ${d.nombreVendedor}`, 13, bold, color); y -= RENGLON
    centrar(`${fmtFecha(d.desde)} - ${fmtFecha(d.hasta)}`, LETRA); y -= RENGLON
    if (op.nota.trim()) { centrar(op.nota.trim(), 9); y -= RENGLON }
    y -= 8
    cabecera()

    const clientes = agruparPorCliente(d.filas)
    clientes.forEach((c, n) => {
        const ultimo = n === clientes.length - 1
        // Los documentos finales van junto a su saldo (y al total general si es el último cliente).
        const cierre = ultimo ? 3 : 2
        asegurar(3 + (c.docs.length === 1 ? cierre : 1))
        dato('Cliente:', `${c.ruc}   ${c.nombre}`, MARGEN, ANCHO - MARGEN); y -= RENGLON
        dato('Zona:', c.zona, MARGEN + 8, X[3] - 6)
        dato('Telefono:', c.telefono, X[3], ANCHO - MARGEN); y -= RENGLON
        dato('Dirección:', c.direccion, MARGEN + 8, ANCHO - MARGEN); y -= RENGLON
        c.docs.forEach((f, i) => {
            if (i > 0) asegurar(i === c.docs.length - 1 ? cierre : 1)
            const valores = [
                fmtFecha(f.Fecha), fmtFecha(f.FechaVcto), texto(f.Documento), texto(f.NroDoc), texto(f.Moneda),
                fmtMonto(f.Provision), fmtMonto(f.Amortizacion), fmtMonto(f.SaldoSoles), fmtMonto(f.SaldoDolares),
            ]
            valores.forEach((v, k) => celda(v, k))
            y -= RENGLON
        })
        saldos(suma(c.docs, 'SaldoSoles'), suma(c.docs, 'SaldoDolares'))
    })
    saldos(suma(d.filas, 'SaldoSoles'), suma(d.filas, 'SaldoDolares'))

    const paginas = pdf.getPages()
    paginas.forEach((p, i) => {
        const t = `Página ${i + 1} de ${paginas.length}`
        p.drawText(t, { x: ANCHO - MARGEN - font.widthOfTextAtSize(t, 8), y: 16, size: 8, font, color: negro })
    })
    return pdf.save()
}

export function ExportarDocsEmitidosPdf({ datos, nombreArchivo }: { datos: DatosDocsEmitidos | null; nombreArchivo: string }) {
    const [abierto, setAbierto] = useState(false)
    return (
        <>
            <Button data-guia="exportar-pdf" variant="outline" className="w-full sm:w-auto" onClick={() => setAbierto(true)} disabled={!datos?.filas.length}>
                <Download className="mr-2 h-4 w-4" /> PDF
            </Button>
            {datos && (
                <PdfVistaPreviaDialog
                    abierto={abierto}
                    onCerrar={() => setAbierto(false)}
                    titulo="Documentos emitidos por vendedor"
                    defecto={DEFECTO}
                    archivoDefecto={nombreArchivo}
                    generar={op => generarDocsEmitidosPdf(datos, op)}
                />
            )}
        </>
    )
}
