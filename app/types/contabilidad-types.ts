export interface SubcuentaContable {
    Cod_Contab:  string
    Descricpion: string
}

export interface SubctaMvtoCabecera {
    Empresa:           string
    Ruc:               string
    Cuenta:            string
    CuentaDescripcion: string
    SubCuenta:         string
    Periodo:           string
    Moneda:            string
    SaldoInicial:      number
    TotalIngreso:      number
    TotalSalida:       number
    SaldoFinal:        number
}

export interface SubctaMvtoDetalle {
    IdLibroMayor: number
    Fecha:        string
    LibroContab:  string
    Libro:        string
    Documento:    string
    ClieProv:     string
    Concepto:     string
    Ingreso:      number
    Salida:       number
    Item:         number
}

export interface SubctaMvtoReporte {
    cabecera: SubctaMvtoCabecera | null
    detalle:  SubctaMvtoDetalle[]
}

export interface SubctaMvtoParams {
    cuenta: string
    anio:   string
    mes:    string
    moneda: 'NSO' | 'USD'
}

export const MESES_CONTABLES: { valor: string; nombre: string }[] = [
    { valor: '',   nombre: 'Todo el ejercicio' },
    { valor: '01', nombre: 'Enero' },
    { valor: '02', nombre: 'Febrero' },
    { valor: '03', nombre: 'Marzo' },
    { valor: '04', nombre: 'Abril' },
    { valor: '05', nombre: 'Mayo' },
    { valor: '06', nombre: 'Junio' },
    { valor: '07', nombre: 'Julio' },
    { valor: '08', nombre: 'Agosto' },
    { valor: '09', nombre: 'Setiembre' },
    { valor: '10', nombre: 'Octubre' },
    { valor: '11', nombre: 'Noviembre' },
    { valor: '12', nombre: 'Diciembre' },
]


// ─── Libro Caja y Bancos ──────────────────────────────────────────────────────

export interface CajaControl {
    IdCaja:       number
    Descripcion:  string
    MonedaCaja:   string
    CuentaContab: string
}

export interface TipoDocContable  { Cod_Tipo: string; Abreviatura: string; Descripcion: string }
export interface TipoPagoContable { Cod_Tipo_Amort: string; Descripcion: string; Abreviatura: string }
export interface CentroCosto      { Cod_CC: string; Descripcion: string; Abreviado: string }
export interface UnidadCosto      { IdGalpon: number; Descripcion: string }
export interface ConceptoCaja     { idcajaconceptos: number; caja_conceptos: string }
export interface CuentaContable   { IdCtaContable: number; Cod_Contab: string; Descricpion: string }
export interface MesContable      { Numero: string; Mes: string }

export interface CajaCatalogos {
    cajas:         CajaControl[]
    meses:         MesContable[]
    anios:         { Anio: string }[]
    tiposDoc:      TipoDocContable[]
    tiposPago:     TipoPagoContable[]
    centrosCosto:  CentroCosto[]
    unidadesCosto: UnidadCosto[]
    conceptosCaja: ConceptoCaja[]
    cuentas:       CuentaContable[]
    fechaCierre:   string | null
}

export interface PersonaEmpresa {
    Codigo: string
    Nombre: string
    Relacion?: string | null
    RelacionDescripcion?: string | null
}

export interface CajaVoucherCabecera {
    Item:              number
    Fecha:             string
    Numero:            string
    Mes_Registro:      string
    MesNombre:         string
    Year_Registro:     string
    CajaCtrl:          number
    CajaDescripcion:   string
    MonedaCaja:        string
    CuentaContab:      string
    EMPRESA:           string
    Libro_Contable:    string
    Cerrado:           number
}

export interface CajaDetalleFila {
    Id_Detalle_Caja:   number
    Item:              number
    TipoDoc:           string | null
    Serie:             string | null
    Numero_Doc:        number | null
    Persona:           string | null
    PersonaNombre:     string | null
    Concepto:          string | null
    Ingreso:           number
    Egreso:            number
    TipoPago:          string | null
    Cta_Contable:      number | null
    CuentaCodigo:      string | null
    CuentaDescripcion: string | null
    Centro_Costos:     string | null
    idGalpon:          number | null
    idcajaconceptos:   number | null
    EliminaCja:        number
    Planilla?:         string | null
}

