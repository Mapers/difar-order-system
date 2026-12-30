import { FilaInforme } from '@/app/types/informes-contables-types'

/** Lo común del PDF y el Excel de "Documentos emitidos por vendedor": los dos deben decir lo mismo. */

export const EMPRESA = 'DISTRIBUIDORA E IMPORTADORA FARMACEUTICA S.A.C.'
export const RUC = '20481321892'
export const COLUMNAS = ['Emision', 'Vencimiento', 'Documento', 'Nro Doc', 'M', 'Provision', 'Amortizacion', 'Saldo S/.', 'Saldo US$']
/** Anchos en unidades de Excel; el PDF los reparte en la misma proporción. */
export const ANCHOS = [13, 14, 13, 15, 7, 14, 16, 14, 14]

export interface DatosDocsEmitidos {
    vendedor: string
    nombreVendedor: string
    desde: string
    hasta: string
    filas: FilaInforme[]
}

export interface ClienteDocs {
    ruc: string
    nombre: string
    zona: string
    telefono: string
    direccion: string
    docs: FilaInforme[]
}

/** Texto en una sola línea: algunos datos del maestro traen saltos. */
export const texto = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim()

export const suma = (filas: FilaInforme[], campo: string) =>
    Math.round(filas.reduce((a, f) => a + (Number(f[campo]) || 0), 0) * 100) / 100

export function agruparPorCliente(filas: FilaInforme[]): ClienteDocs[] {
    const clientes = new Map<string, ClienteDocs>()
    for (const f of filas) {
        const clave = texto(f.CodigoClie)
        let c = clientes.get(clave)
        if (!c) {
            c = {
                ruc: texto(f.RUC),
                nombre: [f.Cliente, f.RazonSocial].map(texto).filter(Boolean).join(' - '),
                zona: texto(f.Zona), telefono: texto(f.Telefono), direccion: texto(f.Direccion), docs: [],
            }
            clientes.set(clave, c)
        }
        c.docs.push(f)
    }
    return [...clientes.values()]
}
