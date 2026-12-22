'use client'

import { useState, useCallback } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import {FileText, Plus, Truck, Settings, CreditCard, Target, FlaskConical, Hash, Landmark, MessageCircle, Pill, Calculator, Images, Smartphone, Image as ImageIcon} from "lucide-react" // Se agregó Pill
import AppConfigSection from "@/components/configuraciones/AppConfigSection";
import SequentialSection from "@/components/configuraciones/SequentialSection";
import ClientConditionsSection from "@/components/configuraciones/ClientConditionsSection";
import MetasConfigSection from "@/components/configuraciones/MetasConfigSection";
import LaboratoriosSection from "@/components/configuraciones/Laboratoriossection";
import CreditLineSection from "@/components/configuraciones/CreditLineSection";
import ClienteReferenciaSection from "@/components/configuraciones/ClienteReferenciaSection";
import WhatsappSection from "@/components/configuraciones/WhatsappSection";
import SustitutosSection from "@/components/configuraciones/SustitutosSection";
import CostosSection from "@/components/configuraciones/CostosSection";
import AccesosAppClientesSection from "@/components/configuraciones/AccesosAppClientesSection";
import ImagenesCatalogoSection from "@/components/configuraciones/ImagenesCatalogoSection";

const sections = [
    {
        id: "secuenciales",
        title: "Comprobantes",
        description: "Secuenciales de Facturas, Boletas, Notas de Crédito y Notas de Débito",
        icon: FileText,
        color: "blue"
    },
    {
        id: "guias",
        title: "Guías de Remisión",
        description: "Secuenciales para traslado de bienes",
        icon: Truck,
        color: "green"
    },
    {
        id: "otros_correlativos",
        title: "Otros Correlativos",
        description: "Secuenciales para otros documentos internos",
        icon: Hash,
        color: "teal"
    },
    {
        id: "condiciones_cliente",
        title: "Condiciones de Pago",
        description: "Asignación de condiciones de crédito y pago a cliente-cobranza",
        icon: CreditCard,
        color: "purple"
    },
    {
        id: "metas",
        title: "Metas Comerciales",
        description: "Gestión de ciclos, laboratorios, vendedores y productos",
        icon: Target,
        color: "sky"
    },
    {
        id: "costos",
        title: "Costos por Artículo",
        description: "Costo unitario por periodo que consume el reporte de ventas",
        icon: Calculator,
        color: "green"
    },
    {
        id: 'laboratorios',
        title: 'Laboratorios',
        description: 'Líneas genéticas y laboratorios del sistema',
        icon: FlaskConical,
        color: 'sky',
    },
    {
        id: "sustitutos",
        title: "Productos Sustitutos",
        description: "Gestión de equivalencias y sustitutos para dispensación",
        icon: Pill,
        color: "indigo"
    },
    {
        id: "imagenes_catalogo",
        title: "Imágenes Catálogo",
        description: "Foto de cada producto para el catálogo de clientes",
        icon: ImageIcon,
        color: "violet"
    },
    {
        id: "configuraciones",
        title: "Ajustes del Sistema",
        description: "Variables y llaves de configuración global",
        icon: Settings,
        color: "orange"
    },
    {
        id: "lineas_credito",
        title: "Líneas de Crédito",
        description: "Gestión de límites de crédito por cliente",
        icon: Landmark,
        color: "amber"
    },
    {
        id: "accesos_app_clientes",
        title: "Accesos App Clientes",
        description: "Aprobar o retirar el acceso de clientes a cliente.difar.click",
        icon: Smartphone,
        color: "emerald"
    },
    {
        id: "cliente_referencias",
        title: "Referencias de Dirección",
        description: "Imágenes de la fachada y puntos de referencia por cliente",
        icon: Images,
        color: "rose"
    },
    {
        id: "whatsapp",
        title: "WhatsApp",
        description: "Números que recibirán notificaciones de ventas",
        icon: MessageCircle,
        color: "green"
    },
]

const iconColorMap: Record<string, string> = {
    secuenciales: "text-blue-600",
    guias: "text-green-600",
    otros_correlativos: "text-teal-600",
    condiciones_cliente: "text-purple-600",
    metas: "text-sky-600",
    configuraciones: "text-orange-600",
    laboratorios: 'text-sky-600',
    sustitutos: 'text-indigo-600',
    lineas_credito: "text-amber-600",
    accesos_app_clientes: "text-emerald-600",
    cliente_referencias: "text-rose-600",
    imagenes_catalogo: "text-violet-600",
    whatsapp: "text-green-600",
}

