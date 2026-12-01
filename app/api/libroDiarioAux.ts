import apiClient from "./client";

// =====================================================================
// Libro Diario Auxiliar (captura del Diario) — cliente del controller nuevo
// Un único dispatcher con switch/case que enruta cada acción al endpoint.
// =====================================================================
const BASE = '/contabilidad/libro-diario-aux';

export type LdaAccion =
  | 'combo' | 'listar' | 'obtener' | 'guardar' | 'eliminar' | 'eliminarDetalle';

export async function libroDiarioAux(accion: LdaAccion, payload: any = {}): Promise<any> {
  switch (accion) {
    case 'combo':
      return apiClient.get(`${BASE}/combos/${payload.tipo}`, { params: payload.params || {} });
    case 'listar':
      return apiClient.get(`${BASE}/listar`, { params: payload.params || {} });
    case 'obtener':
      return apiClient.get(`${BASE}/${payload.item}`, { params: payload.params || {} });
    case 'guardar':
      return apiClient.post(`${BASE}/guardar`, payload.body || {});
    case 'eliminar':
      return apiClient.delete(`${BASE}/${payload.item}`, { params: payload.params || {} });
    case 'eliminarDetalle':
      return apiClient.post(`${BASE}/${payload.item}/eliminar-detalle`, payload.body || {});
    default:
      throw new Error(`Acción no soportada: ${accion}`);
  }
}

// Atajos sobre el dispatcher
export const ldaCombo          = (tipo: string, params?: any) => libroDiarioAux('combo', { tipo, params });
export const ldaListar         = (params?: any)               => libroDiarioAux('listar', { params });
export const ldaObtener        = (item: number, params?: any) => libroDiarioAux('obtener', { item, params });
export const ldaGuardar        = (body: any)                  => libroDiarioAux('guardar', { body });
export const ldaEliminar       = (item: number, params?: any) => libroDiarioAux('eliminar', { item, params });
export const ldaEliminarDetalle = (item: number, body: any)   => libroDiarioAux('eliminarDetalle', { item, body });
