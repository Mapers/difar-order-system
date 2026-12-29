# Donación (hoja en blanco): se pueden quitar items al editar (29/12/2026)

Al modificar un comprobante o nota de 3 items y dejar 2, no se podía guardar ("tenía 3 línea(s) y se intentan guardar
2"): el control del 20/12 comparaba cantidades y tomaba el item quitado a propósito como pérdida de datos.
Ahora solo bloquea si un item ya grabado sigue en pantalla sin producto identificado, e indica cuál. También cubre el
cambio de almacén con menos items. Sin cambios en backend ni SP: el guardado ya regenera ventas, kardex y asiento.

Pruebas: `node --experimental-strip-types --test lib/__tests__/hojaBlancoDetalle.test.mts`