export interface CajaDetallePayload {
    id:            number | null
    tipoDoc:       string | null
    serie:         string | null
    numeroDoc:     number | null
    persona:       string | null
    concepto:      string | null
    ingreso:       number
    egreso:        number
    tipoPago:      string | null
    ctaContable:   number | null
    centroCostos:  string | null
    idGalpon:      number | null
    idConcepto:    number | null
    eliminar:      boolean
}

export interface CajaVoucher {
    cabecera: CajaVoucherCabecera | null
    detalle:  CajaDetalleFila[]
}

export interface CajaVoucherResumen {
    Item:            number
    Fecha:           string
    Numero:          string
    Mes_Registro:    string
    Year_Registro:   string
    CajaCtrl:        number
    CajaDescripcion: string
    Lineas:          number
    TotalIngresos:   number
    TotalEgresos:    number
}

export const TIPO_PAGO_DEFECTO = '009'

export interface CajaPlanillaPendiente {
    id_detalle:          number
    id_planilla:         number
    fecha_envio:         string | null
    numero_planilla:     string
    fecha_ruta:          string | null
    codigo_vendedor:     string | null
    nombre_vendedor:     string | null
    codigo_cliente:      string | null
    nombre_cliente:      string
    tipo_documento:      string
    desc_tipo_documento: string | null
    serie:               string | null
    numero_doc:          string | null
    importe_cobrado:     number | string
    numero_recibo:       string | null
    cod_banco:           string | null
    desc_banco:          string | null
    /** YAPE, PLIN, DEPOSITO, TRANSFERENCIA o EFECTIVO (planilla nueva); null si no se conoce. Solo descriptivo. */
    medio_cobro?:        string | null
    fecha_deposito:      string | null
    numero_operacion:    string | null
    numero_cheque:       string | null
    fecha_sugerida:      string | null
    tipo_pago:           string
    moneda:              string
    cuenta_cliente:      string | null
    id_caja_sugerida:    number | null
}

export type EstadoCobroCaja = 'pendiente' | 'aceptado' | 'rechazado'

export interface CajaPlanillaHistorial {
    id_detalle:       number
    id_planilla:      number
    estado:           EstadoCobroCaja
    motivo:           string | null
    fecha_envio:      string | null
    fecha_resuelve:   string | null
    fecha_mvto:       string | null
    item_caja:        number | null
    id_caja:          number | null
    caja:             string | null
    voucher:          string | null
    usuario_resuelve: string | null
    numero_planilla:  string
    nombre_vendedor:  string | null
    codigo_cliente:   string | null
    nombre_cliente:   string
    tipo_documento:   string
    serie:            string | null
    numero_doc:       string | null
    importe_cobrado:  number | string
    desc_banco:       string | null
    numero_operacion: string | null
}

export interface CajaPlanillaAceptarFila {
    idDetalle:  number
    idCaja:     number
    fecha:      string
    idCtaBanco?: number | null
}

/** Cuenta de banco de la empresa (para elegir a qué cuenta fue el depósito). */
// Cobros web: pedidos al contado de la web de clientes (backend docs/cliente_app/07_cobro_web.sql)
export type CajaCobroWebEstado = 'POR_VERIFICAR' | 'VERIFICADO' | 'RECHAZADO' | 'COBRADO'

