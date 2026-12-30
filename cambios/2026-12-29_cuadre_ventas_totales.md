# Ventas Totales cuadra con Comprobantes y Hoja en Blanco (29/12/2026)

La pantalla y el PDF muestran la venta con IGV y sin IGV, el resumen por tipo (facturas, hojas en blanco, notas de
crédito), el cuadre con las otras pantallas y los documentos por revisar.
La utilidad descuenta el IGV de facturas e incluye el de hojas en blanco, no declarado, que se indica aparte. Requiere en el backend `/api/reportes/ventas-totales-cuadre` (desplegar backend primero).
El cálculo se lee como dos cuentas con +, − y =: cómo se llega a las ventas y cómo se llega a la utilidad.
