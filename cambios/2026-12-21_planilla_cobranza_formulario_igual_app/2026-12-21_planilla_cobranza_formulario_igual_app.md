# Planilla de Cobranza (vendedor): formulario de registro igual al de la app

Fecha: 2026-12-21
Módulo: Contabilidad → Planilla de Cobranza, pestaña "Nueva planilla" (`/dashboard/contabilidad/planilla-cobranza`)
Alcance: **Frontend (AWS Amplify, master)**. **Cero cambios en backend y en Stored Procedures.**
Referencia: app de vendedores (`difar-app-flutter`, `main` `7f27263`, `nueva_planilla.dart`).

## 1. Pedido

Homologar en la web el formulario "Nuevo registro" de la planilla con el de la app de vendedores:
mismos campos, mismas validaciones, mismos avisos y el mismo comportamiento.

## 2. Qué cambió

### 2.1 Formulario "Nuevo registro" (nuevo `FormularioRegistro.tsx`)
Reemplaza al formulario que estaba escrito dentro de `SeccionVendedor.tsx`. Es un port del formulario de la app:

- **Datos del documento:** cliente, T/D, serie, número e importe. El botón "Documentos" carga una factura del kardex
  y propone como importe cobrado lo que falta cobrar.
- **¿Cómo se realizó el pago?** Depósito / Yape o Efectivo.
- **¿Quién hizo el depósito?** El cliente o el vendedor (obligatorio en depósitos).
- **Comprobantes de pago:** se suben una o varias fotos o un PDF; banco, fecha, N° de operación e importe se leen del
  voucher y quedan con candado. Lo que no se pudo leer se completa a mano (diálogo "No pudimos leer todo el voucher").
- **Varios vouchers en un cobro:** hasta 10; se genera un registro por depósito (diálogo "Se generarán N registros").
  Una hoja repetida del mismo voucher no se agrega.
- **Voucher ya usado en la planilla:** se ofrece como voucher compartido con lo que le queda.
- **Efectivo:** recibo de cuenta (buscado o escrito), hasta 3 fotos del recibo, y la pregunta de si el mismo recibo
  pagó otra factura del mismo cliente.
- **Excedente del depósito:**
  - "Agregar y usar S/ X en otra factura": abre el siguiente registro con el mismo voucher.
  - Excedente no aplicable: solo sobrantes de hasta S/ 0.50; va con observación para Contabilidad al enviar.
  - Si el depósito es del vendedor, el sobrante debe aplicarse antes de enviar.
- **Errores del servidor:** el motivo queda dentro del formulario y no se pierde lo escrito.

### 2.2 Flujo de la planilla (`SeccionVendedor.tsx`)
- Paneles **"Saldo de vouchers por asignar"** y **"Saldo dejado en depósitos"**, con "Usar en otra factura",
  marcar como excedente no aplicable y dejarlo en el depósito.
- Al eliminar un registro, si su voucher ya no respalda ningún otro, se descarta del saldo por asignar.
- **Cerrar y enviar:** bloqueo "Falta aplicar saldo" cuando queda saldo del vendedor sin aplicar; la confirmación
  lista los excedentes no aplicables y envía la observación para Contabilidad.
- Pie: "Documentos" y "Cobrado", con "Cancelar" y "Cerrar y enviar". **Se quitó el botón "Vista previa"** de este pie
  (la app no lo tiene).

### 2.3 Ajustes para quedar igual a la app
- **Fecha del depósito:** se elige en un calendario; muestra `dd/mm/aaaa`, "—" si está vacía y candado si se leyó del voucher.
- **Selector de documentos** (solo en la planilla): un clic en la factura la elige y cierra; ya no hay botón
  "Usar documento". Los documentos ya cobrados van al final, no se pueden elegir y muestran en qué planilla se cobraron.
  La pantalla *cliente-cobranza*, que usa la misma ventana, no cambia.
- **"Cambiar" cliente:** abre el buscador sin borrar el cliente ni el documento; se reemplazan recién al elegir otro.
  Enlace "Mantener a [cliente]" para volver atrás.

### 2.4 Lógica compartida (`lib/registroPlanilla.ts`)
Reglas del formulario como funciones puras (validación, reparto del cobro entre depósitos, excedentes, voucher
compartido, rango de fechas), con sus pruebas.

## 2.5 Segunda auditoría app ↔ web (14 diferencias corregidas)

Una segunda revisión línea por línea no encontró diferencias graves, pero sí 14 menores. Se corrigieron todas:

