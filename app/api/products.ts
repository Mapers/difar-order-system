import { conStockDisponible } from "@/app/types/order/product-interface"

import apiClient from "./client";
import { IDate } from "@/app/types/product-interface";
import { IPromocionRequest } from "@/app/types/order/product-interface";

export const getDateProductsRequest = async (date: IDate, page: number = 1, perPage: number = 10): Promise<any> => {
    return apiClient.post(`/articulos/dateproducts?page=${page}&perPage=${perPage}`, date)
}
export const getProductsRequest = async (): Promise<any> => {
    return apiClient.get(`/articulos`)
}

export const getProductsLabRequest = async (laboratorio?: string, descripcion?: string, almacen?: number | null): Promise<any> => {
    return apiClient.get(`/articulos/byLab`, { params: { laboratorio, descripcion, almacen: almacen ?? undefined } })
}

export const getEscalasRequest = async (requestEscala: IPromocionRequest): Promise<any> => {
    return apiClient.post(`/articulos/escalas`, requestEscala)
}

export const getBonificadosRequest = async (requestBonificado: IPromocionRequest): Promise<any> => {
    return apiClient.post(`/articulos/bonificados`, requestBonificado)
}

export const getProductsByAlmacenRequest = async (almacen: number, codRepres: string): Promise<any> => {
    const res = await apiClient.get(`/articulos/byAlmacen?almacen=${almacen}&codRepres=${codRepres}`)
    const datos = res.data?.data
    if (Array.isArray(datos?.data)) datos.data = datos.data.map(conStockDisponible)
    return res
}