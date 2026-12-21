# SIRE / Registro de Ventas — NC de periodo anterior: importe en "Dscto BI" y "Dscto IGV"

**Fecha:** 2026-12-21
**Archivo:** `app/dashboard/comprobantes/GenerarSireMenu.tsx` (función `armarFila`)
**Reporta:** Magali (contabilidad) — "faltan los importes de las notas de crédito de facturas de periodos anteriores; sale en cero, pero sí salen los totales".

## Problema

El fix del 2026-12-19 puso en **0** la BI Gravada y el IGV de las notas de crédito (tipo 07)
que modifican un comprobante de un **periodo anterior**. Eso callaba el error de SUNAT
230/231 ("No se permite valor diferente a cero en BI Gravada / IGV"), pero dejaba
`Dscto BI` y `Dscto IGV / IPM` en `0` fijo, así que **el importe desaparecía del archivo**.

La **propuesta oficial de SUNAT** (`PROPUESTA_DE_VENTAS.xlsx`, periodo 202611) no borra el
importe: lo **mueve a las columnas de descuento**. Ejemplos:

| NC (F001) | Factura ref. | BI Gravada | Dscto BI | IGV / IPM | Dscto IGV | Total |
|-----------|--------------|-----------:|---------:|----------:|----------:|------:|
| 1719 | Nov (mismo) | -18.74 | 0 | -3.37 | 0 | -22.11 |
| 1721 | Ago (ant.)  | 0 | **-76.32** | 0 | **-13.74** | -90.06 |
| 1723 | Oct (ant.)  | 0 | **-41.67** | 0 | **-7.50**  | -49.17 |
| 1724 | Sep (ant.)  | 0 | **-102.35**| 0 | **-18.43** | -120.78 |
| 1726 | Nov (mismo) | -16.69 | 0 | -3.00 | 0 | -19.69 |

Confirmado con los reportes de inconsistencias de SUNAT (ticket 20260100000034) del ZIP
`LE20481321892...` y con los datos crudos del SP `sp_ws_buscar_compr_emitidos_advance`
(que **sí** devuelve base e IGV correctos de todas las NC; el cero nacía solo en el frontend).

## Fix

En `armarFila`, para una NC de periodo anterior (`esNCpasada`), BI Gravada e IGV siguen en 0
(SUNAT lo exige) y el importe se pasa a `dsctoBI` / `dsctoIGV`. Las del mismo periodo van
normal en BI/IGV; las anuladas van todo en 0.

```js
const esNCpasada = esNC && periodoDe(c.ref_fecha) !== '' && periodoDe(c.ref_fecha) < periodo
const baseGrav = anulado ? 0 : n2(n2(c.total_gravada) + gratuito)
const igvGrav  = anulado ? 0 : n2(n2(c.total_igv) + gratuito * 0.18)
const biGravada = esNCpasada ? 0 : baseGrav
const igvIpm    = esNCpasada ? 0 : igvGrav
const dsctoBI   = esNCpasada ? baseGrav : 0
const dsctoIGV  = esNCpasada ? igvGrav  : 0
```

El mismo `armarFila` alimenta el TXT PLE y el XLSX de reemplazo, así que ambos quedan
alineados a la propuesta de SUNAT.

## Verificación

Replicando la lógica con los datos reales del SP, las 6 NC de ejemplo quedan **idénticas**
a la propuesta de SUNAT (periodo/mismo → BI/IGV; periodo anterior → Dscto). `tsc --noEmit`
sin errores en el archivo. No se tocó backend ni ningún SP.

## Pendiente (aparte, no es esto)

El reporte **funcional** de SUNAT marcó además: 2 comprobantes de la propuesta no cargados
(`F001-13273`, `F002-11701`) y 1 factura `F001` con menor base que la propuesta. Son facturas,
no NC; revisar por separado.