1. **Buscar recibo por número:** se encuentra con guion (`B-34752`), como se ve en pantalla.
2. **Planilla en curso:** sigue abierta, con su saldo por asignar y sus marcas "No aplicable", aunque el vendedor vaya a
   otro módulo y vuelva (se pierde al recargar la página, igual que al cerrar la app).
3. **Errores sin mensaje del servidor:** mismos textos que la app (sin conexión, archivos muy pesados, error interno,
   sesión expirada). Nueva función `motivoError`.
4. **Error al enviar:** solo la primera línea del mensaje, sin título.
5. **Ventana de recibos:** rehecha como la app. Un toque en el recibo muestra sus documentos y un toque en el documento
   lo importa; título "Documento que se liquida", línea "Saldo del documento", moneda del recibo y mensajes de error
   ("No se pudieron cargar tus recibos.", "No se pudo cargar el recibo.", "Este recibo no tiene documentos.").
6. **Documento del recibo importado:** se muestra el que manda el servidor (`documento_completo`).
7. **Tope de 10 vouchers:** ya no se recorta ni se avisa; el botón se deshabilita al llegar a 10.
8. **Subir mientras se leen vouchers:** el botón queda bloqueado hasta terminar la lectura.
9. **Fotos del recibo de efectivo:** con varias a la vez se pregunta "¿Las unes en una sola imagen…?" ("Por separado" /
   "Unir en una"), botón "Unir varias fotos", y la foto se abre en grande con "Escribir / resaltar" (texto movible y
   editable, resaltador, deshacer) y "Quitar". Nuevo `EditorComprobante.tsx`.
10. **Aviso de envío:** "Planilla N enviada al administrador." (un solo texto).
11. **Total "Documentos" del pie:** se calcula como la app (cliente + tipo + serie + número; cuenta el primer importe).
    Nueva función `totalDocumentosPlanilla`.
12. **Rótulos:** sin "Total cobrado" en la cabecera; pie "Documentos S/ …" y "Cobrado S/ …" en línea.
13. **Selector de documentos (planilla):** sin "Reintentar", contador ni "Cancelar"; busca por serie-número y tipo;
    el error muestra el motivo del servidor.
14. **Guardado sin respuesta del registro:** si además falla la relectura, sale el diálogo "No se pudo agregar todo".

## 3. Diferencias que se mantienen (por plataforma)
- El formulario va en la página, no en hoja inferior.
- Los vouchers se suben como archivo; no hay cámara ni escáner.
- Mientras se llena un registro, los botones "Usar en otra factura" de los paneles quedan deshabilitados.
- En el editor de la foto el zoom es con botones (+ / −) en lugar de los dedos.

## 4. Verificación
- Auditoría línea por línea app ↔ web (campos, validaciones, avisos).
- Pruebas unitarias: `node --experimental-strip-types --test lib/__tests__/*.test.mts` → 57 pasan.
- `tsc --noEmit`: sin errores nuevos (se mantienen los 54 previos del repo, ninguno en estos archivos).
- `next build`: compila.
- Recorrido completo en navegador con backend simulado (más de 70 comprobaciones): validación vacía, documento del kardex,
  voucher incompleto, titular, excedente, rechazo del servidor, voucher compartido, efectivo y recibo en otra factura,
  varios vouchers, saldo por asignar, bloqueo de envío, eliminar con descarte y envío con excedente no aplicable.
- **Pendiente:** prueba contra el backend real con una planilla de verdad.

## 5. Archivos
- `components/contabilidad/planilla-cobranza/FormularioRegistro.tsx` (nuevo)
- `components/contabilidad/planilla-cobranza/SeccionVendedor.tsx`
- `components/contabilidad/planilla-cobranza/SeleccionarDocumentoModal.tsx`
- `components/contabilidad/planilla-cobranza/Minitabla.tsx`
- `app/hooks/usePlanillaCobranza.ts`
- `app/types/planilla-types.ts`
- `components/contabilidad/planilla-cobranza/EditorComprobante.tsx` (nuevo)
- `components/contabilidad/planilla-cobranza/SeleccionarReciboModal.tsx`
- `app/dashboard/contabilidad/planilla-cobranza/page.tsx`
- `lib/registroPlanilla.ts` (nuevo), `lib/conciliacionPlanilla.ts`
- `lib/__tests__/registroPlanilla.test.mts` (nuevo), `lib/__tests__/conciliacionPlanilla.test.mts`

Commits: `d6a3f03`, `70c08cd`, `af99f3c`.
