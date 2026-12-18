# Documentos Emitidos por Vendedor (front)

**Fecha:** 2026-12-18
**Origen Access:** pestaña *INFORMES DE VENDEDORES* › botón **DocEmitidos**.

## Qué es
Nueva pantalla que lista los documentos emitidos (facturas, boletas y notas de
crédito) por un vendedor en un rango de fechas, con export a PDF y Excel.

## Ubicación
- Menú: **Reportes › Documentos Emitidos** (equivale a la pestaña Access
  "Informes de Vendedores", donde ya viven "Ventas por Vendedor" y "Metas por
  Vendedor"). Registro en `difar2025.menus` id 99, id_padre 5, orden 10.
- Ruta: `/dashboard/reportes/doc-emitidos`.
- Archivo: `app/dashboard/reportes/doc-emitidos/page.tsx`.

## Diseño
**Hereda del módulo de Contabilidad** (Informes Contables): reutiliza los mismos
componentes presentacionales y la misma estructura de tarjeta/cabecera/tabla:
- `components/contabilidad/informes/TablaInforme` (tabla + totales).
- `components/contabilidad/informes/ExportarPdfInforme` y `ExportarExcelInforme`.
- `components/contabilidad/informes/AvisoInforme` y `formato` (`fmtFecha`).

El filtro propio (selector de vendedor + rango de fechas) va en la cabecera, al
estilo de `FiltrosPeriodo`. Columnas: Fecha, Tipo, Serie, Número, Cliente.

## Datos
- Vendedores: `GET /usuarios/listar/vendedores`.
- Reporte: `POST /reportes/docs-emitidos` con `{ vendedor, desde, hasta }`.

## Backend asociado
Ver `integ-back/cambios/2026-12-18_doc_emitidos_vendedor/` (SP
`sp_ws_docs_emitidos_vendedor_difar` + endpoint). El SP ya está en `difar2025`;
el endpoint requiere despliegue/reinicio del backend.
