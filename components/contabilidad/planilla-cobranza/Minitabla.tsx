'use client'

import {CatalogosBanco, PlanillaDetalle, TipoComprobante} from "@/app/types/planilla-types";
import {claveDocumento, fmtFecha, fmtMoney, siglaBanco, totalDocumentos} from "@/lib/planilla.helper";

interface Props {
    registros:         PlanillaDetalle[]
    tiposComprobante:  TipoComprobante[]
    bancos:            CatalogosBanco[]
    editando?:         boolean
    onCambiar?:        (id: number, campo: string, valor: string) => void
    onEliminar?:       (id: number) => void
    /** Fila TOTAL al pie. Se apaga donde los totales ya se muestran en recuadros aparte. */
    mostrarTotales?:   boolean
}

/**
 * Registros agrupados por factura (en el orden en que aparece cada una): una factura pagada con varios depósitos
 * tiene un registro por depósito, pero se muestra una sola vez con sus pagos debajo. Sin documento, cada registro va solo.
 */
function agruparPorFactura(registros: PlanillaDetalle[]): PlanillaDetalle[][] {
    const grupos = new Map<string, PlanillaDetalle[]>()
    registros.forEach(r => {
        const k = claveDocumento(r) ?? `registro-${r.id_detalle}`
        const g = grupos.get(k)
        if (g) g.push(r)
        else grupos.set(k, [r])
    })
    return [...grupos.values()]
}

const cobradoDe = (filas: PlanillaDetalle[]) => filas.reduce((s, r) => s + Number(r.importe_cobrado || 0), 0)

function CellInput({
                       value, onChange, type = 'text', className = '',
                   }: {
    value: string; onChange: (v: string) => void; type?: string; className?: string
}) {
    return (
        <input
            type={type}
            step={type === 'number' ? '0.01' : undefined}
            value={value}
            onChange={e => onChange(e.target.value)}
            className={`text-xs border border-amber-200 rounded px-1.5 py-1 bg-background
        focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-200
        ${className}`}
        />
    )
}

