import { useState, useCallback, useRef, useEffect } from 'react'
import apiClient from '@/app/api/client'
import { cabeceraSesion } from '@/app/api/sesion'
import { toast } from '@/app/hooks/useToast'
import { prepararParaEnvio } from '@/lib/subida-archivos'
import { motivoError } from '@/lib/registroPlanilla'
import {
    AdminInfo,
    Catalogo,
    CatalogosBanco,
    NuevoDetalle,
    PlanillaCabecera,
    PlanillaDetalle,
    ResumenDia, VendedorInfo
} from "@/app/types/planilla-types";

/**
 * Planilla que el vendedor está llenando: como en la app, sigue abierta aunque vaya a otro módulo y vuelva
 * (se pierde al recargar la página, igual que al cerrar la app).
 */
let EN_CURSO: { clave: string; planilla: PlanillaCabecera; detalle: PlanillaDetalle[] } | null = null

export function usePlanillaCobranza(opciones: { recordar?: string | null } = {}) {
    const recordar = opciones.recordar ?? null
    const [tiposComprobante, setTiposComprobante] = useState<Catalogo[]>([])
    const [bancos,           setBancos]           = useState<CatalogosBanco[]>([])
    const [loadingCatalogos, setLoadingCatalogos] = useState(false)

    const [planillaActiva, setPlanillaActiva] = useState<PlanillaCabecera | null>(null)
    const [detalle,        setDetalle]        = useState<PlanillaDetalle[]>([])
    const [loadingDetalle, setLoadingDetalle] = useState(false)

    const restaurado = useRef(false)
    useEffect(() => {
        if (!recordar || restaurado.current) return
        restaurado.current = true
        if (EN_CURSO && EN_CURSO.clave === recordar) {
            setPlanillaActiva(EN_CURSO.planilla)
            setDetalle(EN_CURSO.detalle)
        } else EN_CURSO = null
    }, [recordar])
    useEffect(() => {
        if (!recordar || !restaurado.current) return
        EN_CURSO = planillaActiva && planillaActiva.estado === 'borrador' ? { clave: recordar, planilla: planillaActiva, detalle } : null
    }, [recordar, planillaActiva, detalle])

    const [misPlanillas,        setMisPlanillas]        = useState<PlanillaCabecera[]>([])
    const [loadingMisPlanillas, setLoadingMisPlanillas] = useState(false)

    const [planillasAdmin, setPlanillasAdmin] = useState<PlanillaCabecera[]>([])
    const [resumenDia,     setResumenDia]     = useState<ResumenDia | null>(null)
    const [loadingAdmin,   setLoadingAdmin]   = useState(false)

    const fetchCatalogos = useCallback(async () => {
        setLoadingCatalogos(true)
        try {
            const res = await apiClient.get('/planilla-cobranza/catalogos')
            setTiposComprobante(res.data?.data?.tiposComprobante || [])
            setBancos(res.data?.data?.bancos || [])
        } catch {
            toast({ title: 'Error', description: 'No se pudieron cargar los catálogos.', variant: 'destructive' })
        } finally {
            setLoadingCatalogos(false)
        }
    }, [])

    const generarCorrelativo = useCallback(async (
        vendedor: VendedorInfo,
        fecha_ruta: string,
        zona: string,
        opciones: { admin?: boolean } = {}
    ) => {
        try {
            // Administración: crea la planilla a nombre del vendedor elegido; el backend
            // registra quién la creó (creado_por) con el token de la sesión.
            const res = opciones.admin
                ? await apiClient.post('/planilla-cobranza/admin/correlativo', {
                    id_vendedor: vendedor.id_vendedor,
                    fecha_ruta,
                    zona,
                }, { headers: cabeceraSesion() })
                : await apiClient.post('/planilla-cobranza/correlativo', {
                    id_vendedor:     vendedor.id_vendedor,
                    codigo_vendedor: vendedor.codigo_vendedor || null,
                    nombre_vendedor: vendedor.nombre_vendedor || null,
                    ciudad:          vendedor.ciudad          || null,
                    fecha_ruta,
                    zona,
                })
            const planilla = res.data?.data?.planilla
            // Si mientras tanto se cambió de vendedor (modo administración), no se muestra.
            if (consultaVendedor.current !== vendedor.id_vendedor && consultaVendedor.current !== null) return planilla
            setPlanillaActiva(planilla)
            setDetalle([])
            return planilla
        } catch (error: any) {
            toast({
                title: 'Error',
                description: error?.response?.data?.message || 'No se pudo generar la planilla.',
                variant: 'destructive'
            })
            return null
        }
    }, [])

    const limpiarPlanillaActiva = useCallback(() => {
        setPlanillaActiva(null)
        setDetalle([])
    }, [])

    const ultimaConsultaMis = useRef(0)
    // Vendedor elegido en modo administración (null = el usuario de la sesión).
    const consultaVendedor = useRef<number | string | null>(null)
    const fijarVendedor = useCallback((id: number | string | null) => { consultaVendedor.current = id }, [])

    /** Al cambiar de vendedor (modo administración): nada del anterior queda a la vista. */
    const reiniciarVendedor = useCallback(() => {
        ultimaConsultaMis.current++
        setPlanillaActiva(null)
        setDetalle([])
        setMisPlanillas([])
    }, [])

    /** Vuelve a leer los registros de la planilla en curso (sin avisos si falla). */
    const recargarDetalle = useCallback(async (id_planilla: number) => {
        try {
            const res = await apiClient.get(`/planilla-cobranza/${id_planilla}/detalle`)
            const det: PlanillaDetalle[] = res.data?.data?.detalle || []
            setDetalle(det)
            return det
        } catch {
            return null
        }
    }, [])

    const cargarBorrador = useCallback((planilla: PlanillaCabecera, detalleRegs: PlanillaDetalle[]) => {
        setPlanillaActiva(planilla)
        setDetalle(detalleRegs)
    }, [])

    /**
     * Agrega un detalle a la planilla.
     * Si se proveen vouchers (File[]) los envía como multipart/form-data,
     * de lo contrario usa JSON normal.
     */
    const agregarDetalle = useCallback(async (
        id_planilla: number,
        registro: NuevoDetalle,
        vouchers: File[] = [],
        // alError: el motivo se entrega a quien llama (el formulario lo muestra sin perder lo escrito) en vez del aviso.
        opciones: { silencioso?: boolean; alError?: (motivo: string) => void } = {}
    ) => {
        setLoadingDetalle(true)
        try {
            let res: any

            // El servidor no acepta envíos de más de ~1 MB: las fotos se reducen antes.
            try {
                vouchers = await prepararParaEnvio(vouchers)
            } catch (e: any) {
                if (opciones.alError) opciones.alError(e?.message || 'No se pudo agregar el registro.')
                else toast({ title: 'Archivos muy pesados', description: e?.message, variant: 'destructive' })
                return null
            }

            if (vouchers.length > 0) {
                const form = new FormData()

                Object.entries(registro).forEach(([key, value]) => {
                    if (value !== undefined && value !== null) {
                        form.append(key, String(value))
                    }
                })

                vouchers.forEach(file => form.append('vouchers', file))

                res = await apiClient.post(
                    `/planilla-cobranza/${id_planilla}/detalle`,
                    form,
                    { headers: { 'Content-Type': 'multipart/form-data' } }
                )
            } else {
                res = await apiClient.post(
                    `/planilla-cobranza/${id_planilla}/detalle`,
                    registro
                )
            }

            let nuevo = res.data?.data?.detalle
            if (nuevo) {
                setDetalle(prev => [...prev, nuevo])
            } else {
                // Sin el registro en la respuesta: se vuelve a leer la planilla.
                const det = await recargarDetalle(id_planilla)
                if (!det) {
                    // Se guardó, pero no se pudo releer. Quien llama en silencio lo trata como la app (guardado sin detalle).
                    if (opciones.silencioso) return { ...registro, sin_releer: true }
                    toast({ title: 'Registro agregado', description: 'No se pudo actualizar la lista. Recarga la planilla antes de agregar otro.', variant: 'warning' })
                    return { ...registro }
                }
                nuevo = det[det.length - 1] ?? { ...registro }
            }
            // El servidor no guarda otra copia de una foto que ya estaba en la planilla (04/12/2026).
            const repetidos = Number(res.data?.data?.vouchers_repetidos ?? 0)
            if (!opciones.silencioso) toast({
                title: 'Registro agregado',
                description: `${registro.nombre_cliente} — S/ ${Number(registro.importe).toFixed(2)}` +
                    (vouchers.length > 0 ? ` · ${vouchers.length} voucher${vouchers.length > 1 ? 's' : ''}` : '') +
                    (repetidos > 0 ? '. Este voucher ya estaba en la planilla: se usó el mismo, sin subir otra copia.' : '')
            })
            return nuevo
        } catch (error: any) {
            const motivo = motivoError(error, 'No se pudo agregar el registro.')
            if (opciones.alError) opciones.alError(motivo)
            else toast({ title: 'Error', description: motivo, variant: 'destructive' })
            return null
        } finally {
            setLoadingDetalle(false)
        }
    }, [recargarDetalle])

    /** Elimina una planilla en borrador del vendedor, con sus registros y vouchers. */
    const eliminarPlanilla = useCallback(async (id_planilla: number, vendedor: VendedorInfo) => {
        try {
            await apiClient.delete(`/planilla-cobranza/${id_planilla}`, { params: { id_vendedor: vendedor.id_vendedor } })
            toast({ title: 'Planilla eliminada' })
            return true
        } catch (error: any) {
            toast({
                title: 'Error',
                description: error?.response?.data?.message || 'No se pudo eliminar la planilla.',
                variant: 'destructive'
            })
            return false
        }
    }, [])

    /** Devuelve true si se eliminó. `silencioso`: el aviso lo da quien llama (dice si el voucher se descartó). */
    const eliminarDetalle = useCallback(async (id_planilla: number, id_detalle: number, opciones: { silencioso?: boolean } = {}) => {
        try {
            await apiClient.delete(`/planilla-cobranza/${id_planilla}/detalle/${id_detalle}`)
            setDetalle(prev => prev.filter(d => d.id_detalle !== id_detalle))
            if (!opciones.silencioso) toast({ title: 'Registro eliminado' })
            return true
        } catch (error: any) {
            const motivo = motivoError(error, 'No se pudo eliminar el registro.')
            toast(opciones.silencioso ? { description: motivo } : { title: 'Error', description: motivo, variant: 'destructive' })
            return false
        }
    }, [])

    /** Solo consulta el detalle de una planilla, sin cambiar la que se está llenando. */
    const consultarDetalle = useCallback(async (id_planilla: number) => {
        try {
            const res = await apiClient.get(`/planilla-cobranza/${id_planilla}/detalle`)
            const { planilla, detalle: det } = res.data?.data || {}
            return { planilla, detalle: (det || []) as PlanillaDetalle[] }
        } catch {
            toast({ title: 'Error', description: 'No se pudo cargar el detalle.', variant: 'destructive' })
            return null
        }
    }, [])

    const fetchDetalle = useCallback(async (id_planilla: number) => {
        setLoadingDetalle(true)
        try {
            const res = await apiClient.get(`/planilla-cobranza/${id_planilla}/detalle`)
            const { planilla, detalle: det } = res.data?.data || {}
            if (planilla) setPlanillaActiva(planilla)
            setDetalle(det || [])
            return { planilla, detalle: det }
        } catch {
            toast({ title: 'Error', description: 'No se pudo cargar el detalle.', variant: 'destructive' })
            return null
        } finally {
            setLoadingDetalle(false)
        }
    }, [])

    const enviarPlanilla = useCallback(async (
        id_planilla: number,
        vendedor: VendedorInfo,
        /** Lo que decidió el vendedor con los sobrantes (excedentes no aplicables y observación para Contabilidad). */
        decision?: { excedentes_no_aplicables: number[]; observacion_contabilidad?: string } | null
    ) => {
        try {
            const res = await apiClient.put(`/planilla-cobranza/${id_planilla}/enviar`, {
                id_vendedor: vendedor.id_vendedor,
                ...(decision ?? {}),
            })
            const planilla = res.data?.data?.planilla
            setPlanillaActiva(planilla)
            // Como la app: un solo texto, sin título.
            toast({ description: `Planilla ${planilla?.numero_planilla} enviada al administrador.` })
            return planilla
        } catch (error: any) {
            toast({ description: motivoError(error, 'No se pudo enviar la planilla.') })
            return null
        }
    }, [])

    const reenviarPlanilla = useCallback(async (
        id_planilla: number,
        vendedor: VendedorInfo,
        registros: NuevoDetalle[]
    ) => {
        try {
            const res = await apiClient.put(`/planilla-cobranza/${id_planilla}/reenviar`, {
                id_vendedor: vendedor.id_vendedor,
                registros,
            })
            const { planilla, detalle: det } = res.data?.data || {}
            setMisPlanillas(prev =>
                prev.map(p => p.id_planilla === id_planilla ? { ...p, ...planilla } : p)
            )
            toast({
                title: '✓ Planilla reenviada',
                description: `${planilla?.numero_planilla} reenviada correctamente.`
            })
            return { planilla, detalle: det }
        } catch (error: any) {
            toast({
                title: 'Error',
                description: error?.response?.data?.message || 'No se pudo reenviar.',
                variant: 'destructive'
            })
            return null
        }
    }, [])

    const fetchMisPlanillas = useCallback(async (params: {
        id_vendedor:  number | string
        estado?:      string
        fecha_desde?: string
        fecha_hasta?: string
    }) => {
        const consulta = ++ultimaConsultaMis.current
        setLoadingMisPlanillas(true)
        try {
            const qs = new URLSearchParams(
                Object.fromEntries(
                    Object.entries(params)
                        .filter(([, v]) => v != null && v !== '')
                        .map(([k, v]) => [k, String(v)])
                )
            ).toString()
            const res = await apiClient.get(`/planilla-cobranza/mis-planillas?${qs}`)
            const planillas = res.data?.data?.data || []
            // Solo vale la última consulta: al cambiar de vendedor, una respuesta vieja no pisa la nueva.
            if (consulta !== ultimaConsultaMis.current) return planillas
            setMisPlanillas(planillas)
            return planillas
        } catch {
            toast({
                title: 'Error',
                description: 'No se pudieron cargar tus planillas.',
                variant: 'destructive'
            })
            return []
        } finally {
            setLoadingMisPlanillas(false)
        }
    }, [])

    const fetchPlanillasAdmin = useCallback(async (params: {
        estado?:      string
        fecha_desde?: string
        fecha_hasta?: string
        busqueda?:    string
    } = {}) => {
        setLoadingAdmin(true)
        try {
            const qs = new URLSearchParams(
                Object.fromEntries(
                    Object.entries(params).filter(([, v]) => v != null && v !== '')
                )
            ).toString()
            const res = await apiClient.get(`/planilla-cobranza/admin/lista${qs ? `?${qs}` : ''}`)
            const planillas = res.data?.data?.data || []
            setPlanillasAdmin(planillas)
            return planillas
        } catch {
            toast({
                title: 'Error',
                description: 'No se pudieron cargar las planillas.',
                variant: 'destructive'
            })
            return []
        } finally {
            setLoadingAdmin(false)
        }
    }, [])

    const fetchResumenDia = useCallback(async (fecha?: string) => {
        try {
            const res = await apiClient.get(
                `/planilla-cobranza/admin/resumen${fecha ? `?fecha=${fecha}` : ''}`
            )
            const resumen = res.data?.data?.resumen || null
            setResumenDia(resumen)
            return resumen
        } catch {
            return null
        }
    }, [])

    const validarPlanilla = useCallback(async (
        id_planilla: number,
        admin: AdminInfo,
        accion: 'validado' | 'rechazado',
        observacion_admin?: string
    ) => {
        try {
            const res = await apiClient.put(`/planilla-cobranza/${id_planilla}/validar`, {
                id_admin:          admin.id_admin,
                accion,
                observacion_admin: observacion_admin || null,
            })
            const planilla = res.data?.data?.planilla
            setPlanillasAdmin(prev =>
                prev.map(p => p.id_planilla === id_planilla ? { ...p, ...planilla } : p)
            )
            toast({
                title: accion === 'validado' ? '✓ Planilla validada' : '⚠ Planilla rechazada',
                description: planilla?.numero_planilla,
            })
            await fetchResumenDia()
            return planilla
        } catch (error: any) {
            toast({
                title: 'Error',
                description: error?.response?.data?.message || 'No se pudo procesar la acción.',
                variant: 'destructive'
            })
            return null
        }
    }, [fetchResumenDia])

    const eliminarPlanillaAdmin = useCallback(async (planilla: PlanillaCabecera, admin: AdminInfo) => {
        try {
            await apiClient.delete(`/planilla-cobranza/${planilla.id_planilla}`, { params: { id_admin: admin.id_admin } })
            setPlanillasAdmin(prev => prev.filter(p => p.id_planilla !== planilla.id_planilla))
            toast({ title: 'Planilla eliminada', description: planilla.numero_planilla })
            return true
        } catch (error: any) {
            toast({
                title: 'Error',
                description: error?.response?.data?.message || 'No se pudo eliminar la planilla.',
                variant: 'destructive'
            })
            return false
        }
    }, [])

    return {
        tiposComprobante, bancos, loadingCatalogos, fetchCatalogos,
        planillaActiva, detalle, loadingDetalle, consultarDetalle, eliminarPlanilla,
        generarCorrelativo, limpiarPlanillaActiva, cargarBorrador, reiniciarVendedor, recargarDetalle, fijarVendedor,
        agregarDetalle, eliminarDetalle, fetchDetalle,
        enviarPlanilla, reenviarPlanilla,
        misPlanillas, loadingMisPlanillas, fetchMisPlanillas,
        planillasAdmin, resumenDia, loadingAdmin,
        fetchPlanillasAdmin, fetchResumenDia, validarPlanilla,
        eliminarPlanillaAdmin,
    }
}