import { publicApi } from "@/app/api/client";

/**
 * URL para mostrar un archivo guardado: las rutas del disco del backend ("/uploads/...") se completan con su
 * dominio; las que ya son URL completas (fotos del catálogo en S3) se usan tal cual.
 */
export function urlArchivo(ruta: string | null | undefined): string | null {
    if (!ruta) return null;
    return /^https?:\/\//i.test(ruta) ? ruta : `${publicApi}${ruta}`;
}
