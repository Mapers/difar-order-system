// Tipos del Libro Diario Auxiliar (captura del Diario)

export interface LdaLinea {
  idDetalle?: number | null;
  tipoDoc: string | null;
  serie: string | null;
  numeroDoc: number | null;
  nombre: string | null;        // mnombrerazsoc.Codigo
  nombreDesc?: string;
  concepto: string | null;
  debe: number;
  abono: number;
  centroCostos: string | null;
  ctaContable: number | null;   // mplancuentas.IdCtaContable
  codContable?: string;
  idGalpon?: number | null;
  fecEmision?: string | null;
  fecVcto?: string | null;
  provision?: number;
  tipAmortiza?: string | null;
  codvend?: number | null;
}

export interface LdaCabecera {
  item?: number | null;
  numeroVoucher?: number | null;
  fecha: string | null;
  moneda: string;              // 'NSO' | 'USD'
  mes: string | null;
  anio: string | null;
  glosa: string | null;
  tipoAsiento: number;         // SaldoInicial
  destino: number;             // 0/1
}

export interface LdaComboItem {
  [k: string]: any;
}