const activeBgMap: Record<string, string> = {
    secuenciales: "bg-blue-50 border-blue-500 text-blue-700",
    guias: "bg-green-50 border-green-500 text-green-700",
    otros_correlativos: "bg-teal-50 border-teal-500 text-teal-700",
    condiciones_cliente: "bg-purple-50 border-purple-500 text-purple-700",
    metas: "bg-sky-50 border-sky-500 text-sky-700",
    configuraciones: "bg-orange-50 border-orange-500 text-orange-700",
    laboratorios: 'bg-sky-50 border-sky-500 text-sky-700',
    sustitutos: 'bg-indigo-50 border-indigo-500 text-indigo-700',
    lineas_credito: "bg-amber-50 border-amber-500 text-amber-700",
    accesos_app_clientes: "bg-emerald-50 border-emerald-500 text-emerald-700",
    cliente_referencias: "bg-rose-50 border-rose-500 text-rose-700",
    imagenes_catalogo: "bg-violet-50 border-violet-500 text-violet-700",
    whatsapp: "bg-green-50 border-green-500 text-green-700",
}

const activeIconBg: Record<string, string> = {
    secuenciales: "bg-blue-100 text-blue-600",
    guias: "bg-green-100 text-green-600",
    otros_correlativos: "bg-teal-100 text-teal-600",
    condiciones_cliente: "bg-purple-100 text-purple-600",
    metas: "bg-sky-100 text-sky-600",
    configuraciones: "bg-orange-100 text-orange-600",
    laboratorios: 'bg-sky-100 text-sky-600',
    sustitutos: 'bg-indigo-100 text-indigo-600',
    lineas_credito: "bg-amber-100 text-amber-600",
    accesos_app_clientes: "bg-emerald-100 text-emerald-600",
    cliente_referencias: "bg-rose-100 text-rose-600",
    imagenes_catalogo: "bg-violet-100 text-violet-600",
    whatsapp: "bg-green-100 text-green-600",
}

