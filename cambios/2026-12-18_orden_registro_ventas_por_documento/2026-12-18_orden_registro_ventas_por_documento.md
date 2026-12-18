# 2026-12-18 — Registro de Ventas (export PDF y Excel): ordenar por documento

## Pedido

En el export del **Registro de Ventas** del módulo de **Comprobantes** (PDF y Excel),
ordenar por documento:
1. Primero las **facturas** por serie: **F001**, luego **F002**…
2. Luego las **Notas de Crédito**, igual por serie: **F001**, luego **F002**…

## Antes

Ambos export ordenaban las filas por **fecha de envío** (`fechaOrden`).

## Cambio

`app/dashboard/comprobantes/ExcelExportButton.tsx` y `Exportregistrobutton.tsx`:
cada fila ahora lleva `esNC`, `serie` y `numero`, y el `sort` pasa a ser por
documento:

```
(facturas antes que NC)  →  serie ascendente (F001 < F002)  →  número ascendente
```

- **es NC**: una fila es Nota de Crédito cuando `tipoNC === 'nota_credito'`
  (equivale a `tipo_comprobante === 7`) en los datos de comprobantes, o cuando
  `Doc === '07'` en las filas que vienen del SP de registro de ventas.
- Las facturas y boletas (no-NC) quedan en el primer grupo; las NC en el segundo.

No cambia ningún monto ni el contenido de las filas, solo el **orden**.

## Verificación

- `tsc --noEmit`: sin errores de tipo en ambos export.
