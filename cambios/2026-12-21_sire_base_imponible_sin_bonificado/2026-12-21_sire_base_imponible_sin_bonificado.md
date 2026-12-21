# SIRE / Registro de Ventas — base imponible sin el bonificado (gratuito)

**Fecha:** 2026-12-21
**Archivo:** `app/dashboard/comprobantes/GenerarSireMenu.tsx` (función `armarFila`)
**Reporta:** Magali (contabilidad) — "en el archivo de reemplazo falta corregir la factura
que se corrigió en el registro de ventas; estaba mal la base imponible".

## Problema

El cambio del 2026-12-19 sumaba el bonificado (operación gratuita) a la base imponible y al
IGV (`baseGrav = total_gravada + gratuito`). Eso hacía que la factura **F001-13242** saliera
con base **312.52** (= 279.64 + 32.88) en vez de **279.64**, y además dejaba la fila
internamente inconsistente: base 312.52 + IGV 56.26 = 368.78 ≠ Total 329.98.

La base imponible correcta (Registro de Ventas interno y BD `vta_comprobante_cab`) es
**279.64**; el bonificado (32.88) va aparte en "Valor OP Gratuitas".

| | base | IGV | Valor OP Gratuitas | Total | base+IGV=Total |
|---|-----:|----:|-------------------:|------:|:--------------:|
| Antes (+gratuito) | 312.52 | 56.26 | 32.88 | 329.98 | NO (368.78) |
| Con el fix        | 279.64 | 50.34 | 32.88 | 329.98 | SÍ |

## Fix

En `armarFila`, la base y el IGV usan solo lo gravado (sin sumar el bonificado). El
bonificado se sigue declarando en "Valor OP Gratuitas".

```js
const baseGrav = anulado ? 0 : n2(c.total_gravada)   // ya NO suma gratuito
const igvGrav  = anulado ? 0 : n2(c.total_igv)
```

## Alcance verificado (doble revisión)

- **Solo 1 comprobante en noviembre tiene bonificado**: la factura F001-13242 (gratuito 32.88).
  Confirmado por dos vías: BD (`vta_comprobante_cab`, 1 fila con `total_gratuito>0`) y la propia
  propuesta de SUNAT (1 sola fila con "Valor OP Gratuitas" ≠ 0). El fix cambia **solo esa fila**.
- **No afecta a las notas de crédito** corregidas hoy: ninguna NC tiene bonificado, así que su
  base/IGV no cambia (siguen con BI/IGV en 0 y el importe en Dscto para las de periodo anterior).
- **Mejora el cuadre**: la factura queda base + IGV = Total, e igual al Registro de Ventas interno.
- Simulación de la lógica final (factura bonificada + NC) y `tsc --noEmit`: OK.

## Nota SUNAT

Frente a la propuesta de SUNAT (que trae 312.52), SUNAT mostrará el aviso **informativo** 114
("base menor que la propuesta") para esta factura. Es lo esperado: el bonificado no va en la
base y el archivo de reemplazo declara el valor correcto del contribuyente (279.64).
