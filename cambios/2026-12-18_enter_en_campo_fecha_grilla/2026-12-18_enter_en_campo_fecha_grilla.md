# 2026-12-18 — Enter en el campo de fecha (VENCE) de la grilla de Contabilidad

## Problema

En la grilla **Detalle de la compra** (Registro de Compras) y demás grillas
contables, al estar en la casilla **VENCE** (`<input type="date">`) y presionar
**Enter**, el foco **no pasaba a la casilla de la derecha** (CON IGV). El resto de
casillas (texto, número, combos) sí avanzaban con Enter.

## Causa

El hook `useNavegacionEnter` escucha el `keydown` en **fase de burbuja** sobre el
contenedor de la grilla. En Chrome, el `<input type="date">` es un control
**segmentado** (día/mes/año) que procesa el Enter internamente y **no lo deja
burbujear** hasta el contenedor, así que el handler general nunca lo veía.

## Solución

`components/contabilidad/navegacion/useNavegacionEnter.ts`: se agrega un handler
dedicado `alTeclearFecha` registrado en **fase de captura** (`addEventListener(...,
true)`) que actúa **solo** sobre `input[type="date"]` dentro de la grilla:

- captura el Enter **antes** del manejo nativo del control de fecha,
- avanza a la casilla siguiente (o anterior con **Shift+Enter**) con la misma
  lógica del resto (`siguienteDe` / `enfocar`), incluida la creación de línea nueva
  si es la última casilla de la última fila (`alFinal`),
- hace `preventDefault` + `stopPropagation` para que el calendario nativo no se
  abra y para que el handler de burbuja **no avance una segunda vez**.

No cambia el comportamiento de las demás casillas. Tab y el mouse siguen igual.

## Alcance

Aplica a **todas** las grillas/formularios de Contabilidad que usan
`useNavegacionEnter` (Registro de Compras, etc.), porque el fix está en el hook
compartido.

## Verificación

- `tsc --noEmit`: sin errores de tipo en el hook.
- Manual: en Detalle de la compra, estando en VENCE, Enter pasa a CON IGV;
  Shift+Enter vuelve a LOTE.
