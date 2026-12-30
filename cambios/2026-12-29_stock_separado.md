# Stock separado por los pedidos (29/12/2026)

- Los topes de cantidad usan lo **disponible** (stock menos lo separado por otros pedidos). Texto: "Disponible: 4 · Stock: 8 · Separado: 4".
- Al registrar o editar un pedido, si el backend lo rechaza por stock se muestra el motivo (antes no se avisaba al registrar).
- El aviso de stock al facturar indica qué pedido separó las unidades.
- Hoja en blanco y salidas de almacén muestran lo disponible de cada lote.

Requiere el backend de `cambios/2026-12-29_stock_separado`.
