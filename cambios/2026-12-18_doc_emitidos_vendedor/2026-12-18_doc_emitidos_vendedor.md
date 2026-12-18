# Documentos Emitidos por Vendedor (front)

**Fecha:** 2026-12-18
**Origen Access:** pestaña *INFORMES DE VENDEDORES* › botón **DocEmitidos**.

## Qué es
Pantalla del reporte Access **DocEmitidos › Documentos1** ("Documentos emitidos por
vendedor"): lista los documentos emitidos por un vendedor en un rango de fechas, cada
uno con **provisión, amortización y saldo** (S/ y US$), agrupados por cliente y solo
los que tienen saldo ≠ 0. Con export a PDF y Excel.

> **Corrección:** la 1ª versión mostraba Fecha/Tipo/Serie/Número/Cliente leyendo
> `guia remision encabezado` (data histórica, sin movimiento actual). Se corrigió a
> la lógica real (tabla `kardex clientes`, con saldos). Ver doc del backend.

## Ubicación
- Menú: **Reportes › Ventas › Documentos Emitidos** (primero del grupo Ventas;
  equivale a la pestaña Access "Informes de Vendedores").
- Ruta: `/dashboard/reportes/doc-emitidos`.
- Archivo: `app/dashboard/reportes/doc-emitidos/page.tsx`.

### Cómo se hace visible el menú (3 piezas, todas necesarias)
1. **`difar2025.menus`** id 99, id_padre 5 (Reportes), orden 10 — el ítem en sí.
2. **`difar2025.rol_menu`**: id 99 vinculado a los **roles 1,2,3,5,6,7** (los mismos
   que ven "Ventas Totales"/"Ventas por Vendedor"). El menú del usuario se arma por
   ROL vía `sp_obtener_menus_usuario`, así que sin esta fila el ítem NO aparece para
   nadie. **Nota:** los menús se cargan al **iniciar sesión**; tras vincular el rol
   hay que **cerrar sesión y volver a entrar** para que se refresque.
3. **Agrupación visual del sidebar** (`hooks/useMenuItems.ts`, `GRUPOS_REPORTES`):
   la ruta `/dashboard/reportes/doc-emitidos` se agregó al grupo **Ventas** como
   primer ítem. Si no estuviera mapeada, caería en "Otros reportes". No crea niveles
   nuevos: usa los grupos (Cobranza/Ventas/Inventario) que ya existen.

## Diseño
**Hereda del módulo de Contabilidad** (Informes Contables): reutiliza los mismos
componentes presentacionales y la misma estructura de tarjeta/cabecera/tabla:
- `components/contabilidad/informes/TablaInforme` (tabla + totales).
- `components/contabilidad/informes/ExportarPdfInforme` y `ExportarExcelInforme`.
- `components/contabilidad/informes/AvisoInforme` y `formato` (`fmtFecha`).

El filtro propio (selector de vendedor + rango de fechas) va en la cabecera, al
estilo de `FiltrosPeriodo`.

**Agrupado por cliente** (vía `grupos`/`GrupoInforme`, igual que los reportes Access),
tanto en la tabla web como en el PDF y el Excel:
- Cabecera de grupo: `RUC  Nombre - Razón Social · Zona · Tel · Dirección`.
- Filas: **Emisión, Vcto, Doc, Nro Doc, M, Provisión, Amortización, Saldo S/., Saldo US$**.
- **Subtotal por cliente** y **total general** al pie (las de monto con total).

KPIs: Documentos y Saldo total (S/).

## Datos
- Vendedores: `GET /usuarios/listar/vendedores`.
- Reporte: `POST /reportes/docs-emitidos` con `{ vendedor, desde, hasta }`.

### Token de sesión (importante)
El endpoint del backend exige sesión (`crearRequiereSesion`). El front solo adjunta
el `Authorization: Bearer` a las rutas listadas en `RUTAS_CON_SESION`
(`app/api/client.ts`). Se **agregó `reportes/docs-emitidos`** a esa lista; sin ese
cambio el reporte devolvía **401 "Inicia sesión para ver los documentos emitidos."**.

## Backend asociado
Ver `integ-back/cambios/2026-12-18_doc_emitidos_vendedor/` (SP
`sp_ws_docs_emitidos_vendedor_difar` + endpoint `POST /api/reportes/docs-emitidos`,
controlador y ruta propios).

## Despliegue
- Front: **AWS Amplify**, redespliega solo al push a `master`.
- Backend: pipeline, redespliega solo al push a `main`.

## Commits
- `dcb7eff` — pantalla nueva.
- `cc57a07` — agrupación en el grupo Ventas (`useMenuItems.ts`).
- `a6a02c6` — token de sesión para `/reportes/docs-emitidos` (`client.ts`).
