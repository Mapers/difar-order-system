'use client'

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Search } from "lucide-react"
import React, { useEffect, useState } from "react"
import { Skeleton } from "@/components/ui/skeleton"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { consultDocClientRequest, fetchTypeDocuments } from "@/app/api/reports"
import { TypeDocument, Document, Zone } from "@/app/types/report/report-interface"
import { normalizeDocumentCode } from "@/app/utils/normalizeDocumentCode"
import { documentoSchema } from '@/schemas/reports/documentoSchema'
import { toast } from "@/app/hooks/useToast"
import ZoneClientReport from "@/components/reporte/zoneClientReport"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { z } from 'zod'
import { ZoneReportSkeleton } from "@/components/skeleton/ZoneReportSkeleton"
import { useAuth } from "@/context/authContext";

import ExportDocumentClientPdfButton from "@/components/reporte/exportDocumentClientPdfButton";

/** Tipo de comprobante según la letra de la serie: F001 -> 01 (factura), B001 -> 03 (boleta). */
const tipoPorSerie = (codigo: string | null): string => {
  const letra = (codigo ?? '').charAt(0)
  return letra === 'F' ? '01' : letra === 'B' ? '03' : ''
}

export default function DocumentClientPage() {
  const [typesDocuments, setTypesDocuments] = useState<TypeDocument[]>([])
  const [dataZoneClient, setDataZoneClient] = useState<Zone[]>([])
  const [loading, setLoading] = useState(false)
  const [loadingZone, setLoadingZone] = useState(false)
  const [isEmpty, setIsEmpty] = useState(false)
  const [selectedDocumentCode, setSelectedDocumentCode] = useState<string>("")
  const [documentCode, setDocumentCode] = useState<string>("")
  const [activeTab, setActiveTab] = useState<string>("0")
  const auth = useAuth()

  const getTypesDocuments = async () => {
    try {
      setLoading(true)
      const response = await fetchTypeDocuments()
      if (response.status !== 200) throw new Error("Error al obtener tipos de documentos")
      const data = response?.data?.data
      setTypesDocuments(data)
    } catch (error) {
      console.error("Error fetching clients:", error)
    } finally {
      setLoading(false)
    }
  }

  const searchDocument = async () => {
    setLoadingZone(true)
    try {
      if (!documentCode.trim()) {
        setIsEmpty(true)
        return;
      }
      setIsEmpty(false)
      const normalizedDocumenCode = normalizeDocumentCode(documentCode)

      // Sin tipo elegido, se deduce de la serie (F = factura, B = boleta), como en SUNAT.
      const tipoDocumento = selectedDocumentCode || tipoPorSerie(normalizedDocumenCode)
      if (!tipoDocumento) {
        toast({ title: "Consultar Cliente", description: 'Elige el tipo de documento (Factura, Boleta, Nota de crédito…) antes de buscar.', variant: "destructive" })
        return
      }
      if (!selectedDocumentCode && typesDocuments.some(t => t.Cod_Tipo === tipoDocumento)) setSelectedDocumentCode(tipoDocumento)

      const documento = `${tipoDocumento}-${normalizedDocumenCode}`
      documentoSchema.parse({ documento })
      const docClient: Document = { documento }

      let combinedData: Zone[] = [];

      if (auth.user?.codRepres && auth.user?.vendedores && auth.user?.vendedores.length > 0) {
        const promises = auth.user.vendedores.map(vendedor =>
            consultDocClientRequest(docClient, vendedor.codigo)
                .then(res => {
                  if(res.status === 200 && res.data?.data) {
                    return res.data.data;
                  }
                  return [];
                })
                .catch(err => {
                  console.error(`Error consultando doc para el vendedor ${vendedor.codigo}:`, err);
                  return [];
                })
        );

        const results = await Promise.all(promises);

        combinedData = results.flat();

      } else {
        const response = await consultDocClientRequest(docClient, auth.isVendedor() ? (auth.user?.codigo || null) : null)
        if (response.status !== 200) throw new Error("Error al consultar documento de cliente")
        combinedData = response?.data?.data || [];
      }

      setDataZoneClient(combinedData)
      setActiveTab("0")
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        toast({ title: "Consultar Cliente", description: error.errors[0]?.message, variant: "destructive" })
      } else {
        console.error("Error search document")
      }
    }
    finally {
      setLoadingZone(false)
    }
  }

  const handleSearchDocument = async (e: React.FormEvent) => {
    e.preventDefault()
    await searchDocument()
  }

  const handleDocumentSelect = (value: string) => {
    setSelectedDocumentCode(value)
  }

  useEffect(() => {
    getTypesDocuments()
    if (selectedDocumentCode && documentCode) {
      searchDocument()
    }
  }, [])

  return (
      <div className="grid gap-6 p-4 md:p-6">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-bold tracking-tight text-foreground">Consulta Documento Clientes</h1>
          <p className="text-muted-foreground">Gestiona la información de tus clientes.</p>
        </div>

        <Card className="shadow-md">
          <CardHeader className="flex flex-col gap-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold tracking-tight">Filtros de búsqueda</h2>
                <p className="text-sm text-muted-foreground">
                  Busca facturas o documentos específicos de un cliente
                </p>
              </div>

              <div className="flex sm:w-auto w-full">
                <ExportDocumentClientPdfButton
                    data={dataZoneClient}
                    disabled={loadingZone || dataZoneClient.length === 0}
                />
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-4 sm:items-center w-full">
              <Select value={selectedDocumentCode} onValueChange={handleDocumentSelect} required>
                <SelectTrigger className="bg-background w-full sm:w-60 h-10">
                  <SelectValue placeholder="Seleccionar Documento" />
                </SelectTrigger>
                <SelectContent>
                  {loading ? (
                      <div className="p-4">
                        <Skeleton className="h-4 w-full" />
                      </div>
                  ) : typesDocuments.length > 0 ? (
                      typesDocuments.map((c) => (
                          <SelectItem key={c.Cod_Tipo} value={c.Cod_Tipo}>
                            {c.Descripcion}
                          </SelectItem>
                      ))
                  ) : (
                      <div className="p-4 text-sm text-muted-foreground">
                        No se encontraron documentos
                      </div>
                  )}
                </SelectContent>
              </Select>

              <div className="relative border-red w-full sm:w-auto flex-1">
                <Input
                    type="search"
                    placeholder="Ej: F000-0000"
                    className={`pl-4 bg-background h-10 ${isEmpty ? 'border-red-500 focus:border-red-500 focus:ring-red-500' : ''}`}
                    value={documentCode}
                    onChange={(e) => {
                      setDocumentCode(e.target.value)
                    }}
                    required
                />
              </div>

              <Button
                  className="bg-blue-600 hover:bg-blue-700 w-full sm:w-auto h-10"
                  onClick={handleSearchDocument}
                  disabled={loadingZone}
              >
                <Search className="mr-2 h-4 w-4" />
                Buscar
              </Button>
            </div>
          </CardHeader>

          <CardContent>
            <div className="rounded-md border bg-background p-4">
              {loadingZone ? (
                  <ZoneReportSkeleton />
              ) : dataZoneClient.length > 0 ? (
                  <Tabs value={activeTab} onValueChange={setActiveTab}>
                    <TabsList className="grid grid-cols-2 sm:grid-cols-4 w-full h-auto gap-2 mb-6 p-1">
                      {dataZoneClient.map((zone, index) => (
                          <TabsTrigger
                              key={index}
                              value={index.toString()}
                              className="whitespace-normal h-auto py-2 text-xs sm:text-sm"
                          >
                            {zone.nomVend.length > 15
                                ? zone.nomVend.slice(0, 15) + '...'
                                : zone.nomVend}
                          </TabsTrigger>
                      ))}
                    </TabsList>

                    {dataZoneClient.map((zone, index) => (
                        <TabsContent key={index} value={index.toString()} className="mt-0">
                          <ZoneClientReport zone={zone} clients={zone.document_dislab} />
                        </TabsContent>
                    ))}
                  </Tabs>
              ) : (
                  <div className="flex flex-col items-center justify-center py-16 bg-background rounded-lg border-2 border-dashed border-border">
                    <p className="text-muted-foreground font-medium text-center px-4">
                      No hay datos de ventas para mostrar con los filtros seleccionados.
                    </p>
                  </div>
              )}
            </div>
          </CardContent>

        </Card>
      </div>
  )
}