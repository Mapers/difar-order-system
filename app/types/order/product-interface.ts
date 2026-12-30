
// Interfaz request para escala y bonificado
export interface IPromocionRequest {
  idArticulo: string,
  cantidad: number
}

// Interfaz Bonificacion actual
export interface ICurrentBonification {
  bonificaciones: IBonificado[],
  productoSolicitado: string,
  nombreProductoSolicitado: string,
  cantidadSolicitada: number
}

// Interfaz Escala actual
export interface ICurrentScales {
  escalas: IEscala[],
  productoSolicitado: string,
  nombreProductoSolicitado: string,
  cantidadSolicitada: number,
  escalaAplicable: IEscala | null
}

// Interfaz Bonificacion actual
export interface ICurrent {
  bonificaciones: IBonificado[],
  productoSolicitado: string,
  nombreProductoSolicitado: string,
  cantidadSolicitada: number
}

// Interfaz escala
export interface IEscala {
  IdArticulo: string;
  Descripcion: string;
  minimo: number;
  maximo: number;
  precio_escala: string; 
  estado: string;
  Presentacion: string;
  PrincipioAdictivo: string;
  precio_contado_actual: string; 
  porcentaje_descuento: string; 
}

// Interfaz producto bonificado
export interface IBonificado {
  ProductoSolicitado: string;
  CantidadSolicitada: string;
  ProductoBonificado: string;
  CantidadBonificadaPorUnidad: string;
  VecesBonifica: number;
  TotalBonificados: string;
  NombreItem: string;
  Presentacion: string;
  PrecioBonificado: string;
  PrincipioActivo: string;
}

// Interfaz producto
export interface IProduct {
  IdArticulo: number;
  Codigo_Art: string;
  NombreItem: string;
  Stock: string;
  StockFisico?: string | number;
  /** Unidades en el almacén, con lo separado por otros pedidos (lo pone `conStockDisponible`). */
  StockTotal?: number;
  Descripcion: string;
  presentacion: string | null;
  tieneEscala: number;
  tieneBonificado: number;
  PUContado: string;
  PUCredito: string;
  PUPorMayor: string;
  PUPorMenor: string;
  isbonificado?: number;
  isescala?: number;
  principioActivo?: string;
  afecto_igv: number;
  tipo_afectacion_igv: string;
  tipo_afectacion_descripcion: string;
  tieneSustitutos: number;
}

/**
 * `Stock` pasa a ser lo disponible para vender: el backend manda en `StockFisico` el stock menos lo que ya
 * separaron otros pedidos. Así todos los topes de las pantallas usan lo disponible.
 */
export const conStockDisponible = (p: IProduct): IProduct => ({
  ...p,
  StockTotal: Number(p.Stock) || 0,
  Stock: String(Math.max(0, Number(p.StockFisico ?? p.Stock) || 0)),
});

/** "Disponible: 4 · Stock: 8 · Separado: 4"; si nadie separó nada, solo "Stock: 8". */
export const textoStock = (disponible: number | string, total?: number | string, decimales = 0) => {
  const d = Number(disponible) || 0, t = Number(total ?? d) || 0;
  return t > d
    ? `Disponible: ${d.toFixed(decimales)} · Stock: ${t.toFixed(decimales)} · Separado: ${(t - d).toFixed(decimales)}`
    : `Stock: ${d.toFixed(decimales)}`;
};

// Interfaz order item
export interface OrderItem {
  IdArticulo: number
  Codigo_Art: string
  NombreItem: string
  Cantidad: number
  Precio: number
  Total: number
}

// Interfaz  de producto selecionado
export interface ISelectedProduct {
  product: IProduct
  quantity: number
  isBonification?: boolean
  isEscale?: boolean
  bonificationId?: number
  appliedScale?: any
  finalPrice?: number
  isEdit?: boolean
  isAuthorize?: boolean
  lote?: string
}

export interface IAlmacen {
  IdAlmacen:   number
  Codigo_Alm:  string
  Descripcion: string
}