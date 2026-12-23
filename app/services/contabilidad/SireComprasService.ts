import apiClient from '@/app/api/client'

/**
 * Importar Compras SIRE (RCE) — versión web del formulario Access PROV_transfcomprasSIRE.
 * El front lee el archivo (.txt de SUNAT o .xlsx editado), lo mapea al esquema SIRE y manda
 * las filas como JSON; el backend las carga al staging, valida (semáforo rechazo/aviso),
 * permite editar en línea y luego SIMULA (ROLLBACK) o GRABA (COMMIT).
 * Backend: /api/contabilidad/sire-compras (sesión + permiso del menú).
 */

/** Fila mapeada del archivo SIRE, lista para el backend (claves = columnas de sire_compras_stg). */
export interface FilaSireCompra {
    fila_excel: number
    ruc: string; razon_social_emp: string; periodo: string; car_sunat: string
    fecha_emision: string; fecha_vcto: string
    tipo_cp: string; serie_cdp: string; anio_dua: string; nro_cp: string; nro_final: string
    tipo_doc_ident: string; nro_doc_ident: string; razon_social_prov: string
    bi_gravado_dg: number; igv_dg: number; bi_gravado_dgng: number; igv_dgng: number
    bi_gravado_dng: number; igv_dng: number; valor_adq_ng: number; isc: number; icbper: number
    otros_trib: number; total_cp: number; moneda: string; tipo_cambio: number
    fecha_emision_mod: string; tipo_cp_mod: string; serie_cp_mod: string; nro_cp_mod: string
}

/** Fila de la vista previa validada (vw_sire_compras_docs). */
export interface FilaPreview {
    stg_id: number; car_sire: string | null; ruc_prov: string | null; razon_prov: string | null
    tipo_doc: string | null; serie: string | null; nro: string | null; fecha: string | null
    mes: string | null; anio: string | null; moneda: string | null
    tc_uso: number | null; total: number | null; tasa: number | null; icbper: number | null
    motivo_rechazo: string | null; aviso: string | null
    /** true si el comprobante ya está en el Registro de Compras (se omitirá al importar). */
    ya_registrado?: boolean
    [k: string]: unknown
}
export interface Contadores { ok: number; avisos: number; rechazos: number; total: number; ya_registrados?: number }
export interface Preview { sesion: string; filas: FilaPreview[]; contadores: Contadores; origen?: 'txt' | 'xlsx' }

export interface ProveedorOpcion { Codigo: string; RUC: string; Nombre: string; Proveedor: string }
export interface CuentaOpcion { Cod_Contab: string; Descricpion: string; IdCtaContable?: number }
export interface Catalogos { cuentas: CuentaOpcion[]; condiciones: unknown[]; ctaDefecto: string }

export interface ResumenItem { concepto: string; valor: string }
export interface Rechazo { stg_id: number; car_sire: string; nivel: 'RECHAZADO' | 'AVISO'; motivo: string }
export interface Descuadre { car_sire: string; grupo: string; cargos: number; abonos: number }
export interface Resultado { sesion: string; grabado: boolean; resumen: ResumenItem[]; rechazos: Rechazo[]; descuadres: Descuadre[] }

/** Un registro del histórico de cargas (sin el binario). */
export interface HistItem {
    id: number; nombre_archivo: string; origen: 'txt' | 'xlsx' | 'xls'
    total_comprobantes: number; total_importe: number | null; cuenta_gasto: string | null
    anio: string | null; motivo: string | null; estado: string | null; archivo_bytes: number | null
    id_usuario_crea: number | null; usuario_crea: string | null; fecha_crea: string | null
    id_usuario_modifica: number | null; usuario_modifica: string | null; fecha_modifica: string | null
}
/** El binario (base64) de una carga del histórico, para volver a visualizar. */
export interface HistArchivo { id: number; nombre_archivo: string; origen: string; mime: string | null; archivo_bytes: number | null; archivo_b64: string }
/** Payload para registrar una carga en el histórico (tras importar). */
export interface GuardarHistPayload {
    sesion?: string; nombre: string; origen: 'txt' | 'xlsx' | 'xls'; mime?: string
    total?: number; importe?: number; cuenta?: string; anio?: string | number; motivo?: string; archivoB64: string
}

/** Lee un File a base64 (sin el prefijo data:). Soporta binarios grandes por bloques. */
export async function archivoABase64(f: File): Promise<string> {
    const buf = new Uint8Array(await f.arrayBuffer())
    let bin = ''
    const CH = 0x8000
    for (let i = 0; i < buf.length; i += CH) bin += String.fromCharCode(...buf.subarray(i, i + CH))
    return btoa(bin)
}
/** Reconstruye un File desde base64 (para volver a cargar una carga del histórico). */
export function base64AArchivo(b64: string, nombre: string, mime?: string): File {
    const bin = atob(b64)
    const buf = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i)
    return new File([buf], nombre, { type: mime || 'application/octet-stream' })
}

