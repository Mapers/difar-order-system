export interface GrupoCliente { cliente: any; documentos: any[]; soles: number; dolares: number }
export interface GrupoZona { nombre: string; clientes: GrupoCliente[]; soles: number; dolares: number }
export interface GrupoVendedor {
    clave: string; codigo: string; nombre: string; zonas: GrupoZona[];
    soles: number; dolares: number; nClientes: number; nDocumentos: number;
}

/** Solo USD es dólares: un documento sin moneda en el kardex es en soles. */
export const esSoles = (doc: any) => doc.Tipo_Moneda !== 'USD' && doc.Moneda !== 'US$'

/** Qué hay que revisar de un documento en el kardex, o null si está completo. */
export const porRevisar = (doc: any): string | null => {
    const motivos = [
        doc.SinProvision && 'no tiene registrada la provisión (solo pagos o ajustes)',
        doc.MonedaVacia && 'no tiene moneda (se cuenta en soles)',
    ].filter(Boolean)
    return motivos.length ? `En el kardex ${motivos.join(' y ')}` : null
}

/** Documento de facturación que "Saldo Cliente x Doc" de Access no muestra: cliente sin zona o vendedor, o sin moneda. */
export const fueraDeAccess = (doc: any) => !doc.SinEfectoTributario && !!(doc.ClienteSinAsignar || doc.MonedaVacia)

/** El mismo reporte solo con los documentos que muestra Access, con sus totales recalculados. */
export function soloAccess(data: any): any {
    if (!data?.Clientes) return data
    let soles = 0, dolares = 0, antSoles = 0, antDolares = 0
    const Clientes = data.Clientes.map((c: any) => ({
        ...c,
        vendedores: (c.vendedores || []).map((v: any) => ({
            ...v, documentos: (v.documentos || []).filter((x: any) => !x.SinEfectoTributario && !fueraDeAccess(x)),
        })).filter((v: any) => v.documentos.length > 0),
    })).filter((c: any) => c.vendedores.length > 0)
    for (const c of Clientes) for (const v of c.vendedores) for (const doc of v.documentos) {
        const saldo = Number(doc.Saldo) || 0
        if (esSoles(doc)) { soles += saldo; if (doc.EsAnticipo) antSoles += saldo }
        else { dolares += saldo; if (doc.EsAnticipo) antDolares += saldo }
    }
    const r = (n: number) => Math.round(n * 100) / 100
    return {
        ...data, Clientes, TotalSoles: r(soles), TotalDolares: r(dolares), TotalSinEfectoSoles: 0, TotalSinEfectoDolares: 0,
        TotalAnticiposSoles: r(antSoles), TotalAnticiposDolares: r(antDolares),
    }
}

/**
 * Total en soles separado como se compara con Access: Facturación es la misma cifra de "Saldo Cliente x Doc".
 * Por identificar: documentos de clientes sin zona o vendedor, o sin moneda, que Access no muestra.
 */
export function desglosarSoles(data: any): { facturacion: number; hojaBlanco: number; porIdentificar: number } {
    let facturacion = 0, hojaBlanco = 0, porIdentificar = 0
    for (const cli of (data?.Clientes || [])) for (const v of (cli.vendedores || [])) for (const doc of (v.documentos || [])) {
        if (!esSoles(doc)) continue
        const saldo = Number(doc.Saldo) || 0
        if (doc.SinEfectoTributario) hojaBlanco += saldo
        else if (fueraDeAccess(doc)) porIdentificar += saldo
        else facturacion += saldo
    }
    const c = (n: number) => Math.round(n * 100) / 100
    return { facturacion: c(facturacion), hojaBlanco: c(hojaBlanco), porIdentificar: c(porIdentificar) }
}

/** Documentos por revisar de todo el reporte y cuánto suman en soles. */
export function resumenPorRevisar(data: any): { cantidad: number; soles: number } {
    let cantidad = 0, soles = 0
    for (const cli of (data?.Clientes || [])) for (const v of (cli.vendedores || [])) for (const doc of (v.documentos || [])) {
        if (!porRevisar(doc)) continue
        cantidad += 1
        if (esSoles(doc)) soles += Number(doc.Saldo) || 0
    }
    return { cantidad, soles }
}

/**
 * El reporte de saldo por cobrar viene por cliente (cliente -> vendedores ->
 * documentos). Se reagrupa por vendedor -> zona -> cliente, con los saldos
 * sumados en cada nivel. Lo usan la pantalla y el PDF.
 */
export function agruparPorVendedor(data: any): GrupoVendedor[] {
    if (!data?.Clientes) return []
    const porVendedor = new Map<string, GrupoVendedor>()
    for (const cli of data.Clientes) {
        for (const v of (cli.vendedores || [])) {
            const texto = String(v.Vendedor ?? '').trim()
            const codigo = String(v.CodigoVend || texto.split(' ')[0] || '').trim()
            // "C005 DIANA CHACON" -> nombre sin el código; si no empieza con el código, va tal cual.
            const nombre = codigo && texto.startsWith(`${codigo} `) ? texto.slice(codigo.length).trim() : texto
            const clave = codigo || texto || 'SIN VENDEDOR'
            if (!porVendedor.has(clave)) {
                porVendedor.set(clave, { clave, codigo, nombre: nombre || 'Sin vendedor', zonas: [], soles: 0, dolares: 0, nClientes: 0, nDocumentos: 0 })
            }
            const gv = porVendedor.get(clave)!
            const nombreZona = String(v.NombreZona || 'Sin zona').trim()
            let gz = gv.zonas.find(z => z.nombre === nombreZona)
            if (!gz) {
                gz = { nombre: nombreZona, clientes: [], soles: 0, dolares: 0 }
                gv.zonas.push(gz)
            }
            const documentos = v.documentos || []
            let soles = 0, dolares = 0
            for (const doc of documentos) {
                if (esSoles(doc)) soles += Number(doc.Saldo) || 0
                else dolares += Number(doc.Saldo) || 0
            }
            gz.clientes.push({ cliente: cli, documentos, soles, dolares })
            gz.soles += soles; gz.dolares += dolares
            gv.soles += soles; gv.dolares += dolares
            gv.nClientes += 1; gv.nDocumentos += documentos.length
        }
    }
    const lista = [...porVendedor.values()]
    lista.forEach(v => v.zonas.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')))
    return lista.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
}
