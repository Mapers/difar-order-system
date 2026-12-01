import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import type { LdaCabecera, LdaLinea } from '@/app/types/libro-diario-aux-types'

const money = (n: number) => 'S/ ' + Number(n || 0).toFixed(2)

// Reutiliza el enfoque de impresión de los demás módulos de contabilidad (pdf-lib).
export async function imprimirDiarioAux(
  cab: LdaCabecera,
  lineas: LdaLinea[],
  totales: { totalDebe: number; totalAbono: number },
): Promise<void> {
  const doc = await PDFDocument.create()
  let page = doc.addPage([595.28, 841.89]) // A4
  const { width, height } = page.getSize()
  const margin = 36
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  let y = height - margin

  const text = (s: string, x: number, yy: number, size = 9, b = false) =>
    page.drawText(String(s ?? ''), { x, y: yy, size, font: b ? bold : font, color: rgb(0.1, 0.16, 0.29) })

  text('LIBRO DIARIO AUXILIAR', margin, y, 14, true); y -= 18
  text(`Asiento: ${cab.item ?? '-'}   Voucher: ${cab.numeroVoucher ?? '-'}   Fecha: ${cab.fecha ?? ''}`, margin, y); y -= 12
  text(`Moneda: ${cab.moneda}   Mes/Año: ${cab.mes}/${cab.anio}`, margin, y); y -= 12
  text(`Glosa: ${cab.glosa ?? ''}`, margin, y); y -= 18

  // Cabecera de tabla
  const cols = [margin, margin + 55, margin + 150, margin + 320, margin + 420, margin + 500]
  const head = ['Doc', 'Nombre', 'Concepto', 'Cuenta', 'Cargo', 'Abono']
  head.forEach((h, i) => text(h, cols[i], y, 9, true)); y -= 4
  page.drawLine({ start: { x: margin, y }, end: { x: width - margin, y }, thickness: 0.6, color: rgb(0.7, 0.7, 0.7) }); y -= 12

  for (const l of lineas) {
    if (y < margin + 40) { page = doc.addPage([595.28, 841.89]); y = height - margin }
    text(`${l.tipoDoc || ''} ${l.serie || ''}-${l.numeroDoc ?? ''}`, cols[0], y, 8)
    text((l.nombreDesc || l.nombre || '').slice(0, 26), cols[1], y, 8)
    text((l.concepto || '').slice(0, 24), cols[2], y, 8)
    text(String(l.codContable || l.ctaContable || ''), cols[3], y, 8)
    text(money(l.debe), cols[4], y, 8)
    text(money(l.abono), cols[5], y, 8)
    y -= 12
  }
  y -= 4
  page.drawLine({ start: { x: margin, y }, end: { x: width - margin, y }, thickness: 0.6, color: rgb(0.7, 0.7, 0.7) }); y -= 14
  text('TOTALES', cols[2], y, 9, true)
  text(money(totales.totalDebe), cols[4], y, 9, true)
  text(money(totales.totalAbono), cols[5], y, 9, true)

  const bytes = await doc.save()
  const blob = new Blob([bytes], { type: 'application/pdf' })
  window.open(URL.createObjectURL(blob), '_blank')
}