export interface CajaCobroWebPendiente {
    id_pago:          number
    estado:           CajaCobroWebEstado
    id_pedido:        number
    nro_pedido:       number
    codigo_grupo:     string | null
    pedidos:          string | null
    estado_pedido:    number | null
    codigo_cliente:   string
    nombre_cliente:   string | null
    medio:            string
    cod_bco:          string
    cuenta_banco:     string | null
    nro_cuenta:       string | null
    id_cta_banco:     number | null
    numero_operacion: string | null
    fecha_operacion:  string | null
    importe_pedido:   number | string
    importe:          number | string | null
    /** Importe leído del voucher por la IA (SQL 07, 24/12/2026); Caja lo confirma. */
    importe_voucher?: number | string | null
    /** 1: la fecha y el importe salen de la lectura del voucher con IA. */
    lectura_ia?:      number | null
    /** Cuenta de DIFAR donde llegó según el voucher (IA), como la cuenta registrada de la planilla. */
    cod_bco_voucher?:    string | null
    cuenta_voucher?:     string | null
    nro_cuenta_voucher?: string | null
    /** Nro de cuenta destino tal como aparece en el voucher (puede venir enmascarado). */
    cuenta_leida?:       string | null
    /** Quién recibe según el voucher (IA). */
    destinatario?:       string | null
    /** 1: la cuenta destino o el destinatario del voucher no son de DIFAR. */
    destino_ajeno?:      number | null
    ruta_voucher:     string
    motivo:           string | null
    creado_en:        string
    usuario_verifica: number | null
    fecha_verifica:   string | null
    documentos:       string | null
    saldo_documentos: number | string | null
}

export interface CajaCobroWebHistorial {
    id_pago:          number
    estado:           CajaCobroWebEstado
    nro_pedido:       number
    codigo_cliente:   string
    nombre_cliente:   string | null
    medio:            string
    cuenta_banco:     string | null
    numero_operacion: string | null
    fecha_operacion:  string | null
    importe_pedido:   number | string
    importe:          number | string | null
    ruta_voucher:     string
    motivo:           string | null
    id_caja:          number | null
    fecha_cobro:      string | null
    id_amort_op:      number | null
    aplicado:         string | null
    anticipo:         number | string | null
    fecha_resuelve:   string | null
    usuario_resuelve: number | null
}

export interface CajaCtaBanco {
    Cod_Bco:           string
    NombreBanco:       string
    Nro_Cta:           string
    Moneda:            string
    EntidadFinanciera: string
    CtaContable:       number
    Cod_Contab:        string
    Descripcion_Cta:   string
}

/** Voucher de un cobro: sus fotos, su medio de cobro y la cuenta de banco (registrada desde la app o leída con IA). */
export interface CajaVoucherCuenta {
    id_detalle:    number
    rutas:         string[]
    medio_cobro?:  string | null
    numero_cuenta: string | null
    cuenta_banco:  {
        cod_bco:       string
        id_cta_banco:  number
        cod_contable?: string
        descripcion:   string
        entidad:       string
        nro_cta?:      string
    } | null
    /** REGISTRADA: la guardó la app al leer el voucher; IA: leída al abrir el modal; null: sin cuenta. */
    fuente_cuenta?: 'REGISTRADA' | 'IA' | null
}


// ─── Registro Compras Inventarios ─────────────────────────────────────────────

export interface ComprasCatalogos {
    tiposDoc:            { Cod_Tipo: string; Abreviatura: string; Descripcion: string }[]
    monedas:             { Abreviatura: string; Descripcion: string }[]
    meses:               MesContable[]
    anios:               { Anio: string }[]
    tasasIgv:            { Tasa: number }[]
    condiciones:         { CodigoCondicion: string; Descripcion: string; DiasCdto: number }[]
    almacenes:           { IdAlmacen: number; Descripcion: string }[]
    tiposPago:           { Cod_Tipo_Amort: string; Descripcion: string }[]
    centrosCosto:        { idCentroCostos: number; Cod_CC: string; Descripcion: string }[]
    clasificacionBienes: { idClasificacionBienes: number; DescripcionBienes: string }[]
    usuarios:            { IdUsuarios: number; NombreUsuarios: string }[]
    cuentas:             CuentaContable[]
    unidadesCosto:       UnidadCosto[]
    fechaCierre:         string | null
}

export interface ProveedorCompras {
    Codigo: string
    RUC?: string | null
    Nombre: string
}

export interface ArticuloCompras {
    IdArticulo: number
    Codigo_Art: string
    NombreItem: string
    Kardex?: number | null
}

