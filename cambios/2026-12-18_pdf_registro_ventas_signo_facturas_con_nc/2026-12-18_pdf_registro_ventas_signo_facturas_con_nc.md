# 2026-12-18 — PDF Registro de Ventas: signo correcto en facturas con NC asociada

## Dónde

Comprobantes → Facturas y Boletas → **Exportar → Exportar a PDF** ("Registro de
Ventas"). Componente: `app/dashboard/comprobantes/Exportregistrobutton.tsx`.

## Problema (inconsistencia PDF vs Excel)

El export **PDF** mostraba en **negativo** las **facturas que tienen una NC
asociada** (`tipoNC` = `total` o `parcial`), cuando esas facturas son ventas y
su importe es **positivo** (la NC va en su propia línea aparte, en negativo).

- El **Excel** (`ExcelExportButton.tsx`) las mostraba **positivas en rojo** —
  correcto: usa el flag `negativo`/`hasNC` solo para el **color**.
- El **PDF** además **forzaba el signo** pasando `hasNC` a `fmtMoney(val, negative)`,
  que hace `-abs(val)`.

Efecto: en noviembre 2026, **13 facturas** (7 parciales + 6 totales; p. ej.
`F001-00013370` 556.32 / 656.46, `F001-00013336`, `F001-00013318`) salían en
negativo en el PDF. Además el PDF se contradecía: esas filas se dibujaban en
negativo pero la fila **TOTALES** las sumaba en positivo (usa `baseRow`, no
`fmtMoney`), así que las líneas no cuadraban con el total.

Las **NC reales** (tipo 07) salían bien en ambos (ya vienen negativas del SP;
ej. F002-00001129 = −520.41), y el **gran total** coincidía (S/ 157,041.81).
La diferencia era solo el **signo mostrado** en esas 13 filas.

## Causa

`negativo = c.tipoNC !== 'sin_nc'` es `true` tanto para las NC reales como para
las facturas-con-NC. Excel lo usa solo para pintar en rojo; el PDF, además de
pintar, invertía el signo con `fmtMoney(base, hasNC)`.

## Solución

En `Exportregistrobutton.tsx`, las 3 columnas de monto del bloque de
comprobantes ahora muestran el **valor con su signo real**, igual que el Excel
(el flag `negativo` se mantiene **solo para el color rojo**):

```diff
- fmtMoney(anulado ? 0 : base,   hasNC),
- fmtMoney(anulado ? 0 : igv,    hasNC),
- fmtMoney(anulado ? 0 : totalN, hasNC),
+ (anulado ? 0 : base).toFixed(2),
+ (anulado ? 0 : igv).toFixed(2),
+ (anulado ? 0 : totalN).toFixed(2),
```

Resultado: las NC reales siguen en negativo, las facturas-con-NC quedan en
positivo (rojo), las filas cuadran con TOTALES y **PDF = Excel**. No cambia la
fila de totales, ni el export de "notas", ni ningún otro reporte. `fmtMoney`
sigue usándose en el bloque "notas" y en la fila de totales.

## Relación

Va junto con el fix de backend del mismo día sobre el total de las NC
(`cambios/2026-12-18_fix_total_nc_registro_ventas/` en el repo backend). Aquí
solo se corrige la **presentación** del PDF; los montos vienen del SP ya
corregido.
