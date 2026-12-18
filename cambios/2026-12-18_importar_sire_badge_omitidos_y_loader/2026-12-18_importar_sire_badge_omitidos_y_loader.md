# 2026-12-18 — Importar Compras SIRE: badge "No se grabará" + loader de progreso

Pantalla: **Contabilidad → Importar Compras SIRE**
(`app/dashboard/contabilidad/importar-compras-sire/`).

## 1. Badge "No se grabará" en los ya registrados

### Contexto
Al dar **Importar**, el motor `sp_ws_sire_compras_cargar` graba todo el lote en
una transacción. Cada INSERT excluye los **rechazados** (`motivo_rechazo`) y
salta con `NOT EXISTS` los documentos **ya registrados** antes (aviso
*"Documento ya registrado antes sin carSIRE: se omiten los demás pasos"*), para
no duplicar (igual que el Access). Las pestañas Todas/Solo rechazos/Solo avisos
son solo filtros de vista; no cambian lo que se sube.

Hay **6 tipos de aviso**; **solo uno** implica que el documento no se graba (el de
"ya registrado"). Los otros 5 son advertencias y sí se graban.

### Cambio
En la tabla de comprobantes, las filas cuyo aviso es "ya registrado" muestran un
badge ámbar **"No se grabará"** (ícono `Ban`), con tooltip explicando que se
omite para no duplicar. Detección: `seOmite(f) = /ya registrad/i.test(f.aviso)`.
Solo marca ese tipo; los demás avisos quedan como antes.

## 2. Loader de progreso animado al importar

### Contexto
Antes, "Importar" solo mostraba un spinner con "Importando…". El usuario pidió un
loader que vaya mostrando los registros que se suben, con transiciones.

Nota técnica: el backend graba en **una sola llamada atómica** (un `COMMIT` al
final del SP); no envía progreso registro por registro. Por eso el loader es
**ilustrativo**: recorre los pasos reales del motor y la lista de comprobantes
mientras el servidor procesa, y se cierra con el **resultado real** (nunca marca
"listo" algo que el servidor no confirmó).

### Cambio
Nuevo componente **`ProgresoImportarSire.tsx`** (mismo patrón que
`ProgresoAceptar.tsx` de Planillas): ventana con cabecera y barra de avance,
los **7 pasos reales** del motor (proveedores → encabezado → detalle → registro
de compras → kardex proveedores → mayor auxiliar → inventarios) con íconos,
línea de tiempo, spinner/ping y check al completar; y una **lista de
comprobantes** que se van marcando (verde = grabado, ámbar `Ban` = omitido por
ya registrado). Estados: `grabando` / `listo {grabados, omitidos}` / `error`.

Integración en `page.tsx`:
- Estado `progreso: EstadoProgresoSire | null`.
- `correr(true)` abre la ventana (`grabando`), y con la respuesta real pasa a
  `listo` (grabados = no-rechazados − omitidos) o `error` (sin tocar nada).
- `filasProgreso` = comprobantes no rechazados mapeados, con `omite` por fila.
- El **modal de resumen** detallado ahora se condiciona con `!progreso`: aparece
  recién al cerrar la ventana de progreso (flujo: animación → "Listo" → resumen).

## Alcance / seguridad
- Solo front; **no toca el motor** `sp_ws_sire_compras_cargar` ni ningún SP.
- El loader no cambia qué se graba; es presentación. El badge tampoco altera la
  lógica (es visual, derivado del aviso que ya calcula el preview).
- Typecheck limpio. Despliegue de front (master).

## Archivos
- `app/dashboard/contabilidad/importar-compras-sire/ProgresoImportarSire.tsx` (nuevo).
- `app/dashboard/contabilidad/importar-compras-sire/page.tsx` (badge + estado + loader + gate del resumen).