export interface ComprasCabecera {
    Clave:                 number
    Cod_Prov:              string
    ProveedorNombre:       string | null
    ProveedorRuc:          string | null
    Tipo_Doc:              string
    SerieDoc:              string
    NumeroDoc:             number
    Fecha_Emision:         string
    Moneda:                string
    ImporteTotal:          number
    TasaIGV:               number
    PeriodoTributario:     string
    Anio:                  string
    Condision:             string
    Almacen:               number
    Exonerado:             number
    Inafecto:              number
    icbper:                number
    TipoDocOriginal:       string | null
    FechaDocOriginal:      string | null
    SerieDocOriginal:      string | null
    NumeroDocOriginal:     number | null
    NroDpstoDetra:         string | null
    FechaDetra:            string | null
    FechaCancelacion:      string | null
    TipoPago:              string | null
    CentroCostos:          number | null
    ObsCancelacion:        string | null
    Observaciones:         string | null
    EntregadoPor:          string | null
    Responsable:           string | null
    idClasificacionBienes: number | null
    fecIngreso:            string | null
    serieOC:               string | null
    nrOC:                  string | null
    NroRegistro:           number | null
    LibroContable:         string | null
    Empresa:               string
    revisadoSIRE:          number
    carSIRE:               string | null
    Cerrado:               number
    VecesRegistrado:       number
}

export interface ComprasDetalleFila {
    Id_Compras_Detalle: number
    Clave:              number
    idArticulo:         number | null
    Articulo:           string | null
    NombreItem:         string | null
    Cantidad:           number
    Lote:               string | null
    VctoArt:            string | null
    ImporteAfecto:      number
    ImporteNoAfecto:    number
    CuentaContab:       number | null
    CuentaCodigo:       string | null
    CuentaDescripcion:  string | null
    CentroCostos:       string | null
    idGalpon:           number | null
    EliminaRC:          number
}

export interface ComprasTotales {
    TIncIGV:      number
    TSinIGV:      number
    Diferencia:   number
    DifNoAfectos: number
    Error:        string
    CalculoIGV:   number
}

export interface ComprasDocumento {
    cabecera: ComprasCabecera | null
    detalle:  ComprasDetalleFila[]
    totales:  ComprasTotales | null
}

export interface ComprasResumen {
    Clave:           number
    Cod_Prov:        string
    Proveedor:       string | null
    RUC:             string | null
    Tipo_Doc:        string
    TipoDocAbrev:    string | null
    SerieDoc:        string
    NumeroDoc:       number
    Fecha_Emision:   string
    Moneda:          string
    ImporteTotal:    number
    NroRegistro:     number | null
}

export interface ComprasPagina {
    data:         ComprasResumen[]
    total:        number
    pagina:       number
    totalPaginas: number
    tamano:       number
}

export interface ComprasCabeceraPayload {
    codProv:               string
    tipoDoc:               string
    serie:                 string
    numero:                number | null
    fechaEmision:          string
    moneda:                string
    importeTotal:          number
    tasaIGV:               number
    condicion:             string
    almacen:               number | null
    periodo:               string
    anio:                  string
    exonerado:             number
    inafecto:              number
    icbper:                number
    tipoDocOriginal:       string | null
    fechaDocOriginal:      string | null
    serieDocOriginal:      string | null
    numeroDocOriginal:     number | null
    nroDepositoDetra:      string | null
    fechaDetra:            string | null
    fechaCancelacion:      string | null
    tipoPago:              string | null
    centroCostos:          number | null
    obsCancelacion:        string | null
    observaciones:         string | null
    entregadoPor:          string | null
    responsable:           string | null
    idClasificacionBienes: number | null
    fecIngreso:            string | null
    serieOC:               string | null
    nrOC:                  string | null
    revisadoSIRE:          boolean
}

export interface ComprasDetallePayload {
    id:              number | null
    idArticulo:      number | null
    articulo:        string | null
    cantidad:        number
    lote:            string | null
    vctoArt:         string | null
    importeAfecto:   number
    importeNoAfecto: number
    cuentaContab:    number | null
    centroCostos:    string | null
    idGalpon:        number | null
    eliminar:        boolean
}

export const CONDICION_CONTADO = '01'

export interface ComprasRevisionResultado {
    Clave:             number
    RegistroCompras:   number
    MvtosCentroCostos: number
    EjecucionPpto:     number
}

