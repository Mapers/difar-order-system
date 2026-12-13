'use client'

import React, { useEffect } from "react"
import { useRouter } from "next/navigation"
import { SideNav } from "@/components/side-nav"
import { MobileNav } from "@/components/mobile-nav"
import { TopBar } from "@/components/layout/TopBar"
import { NotificationArrivalModal } from "@/components/notifications/NotificationArrivalModal"
import { useAuth } from "@/context/authContext"
import { SidebarProvider, useSidebar } from "@/context/sidebarContext"
import { IvanWidget } from "@/components/ivan/IvanWidget"
import { AvisoEstadoSunat } from "@/components/comprobantes/AvisoEstadoSunat"
import { GuardaMenu } from "@/components/auth/GuardaMenu"
import { AvisoVersionNueva } from "@/components/auth/AvisoVersionNueva"
import { GuiaProvider } from "@/components/contabilidad/guia/GuiaProvider"
import { FondoLogin } from "@/components/auth/FondoLogin"
import { IndicadorNavegacion } from "@/components/layout/IndicadorNavegacion"

function DashboardContent({ children }: { children: React.ReactNode }) {
    const { isAuthenticated, loading } = useAuth()
    const { collapsed } = useSidebar()
    const router = useRouter()

    useEffect(() => {
        if (!loading && !isAuthenticated) {
            router.push('/')
        }
    }, [isAuthenticated, loading, router])

    return (
        <div className="flex min-h-screen bg-gradient-to-br">
            {/* Mismo fondo del inicio de sesión, tenue y quieto, detrás de todas las pantallas. */}
            <FondoLogin suave />
            <SideNav />
            <MobileNav />
            <div className={`min-w-0 flex-1 transition-all duration-300 ${collapsed ? "md:pl-20" : "md:pl-72"}`}>
                <TopBar />
                <div className="relative p-4 pt-20 md:p-8 md:pt-8">
                    <GuardaMenu>{children}</GuardaMenu>
                    {/* Mientras llega la vista tocada en el menú: barra arriba y aviso sobre el contenido. */}
                    <IndicadorNavegacion />
                </div>
            </div>
            <NotificationArrivalModal />
            <AvisoEstadoSunat />
            <IvanWidget />
            <AvisoVersionNueva />
        </div>
    )
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
    return (
        <SidebarProvider>
            <GuiaProvider>
                <DashboardContent>{children}</DashboardContent>
            </GuiaProvider>
        </SidebarProvider>
    )
}