// ---- Lectura del archivo (POSICIÓN fija del esquema SIRE RCE; la cabecera solo se detecta y se salta) ----
// 0-based, según el orden estándar de la propuesta SIRE (ver docs/sire_compras_import/mapeo_columnas.md).
const POS = {
    ruc: 0, razon_social_emp: 1, periodo: 2, car_sunat: 3, fecha_emision: 4, fecha_vcto: 5,
    tipo_cp: 6, serie_cdp: 7, anio_dua: 8, nro_cp: 9, nro_final: 10, tipo_doc_ident: 11,
    nro_doc_ident: 12, razon_social_prov: 13, bi_gravado_dg: 14, igv_dg: 15, bi_gravado_dgng: 16,
    igv_dgng: 17, bi_gravado_dng: 18, igv_dng: 19, valor_adq_ng: 20, isc: 21, icbper: 22,
    otros_trib: 23, total_cp: 24, moneda: 25, tipo_cambio: 26, fecha_emision_mod: 27,
    tipo_cp_mod: 28, serie_cp_mod: 29, nro_cp_mod: 31, // 30 = COD. DAM O DSI (se omite)
} as const

const norm = (v: unknown) => String(v ?? '').trim().toLowerCase()
const txt = (v: unknown) => String(v ?? '').trim()

const numero = (v: unknown): number => {
    if (v === null || v === undefined || v === '') return 0
    let s = String(v).trim().replace(/\s/g, '')
    if (s.includes(',') && s.includes('.')) s = s.replace(/,/g, '')        // 1,234.56 -> 1234.56
    else if (s.includes(',') && !s.includes('.')) s = s.replace(',', '.')   // 1234,56  -> 1234.56
    const n = Number(s)
    return Number.isFinite(n) ? n : 0
}

/** Fecha a ISO yyyy-mm-dd (acepta Date, 'dd/mm/aaaa' o 'aaaa-mm-dd'); vacío -> ''. */
const fechaIso = (v: unknown): string => {
    if (v === null || v === undefined || v === '') return ''
    if (v instanceof Date && !isNaN(v.getTime())) return v.toISOString().slice(0, 10)
    const s = String(v).trim()
    let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)                       // dd/mm/aaaa
    if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
    m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)                              // aaaa-mm-dd
    if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
    return ''
}

function mapearFila(celdas: unknown[], fila_excel: number): FilaSireCompra {
    const c = (i: number) => celdas[i]
    return {
        fila_excel,
        ruc: txt(c(POS.ruc)), razon_social_emp: txt(c(POS.razon_social_emp)), periodo: txt(c(POS.periodo)),
        car_sunat: txt(c(POS.car_sunat)), fecha_emision: fechaIso(c(POS.fecha_emision)), fecha_vcto: fechaIso(c(POS.fecha_vcto)),
        tipo_cp: txt(c(POS.tipo_cp)), serie_cdp: txt(c(POS.serie_cdp)), anio_dua: txt(c(POS.anio_dua)),
        nro_cp: txt(c(POS.nro_cp)), nro_final: txt(c(POS.nro_final)), tipo_doc_ident: txt(c(POS.tipo_doc_ident)),
        nro_doc_ident: txt(c(POS.nro_doc_ident)), razon_social_prov: txt(c(POS.razon_social_prov)),
        bi_gravado_dg: numero(c(POS.bi_gravado_dg)), igv_dg: numero(c(POS.igv_dg)),
        bi_gravado_dgng: numero(c(POS.bi_gravado_dgng)), igv_dgng: numero(c(POS.igv_dgng)),
        bi_gravado_dng: numero(c(POS.bi_gravado_dng)), igv_dng: numero(c(POS.igv_dng)),
        valor_adq_ng: numero(c(POS.valor_adq_ng)), isc: numero(c(POS.isc)), icbper: numero(c(POS.icbper)),
        otros_trib: numero(c(POS.otros_trib)), total_cp: numero(c(POS.total_cp)), moneda: txt(c(POS.moneda)) || 'PEN',
        tipo_cambio: numero(c(POS.tipo_cambio)), fecha_emision_mod: fechaIso(c(POS.fecha_emision_mod)),
        tipo_cp_mod: txt(c(POS.tipo_cp_mod)), serie_cp_mod: txt(c(POS.serie_cp_mod)), nro_cp_mod: txt(c(POS.nro_cp_mod)),
    }
}

