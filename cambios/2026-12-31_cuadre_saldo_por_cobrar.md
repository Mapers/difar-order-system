# Saldo de Documentos por Cobrar: cuadre con Access (31/12/2026)

- Vista "Igual que Access" (por defecto): pantalla, subtotales, total y PDF solo con los documentos de Access. "Todo" suma Donación (Hoja en Blanco, serie 0800) y por identificar (clientes sin zona o vendedor, o sin moneda).
- "Ver detalle: observaciones frente a Access" (plegado): una tarjeta por monto; al tocarla se ven sus documentos, con buscador. En el PDF, los documentos por revisar llevan `(R)`.
- Solo USD cuenta como dólares.

Archivos: `app/dashboard/reportes/saldos-cliente/`, `components/reporte/exportSaldoCobrarPdf.tsx`.
Requiere el backend y el SQL de `cambios/2026-12-31_cuadre_saldo_por_cobrar` (backend).
