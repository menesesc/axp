'use client'

import { useState } from 'react'
import Link from 'next/link'
import type { Route } from 'next'
import { ArrowLeft, Printer } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { pesos } from '@/components/dashboard/inicio'
import { PlanoSalon } from '@/components/pos/plano-salon'
import { cn } from '@/lib/utils'
import { compararMesa, fechaDM, hoyAR, nombreCompleto, ocupar, pintarMesas, platosCorto, porSalon, resumir, textoForma, textoTurno } from '@/lib/anio-nuevo/comun'
import { AvisoCopia, LeyendaPagos, useAnioNuevo } from './datos'

/**
 * Las hojas para imprimir en A4 apaisado: la planilla (las páginas que hagan
 * falta, con el encabezado repetido) y un plano por hoja. Sin el menú de AXP
 * alrededor, como las demás páginas imprimibles.
 */
export function ImprimirAnioNuevo() {
  const { data, error } = useAnioNuevo()
  const [que, setQue] = useState<'todo' | 'planilla' | 'planos'>('todo')
  const [orden, setOrden] = useState<'mesa' | 'apellido'>('mesa')
  const [importes, setImportes] = useState(true)

  if (!data) return <p className="p-10 text-center text-sm text-slate-500">{error ? error.message : 'Preparando las hojas…'}</p>

  const conImportes = data.verImportes && importes
  const pintar = pintarMesas(ocupar(data), null)
  const salones = porSalon(data)
  const t = resumir(data.reservas)
  const filas = data.reservas
    .filter((r) => !r.cancelada)
    .sort((a, b) => {
      const [x, y] = [a.mesas[0]?.nombre, b.mesas[0]?.nombre]
      if (orden === 'mesa' && x !== y) return !x ? 1 : !y ? -1 : compararMesa(x, y)
      return nombreCompleto(a).localeCompare(nombreCompleto(b), 'es')
    })
  const titulo = (s: string) => (
    <div className="mb-2 flex items-baseline justify-between">
      <h1 className="text-lg font-semibold">
        {data.fiesta.nombre} · {s}
      </h1>
      <p className="text-xs text-slate-500">31/12/2026 · impreso el {fechaDM(hoyAR())}</p>
    </div>
  )

  return (
    <div className="min-h-screen bg-slate-100 pb-10 text-slate-900 print:bg-white print:pb-0">
      <style>{`
        @page { size: A4 landscape; margin: 8mm; }
        .hoja { width: 281mm; }
        @media print {
          .no-print { display: none !important; }
          .hoja { width: auto !important; margin: 0 !important; padding: 0 !important; box-shadow: none !important; }
          .hoja + .hoja { break-before: page; }
          .plano { height: 168mm !important; }
          thead { display: table-header-group; }
          tr { break-inside: avoid; }
          * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>

      <div className="no-print sticky top-0 z-10 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[281mm] flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
          <Link href={'/anio-nuevo' as Route} className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-slate-600 hover:bg-slate-100">
            <ArrowLeft className="h-4 w-4" /> Volver
          </Link>
          <select value={que} onChange={(e) => setQue(e.target.value as typeof que)} aria-label="Qué imprimir" className="h-9 rounded-md border border-slate-200 bg-white px-2">
            <option value="todo">Planilla y planos</option>
            <option value="planilla">Sólo la planilla</option>
            <option value="planos">Sólo los planos</option>
          </select>
          {que !== 'planos' && (
            <>
              <select value={orden} onChange={(e) => setOrden(e.target.value as typeof orden)} aria-label="Orden de la planilla" className="h-9 rounded-md border border-slate-200 bg-white px-2">
                <option value="mesa">Por mesa</option>
                <option value="apellido">Por apellido</option>
              </select>
              {data.verImportes && (
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={importes} onChange={(e) => setImportes(e.target.checked)} /> Con importes
                </label>
              )}
            </>
          )}
          <Button size="sm" className="ml-auto" onClick={() => window.print()}>
            <Printer className="h-4 w-4" /> Imprimir
          </Button>
        </div>
      </div>

      <div className="no-print mx-auto mt-4 max-w-[281mm]">
        <AvisoCopia copiaDe={data.copiaDe} />
      </div>

      {que !== 'planos' && (
        <section className="hoja mx-auto mt-6 bg-white p-[8mm] shadow print:mt-0">
          {titulo('Planilla de reservas')}
          <table className="w-full border-collapse text-[10px] leading-tight [&_td]:border [&_td]:border-slate-300 [&_td]:px-1.5 [&_td]:py-1 [&_td]:align-top [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-100 [&_th]:px-1.5 [&_th]:py-1 [&_th]:text-left">
            <thead>
              <tr>
                <th>Mesa</th>
                <th>Apellido y nombre</th>
                <th>Ad.</th>
                <th>Men.</th>
                <th>Beb.</th>
                <th>Plato</th>
                <th>Restricciones</th>
                <th>Contacto</th>
                <th>Reservó</th>
                {conImportes && <th>Pagos</th>}
                {conImportes && <th>Total</th>}
                <th>{conImportes ? 'Adeudado' : 'Pago'}</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((r) => (
                <tr key={r.id}>
                  <td className="text-xs font-bold">{r.mesas.map((m) => m.nombre).join(' + ')}{r.eligioMesa && ' ★'}</td>
                  <td>
                    <b>{nombreCompleto(r)}</b>
                    {r.observaciones && <p>{r.observaciones}</p>}
                  </td>
                  <td className="text-right">{r.adultos}</td>
                  <td className="text-right">{r.menores || ''}</td>
                  <td className="text-right">{r.bebes || ''}</td>
                  <td>{platosCorto(r)}</td>
                  <td className="max-w-[38mm] whitespace-pre-line break-words">{r.restricciones}</td>
                  <td className="max-w-[42mm] whitespace-pre-line break-words">{r.contacto}</td>
                  <td>{fechaDM(r.fechaReserva)}</td>
                  {conImportes && (
                    <td className="whitespace-nowrap">
                      {r.pagos.map((p) => (
                        <p key={p.id}>
                          {fechaDM(p.fecha)} {pesos(p.importe ?? 0)} {textoForma(p.forma)}, {textoTurno(p.turno).toLowerCase()}
                        </p>
                      ))}
                    </td>
                  )}
                  {conImportes && <td className="whitespace-nowrap text-right">{pesos(r.total!)}</td>}
                  <td className={cn('whitespace-nowrap text-right font-bold')}>
                    {r.estadoPago === 'PAGADA' ? 'Pagada' : conImportes ? pesos(r.saldo!) : 'Debe'}
                  </td>
                </tr>
              ))}
              {/* Va como última fila y no en un tfoot, que se repetiría en cada hoja. */}
              <tr className="font-bold">
                <td colSpan={2}>{t.reservas} reservas</td>
                <td className="text-right">{t.adultos}</td>
                <td className="text-right">{t.menores}</td>
                <td className="text-right">{t.bebes}</td>
                <td>{t.salmon} SAL · {t.cordero} CORD · {t.aDefinir} a definir</td>
                <td colSpan={3}>{t.restricciones.filter((x) => x.cantidad).map((x) => `${x.cantidad} ${x.texto}`).join(' · ')}</td>
                {conImportes && <td colSpan={2} />}
                <td className="whitespace-nowrap text-right">{conImportes ? pesos(t.saldo) : `${t.pagadas} pagadas`}</td>
              </tr>
            </tbody>
          </table>
          <p className="mt-1 text-[10px] text-slate-500">★ Eligió la mesa: no mover sin consultarle.</p>
        </section>
      )}

      {que !== 'planilla' &&
        data.sectores.map((s) => (
          <section key={s.id} className="hoja mx-auto mt-6 bg-white p-[8mm] shadow print:mt-0">
            {titulo(s.nombre)}
            <div className="flex items-center justify-between">
              <LeyendaPagos />
              {salones.filter((x) => x.id === s.id).map((x) => (
                <p key={x.id} className="text-xs font-semibold">
                  {x.personas} personas · {x.mesasLibres} mesas libres, {x.lugaresLibres} lugares
                </p>
              ))}
            </div>
            <div className="plano mt-2 h-[168mm] w-full overflow-hidden border border-slate-300">
              <PlanoSalon
                mesas={data.mesas.filter((m) => m.sectorId === s.id && m.x != null)}
                elementos={data.elementos.filter((e) => e.sectorId === s.id)}
                zoom={s.planoZoom}
                pintar={pintar}
              />
            </div>
          </section>
        ))}
    </div>
  )
}
