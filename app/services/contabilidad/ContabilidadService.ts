import apiClient from '@/app/api/client'
import {
    ArticuloCompras,
    ComprasCabeceraPayload,
    ComprasCatalogos,
    ComprasDetallePayload,
    ComprasDocumento,
    ComprasResumen,
    ComprasPagina,
    LecturaFactura,
    ProveedorCompras,
    CajaCatalogos,
    CajaDetallePayload,
    CajaPlanillaAceptarFila,
    CajaCtaBanco,
    CajaVoucherCuenta,
    CajaPlanillaHistorial,
    CajaPlanillaPendiente,
    CajaCobroWebPendiente,
    CajaCobroWebHistorial,
    CajaVoucher,
    CajaVoucherResumen,
    PersonaEmpresa,
    SubcuentaContable,
    SubctaMvtoParams,
    SubctaMvtoReporte,

    ComprasRevisionResultado,
    ComprasRevisionFila,
    ComprasSaldoFila,
    ComprasPago,
    ComprasPagosDatos,
    ComprasPagoPayload,
    ComprasTransporteDatos,
    ComprasTransportePayload,
} from '@/app/types/contabilidad-types'

export const ContabilidadService = {
    listarSubcuentas: async (busqueda?: string): Promise<SubcuentaContable[]> => {
        const res = await apiClient.get('/contabilidad/subcuentas', {
            params: busqueda ? { busqueda } : undefined,
        })
        return res.data?.data?.data ?? []
    },

    reporteSubcuentaMovimiento: async (params: SubctaMvtoParams): Promise<SubctaMvtoReporte> => {
        const res = await apiClient.get('/contabilidad/rpt-subcuenta-mvto', { params })
        const body = res.data?.data ?? {}
        return {
            cabecera: body.cabecera ?? null,
            detalle:  body.detalle ?? [],
        }
    },
}

// ─── Libro Caja y Bancos ──────────────────────────────────────────────────────

