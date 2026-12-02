import { StandardFonts } from 'pdf-lib'
import { truncarPdf } from '@/components/reporte/pdfCabecera'
import { crearPdfReporte, hexARgb, aclarar, OpcionesPdfReporte } from '@/components/reporte/pdfOpciones'
import type { LdaCabecera, LdaLinea } from '@/app/types/libro-diario-aux-types'

export interface DatosPdfDiarioAux {
  cab: LdaCabecera
  lineas: LdaLinea[]
  totales: { totalDebe: number; totalAbono: number }
}

const money = (n: number) => 'S/ ' + Number(n || 0).toFixed(2)

// Mismo estándar de reportes de contabilidad (crearPdfReporte + OpcionesPdfReporte).
export async function generarPdfDiarioAux(d: DatosPdfDiarioAux, op: OpcionesPdfReporte): Promise<Uint8Array> {
  const principal = hexARgb(op.color)
  const suave = aclarar(principal, 0.86)
  const gris = hexARgb('#6b7280')
  const pdfDoc = await crearPdfReporte(op.tamanoLetra)
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica)
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold)

  let page = pdfDoc.addPage([595.28, 841.89])
  const { width, height } = page.getSize()
  const M = 36
  const ancho = width - 2 * M
  let y = height - M

  // Banda de título
  page.drawRectangle({ x: M, y: y - 6, width: ancho, height: 26, color: principal })
  page.drawText(truncarPdf(op.titulo || 'Libro Diario Auxiliar', ancho - 12, 13, bold), { x: M + 8, y: y + 2, size: 13, font: bold, color: hexARgb('#ffffff') })
  y -= 30

  const info = `Asiento: ${d.cab.item ?? '-'}    Voucher: ${d.cab.numeroVoucher ?? '-'}    Fecha: ${d.cab.fecha ?? ''}    Moneda: ${d.cab.moneda}    Periodo: ${d.cab.mes ?? ''}/${d.cab.anio ?? ''}`
  page.drawText(truncarPdf(info, ancho, 9, font), { x: M, y, size: 9, font, color: gris }); y -= 12
  page.drawText(truncarPdf('Glosa: ' + (d.cab.glosa ?? ''), ancho, 9, font), { x: M, y, size: 9, font }); y -= 8
  if (op.nota?.trim()) { y -= 10; page.drawText(truncarPdf(op.nota.trim(), ancho, 8.5, font), { x: M, y, size: 8.5, font, color: gris }); y -= 4 }
  y -= 10

  const cols = [M + 4, M + 70, M + 190, M + 340, M + 430, M + 505]
  const head = ['Doc', 'Nombre', 'Concepto', 'Cuenta', 'Cargo', 'Abono']
  page.drawRectangle({ x: M, y: y - 4, width: ancho, height: 15, color: suave })
  head.forEach((h, i) => page.drawText(h, { x: cols[i], y, size: 8.5, font: bold, color: principal }))
  y -= 16

  for (const l of d.lineas) {
    if (y < M + 40) { page = pdfDoc.addPage([595.28, 841.89]); y = height - M }
    page.drawText(truncarPdf(`${l.tipoDoc || ''} ${l.serie || ''}-${l.numeroDoc ?? ''}`, 60, 8, font), { x: cols[0], y, size: 8, font })
    page.drawText(truncarPdf(String(l.nombreDesc || l.nombre || ''), 115, 8, font), { x: cols[1], y, size: 8, font })
    page.drawText(truncarPdf(String(l.concepto || ''), 145, 8, font), { x: cols[2], y, size: 8, font })
    page.drawText(truncarPdf(String(l.codContable || l.ctaContable || ''), 55, 8, font), { x: cols[3], y, size: 8, font })
    page.drawText(money(l.debe), { x: cols[4], y, size: 8, font })
    page.drawText(money(l.abono), { x: cols[5], y, size: 8, font })
    y -= 12
  }

  y -= 4
  page.drawLine({ start: { x: M, y: y + 6 }, end: { x: width - M, y: y + 6 }, thickness: 0.6, color: suave })
  page.drawText('TOTALES', { x: cols[2], y: y - 6, size: 9, font: bold, color: principal })
  page.drawText(money(d.totales.totalDebe), { x: cols[4], y: y - 6, size: 9, font: bold, color: principal })
  page.drawText(money(d.totales.totalAbono), { x: cols[5], y: y - 6, size: 9, font: bold, color: principal })

  return pdfDoc.save()
}