const esCabecera = (f: unknown[]) => norm(f[POS.ruc]) === 'ruc' || norm(f[POS.total_cp]).startsWith('total')
const esDato = (f: unknown[]) => !!(txt(f[POS.serie_cdp]) || txt(f[POS.tipo_cp]) || txt(f[POS.car_sunat]))

function desdeMatriz(filas: unknown[][]): FilaSireCompra[] {
    const iCab = filas.findIndex(esCabecera)
    const datos = filas.slice(iCab >= 0 ? iCab + 1 : 0).filter(esDato)
    if (!datos.length) throw new Error('El archivo no tiene comprobantes (no encontré filas de datos).')
    return datos.map((f, i) => mapearFila(f, i + 1))
}

/** Lee la propuesta SIRE de compras en el navegador. Soporta .txt (pipe de SUNAT) y .xlsx (editado). */
export async function leerArchivoSireCompras(archivo: File): Promise<{ origen: 'txt' | 'xlsx'; filas: FilaSireCompra[] }> {
    const nombre = archivo.name.toLowerCase()
    if (/\.txt$/.test(nombre)) {
        const texto = await archivo.text()
        const filas = texto.split(/\r?\n/).filter(l => l.length > 0).map(l => l.split('|'))
        if (!filas.length) throw new Error('El .txt está vacío.')
        return { origen: 'txt', filas: desdeMatriz(filas) }
    }
    if (/\.(xlsx|xls)$/.test(nombre)) {
        const XLSX = await import('xlsx')
        const libro = XLSX.read(await archivo.arrayBuffer(), { type: 'array', cellDates: true })
        for (const hoja of libro.SheetNames) {
            const filas = XLSX.utils.sheet_to_json<unknown[]>(libro.Sheets[hoja], { header: 1, raw: true, defval: '' })
            if (filas.some(esCabecera) || filas.some(esDato)) return { origen: 'xlsx', filas: desdeMatriz(filas) }
        }
        throw new Error('No encontré la hoja de la propuesta SIRE en el Excel.')
    }
    throw new Error('Formato no soportado. Sube el .txt de SUNAT o el .xlsx editado.')
}

// ------------------------------------------------ llamadas al backend
const ruta = (p: string) => `/contabilidad/sire-compras${p}`

export const SireComprasService = {
    async cargar(filas: FilaSireCompra[], origen: 'txt' | 'xlsx'): Promise<Preview> {
        const { data } = await apiClient.post(ruta('/cargar'), { filas, origen }, { timeout: 180000 })
        return data.data
    },
    async preview(sesion: string): Promise<Preview> {
        const { data } = await apiClient.get(ruta('/preview'), { params: { sesion } })
        return data.data
    },
    async editarFila(sesion: string, stgId: number, campos: Record<string, unknown>): Promise<Preview> {
        const { data } = await apiClient.put(ruta(`/fila/${stgId}`), { sesion, campos })
        return data.data
    },
    async eliminarFila(sesion: string, stgId: number): Promise<Preview> {
        const { data } = await apiClient.delete(ruta(`/fila/${stgId}`), { params: { sesion } })
        return data.data
    },
    async limpiar(sesion: string): Promise<void> {
        await apiClient.post(ruta('/limpiar'), { sesion })
    },
    async buscarProveedores(buscar: string): Promise<ProveedorOpcion[]> {
        if (buscar.trim().length < 2) return []
        const { data } = await apiClient.get(ruta('/proveedores'), { params: { buscar } })
        return data.data ?? []
    },
    async catalogos(): Promise<Catalogos> {
        const { data } = await apiClient.get(ruta('/catalogos'))
        return data.data
    },
    async simular(sesion: string, anio?: number, cta?: string): Promise<Resultado> {
        const { data } = await apiClient.post(ruta('/simular'), { sesion, anio, cta }, { timeout: 300000 })
        return data.data
    },
    async grabar(sesion: string, anio?: number, cta?: string): Promise<Resultado> {
        const { data } = await apiClient.post(ruta('/grabar'), { sesion, anio, cta }, { timeout: 300000 })
        return data.data
    },

    // ---- Histórico de cargas ----
    async guardarHistorial(p: GuardarHistPayload): Promise<{ id: number | null }> {
        const { data } = await apiClient.post(ruta('/historial'), p, { timeout: 180000 })
        return data.data
    },
    async listarHistorial(limite = 100): Promise<HistItem[]> {
        const { data } = await apiClient.get(ruta('/historial'), { params: { limite } })
        return data.data ?? []
    },
    async archivoHistorial(id: number): Promise<HistArchivo> {
        const { data } = await apiClient.get(ruta(`/historial/${id}/archivo`))
        return data.data
    },
    async editarHistorial(id: number, motivo: string): Promise<HistItem | null> {
        const { data } = await apiClient.put(ruta(`/historial/${id}`), { motivo })
        return data.data
    },
}