export const CajaBancosService = {
    catalogos: async (): Promise<CajaCatalogos> => {
        const res = await apiClient.get('/contabilidad/caja/catalogos')
        const d = res.data?.data ?? {}

        const porTexto = (campo: string) => (a: any, b: any) =>
            String(a?.[campo] ?? '').localeCompare(String(b?.[campo] ?? ''), 'es')

        return {
            cajas:         [...(d.cajas ?? [])].sort(porTexto('Descripcion')),
            meses:         [...(d.meses ?? [])].sort(porTexto('Numero')),
            anios:         [...(d.anios ?? [])].sort(porTexto('Anio')),
            tiposDoc:      [...(d.tiposDoc ?? [])].sort(porTexto('Descripcion')),
            tiposPago:     [...(d.tiposPago ?? [])].sort(porTexto('Descripcion')),
            centrosCosto:  [...(d.centrosCosto ?? [])].sort(porTexto('Descripcion')),
            unidadesCosto: [...(d.unidadesCosto ?? [])].sort(porTexto('Descripcion')),
            conceptosCaja: [...(d.conceptosCaja ?? [])].sort(porTexto('caja_conceptos')),
            cuentas:       [...(d.cuentas ?? [])].sort(porTexto('Cod_Contab')),
            fechaCierre:   d.fechaCierre ?? null,
        }
    },

    buscarPersonas: async (busqueda: string): Promise<PersonaEmpresa[]> => {
        const res = await apiClient.get('/contabilidad/caja/personas', {
            params: busqueda ? { busqueda } : undefined,
        })
        return res.data?.data?.data ?? []
    },

    buscarVouchers: async (anio: string, mes?: string, caja?: number): Promise<CajaVoucherResumen[]> => {
        const res = await apiClient.get('/contabilidad/caja/vouchers', {
            params: { anio, mes: mes || undefined, caja: caja || undefined },
        })
        return res.data?.data?.data ?? []
    },

    obtenerVoucher: async (
        caja: number, fecha: string, usuario: number | null, crear: boolean,
    ): Promise<CajaVoucher> => {
        // Crear la cabecera es una escritura: va por POST (antes era un GET con crear=1).
        const res = crear
            ? await apiClient.post('/contabilidad/caja/voucher', { caja, fecha, usuario: usuario ?? undefined })
            : await apiClient.get('/contabilidad/caja/voucher', { params: { caja, fecha, usuario: usuario ?? undefined, crear: 0 } })
        const d = res.data?.data ?? {}
        return { cabecera: d.cabecera ?? null, detalle: d.detalle ?? [] }
    },

    guardar: async (item: number, usuario: number | null, detalle: CajaDetallePayload[]) => {
        const res = await apiClient.post(`/contabilidad/caja/voucher/${item}/guardar`, { usuario, detalle })
        return res.data?.data ?? null
    },

    eliminarLineasMarcadas: async (item: number, usuario: number | null) => {
        const res = await apiClient.delete(`/contabilidad/caja/voucher/${item}/detalle`, {
            params: { usuario: usuario ?? undefined },
        })
        return res.data?.data ?? null
    },

    eliminarVoucher: async (item: number) => {
        const res = await apiClient.delete(`/contabilidad/caja/voucher/${item}`)
        return res.data?.data ?? null
    },

    // ─── Cobros de Planilla de Cobranza ───

    planillasPendientes: async (): Promise<CajaPlanillaPendiente[]> => {
        const res = await apiClient.get('/contabilidad/caja/planillas/pendientes')
        return res.data?.data?.data ?? []
    },

    planillasHistorial: async (desde?: string, hasta?: string): Promise<CajaPlanillaHistorial[]> => {
        const res = await apiClient.get('/contabilidad/caja/planillas/historial', {
            params: { desde: desde || undefined, hasta: hasta || undefined },
        })
        return res.data?.data?.data ?? []
    },

    ctasBanco: async (): Promise<CajaCtaBanco[]> => {
        const res = await apiClient.get('/contabilidad/caja/ctas-banco')
        return res.data?.data?.data ?? []
    },

    // Fotos, medio y cuenta destino de los vouchers de los cobros elegidos (registrada; IA solo si no la tiene).
    planillaVoucherCuenta: async (idDetalles: number[]): Promise<CajaVoucherCuenta[]> => {
        const res = await apiClient.post('/contabilidad/caja/planillas/voucher-cuenta', { id_detalles: idDetalles })
        return res.data?.data?.data ?? []
    },

    planillasAceptar: async (usuario: number | null, filas: CajaPlanillaAceptarFila[]) => {
        const res = await apiClient.post('/contabilidad/caja/planillas/aceptar', { usuario, filas })
        return res.data?.data ?? null
    },

    planillasRechazar: async (usuario: number | null, ids: number[], motivo: string) => {
        const res = await apiClient.post('/contabilidad/caja/planillas/rechazar', { usuario, ids, motivo })
        return res.data?.data ?? null
    },

    planillasRevertir: async (usuario: number | null, idDetalle: number) => {
        const res = await apiClient.post(`/contabilidad/caja/planillas/${idDetalle}/revertir`, { usuario })
        return res.data?.data ?? null
    },

    // ─── Cobros web (pedidos al contado de la web de clientes) ───

    cobrosWebPendientes: async (): Promise<CajaCobroWebPendiente[]> => {
        const res = await apiClient.get('/contabilidad/caja/cobros-web/pendientes')
        return res.data?.data?.data ?? []
    },

    cobrosWebHistorial: async (desde?: string, hasta?: string): Promise<CajaCobroWebHistorial[]> => {
        const res = await apiClient.get('/contabilidad/caja/cobros-web/historial', {
            params: { desde: desde || undefined, hasta: hasta || undefined },
        })
        return res.data?.data?.data ?? []
    },

    cobroWebVerificar: async (idPago: number, datos: { codBco: string; operacion: string; fecha: string; importe: number }) => {
        const res = await apiClient.post(`/contabilidad/caja/cobros-web/${idPago}/verificar`, datos)
        return res.data?.data ?? null
    },

    cobroWebRechazar: async (idPago: number, motivo: string) => {
        const res = await apiClient.post(`/contabilidad/caja/cobros-web/${idPago}/rechazar`, { motivo })
        return res.data?.data ?? null
    },

    cobroWebAceptar: async (idPago: number, idCaja: number, fecha: string) => {
        const res = await apiClient.post(`/contabilidad/caja/cobros-web/${idPago}/aceptar`, { idCaja, fecha })
        return res.data?.data ?? null
    },

    cobroWebRevertir: async (idPago: number) => {
        const res = await apiClient.post(`/contabilidad/caja/cobros-web/${idPago}/revertir`, {})
        return res.data?.data ?? null
    },
}

