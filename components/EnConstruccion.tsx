import { Construction } from "lucide-react"

/**
 * "Sector en construcción" (23/12/2026): el backend responde 503 con `en_construccion: true` mientras el SQL de una
 * función nueva no esté instalado en la base. La pantalla muestra este aviso en vez de un error.
 */
export const esEnConstruccion = (e: unknown): boolean =>
    (e as { response?: { data?: { en_construccion?: boolean } } })?.response?.data?.en_construccion === true

export default function EnConstruccion({ titulo, detalle }: { titulo?: string; detalle?: string }) {
    return (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed bg-muted/30 px-6 py-16 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
                <Construction className="h-7 w-7" aria-hidden />
            </span>
            <p className="text-lg font-semibold text-foreground">{titulo ?? "Sector en construcción"}</p>
            <p className="max-w-md text-sm text-muted-foreground">{detalle ?? "Esta función se habilitará próximamente."}</p>
        </div>
    )
}
