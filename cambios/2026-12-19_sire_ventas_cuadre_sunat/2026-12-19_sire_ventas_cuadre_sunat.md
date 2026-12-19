# SIRE Registro de Ventas — alinear TXT (PLE) y XLSX (Reemplazo) con la propuesta de SUNAT

**Fecha:** 2026-12-19
**Módulo:** Comprobantes → Exportar SIRE → Registro de Ventas (Archivo TXT PLE y Archivo de Reemplazo XLSX)
**Motivo:** La validación del RVIE 202611 en SUNAT devolvió inconsistencias (reportes funcional y paramétrico). Se contrastó el archivo generado contra la **propuesta oficial de SUNAT** (`PROPUESTA_DE_VENTAS.xlsx`) y el formato de reemplazo de referencia (`Reemplaza_VENTAS_ENERO.xlsx`).

## Diagnóstico (validado contra la propuesta de SUNAT)
1. **Bonificado:** SUNAT exige la **BI Gravada e IGV CON la operación gratuita incluida** y, además, declararla aparte en **"Valor OP Gratuitas"**. Ej. F001-13242: BI Gravada 312.52, IGV 56.26, Op. Gratuitas 32.88, Total 329.98. El export mandaba la base sin el gratuito y "Op. Gratuitas" en 0.
2. **Notas de Crédito:** las NC que modifican un comprobante de un **periodo anterior** deben ir con **BI Gravada = 0 e IGV = 0** (solo el Total negativo). Las del **mismo periodo** van con base/IGV negativos. El export ponía monto a todas. (En 202611: 13 NC de periodos pasados → 0, 14 del periodo → monto; coincide exacto con SUNAT.)
3. **Anuladas (estado 108):** SUNAT las quiere **listadas en cero**; el export las excluía (observación código 103).

## Cambios (solo front; la pantalla del registro NO cambia)
- `app/dashboard/comprobantes/GenerarSireMenu.tsx` → `armarFila`:
  - `biGravada = total_gravada + total_gratuito`, `igvIpm = total_igv + total_gratuito*0.18`.
  - `valorGratuitas = total_gratuito` (antes fijo en 0).
  - Helper `periodoDe()` + regla: NC con `ref_fecha` de periodo anterior → `biGravada` e `igvIpm` en 0.
  - El TXT y el XLSX se arman del mismo `armarFila`, así que ambos quedan corregidos.
- `app/utils/sunat.ts` → `EXPORTABLES`: se agrega `'108'` para incluir las anuladas (salen en cero por el flag `anulado`).

## Dependencia backend (ya desplegada en difar2025)
El SP `sp_ws_buscar_compr_emitidos_advance` **ahora devuelve la columna `total_gratuito`** (cambio aditivo, no altera valores existentes ni la pantalla). Documentado en el repo backend: `cambios/2026-12-19_fix_bonificado_base_igv_registro_ventas/`.

## Validación
Simulación de `armarFila` contra la data real del SP = propuesta de SUNAT, al céntimo:
- F001-13242: 312.52 / 56.26 / Op.Grat 32.88 / 329.98 ✅
- NC periodo pasado (F001-1721): 0 / 0 / −90.06 ✅
- NC periodo actual (F001-1726): −16.69 / −3 / −19.69 ✅
- Anulada (F001-13273): 0 / 0 / 0, listada ✅
- Conteo NC: 27 total = 13 en cero + 14 con monto (idéntico a SUNAT).
