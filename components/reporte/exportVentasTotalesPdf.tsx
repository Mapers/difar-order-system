import React, { useState } from 'react';
import { Button } from "@/components/ui/button";
import { Download } from "lucide-react";
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { cargarLogoPdf, dibujarCabeceraPdf } from "@/components/reporte/pdfCabecera";
import { toast } from "@/app/hooks/useToast";
import { cuentaUtilidad, cuentaVentas, type PasoCuenta, type VentasTotalesData } from "@/components/reporte/ventasTotalesTipos";

interface ExportVentasTotalesPdfProps {
    data: VentasTotalesData | null;
    /** resumen = una fila por laboratorio. detallado = productos dentro de cada laboratorio. */
    modo: 'resumen' | 'detallado';
    /** Texto de los filtros aplicados; se imprime en la cabecera. */
    filtroLaboratorios?: string;
    filtroVendedores?:   string;
    disabled?: boolean;
}

const formatMoney = (amount: number) =>
    Number(amount || 0).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

const formatCant = (amount: number) =>
    Number(amount || 0).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/**
 * Helvetica de pdf-lib codifica en WinAnsi y revienta con cualquier carácter
 * fuera de ese juego. Los nombres de artículo vienen del maestro y traen de
 * todo, así que se limpian antes de dibujar: un carácter raro no puede tumbar
 * la exportación completa.
 */
const sanitizar = (texto: string): string =>
    String(texto ?? '').replace(/[^\x20-\x7E\xA0-\xFF]/g, '');

