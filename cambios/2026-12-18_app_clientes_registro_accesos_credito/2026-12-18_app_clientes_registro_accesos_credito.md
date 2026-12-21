# Configuraciones → Accesos App Clientes

Fecha: 2026-12-18
Módulo: Configuraciones (`/dashboard/configuraciones`), sección **Accesos App Clientes**
Alcance: **Frontend (AWS Amplify, master)**. Usa las rutas `/api/cliente-app/admin/*` y los SP `sp_cliente_*` del backend, instalados en producción el 2026-12-18.

Detalle completo del backend y estado de la app de clientes:
- `difar-order-system-backend/cambios/2026-12-18_app_clientes_registro_accesos_credito/`
- `difar-order-system-backend/docs/cliente_app/ESTADO_APP_CLIENTES.md`

## 1. Pedido

Que administración apruebe o rechace a quienes piden entrar a la app de clientes (cliente.difar.click). La sección debe verse comparando sus datos con la ficha del cliente en el maestro.

## 2. Qué cambió

- **Nueva sección "Accesos App Clientes"** (`components/configuraciones/AccesosAppClientesSection.tsx`). La ven los roles con el menú Configuraciones (Gerente, Administrador AWS).
  - Filtros Pendientes (con contador), Con acceso y Todos, más búsqueda por RUC, razón social, nombre o celular.
  - Cada tarjeta muestra quién pide el acceso (nombre, cargo, celular, fecha) junto a la ficha del maestro: representante, teléfono, correo, dirección, condición, línea, vendedor y zona.
  - Acciones **Aprobar** y **Rechazar** (pendientes) y **Retirar acceso** (activos), con confirmación.
  - Aviso si el RUC no está en el maestro (Aprobar queda deshabilitado) y si el cliente ya tiene otros usuarios.
- `app/api/client.ts`: las rutas `cliente-app/admin` llevan la sesión.
- `app/dashboard/configuraciones/page.tsx`:
  - registra la sección;
  - **corrige el ancho en celular**: la página medía 552 px en una pantalla de 390 y afectaba a todas las secciones (`grid-cols-1` y `min-w-0`).

## 3. Verificación (local)

- Aprobar desde la UI muestra el aviso "Acceso aprobado".
- La vista "Con acceso" funciona.
- En celular, Configuraciones mide 390 px en Accesos, Líneas de Crédito y Comprobantes.
- Sin errores de consola. `next build` OK.

## 4. Archivos

- `components/configuraciones/AccesosAppClientesSection.tsx` (nuevo)
- `app/dashboard/configuraciones/page.tsx`
- `app/api/client.ts`
