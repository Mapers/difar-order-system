# Hoja en Blanco / Donación: flete como ítem + consistencia de datos al editar

Fecha: 2026-12-20
Módulo: Comprobantes → Hoja en Blanco / Donación (`HojaEnBlanco.tsx`)
Alcance: **Frontend (AWS Amplify, master)** + **Backend controlador (main)**. **Cero cambios en Stored Procedures.**

## 1. Problema reportado

1. **Pérdida de datos al editar.** Al reabrir un comprobante y volver a grabar, podían perderse líneas del detalle.
2. **Flete.** Se solicitó agregar el flete como un **ítem adicional editable** (clic → se agrega → se coloca el monto).

## 2. Causa raíz de la pérdida de datos

El guardado (`sp_ws_hoja_blanco_guardar`) hace un **reemplazo completo** del detalle al editar:

```
DELETE FROM `guia remision detalle` WHERE Ide = v_ide;
INSERT ... SELECT ... FROM JSON_TABLE(p_detalle ...)
```

Es decir, lo que no viaja en el JSON **desaparece**. El front descarta al grabar toda línea sin `idArticulo`:

```ts
const lineas = detalle.filter((l) => l.idArticulo)   // handleGuardar
```

Y al abrir un comprobante, `idArticulo` se tomaba tal cual de la base. Las líneas **heredadas de Access** guardaron solo el **código** del artículo (`CodigoArticulo`) sin `idArticulo`. Resultado: al reabrir, esas líneas llegaban sin `idArticulo` → el front las descartaba → al grabar, el `DELETE` ya las había borrado → **línea perdida y total alterado**.

**Universo real en producción (difar2025):** exactamente **1 línea** afectada — comprobante **Ide 111**, serie 0800, `CodigoArticulo=100100001`, `idArticulo NULL` (resuelve a IdArticulo 1 "AEROSOLVAN JARABE X 120 ML."). El resto de columnas no gestionadas por el formulario (Descto1/2, galpón, fórmula, situación, etc.) está **vacío** en todos los comprobantes editables. La única otra dato heredado es un texto libre `Servicios="sifacox 200"` en esa misma línea (el formulario web no modela ese campo; la línea conserva su identidad de artículo real).

## 3. Solución

### 3.1 Backend — recuperación de `idArticulo` por código (controlador, sin tocar SPs)
`controllers/hojaBlancoController.js` → `obtener`: tras leer el detalle, para toda línea con
`idArticulo` nulo pero con `CodigoArticulo`, se recupera `IdArticulo`/`NombreItem` desde
`difar2025.marticulos` por `Codigo_Art` (una sola consulta `IN (?)`). Así la línea viaja
completa al front y ya no se descarta al grabar. **No se modificó ningún Stored Procedure.**

### 3.2 Frontend — guardián de consistencia al editar
`HojaEnBlanco.tsx`:
- Al **abrir** se guarda cuántas líneas con artículo se cargaron (`lineasAlAbrir`).
- Al **grabar** una edición, si se fueran a enviar **menos** líneas de las que se abrieron,
  **no se graba** y se avisa (evita perder líneas silenciosamente). Red de seguridad adicional
  al fix del backend.

### 3.3 Frontend — flete como ítem adicional
- Botón **"Agregar flete"** junto a "Agregar otro item".
- Inserta una línea de servicio ya lista reutilizando el **artículo existente**:
  - `IdArticulo 1573`, `Codigo_Art 990000009`, "FLETE", `TipoExistencia 99` (servicio).
  - Afecto a IGV, cantidad 1, **monto (PU) editable**, cuenta de ventas `7010101` (la del artículo), sin lote.
- Fluye por el **guardado y la centralización existentes** sin cambios:
  - `sp_ws_hoja_blanco_centralizar` solo inserta en el kardex de inventario los artículos con
    `tipo de existencias.Kardex = 0`. El flete es servicio (`Kardex = 1`) → **no mueve stock**;
    solo suma a la venta, el IGV y el asiento contable.
- Solo se permite **un** flete por comprobante. Al reabrir, la línea se reconoce por su código y
  se muestra como flete (ícono de camión, sin lote).

## 4. Verificación
- `tsc --noEmit`: sin errores en `HojaEnBlanco.tsx`.
- `node --check` del controlador: OK.
- Consulta real: `CodigoArticulo 100100001` → `IdArticulo 1` (la línea de Ide 111 ya carga completa).
- Flete: artículo 1573/990000009 confirmado como servicio (TipoExistencia 99), cuenta ventas 1827 = 7010101.

## 5. Archivos
- `wt/integ-back/controllers/hojaBlancoController.js` (función `obtener` + helper `queryRows`).
- `wt/integ-front/components/tomar-pedido-hoja-blanco/HojaEnBlanco.tsx`.