export const ExportVentasTotalesPdf: React.FC<ExportVentasTotalesPdfProps> = ({
    data,
    modo,
    filtroLaboratorios,
    filtroVendedores,
    disabled = false,
}) => {
    const [loading, setLoading] = useState(false);

    const generatePdf = async () => {
        if (!data || data.Laboratorios.length === 0) {
            toast({ title: "Sin datos", description: "No hay datos para exportar", variant: "warning" });
            return;
        }

        setLoading(true);

        try {
            const pdfDoc   = await PDFDocument.create();
            const font     = await pdfDoc.embedFont(StandardFonts.Helvetica);
            const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

            const pageWidth    = 595.28;   // A4 vertical, igual que el resto de reportes
            const pageHeight   = 841.89;
            const margin       = 40;
            const contentWidth = pageWidth - (margin * 2);

            let currentPage = pdfDoc.addPage([pageWidth, pageHeight]);
            let yPosition   = pageHeight - margin;

            const logoImage = await cargarLogoPdf(pdfDoc);

            /** Corta el texto al ancho disponible. Sin esto se monta sobre la columna siguiente. */
            const truncar = (texto: string, ancho: number, size: number, f = font): string => {
                const limpio = sanitizar(texto);
                if (f.widthOfTextAtSize(limpio, size) <= ancho) return limpio;
                let corte = limpio;
                while (corte.length > 1 && f.widthOfTextAtSize(corte + '…', size) > ancho) {
                    corte = corte.slice(0, -1);
                }
                return corte + '…';
            };

            const drawHeader = (page: any) => {
                const subtitulo = modo === 'resumen'
                    ? 'Ventas Totales - Resumen por Laboratorio'
                    : 'Ventas Totales - Detalle por Producto';

                yPosition = dibujarCabeceraPdf({
                    page, font, boldFont, logo: logoImage,
                    pageWidth, pageHeight, margin,
                    subtitulo,
                    infoDerecha: `Periodo: ${data.Mes}/${data.Anio}`,
                    filtros: `Laboratorios: ${filtroLaboratorios || 'Todos'}   |   Vendedores: ${filtroVendedores || 'Todos'}`,
                    razonSocial: data.Empresa?.NombreRazSocial,
                    ruc: data.Empresa?.RUC,
                });
            };

            const nuevaPagina = () => {
                currentPage = pdfDoc.addPage([pageWidth, pageHeight]);
                drawHeader(currentPage);
            };

            const checkPageBreak = (needed: number): boolean => {
                if (yPosition - needed < margin + 25) {   // +25 deja sitio al pie de página
                    nuevaPagina();
                    return true;
                }
                return false;
            };

            const verde = rgb(0.1, 0.5, 0.1);
            const rojo  = rgb(0.75, 0.1, 0.1);
            const colorUtilidad = (v: number) => (v < 0 ? rojo : verde);

            /** Dibuja una fila de columnas con alineación por índice. */
            const dibujarFila = (
                textos: string[], anchos: number[], derecha: Set<number>,
                size: number, f: any, colores?: (i: number) => any
            ) => {
                let xPos = margin + 5;
                textos.forEach((texto, i) => {
                    const t = truncar(texto, anchos[i] - 8, size, f);
                    const textX = derecha.has(i)
                        ? xPos + anchos[i] - f.widthOfTextAtSize(t, size) - 8
                        : xPos;
                    currentPage.drawText(t, {
                        x: textX, y: yPosition, size, font: f,
                        color: colores ? colores(i) : rgb(0, 0, 0),
                    });
                    xPos += anchos[i];
                });
            };

            const dibujarEncabezadoTabla = (headers: string[], anchos: number[], derecha: Set<number>) => {
                currentPage.drawRectangle({
                    x: margin, y: yPosition - 2, width: contentWidth, height: 12, color: rgb(0.95, 0.95, 0.95),
                });
                dibujarFila(headers, anchos, derecha, 8, boldFont);
                yPosition -= 15;
            };

            drawHeader(currentPage);

            // ── Las dos cuentas (qué se suma y qué se resta) van primero en los dos modos ──
            const anchosC = [18, 135, 272, 90];
            const derechaC = new Set([3]);
            const dibujarCuenta = (tituloCuenta: string, pasos: PasoCuenta[]) => {
                checkPageBreak(20 + pasos.length * 13);
                dibujarEncabezadoTabla(["", tituloCuenta, "", "Monto (S/.)"], anchosC, derechaC);
                pasos.forEach((p, i) => {
                    const signo = p.esTotal ? "=" : p.monto < 0 ? "-" : i === 0 ? "" : "+";
                    dibujarFila([signo, p.texto, p.nota, formatMoney(p.esTotal ? p.monto : Math.abs(p.monto))], anchosC, derechaC, 8, p.esTotal ? boldFont : font);
                    yPosition -= 13;
                });
                yPosition -= 8;
            };
            dibujarCuenta("1. Ventas", cuentaVentas(data));
            dibujarCuenta("2. Utilidad", cuentaUtilidad(data));
            if (data.CostoFaltante > 0) {
                dibujarFila([`La utilidad no es real: falta el costo de S/ ${formatMoney(data.CostoFaltante)} en ventas.`, ""], [425, 90], new Set([1]), 8, boldFont);
                yPosition -= 13;
            }
            if (data.Cuadre) {
                const anchosD = [425, 90];
                const derechaD = new Set([1]);
                dibujarFila([data.Cuadre.Cuadra
                    ? `Cuadra: coincide con ${data.Cuadre.ComparadoCon}.`
                    : [
                        data.Cuadre.SinAlmacen ? `No se puede cuadrar: ${data.Cuadre.SinAlmacen} factura(s) no tienen datos de almacén.` : "",
                        data.Cuadre.Diferencias.length ? `${data.Cuadre.Diferencias.length} documento(s) por revisar: su salida de almacén no coincide con lo facturado.` : "",
                    ].filter(Boolean).join(" "), ""],
                    anchosD, derechaD, 8, boldFont);
                yPosition -= 13;
                for (const d of data.Cuadre.Diferencias) {
                    checkPageBreak(13);
                    dibujarFila([`- ${d.Detalle}`, formatMoney(d.Monto)], anchosD, derechaD, 7, font, () => rojo);
                    yPosition -= 11;
                }
                yPosition -= 8;
            }
            checkPageBreak(60);

            // ─────────────────────────────────────────────────────────────
            if (modo === 'resumen') {
                const anchos   = [165, 60, 75, 75, 70, 70];
                const headers  = ["Laboratorio", "Cantidad", "Con IGV", "Vta. neta", "Costo", "Utilidad"];
                const derecha  = new Set([1, 2, 3, 4, 5]);

                dibujarEncabezadoTabla(headers, anchos, derecha);

                for (const lab of data.Laboratorios) {
                    if (checkPageBreak(15)) dibujarEncabezadoTabla(headers, anchos, derecha);

                    dibujarFila(
                        [
                            lab.Laboratorio,
                            formatCant(lab.TotalCantidad),
                            formatMoney(lab.TotalVentas),
                            formatMoney(lab.TotalVentaNeta),
                            formatMoney(lab.TotalCosto),
                            formatMoney(lab.TotalUtilidad),
                        ],
                        anchos, derecha, 8, font,
                        (i) => (i === 5 ? colorUtilidad(lab.TotalUtilidad) : rgb(0, 0, 0))
                    );

                    currentPage.drawLine({
                        start: { x: margin, y: yPosition - 5 }, end: { x: pageWidth - margin, y: yPosition - 5 },
                        thickness: 0.5, color: rgb(0.9, 0.9, 0.9),
                    });
                    yPosition -= 15;
                }

                yPosition -= 10;
            } else {
                const anchos  = [55, 145, 30, 50, 60, 60, 57, 58];
                const headers = ["Código", "Producto", "Und.", "Cantidad", "Con IGV", "Vta. neta", "Costo", "Utilidad"];
                const derecha = new Set([3, 4, 5, 6, 7]);

                for (const lab of data.Laboratorios) {
                    checkPageBreak(60);

                    // Banda del laboratorio
                    currentPage.drawRectangle({
                        x: margin, y: yPosition - 10, width: contentWidth, height: 20, color: rgb(0.3, 0.3, 0.8),
                    });
                    currentPage.drawText(truncar(lab.Laboratorio, contentWidth - 130, 10, boldFont), {
                        x: margin + 5, y: yPosition - 5, size: 10, font: boldFont, color: rgb(1, 1, 1),
                    });
                    const prodTxt = `${lab.productos.length} producto${lab.productos.length === 1 ? '' : 's'}`;
                    currentPage.drawText(prodTxt, {
                        x: pageWidth - margin - boldFont.widthOfTextAtSize(prodTxt, 9) - 5,
                        y: yPosition - 5, size: 9, font: boldFont, color: rgb(1, 1, 1),
                    });

                    yPosition -= 30;
                    dibujarEncabezadoTabla(headers, anchos, derecha);

                    for (const p of lab.productos) {
                        if (checkPageBreak(15)) dibujarEncabezadoTabla(headers, anchos, derecha);

                        // El SP devuelve Producto como "<código> <nombre>": se le
                        // quita el código del inicio porque ya va en su columna.
                        const nombre = sanitizar(p.Producto).startsWith(p.Codigo_Art)
                            ? sanitizar(p.Producto).substring(p.Codigo_Art.length).trim()
                            : sanitizar(p.Producto);

                        dibujarFila(
                            [
                                p.Codigo_Art,
                                nombre,
                                p.AbrevUnidMed || '-',
                                formatCant(p.Cantidad),
                                formatMoney(p.Ventas),
                                formatMoney(p.VentaNeta),
                                formatMoney(p.Costo),
                                formatMoney(p.Utilidad),
                            ],
                            anchos, derecha, 8, font,
                            (i) => (i === 7 ? colorUtilidad(p.Utilidad) : rgb(0, 0, 0))
                        );

                        currentPage.drawLine({
                            start: { x: margin, y: yPosition - 5 }, end: { x: pageWidth - margin, y: yPosition - 5 },
                            thickness: 0.5, color: rgb(0.9, 0.9, 0.9),
                        });
                        yPosition -= 15;
                    }

                    if (lab.TotalDescuentos) {
                        checkPageBreak(15);
                        dibujarFila(["", "Descuentos por nota de crédito", "", "", formatMoney(lab.TotalDescuentos), "", "", ""], anchos, derecha, 8, font);
                        yPosition -= 15;
                    }

                    // Subtotal del laboratorio, cada valor bajo su columna
                    checkPageBreak(20);
                    currentPage.drawText("TOTAL LABORATORIO:", {
                        x: margin + 5, y: yPosition, size: 8, font: boldFont, color: verde,
                    });

                    const subtotales: [string, number, any][] = [
                        [formatCant(lab.TotalCantidad),  3, verde],
                        [formatMoney(lab.TotalVentas),   4, verde],
                        [formatMoney(lab.TotalVentaNeta), 5, verde],
                        [formatMoney(lab.TotalCosto),    6, verde],
                        [formatMoney(lab.TotalUtilidad), 7, colorUtilidad(lab.TotalUtilidad)],
                    ];
                    for (const [texto, idx, color] of subtotales) {
                        const bordeDerecho = margin + 5 + anchos.slice(0, idx + 1).reduce((a, c) => a + c, 0);
                        currentPage.drawText(texto, {
                            x: bordeDerecho - boldFont.widthOfTextAtSize(texto, 8) - 8,
                            y: yPosition, size: 8, font: boldFont, color,
                        });
                    }

                    yPosition -= 35;
                }
            }

            // ── Total general ────────────────────────────────────────────
            checkPageBreak(45);
            yPosition -= 5;

            currentPage.drawRectangle({
                x: margin, y: yPosition - 32, width: contentWidth, height: 38, color: rgb(0.1, 0.4, 0.8),
            });
            currentPage.drawText("TOTAL GENERAL", {
                x: margin + 10, y: yPosition - 12, size: 10, font: boldFont, color: rgb(1, 1, 1),
            });
            currentPage.drawText(`${data.Laboratorios.length} laboratorio${data.Laboratorios.length === 1 ? '' : 's'}`, {
                x: margin + 10, y: yPosition - 25, size: 8, font, color: rgb(0.85, 0.9, 1),
            });

            const resumenFinal =
                `Ventas: S/ ${formatMoney(data.TotalVentas)}   ` +
                `Venta neta: S/ ${formatMoney(data.TotalVentaNeta)}   ` +
                `Costo: S/ ${formatMoney(data.TotalCosto)}   ` +
                `Utilidad: S/ ${formatMoney(data.TotalUtilidad)}`;
            currentPage.drawText(resumenFinal, {
                x: pageWidth - margin - boldFont.widthOfTextAtSize(resumenFinal, 9) - 10,
                y: yPosition - 18, size: 9, font: boldFont, color: rgb(1, 1, 1),
            });

            // ── Pie: numeración ──────────────────────────────────────────
            // No la tiene el resto de reportes salvo el de comprobantes, pero
            // este se puede ir a decenas de páginas y sin numerar es inmanejable.
            const paginas = pdfDoc.getPages();
            paginas.forEach((pg, idx) => {
                const txt = `Página ${idx + 1} de ${paginas.length}`;
                pg.drawText(txt, {
                    x: pageWidth - margin - font.widthOfTextAtSize(txt, 7),
                    y: margin - 12, size: 7, font, color: rgb(0.5, 0.5, 0.5),
                });
            });

            const pdfBytes = await pdfDoc.save();
            const blob     = new Blob([pdfBytes], { type: 'application/pdf' });
            const link     = document.createElement('a');
            link.href     = window.URL.createObjectURL(blob);
            link.download = `Ventas-Totales-${modo}-${data.Anio}${data.Mes}-${new Date().toISOString().split('T')[0]}.pdf`;
            link.click();
            window.URL.revokeObjectURL(link.href);

        } catch (error) {
            console.error('Error al generar PDF:', error);
            toast({ title: "Error", description: "Ocurrió un error al generar el PDF.", variant: "destructive" });
        } finally {
            setLoading(false);
        }
    };

    return (
        <Button
            variant="outline"
            size="sm"
            className="bg-background shadow-sm flex-1 md:flex-none"
            onClick={generatePdf}
            disabled={loading || disabled}
        >
            <Download className="mr-2 h-4 w-4" />
            {loading ? "Generando..." : modo === 'resumen' ? "PDF Resumen" : "PDF Detallado"}
        </Button>
    );
};
