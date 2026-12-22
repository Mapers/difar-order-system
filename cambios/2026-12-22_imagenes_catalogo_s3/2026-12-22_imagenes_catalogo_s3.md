# Imágenes catálogo (Configuraciones) — 22/12/2026

## Qué se pidió
Un mantenedor de fotos de productos dentro de **Configuraciones**, que guarde en la carpeta `catalogo/` del
bucket `difar-imagenes` de AWS, para que el catálogo de clientes (cliente.difar.click y la app) muestre fotos.

## Qué cambia en la web
- Nueva sección **Configuraciones → Imágenes Catálogo** (`components/configuraciones/ImagenesCatalogoSection.tsx`):
  lista de productos (una fila por código) con miniatura, buscador por código/nombre/laboratorio, filtros
  *Todos / Sin foto / Con foto* con contadores y paginación de 20. Desde cada fila se sube, cambia o quita la foto.
- Reutiliza la ventana de foto que ya existía en *Lista de precios por lote* (`ArticuloImagenModal`) y los mismos
  servicios (`/articulos/imagenes`, `/articulos/:codigo/imagen`): la foto es la misma en las dos pantallas.
- `lib/urlArchivo.ts`: las fotos de S3 llegan como URL completa y se usan tal cual; las antiguas del disco del
  backend (`/uploads/...`) se siguen completando con el dominio del backend. Se usa en el modal y en la tabla
  de *Lista de precios por lote*.

## De qué depende
- Backend, rama `feature/imagenes-catalogo-s3`: guarda en S3 cuando el servidor tiene `IMAGENES_S3_BUCKET` y las
  llaves; si no, sigue guardando en disco como antes. Además devuelve `imagen_url` en el catálogo de clientes.
- Sin ese backend la sección igual funciona, pero la foto queda en el disco del servidor.

## Pruebas
- Navegador (Playwright, backend simulado): 23 verificaciones OK — listado, contadores, filtros, búsqueda,
  subir, error del servidor, archivo no permitido, quitar, paginación, URL de S3 y URL antigua de disco.
- `tsc`: sin errores nuevos. `next build`: OK.
- No probado contra el backend real ni contra S3 real.