export default function ConfiguracionesPage() {
    const [activeSection, setActiveSection] = useState("secuenciales")
    const [openModalFn, setOpenModalFn] = useState<(() => void) | null>(null)

    const handleSetOpenModalFn = useCallback((fn: (() => void) | null) => {
        setOpenModalFn(fn ? () => fn : null)
    }, [])

    const currentSectionData = sections.find(s => s.id === activeSection)

    return (
        <div className="grid grid-cols-1 gap-6">
            <div className="flex flex-col gap-2">
                <h1 className="text-3xl font-bold tracking-tight text-foreground">Configuraciones del Sistema</h1>
                <p className="text-muted-foreground">Administra los parámetros base, secuenciales y guías del aplicativo</p>
            </div>

            <div className="flex min-w-0 flex-col lg:flex-row gap-6">
                <div className="min-w-0 lg:w-1/4">
                    <Card>
                        <CardContent className="p-0">
                            <div className="space-y-1">
                                {sections.map((section) => {
                                    const Icon = section.icon
                                    const isActive = activeSection === section.id
                                    return (
                                        <button
                                            key={section.id}
                                            onClick={() => setActiveSection(section.id)}
                                            className={`w-full text-left p-4 hover:bg-muted transition-colors border-l-4 ${
                                                isActive ? activeBgMap[section.id] : 'border-transparent text-muted-foreground'
                                            }`}
                                        >
                                            <div className="flex items-center gap-3">
                                                <div className={`p-2 rounded-lg ${isActive ? activeIconBg[section.id] : 'bg-muted text-muted-foreground'}`}>
                                                    <Icon className="h-4 w-4" />
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <div className="font-medium text-sm">{section.title}</div>
                                                    <div className="text-xs text-muted-foreground truncate">{section.description}</div>
                                                </div>
                                            </div>
                                        </button>
                                    )
                                })}
                            </div>
                        </CardContent>
                    </Card>
                </div>

                <div className="min-w-0 lg:w-3/4">
                    <Card>
                        <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                            <div className="space-y-1">
                                <CardTitle className="flex items-center gap-2">
                                    {currentSectionData && (() => {
                                        const Icon = currentSectionData.icon
                                        return <Icon className={`h-5 w-5 ${iconColorMap[activeSection]}`} />
                                    })()}
                                    Gestión de {currentSectionData?.title}
                                </CardTitle>
                                <CardDescription>
                                    {activeSection === "configuraciones"
                                        ? "Configura las variables de entorno de la base de datos."
                                        : activeSection === "lineas_credito"
                                            ? "Gestiona las líneas de crédito asignadas a cada cliente."
                                            : activeSection === "metas"
                                                ? "Administra ciclos, metas por laboratorio, vendedor y producto."
                                                : activeSection === "condiciones_cliente"
                                                    ? "Asigna condiciones de pago a cliente-cobranza específicos."
                                                    : activeSection === "otros_correlativos"
                                                        ? "Configura la numeración para otros documentos internos."
                                                        : activeSection === "sustitutos"
                                                            ? "Administra los productos equivalentes o sustitutos para dispensación."
                                                            : activeSection === "costos"
                                                                ? "Carga el costo unitario por periodo. El reporte de ventas lo usa en vez del costo del kardex."
                                                            : activeSection === "whatsapp"
                                                                ? "Registra los números de WhatsApp que recibirán notificaciones de ventas."
                                                            : activeSection === "imagenes_catalogo"
                                                                ? "Sube la foto de cada producto. Se guarda en la carpeta catalogo del bucket difar-imagenes y se ve en el catálogo de clientes."
                                                            : activeSection === "accesos_app_clientes"
                                                                ? "Clientes que pidieron entrar a la app. Compara sus datos con la ficha del maestro antes de aprobar."
                                                            : activeSection === "cliente_referencias"
                                                                ? "Carga las imágenes de referencia de la dirección de cada cliente. Se ven junto al mapa en la página Clientes."
                                                                : `Configura la numeración para ${activeSection === "secuenciales" ? "facturas y boletas" : "guías de remisión"}`}
                                </CardDescription>
                            </div>
                            {activeSection !== 'lineas_credito' && activeSection !== 'cliente_referencias' && activeSection !== 'accesos_app_clientes' && activeSection !== 'imagenes_catalogo' && openModalFn !== null && (
                              <Button
                                onClick={() => openModalFn()}
                                className="flex items-center gap-2 w-full sm:w-auto"
                              >
                                <Plus className="h-4 w-4"/> Nuevo Registro
                              </Button>
                            )}
                        </CardHeader>

                        <CardContent>
                            {activeSection === "configuraciones" ? (
                                <AppConfigSection onOpenModalChange={handleSetOpenModalFn} />
                            ) : activeSection === "condiciones_cliente" ? (
                                <ClientConditionsSection onOpenModalChange={handleSetOpenModalFn} />
                            ) : activeSection === 'lineas_credito' ? (
                                <CreditLineSection onOpenModalChange={handleSetOpenModalFn} />
                            ) : activeSection === 'accesos_app_clientes' ? (
                                <AccesosAppClientesSection onOpenModalChange={handleSetOpenModalFn} />
                            ) : activeSection === 'imagenes_catalogo' ? (
                                <ImagenesCatalogoSection onOpenModalChange={handleSetOpenModalFn} />
                            ) : activeSection === 'cliente_referencias' ? (
                                <ClienteReferenciaSection onOpenModalChange={handleSetOpenModalFn} />
                            ) : activeSection === "metas" ? (
                                <MetasConfigSection onOpenModalChange={handleSetOpenModalFn} />
                            ) : activeSection === 'laboratorios' ? (
                                <LaboratoriosSection onOpenModalChange={handleSetOpenModalFn} />
                            ) : activeSection === 'whatsapp' ? (
                                <WhatsappSection onOpenModalChange={handleSetOpenModalFn} />
                            ) : activeSection === 'sustitutos' ? (
                                <SustitutosSection onOpenModalChange={handleSetOpenModalFn} />
                            ) : activeSection === 'costos' ? (
                                <CostosSection onOpenModalChange={handleSetOpenModalFn} />
                            ) : (
                                <SequentialSection
                                    key={activeSection}
                                    sectionType={activeSection as "secuenciales" | "guias" | "otros_correlativos"}
                                    onOpenModalChange={handleSetOpenModalFn}
                                />
                            )}
                        </CardContent>
                    </Card>
                </div>
            </div>
        </div>
    )
}