export interface ComprasRevisionFila {
    Anio:                  string
    Mes:                   string
    NroRegistro:           number | null
    Nombre:                string | null
    Tipo_Doc:              string
    SerieDoc:              string
    NumeroDoc:             number
    ImporteTotal:          number
    Exonerado:             number
    Inafecto:              number
    SumaDeImporteAfecto:   number | null
    SumaDeImporteNoAfecto: number | null
    NombreRazSocial:       string | null
    RUC:                   string | null
    Clave:                 number
}

export interface ComprasSaldoFila {
    Cod_Prov:    string
    Nombre:      string | null
    Tipo_Doc:    string
    Abreviatura: string | null
    SerieDoc:    string
    NumeroDoc:   number
    [k: string]: unknown
}

export interface ComprasPagoCabecera {
    Clave:              number
    Empresa:            string
    Cod_Prov:           string
    Proveedor:          string | null
    Tipo_Doc:           string
    SerieDoc:           string
    NumeroDoc:          number
    Fecha_Emision:      string
    Moneda:             string
    ImporteTotal:       number
    saldoDocprov:       number
    SumaDeAmortizacion: number
    Saldo:              number
}

export interface ComprasPago {
    idregcompraspagos:      number
    clave:                  number
    compFechapago:          string
    compTipopago:           string
    TipoPagoDescripcion:    string | null
    compCentroCosto:        number | null
    CentroCostoDescripcion: string | null
    compObservaciones:      string | null
    compMoneda:             string
    compImporte:            number
    tcVta:                  number | null
}

export interface ComprasPagosDatos {
    cabecera:     ComprasPagoCabecera | null
    pagos:        ComprasPago[]
    tiposPago:    { Cod_Tipo_Amort: string; Descripcion: string }[]
    centrosCosto: { idCentroCostos: number; Cod_CC: string; Descripcion: string }[]
}

export interface ComprasPagoPayload {
    id:            number | null
    fecha:         string
    tipoPago:      string
    centroCosto:   number | null
    observaciones: string | null
    importe:       number
    eliminar:      boolean
}

export interface ComprasTransporteFila {
    idTransporte:     number
    IdUndTransporte:  number | null
    NroPlaca:         string | null
    MarcaUndTransp:   string | null
    ciudadTransporte: string | null
    kmTransporte:     string | null
    observTransporte: string | null
    idDetalle:        number | null
    ingresos:         number | null
    egresos:          number | null
    moneda:           string | null
    fechaMvto:        string | null
    ctaContable:      number | null
}

export interface ComprasTransporteDatos {
    filas:    ComprasTransporteFila[]
    unidades: { IdUndTransporte: number; NroPlaca: string; MarcaUndTransp: string | null }[]
    ciudades: string[]
    lineas:   {
        Id_Compras_Detalle: number
        Articulo:           string
        NombreItem:         string | null
        Egreso:             number
        CuentaContab:       number | null
    }[]
}

export interface ComprasTransportePayload {
    id:            number | null
    idUnd:         number | null
    ciudad:        string | null
    km:            string | null
    observaciones: string | null
    idDetalle:     number | null
    eliminar:      boolean
}

/** Compra propuesta al leer la factura del proveedor (POST /contabilidad/compras/leer-factura). */
export interface LecturaFactura {
    cabecera: Partial<Record<
        'codProv' | 'proveedorNombre' | 'tipoDoc' | 'serie' | 'numero' | 'fechaEmision' | 'moneda' |
        'importeTotal' | 'tasaIGV' | 'condicion' | 'almacen' | 'periodo' | 'anio' | 'exonerado' |
        'inafecto' | 'observaciones' | 'responsable' | 'idClasificacionBienes' | 'nrOC', string>>
    diasCredito: number | null
    lineas: {
        descripcionFactura: string
        idArticulo:      string
        articulo:        string
        nombreItem:      string
        cantidad:        string
        lote:            string
        vctoArt:         string
        importeAfecto:   string
        importeNoAfecto: string
        cuentaContab:    string
        centroCostos:    string
    }[]
    /** Productos de la factura que no existen en el catálogo. */
    productosNuevos: string[]
    avisos: string[]
    yaRegistrado: { clave: number; nroRegistro: number | null } | null
}
