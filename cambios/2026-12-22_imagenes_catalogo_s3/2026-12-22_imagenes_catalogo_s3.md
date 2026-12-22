# Imágenes catálogo (Configuraciones) — 22/12/2026

## Qué se pidió
Un mantenedor de fotos de productos dentro de **Configuraciones**, que guarde en la carpeta `catalogo/` del
bucket `difar-media` de AWS, para que el catálogo de clientes (cliente.difar.click y la app) muestre fotos.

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
- Backend (`main`, 22/12/2026): con `IMAGENES_S3_BUCKET` y la llave en su `.env`, guarda la foto en
  `difar-media/catalogo/<codigo>.<ext>` y devuelve `imagen_url` en el catálogo de clientes. Sin esas variables
  seguiría guardando en disco.
- AWS: bucket `difar-media` (Oregón, `us-west-2`) con lectura pública solo de `catalogo/*`. Detalle en el
  documento del mismo nombre en el repositorio del backend.
- Las fotos que ya estaban en el disco del backend se siguen viendo en la intranet; pasan a S3 cuando se vuelven a subir.

## Pruebas
- Navegador (Playwright, backend simulado): 23 verificaciones OK — listado, contadores, filtros, búsqueda,
  subir, error del servidor, archivo no permitido, quitar, paginación, URL de S3 y URL antigua de disco.
- `tsc`: sin errores nuevos. `next build`: OK. Pruebas unitarias: 57 OK.
- No probado: la subida completa desde la web desplegada contra el backend real.