export default function MiniTabla({
                                      registros, tiposComprobante, bancos,
                                      editando = false, onCambiar, onEliminar,
                                      mostrarTotales = true,
                                  }: Props) {

    if (registros.length === 0) {
        return (
            <p className="text-center text-muted-foreground text-sm py-8">
                Aún no hay registros. Completa el formulario y presiona{' '}
                <strong>Agregar registro</strong>.
            </p>
        )
    }

    const change = (id: number, campo: string, valor: string) =>
        onCambiar?.(id, campo, valor)

    const tDocs = totalDocumentos(registros)
    const tCbza = registros.reduce((s, r) => s + Number(r.importe_cobrado), 0)

    return (
        <>
            {!editando && (
                <TablaLectura registros={registros} bancos={bancos} onEliminar={onEliminar}
                              mostrarTotales={mostrarTotales} tDocs={tDocs} tCbza={tCbza} />
            )}
            {editando && (
            <div className="hidden lg:block overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-[11.5px] min-w-[860px]">
                    <thead>
                    {/* División: a la izquierda lo que se debe, a la derecha lo que se cobró. */}
                    <tr>
                        <th colSpan={7} className="bg-slate-800 px-3 py-2 text-left text-[10px] font-bold uppercase tracking-wider text-slate-100">
                            Documento <span className="font-medium normal-case tracking-normal text-slate-400">· lo que se debe</span>
                        </th>
                        <th colSpan={5} className="border-l-[3px] border-white bg-emerald-800 px-3 py-2 text-left text-[10px] font-bold uppercase tracking-wider text-emerald-50 dark:border-background">
                            Cobranza <span className="font-medium normal-case tracking-normal text-emerald-200">· lo que se cobró</span>
                        </th>
                        {(editando || onEliminar) && <th className="w-8 bg-slate-800" />}
                    </tr>
                    <tr className="border-b border-border">
                        {[
                            { label: '#',        w: '28px'  },
                            { label: 'Código',   w: '96px'  },
                            { label: 'Nombre',   w: undefined },
                            { label: 'T/D',      w: '64px', center: true },
                            { label: 'Serie',    w: '48px'  },
                            { label: 'N° Doc',   w: '70px'  },
                            { label: 'Importe',  w: '100px', right: true },
                            { label: 'Recibo',   w: '80px', cbza: true, sep: true },
                            { label: 'Cobrado',  w: '100px', cbza: true, right: true },
                            { label: 'Banco',    w: undefined, cbza: true },
                            { label: 'F. Dep.',  w: '84px', cbza: true, center: true },
                            { label: 'N° Op',    w: '84px', cbza: true },
                        ].map(h => (
                            <th
                                key={h.label}
                                style={{ width: h.w }}
                                className={`px-2.5 py-2 text-left text-[9.5px] font-semibold tracking-wider uppercase whitespace-nowrap
                    ${h.cbza ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400' : 'bg-muted text-muted-foreground'}
                    ${h.sep ? 'border-l-[3px] border-emerald-500' : ''}
                    ${h.center ? 'text-center' : ''} ${h.right ? 'text-right' : ''}`}
                            >
                                {h.label}
                            </th>
                        ))}
                        {(editando || onEliminar) && (
                            <th className="px-2 py-2 w-8 bg-muted" />
                        )}
                    </tr>
                    </thead>

                    {editando && (
                    <tbody className="divide-y divide-border">
                    {registros.map((r, i) => (
                        <tr
                            key={r.id_detalle}
                            className={`transition-colors
                  ${editando
                                ? 'bg-amber-50/30 hover:bg-amber-50/60'
                                : 'hover:bg-blue-50/30'}`}
                        >
                            <td className="px-2 py-2 text-[10px] text-muted-foreground">{i + 1}</td>

                            <td className="px-2 py-2 font-mono text-[10.5px] text-muted-foreground">
                                {editando
                                    ? <CellInput value={r.codigo_cliente ?? ''} onChange={v => change(r.id_detalle, 'codigo_cliente', v)} className="w-20" />
                                    : (r.codigo_cliente || '—')}
                            </td>

                            <td className="px-2.5 py-2 font-semibold max-w-[240px] truncate" title={r.nombre_cliente}>
                                {editando
                                    ? <CellInput value={r.nombre_cliente} onChange={v => change(r.id_detalle, 'nombre_cliente', v)} className="w-full" />
                                    : r.nombre_cliente}
                            </td>

                            <td className="px-2 py-2 text-center font-mono text-[10.5px]">
                                {editando ? (
                                    <select
                                        value={r.tipo_documento}
                                        onChange={e => change(r.id_detalle, 'tipo_documento', e.target.value)}
                                        className="text-xs border border-amber-200 rounded px-1 py-1 bg-background focus:outline-none focus:border-amber-500"
                                    >
                                        {tiposComprobante.map(t => (
                                            <option key={t.codigo} value={t.codigo}>{t.codigo}</option>
                                        ))}
                                    </select>
                                ) : (
                                    <span className="inline-block rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                                        {r.desc_tipo_documento || r.tipo_documento}
                                    </span>
                                )}
                            </td>

                            <td className="px-2 py-2 font-mono text-[10.5px] text-muted-foreground">
                                {editando
                                    ? <CellInput value={r.serie ?? ''} onChange={v => change(r.id_detalle, 'serie', v)} className="w-14" />
                                    : (r.serie || '—')}
                            </td>

                            <td className="px-2 py-2 font-mono text-[10.5px] text-muted-foreground">
                                {editando
                                    ? <CellInput value={r.numero_doc ?? ''} onChange={v => change(r.id_detalle, 'numero_doc', v)} className="w-16" />
                                    : (r.numero_doc || '—')}
                            </td>

                            <td className="px-2.5 py-2 font-mono font-semibold text-blue-700 text-right whitespace-nowrap dark:text-blue-400">
                                {editando
                                    ? <CellInput type="number" value={String(r.importe)} onChange={v => change(r.id_detalle, 'importe', v)} className="w-20 text-right" />
                                    : fmtMoney(r.importe)}
                            </td>

                            <td className="px-2.5 py-2 font-mono text-[10.5px] text-muted-foreground border-l-[3px] border-emerald-500 bg-emerald-50/50 whitespace-nowrap dark:bg-emerald-950/20">
                                {editando
                                    ? <CellInput value={r.numero_recibo ?? ''} onChange={v => change(r.id_detalle, 'numero_recibo', v)} className="w-20" />
                                    : (r.numero_recibo || '—')}
                            </td>

                            <td className="px-2.5 py-2 font-mono font-semibold text-emerald-700 text-right bg-emerald-50/50 whitespace-nowrap dark:bg-emerald-950/20 dark:text-emerald-400">
                                {editando
                                    ? <CellInput type="number" value={String(r.importe_cobrado)} onChange={v => change(r.id_detalle, 'importe_cobrado', v)} className="w-20 text-right" />
                                    : Number(r.importe_cobrado) > 0 ? fmtMoney(r.importe_cobrado) : '—'}
                            </td>

                            <td className="px-2.5 py-2 text-[10.5px] text-muted-foreground bg-emerald-50/50 whitespace-nowrap dark:bg-emerald-950/20">
                                {editando ? (
                                    <select
                                        value={r.cod_banco ?? ''}
                                        onChange={e => change(r.id_detalle, 'cod_banco', e.target.value)}
                                        className="text-xs border border-amber-200 rounded px-1 py-1 bg-background focus:outline-none focus:border-amber-500"
                                    >
                                        <option value="">—</option>
                                        {bancos.map(b => (
                                            <option key={b.CodigoEntidadFinanciera} value={b.CodigoEntidadFinanciera}>{b.DescripcionEntidadFinanciera}</option>
                                        ))}
                                    </select>
                                ) : <Banco nombre={r.desc_banco || bancos.find(b => b.CodigoEntidadFinanciera === r.cod_banco)?.DescripcionEntidadFinanciera} />}
                            </td>

                            <td className="px-2.5 py-2 font-mono text-[10.5px] text-muted-foreground text-center bg-emerald-50/50 whitespace-nowrap dark:bg-emerald-950/20">
                                {editando
                                    ? <CellInput type="date" value={r.fecha_deposito ?? ''} onChange={v => change(r.id_detalle, 'fecha_deposito', v)} />
                                    : fmtFecha(r.fecha_deposito)}
                            </td>

                            <td className="px-2.5 py-2 font-mono text-[10.5px] text-muted-foreground bg-emerald-50/50 whitespace-nowrap dark:bg-emerald-950/20">
                                {editando
                                    ? <CellInput value={r.numero_operacion ?? ''} onChange={v => change(r.id_detalle, 'numero_operacion', v)} className="w-24" />
                                    : (r.numero_operacion || '—')}
                            </td>

                            {(editando || onEliminar) && (
                                <td className="px-2 py-2">
                                    {onEliminar && (
                                        <button
                                            onClick={() => onEliminar(r.id_detalle)}
                                            className="text-red-400 hover:text-red-600 transition-colors p-0.5 rounded"
                                        >
                                            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none"
                                                 stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                                                <path d="M18 6L6 18M6 6l12 12" />
                                            </svg>
                                        </button>
                                    )}
                                </td>
                            )}
                        </tr>
                    ))}
                    </tbody>
                    )}

                    {mostrarTotales && (
                    <tfoot>
                    <tr className="bg-muted border-t border-border">
                        <td colSpan={6} className="px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Total
                            {!editando && (() => {
                                const docs = agruparPorFactura(registros).length
                                return docs !== registros.length && (
                                    <span className="ml-2 font-medium normal-case tracking-normal">
                                        · {docs} documentos · {registros.length} pagos
                                    </span>
                                )
                            })()}
                        </td>
                        <td className="px-2 py-1.5 font-mono font-semibold text-blue-800 text-right">
                            {fmtMoney(tDocs)}
                        </td>
                        <td className="border-l-[3px] border-emerald-500 px-2" />
                        <td className="px-2 py-1.5 font-mono font-semibold text-emerald-600 text-right">
                            {fmtMoney(tCbza)}
                        </td>
                        <td colSpan={4} />
                    </tr>
                    </tfoot>
                    )}
                </table>
            </div>
            )}

            <div className="lg:hidden space-y-3">
                {!editando && agruparPorFactura(registros).map((filas, gi) => {
                    const doc = filas[0]
                    return (
                        <div key={doc.id_detalle} className="rounded-xl overflow-hidden border border-border shadow-sm">
                            <div className="px-3 py-2.5 flex items-start justify-between gap-2 bg-slate-800">
                                <div className="min-w-0">
                                    <span className="text-[9px] uppercase font-bold tracking-wider text-blue-200">
                                        Documento {gi + 1}
                                    </span>
                                    <p className="text-sm font-bold text-white mt-0.5 truncate">{doc.nombre_cliente}</p>
                                    <p className="text-[10px] text-white/60 font-mono">
                                        {[doc.codigo_cliente, doc.desc_tipo_documento || doc.tipo_documento, [doc.serie, doc.numero_doc].filter(Boolean).join('-')].filter(Boolean).join(' · ')}
                                    </p>
                                </div>
                                <div className="text-right shrink-0">
                                    <p className="text-[9px] uppercase text-blue-200">Importe</p>
                                    <p className="text-base font-bold text-white font-mono">{fmtMoney(Math.max(...filas.map(f => Number(f.importe || 0))))}</p>
                                </div>
                            </div>
                            <div className="divide-y divide-dashed divide-emerald-200 bg-[#FAFFF8] dark:divide-emerald-900 dark:bg-emerald-950/20">
                                {filas.map(r => (
                                    <div key={r.id_detalle} className="flex items-center justify-between gap-2 px-3 py-2">
                                        <div className="min-w-0 text-[11px] text-muted-foreground">
                                            <p className="truncate">{r.desc_banco || bancos.find(b => b.CodigoEntidadFinanciera === r.cod_banco)?.DescripcionEntidadFinanciera || (r.numero_recibo ? `Recibo ${r.numero_recibo}` : '—')}</p>
                                            <p className="font-mono text-[10px]">{[fmtFecha(r.fecha_deposito), r.numero_operacion && `Op. ${r.numero_operacion}`].filter(Boolean).join(' · ')}</p>
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0">
                                            <p className="font-mono font-bold text-emerald-600">{Number(r.importe_cobrado) > 0 ? fmtMoney(r.importe_cobrado) : '—'}</p>
                                            {onEliminar && (
                                                <button onClick={() => onEliminar(r.id_detalle)} className="text-red-400 hover:text-red-600 p-1">
                                                    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                                                        <path d="M18 6L6 18M6 6l12 12" />
                                                    </svg>
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )
                })}
                {editando && registros.map((r, i) => (
                    <div
                        key={r.id_detalle}
                        className={`rounded-xl overflow-hidden border shadow-sm
              ${editando ? 'border-amber-200' : 'border-border'}`}
                    >
                        <div className={`px-3 py-2.5 flex items-start justify-between
              ${editando ? 'bg-amber-600' : 'bg-slate-800'}`}>
                            <div>
                <span className={`text-[9px] uppercase font-bold tracking-wider
                  ${editando ? 'text-amber-100' : 'text-blue-200'}`}>
                  {editando ? `Editando · Reg ${i + 1}` : `Registro ${i + 1}`}
                </span>
                                <p className="text-sm font-bold text-white mt-0.5 truncate max-w-[220px]">
                                    {r.nombre_cliente}
                                </p>
                                <p className="text-[10px] text-white/60 font-mono">
                                    {r.codigo_cliente || ''}
                                </p>
                            </div>
                            {onEliminar && (
                                <button
                                    onClick={() => onEliminar(r.id_detalle)}
                                    className="text-white/70 hover:text-white p-1"
                                >
                                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none"
                                         stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                                        <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
                                    </svg>
                                </button>
                            )}
                        </div>

                        <div className={`p-3 border-b-2 ${editando ? 'border-amber-100' : 'border-blue-50'}`}>
                            <p className={`text-[9px] uppercase font-bold tracking-wider mb-2
                ${editando ? 'text-amber-600' : 'text-blue-500'}`}>
                                Documento
                            </p>
                            {editando ? (
                                <div className="space-y-2">
                                    <div>
                                        <p className="text-[9px] uppercase text-muted-foreground mb-0.5">Código cliente</p>
                                        <input className="w-full text-xs border border-amber-200 rounded-md px-2 py-1.5 bg-background focus:outline-none focus:border-amber-500"
                                               value={r.codigo_cliente ?? ''}
                                               onChange={e => change(r.id_detalle, 'codigo_cliente', e.target.value)} />
                                    </div>
                                    <div>
                                        <p className="text-[9px] uppercase text-muted-foreground mb-0.5">Nombre / Razón social</p>
                                        <input className="w-full text-xs border border-amber-200 rounded-md px-2 py-1.5 bg-background focus:outline-none focus:border-amber-500"
                                               value={r.nombre_cliente}
                                               onChange={e => change(r.id_detalle, 'nombre_cliente', e.target.value)} />
                                    </div>
                                    <div className="grid grid-cols-3 gap-2">
                                        <div>
                                            <p className="text-[9px] uppercase text-muted-foreground mb-0.5">T/D</p>
                                            <select className="w-full text-xs border border-amber-200 rounded-md px-1 py-1.5 bg-background focus:outline-none"
                                                    value={r.tipo_documento}
                                                    onChange={e => change(r.id_detalle, 'tipo_documento', e.target.value)}>
                                                {tiposComprobante.map(t => (
                                                    <option key={t.codigo} value={t.codigo}>{t.codigo}</option>
                                                ))}
                                            </select>
                                        </div>
                                        <div>
                                            <p className="text-[9px] uppercase text-muted-foreground mb-0.5">Serie</p>
                                            <input className="w-full text-xs border border-amber-200 rounded-md px-2 py-1.5 bg-background focus:outline-none font-mono"
                                                   value={r.serie ?? ''}
                                                   onChange={e => change(r.id_detalle, 'serie', e.target.value)} />
                                        </div>
                                        <div>
                                            <p className="text-[9px] uppercase text-muted-foreground mb-0.5">N° Doc</p>
                                            <input className="w-full text-xs border border-amber-200 rounded-md px-2 py-1.5 bg-background focus:outline-none font-mono"
                                                   value={r.numero_doc ?? ''}
                                                   onChange={e => change(r.id_detalle, 'numero_doc', e.target.value)} />
                                        </div>
                                    </div>
                                    <div>
                                        <p className="text-[9px] uppercase text-muted-foreground mb-0.5">Importe S/.</p>
                                        <input type="number" step="0.01" className="w-full text-sm font-bold border border-amber-200 rounded-md px-2 py-1.5 bg-background focus:outline-none font-mono"
                                               value={r.importe}
                                               onChange={e => change(r.id_detalle, 'importe', e.target.value)} />
                                    </div>
                                </div>
                            ) : (
                                <>
                                    <div className="grid grid-cols-3 gap-2 mb-2">
                                        <div>
                                            <p className="text-[9px] uppercase text-muted-foreground">Tipo</p>
                                            <p className="text-xs font-semibold font-mono">{r.desc_tipo_documento || r.tipo_documento}</p>
                                        </div>
                                        <div>
                                            <p className="text-[9px] uppercase text-muted-foreground">Serie</p>
                                            <p className="text-xs font-mono text-muted-foreground">{r.serie || '—'}</p>
                                        </div>
                                        <div>
                                            <p className="text-[9px] uppercase text-muted-foreground">N° Doc</p>
                                            <p className="text-xs font-mono text-muted-foreground">{r.numero_doc || '—'}</p>
                                        </div>
                                    </div>
                                    <div>
                                        <p className="text-[9px] uppercase text-muted-foreground">Importe</p>
                                        <p className="text-xl font-bold text-blue-800 font-mono">{fmtMoney(r.importe)}</p>
                                    </div>
                                </>
                            )}
                        </div>

                        <div className={`p-3 ${editando ? 'bg-amber-50 border-t-2 border-amber-100' : 'bg-[#FAFFF8] border-t-2 border-emerald-50'}`}>
                            <p className={`text-[9px] uppercase font-bold tracking-wider mb-2
                ${editando ? 'text-amber-600' : 'text-emerald-600'}`}>
                                Liquidación de cobranza
                            </p>
                            {editando ? (
                                <div className="grid grid-cols-2 gap-2">
                                    <div>
                                        <p className="text-[9px] uppercase text-slate-400 mb-0.5">Importe cobrado</p>
                                        <input type="number" step="0.01" className="w-full text-xs border border-amber-200 rounded-md px-2 py-1.5 bg-background focus:outline-none font-mono"
                                               value={r.importe_cobrado}
                                               onChange={e => change(r.id_detalle, 'importe_cobrado', e.target.value)} />
                                    </div>
                                    <div>
                                        <p className="text-[9px] uppercase text-slate-400 mb-0.5">Recibo N°</p>
                                        <input className="w-full text-xs border border-amber-200 rounded-md px-2 py-1.5 bg-background focus:outline-none font-mono"
                                               value={r.numero_recibo ?? ''}
                                               onChange={e => change(r.id_detalle, 'numero_recibo', e.target.value)} />
                                    </div>
                                    <div>
                                        <p className="text-[9px] uppercase text-slate-400 mb-0.5">Banco</p>
                                        <select className="w-full text-xs border border-amber-200 rounded-md px-1 py-1.5 bg-background focus:outline-none"
                                                value={r.cod_banco ?? ''}
                                                onChange={e => change(r.id_detalle, 'cod_banco', e.target.value)}>
                                            <option value="">— sin banco —</option>
                                            {bancos.map(b => (
                                                <option key={b.CodigoEntidadFinanciera} value={b.CodigoEntidadFinanciera}>{b.DescripcionEntidadFinanciera}</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <p className="text-[9px] uppercase text-slate-400 mb-0.5">Fecha depósito</p>
                                        <input type="date" className="w-full text-xs border border-amber-200 rounded-md px-2 py-1.5 bg-background focus:outline-none"
                                               value={r.fecha_deposito ?? ''}
                                               onChange={e => change(r.id_detalle, 'fecha_deposito', e.target.value)} />
                                    </div>
                                    <div className="col-span-2">
                                        <p className="text-[9px] uppercase text-slate-400 mb-0.5">N° Operación</p>
                                        <input className="w-full text-xs border border-amber-200 rounded-md px-2 py-1.5 bg-background focus:outline-none font-mono"
                                               value={r.numero_operacion ?? ''}
                                               onChange={e => change(r.id_detalle, 'numero_operacion', e.target.value)} />
                                    </div>
                                </div>
                            ) : (
                                <div className="grid grid-cols-2 gap-2">
                                    <div>
                                        <p className="text-[9px] uppercase text-slate-400">Cobrado</p>
                                        <p className="text-lg font-bold text-emerald-600 font-mono">
                                            {Number(r.importe_cobrado) > 0 ? fmtMoney(r.importe_cobrado) : '—'}
                                        </p>
                                    </div>
                                    <div>
                                        <p className="text-[9px] uppercase text-slate-400">Recibo</p>
                                        <p className="text-xs font-mono">{r.numero_recibo || '—'}</p>
                                    </div>
                                    <div>
                                        <p className="text-[9px] uppercase text-slate-400">Banco</p>
                                        <p className="text-xs">{r.desc_banco || bancos.find(b => b.CodigoEntidadFinanciera === r.cod_banco)?.DescripcionEntidadFinanciera || '—'}</p>
                                    </div>
                                    <div>
                                        <p className="text-[9px] uppercase text-slate-400">F. depósito</p>
                                        <p className="text-xs text-slate-400">{fmtFecha(r.fecha_deposito)}</p>
                                    </div>
                                    {r.numero_operacion && (
                                        <div className="col-span-2">
                                            <p className="text-[9px] uppercase text-slate-400">N° Operación</p>
                                            <p className="text-xs font-mono text-slate-400">{r.numero_operacion}</p>
                                        </div>
                                    )}
                                    {r.numero_cheque && (
                                        <div className="col-span-2">
                                            <p className="text-[9px] uppercase text-slate-400">N° Cheque</p>
                                            <p className="text-xs font-mono text-slate-400">{r.numero_cheque}</p>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                ))}

                <div className="grid grid-cols-2 gap-2">
                    <div className="bg-background border border-border rounded-xl p-3 shadow-sm">
                        <p className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground mb-1">Total documentos</p>
                        <p className="font-mono text-lg font-semibold text-blue-800">{fmtMoney(tDocs)}</p>
                    </div>
                    <div className="bg-background border border-border rounded-xl p-3 shadow-sm">
                        <p className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground mb-1">Total cobrado</p>
                        <p className="font-mono text-lg font-semibold text-emerald-600">{fmtMoney(tCbza)}</p>
                    </div>
                </div>
            </div>
        </>
    )
}

const importeDe = (filas: PlanillaDetalle[]) => Math.max(...filas.map(f => Number(f.importe || 0)))
const fechaCorta = (d?: string | null) => { const f = fmtFecha(d); return f === '—' ? f : f.slice(0, 5) }

/**
 * Vista de lectura (escritorio): una factura por bloque; sus pagos van uno debajo del otro.
 * Entre facturas, línea marcada; entre pagos de una misma factura, línea punteada tenue solo del lado de cobranza.
 */
function TablaLectura({ registros, bancos, onEliminar, mostrarTotales, tDocs, tCbza }: {
    registros: PlanillaDetalle[]; bancos: CatalogosBanco[]; onEliminar?: (id: number) => void
    mostrarTotales: boolean; tDocs: number; tCbza: number
}) {
    const grupos = agruparPorFactura(registros)
    const cb = 'bg-emerald-50/40 dark:bg-emerald-950/20'
    const th = 'px-3 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wider text-muted-foreground whitespace-nowrap border-b border-border'
    return (
        <div className="hidden lg:block overflow-x-auto rounded-2xl border border-border bg-background shadow-sm">
            <table className="w-full min-w-[860px] border-separate border-spacing-0 text-[12px]">
                <thead>
                <tr>
                    <th colSpan={7} className="bg-slate-200/80 px-3 py-2.5 text-left text-[11px] font-bold text-slate-800 dark:bg-slate-800 dark:text-slate-100">
                        <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-blue-500 align-middle" />Documento
                    </th>
                    <th colSpan={5} className="border-l-2 border-l-emerald-400 dark:border-l-emerald-700 bg-slate-200/80 px-3 py-2.5 text-left text-[11px] font-bold text-slate-800 dark:bg-slate-800 dark:text-slate-100">
                        <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-emerald-500 align-middle" />Cobranza
                    </th>
                    {onEliminar && <th className="bg-slate-200/80 dark:bg-slate-800" />}
                </tr>
                <tr>
                    <th className={th}>#</th>
                    <th className={th}>Código</th>
                    <th className={th}>Nombre</th>
                    <th className={`${th} text-center`}>T/D</th>
                    <th className={th}>Serie</th>
                    <th className={th}>N° Doc</th>
                    <th className={`${th} text-right`}>Importe</th>
                    <th className={`${th} border-l-2 border-l-emerald-400 dark:border-l-emerald-700`}>Recibo</th>
                    <th className={`${th} text-right`}>Cobrado</th>
                    <th className={th}>Banco</th>
                    <th className={`${th} text-center`}>F. Dep.</th>
                    <th className={th}>N° Op</th>
                    {onEliminar && <th className={th} />}
                </tr>
                </thead>
                {grupos.map((filas, gi) => {
                    const doc = filas[0]
                    const importe = importeDe(filas)
                    const avance = importe > 0 ? Math.min(100, cobradoDe(filas) / importe * 100) : 0
                    const n = filas.length
                    // Entre facturas: línea continua más marcada.
                    const corte = gi > 0 ? 'border-t-[1.5px] border-slate-300 dark:border-slate-600' : ''
                    return (
                        <tbody key={doc.id_detalle} className="group">
                        {filas.map((r, j) => {
                            // Entre pagos de la misma factura: punteada tenue, solo del lado de cobranza.
                            const fila = j === 0 ? corte : 'border-t border-dashed border-emerald-100 dark:border-emerald-900/60'
                            const celda = `px-3 py-2.5 whitespace-nowrap ${fila} group-hover:bg-blue-50/40 dark:group-hover:bg-blue-950/10`
                            const celdaCb = `${celda} ${cb} group-hover:bg-emerald-50 dark:group-hover:bg-emerald-950/30`
                            return (
                                <tr key={r.id_detalle}>
                                    {j === 0 && (
                                        <>
                                            <td rowSpan={n} className={`${celda} w-7 align-middle text-[11px] text-slate-400`}>{gi + 1}</td>
                                            <td rowSpan={n} className={`${celda} font-mono text-[11.5px] text-slate-400`}>{doc.codigo_cliente || '—'}</td>
                                            <td rowSpan={n} className={`${celda} max-w-[260px] truncate font-semibold`} title={doc.nombre_cliente}>{doc.nombre_cliente}</td>
                                            <td rowSpan={n} className={`${celda} text-center`}>
                                                <span className="inline-block rounded-full bg-indigo-50 px-2 py-0.5 text-[10.5px] font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                                                    {doc.desc_tipo_documento || doc.tipo_documento}
                                                </span>
                                            </td>
                                            <td rowSpan={n} className={`${celda} font-mono text-slate-600 dark:text-slate-400`}>{doc.serie || '—'}</td>
                                            <td rowSpan={n} className={`${celda} font-mono text-slate-600 dark:text-slate-400`}>{doc.numero_doc || '—'}</td>
                                            <td rowSpan={n} className={`${celda} text-right`}>
                                                <span className="font-mono font-bold tabular-nums text-blue-700 dark:text-blue-400">{fmtMoney(importe)}</span>
                                                <div className="ml-auto mt-1.5 h-1 w-24 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"
                                                     title={`Cobrado ${fmtMoney(cobradoDe(filas))} de ${fmtMoney(importe)}`}>
                                                    <div className="h-full rounded-full bg-emerald-500" style={{ width: `${avance}%` }} />
                                                </div>
                                            </td>
                                        </>
                                    )}
                                    <td className={`${celdaCb} border-l-2 border-l-emerald-400 font-mono text-slate-400 dark:border-l-emerald-700`}>{r.numero_recibo || '·'}</td>
                                    <td className={`${celdaCb} text-right font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400`}>
                                        {Number(r.importe_cobrado) > 0 ? fmtMoney(r.importe_cobrado) : '—'}
                                    </td>
                                    <td className={`${celdaCb} text-slate-600 dark:text-slate-400`}>
                                        <Banco nombre={r.desc_banco || bancos.find(b => b.CodigoEntidadFinanciera === r.cod_banco)?.DescripcionEntidadFinanciera} />
                                    </td>
                                    <td className={`${celdaCb} text-center font-mono text-slate-500`} title={fmtFecha(r.fecha_deposito)}>{fechaCorta(r.fecha_deposito)}</td>
                                    <td className={`${celdaCb} font-mono text-slate-500`} 
                                        >{r.numero_operacion || '—'}</td>
                                    {onEliminar && (
                                        <td className={`${celda} w-8`}>
                                            <button onClick={() => onEliminar(r.id_detalle)} className="rounded p-0.5 text-red-400 transition-colors hover:text-red-600">
                                                <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                                                    <path d="M18 6L6 18M6 6l12 12" />
                                                </svg>
                                            </button>
                                        </td>
                                    )}
                                </tr>
                            )
                        })}
                        </tbody>
                    )
                })}
                {mostrarTotales && (
                    <tfoot>
                    <tr>
                        <td colSpan={6} className="border-t border-border bg-muted/50 px-3 py-3.5">
                            <div className="flex gap-2 text-[11.5px] font-medium text-muted-foreground">
                                <span className="rounded-full border border-border bg-background px-2.5 py-0.5">{grupos.length} documentos</span>
                                <span className="rounded-full border border-border bg-background px-2.5 py-0.5">{registros.length} pagos</span>
                            </div>
                        </td>
                        <td className="border-t border-border bg-muted/50 px-3 py-3.5 text-right font-mono text-[14px] font-bold tabular-nums text-blue-700 whitespace-nowrap dark:text-blue-400">{fmtMoney(tDocs)}</td>
                        <td className="border-t border-l-2 border-border border-l-emerald-400 bg-muted/50 dark:border-l-emerald-700" />
                        <td className="border-t border-border bg-muted/50 px-3 py-3.5 text-right font-mono text-[14px] font-bold tabular-nums text-emerald-700 whitespace-nowrap dark:text-emerald-400">{fmtMoney(tCbza)}</td>
                        <td colSpan={onEliminar ? 4 : 3} className="border-t border-border bg-muted/50" />
                    </tr>
                    </tfoot>
                )}
            </table>
        </div>
    )
}

function Banco({ nombre }: { nombre?: string | null }) {
    if (!nombre) return <span>—</span>
    const sigla = siglaBanco(nombre)
    const resto = sigla ? nombre.replace(new RegExp(`\\s*-\\s*${sigla}$`, 'i'), '').trim() : nombre
    return (
        <span className="inline-flex items-center gap-1.5" title={nombre}>
            {sigla && (
                <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[9.5px] font-extrabold text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                    {sigla}
                </span>
            )}
            <span className="max-w-[150px] truncate text-foreground/80">{resto || nombre}</span>
        </span>
    )
}