// ─── Registro Compras Inventarios ─────────────────────────────────────────────

export const ComprasService = {
    catalogos: async (): Promise<ComprasCatalogos> => {
        const res = await apiClient.get('/contabilidad/compras/catalogos')
        const d = res.data?.data ?? {}

        const porTexto = (campo: string) => (a: any, b: any) =>
            String(a?.[campo] ?? '').localeCompare(String(b?.[campo] ?? ''), 'es')

        return {
            tiposDoc:            [...(d.tiposDoc ?? [])].sort(porTexto('Descripcion')),
            monedas:             [...(d.monedas ?? [])].sort(porTexto('Descripcion')),
            meses:               [...(d.meses ?? [])].sort(porTexto('Numero')),
            anios:               [...(d.anios ?? [])].sort(porTexto('Anio')),
            tasasIgv:            [...(d.tasasIgv ?? [])].sort((a: any, b: any) => Number(a.Tasa) - Number(b.Tasa)),
            condiciones:         [...(d.condiciones ?? [])].sort((a: any, b: any) => Number(a.DiasCdto) - Number(b.DiasCdto)),
            almacenes:           [...(d.almacenes ?? [])].sort(porTexto('Descripcion')),
            tiposPago:           [...(d.tiposPago ?? [])].sort(porTexto('Cod_Tipo_Amort')),
            centrosCosto:        [...(d.centrosCosto ?? [])].sort(porTexto('Descripcion')),
            clasificacionBienes: [...(d.clasificacionBienes ?? [])].sort(porTexto('DescripcionBienes')),
            usuarios:            [...(d.usuarios ?? [])].sort(porTexto('NombreUsuarios')),
            cuentas:             [...(d.cuentas ?? [])].sort(porTexto('Cod_Contab')),
            unidadesCosto:       [...(d.unidadesCosto ?? [])].sort(porTexto('Descripcion')),
            fechaCierre:         d.fechaCierre ?? null,
        }
    },

    buscarProveedores: async (busqueda: string): Promise<ProveedorCompras[]> => {
        const res = await apiClient.get('/contabilidad/compras/proveedores', {
            params: busqueda ? { busqueda } : undefined,
        })
        return res.data?.data?.data ?? []
    },

    buscarArticulos: async (busqueda: string): Promise<ArticuloCompras[]> => {
        const res = await apiClient.get('/contabilidad/compras/articulos', {
            params: busqueda ? { busqueda } : undefined,
        })
        return res.data?.data?.data ?? []
    },

    valoresIniciales: async (anio?: string, periodo?: string): Promise<any> => {
        const res = await apiClient.get('/contabilidad/compras/valores-iniciales', {
            params: { anio: anio || undefined, periodo: periodo || undefined },
        })
        return res.data?.data ?? null
    },

    buscarDocumentos: async (anio: string, periodo?: string, texto?: string): Promise<ComprasResumen[]> => {
        const res = await apiClient.get('/contabilidad/compras/documentos', {
            params: { anio, periodo: periodo || undefined, texto: texto || undefined },
        })
        return res.data?.data?.data ?? []
    },

    /** Busca en todos los años, paginado en el backend. */
    buscarDocumentosPagina: async (texto: string, pagina: number, tamano: number, desde?: string, hasta?: string): Promise<ComprasPagina> => {
        const res = await apiClient.get('/contabilidad/compras/documentos/pagina', {
            params: { texto: texto || undefined, pagina, tamano, desde: desde || undefined, hasta: hasta || undefined },
        })
        const d = res.data?.data ?? {}
        return {
            data:         d.data ?? [],
            total:        d.total ?? 0,
            pagina:       d.pagina ?? 1,
            totalPaginas: d.totalPaginas ?? 1,
            tamano:       d.tamano ?? tamano,
        }
    },

    /** Lee la factura del proveedor (imagen o PDF) y propone la compra. No guarda nada. */
    leerFactura: async (archivo: File): Promise<LecturaFactura> => {
        const form = new FormData()
        form.append('factura', archivo)
        const res = await apiClient.post('/contabilidad/compras/leer-factura', form, {
            headers: { 'Content-Type': 'multipart/form-data' },
            timeout: 120000,
        })
        return res.data?.data
    },

    obtenerDocumento: async (clave: number): Promise<ComprasDocumento> => {
        const res = await apiClient.get(`/contabilidad/compras/documento/${clave}`)
        const d = res.data?.data ?? {}
        return {
            cabecera: d.cabecera ?? null,
            detalle:  d.detalle ?? [],
            totales:  d.totales ?? null,
        }
    },

    guardar: async (
        clave: number | null,
        cabecera: ComprasCabeceraPayload,
        detalle: ComprasDetallePayload[],
        usuario: number | null,
    ) => {
        const res = await apiClient.post('/contabilidad/compras/guardar', {
            clave, usuario, cabecera, detalle,
        })
        return res.data?.data ?? null
    },

    eliminarLineasMarcadas: async (clave: number, usuario: number | null) => {
        const res = await apiClient.delete(`/contabilidad/compras/documento/${clave}/detalle`, {
            params: { usuario: usuario ?? undefined },
        })
        return res.data?.data ?? null
    },

    eliminarDocumento: async (clave: number) => {
        const res = await apiClient.delete(`/contabilidad/compras/documento/${clave}`)
        return res.data?.data ?? null
    },

    revisar: async (clave: number): Promise<ComprasRevisionResultado | null> => {
        const res = await apiClient.post(`/contabilidad/compras/documento/${clave}/revisar`)
        return res.data?.data ?? null
    },

    reporteRevision: async (anio: string): Promise<ComprasRevisionFila[]> => {
        const res = await apiClient.get('/contabilidad/compras/reporte-revision', { params: { anio } })
        return res.data?.data ?? []
    },

    saldoComprobante: async (clave: number): Promise<ComprasSaldoFila[]> => {
        const res = await apiClient.get(`/contabilidad/compras/documento/${clave}/saldo`)
        return res.data?.data ?? []
    },

    datosImpresion: async (clave: number): Promise<Record<string, unknown>[]> => {
        const res = await apiClient.get(`/contabilidad/compras/documento/${clave}/impresion`)
        return res.data?.data ?? []
    },

    pagosObtener: async (clave: number): Promise<ComprasPagosDatos> => {
        const res = await apiClient.get(`/contabilidad/compras/documento/${clave}/pagos`)
        const d = res.data?.data ?? {}
        const pagos: ComprasPago[] = d.pagos ?? []
        return {
            cabecera: d.cabecera ?? null,
            pagos: [...pagos].sort((a, b) =>
                String(a.compFechapago).localeCompare(String(b.compFechapago))
                || a.idregcompraspagos - b.idregcompraspagos),
            tiposPago:    [...(d.tiposPago ?? [])].sort((a: any, b: any) =>
                String(a.Descripcion).localeCompare(String(b.Descripcion), 'es')),
            centrosCosto: [...(d.centrosCosto ?? [])].sort((a: any, b: any) =>
                String(a.Descripcion).localeCompare(String(b.Descripcion), 'es')),
        }
    },

    pagosGuardar: async (clave: number, pagos: ComprasPagoPayload[]) => {
        const res = await apiClient.post(`/contabilidad/compras/documento/${clave}/pagos`, { pagos })
        return res.data?.data ?? null
    },

    transporteObtener: async (clave: number): Promise<ComprasTransporteDatos> => {
        const res = await apiClient.get(`/contabilidad/compras/documento/${clave}/transporte`)
        const d = res.data?.data ?? {}
        return {
            filas:    [...(d.filas ?? [])].sort((a: any, b: any) => a.idTransporte - b.idTransporte),
            unidades: [...(d.unidades ?? [])].sort((a: any, b: any) =>
                String(a.NroPlaca).localeCompare(String(b.NroPlaca), 'es')),
            ciudades: [...(d.ciudades ?? [])].sort((a: string, b: string) => a.localeCompare(b, 'es')),
            lineas:   [...(d.lineas ?? [])].sort((a: any, b: any) => a.Id_Compras_Detalle - b.Id_Compras_Detalle),
        }
    },

    transporteGuardar: async (clave: number, filas: ComprasTransportePayload[]) => {
        const res = await apiClient.post(`/contabilidad/compras/documento/${clave}/transporte`, { filas })
        return res.data?.data ?? null
    },
}
