'use client'

import type { InformeVentas, Periodo, Esperado } from '@/lib/sales/informe-ventas'
import { fmtAR, fmtFecha, fmtNumAR } from './shared'

export type InformeVentasRespuesta = InformeVentas & { primerCierre: string | null; ultimoCierre: string | null }

const DIAS_SEMANA = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']

function nombreMes(mes: string): string {
  const [y, m] = mes.split('-').map(Number) as [number, number]
  const s = new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString('es-AR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function Variacion({ v }: { v: number | null }) {
  if (v == null) return <span className="text-slate-400">—</span>
  const pct = `${v >= 0 ? '+' : ''}${fmtNumAR(v * 100, 1)}%`
  return <span className={v >= 0 ? 'text-emerald-700' : 'text-rose-700'}>{pct}</span>
}

const rango = (p: Periodo) => `${fmtFecha(p.desde).slice(0, 5)} al ${fmtFecha(p.hasta)}`

/**
 * El informe en sí, igual en pantalla y en la hoja A4: la pestaña lo muestra y
 * la página de impresión lo envuelve. Estilos sobrios a propósito (tablas,
 * bordes finos) para que se lea bien impreso en blanco y negro.
 */
export function InformeVentasHoja({ data, empresa }: { data: InformeVentasRespuesta; empresa?: string | null }) {
  const sinDatos = !data.primeraFecha
  const anioAnteriorDisponible = data.bloques.some((b) => b.anioAnterior)
  const esperados: Esperado[] = [data.esperadoMesActual, data.esperadoMesProximo]

  return (
    <div className="informe-ventas space-y-6 text-slate-900">
      <header className="flex items-end justify-between gap-4 border-b border-slate-300 pb-3">
        <div>
          {empresa && <p className="text-sm text-slate-500">{empresa}</p>}
          <h2 className="text-xl font-bold leading-tight">Informe de ventas al {fmtFecha(data.fecha)}</h2>
        </div>
        <p className="text-right text-xs text-slate-500">
          {data.primerCierre && <>Cierres cargados desde el {fmtFecha(data.primerCierre)}<br /></>}
          Generado el {new Date().toLocaleDateString('es-AR')}
        </p>
      </header>

      {data.ultimoCierre && data.ultimoCierre < data.fecha && (
        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          El último cierre con ventas es del {fmtFecha(data.ultimoCierre)}. Los días posteriores cuentan como sin
          venta y bajan los promedios.
        </p>
      )}

      {sinDatos ? (
        <p className="text-sm text-slate-500">No hay cierres cargados hasta esta fecha.</p>
      ) : (
        <>
          <section className="bloque">
            <h3 className="mb-2 text-sm font-bold">Ventas por período</h3>
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-300 text-left text-xs text-slate-500">
                  <th className="py-1.5 pr-2 font-semibold">Período</th>
                  <th className="py-1.5 pr-2 text-right font-semibold">Días</th>
                  <th className="py-1.5 pr-2 text-right font-semibold">Total</th>
                  <th className="py-1.5 pr-2 text-right font-semibold">Promedio por día</th>
                  <th className="py-1.5 pr-2 text-right font-semibold">Por cubierto</th>
                  <th className="py-1.5 pr-2 text-right font-semibold">vs. período anterior</th>
                  <th className="py-1.5 text-right font-semibold">vs. año anterior</th>
                </tr>
              </thead>
              <tbody>
                {data.bloques.map((b) => (
                  <tr key={b.clave} className="border-b border-slate-200 align-top">
                    <td className="py-2 pr-2">
                      <span className="font-semibold">{b.titulo}</span>
                      <span className="block text-xs text-slate-500">{rango(b.actual)}</span>
                    </td>
                    <td className="py-2 pr-2 text-right tabular-nums">
                      {b.actual.diasConVenta}/{b.actual.dias}
                    </td>
                    <td className="py-2 pr-2 text-right font-semibold tabular-nums">{fmtAR(b.actual.total)}</td>
                    <td className="py-2 pr-2 text-right tabular-nums">{fmtAR(b.actual.promedioDiario)}</td>
                    <td className="py-2 pr-2 text-right tabular-nums">{fmtAR(b.actual.promedioCubierto)}</td>
                    <td className="py-2 pr-2 text-right tabular-nums">
                      <Variacion v={b.variacionAnterior} />
                      {b.anterior && (
                        <span className="block text-xs text-slate-500">{fmtAR(b.anterior.total)}</span>
                      )}
                    </td>
                    <td className="py-2 text-right tabular-nums">
                      <Variacion v={b.variacionAnioAnterior} />
                      {b.anioAnterior && (
                        <span className="block text-xs text-slate-500">{fmtAR(b.anioAnterior.total)}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-1.5 text-xs text-slate-500">
              Días: con venta / días del período. El promedio es por día de calendario, terminando el{' '}
              {fmtFecha(data.fecha)}.
            </p>
          </section>

          <section className="bloque grid grid-cols-3 gap-3">
            <Dato titulo={`Vendido en ${nombreMes(data.mesEnCurso.mes).toLowerCase()}`} valor={fmtAR(data.mesEnCurso.vendido)}>
              {data.mesEnCurso.diasTranscurridos} días al {fmtFecha(data.fecha).slice(0, 5)}
            </Dato>
            <Dato titulo="Proyección al cierre del mes" valor={fmtAR(data.mesEnCurso.proyeccion)}>
              {data.mesEnCurso.diasRestantes > 0
                ? `Lo vendido + ${data.mesEnCurso.diasRestantes} días por tendencia`
                : 'El mes ya está completo'}
            </Dato>
            <Dato
              titulo="Crecimiento interanual"
              valor={data.factorInteranual != null ? <Variacion v={data.factorInteranual - 1} /> : '—'}
            >
              {data.factorInteranual != null
                ? 'Últimos 3 meses vs. mismos meses del año anterior'
                : 'Todavía no hay datos del año anterior'}
            </Dato>
          </section>

          <section className="bloque">
            <h3 className="mb-2 text-sm font-bold">Venta esperada</h3>
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-300 text-left text-xs text-slate-500">
                  <th className="py-1.5 pr-2 font-semibold">Mes</th>
                  <th className="py-1.5 pr-2 text-right font-semibold">Mismo mes año anterior</th>
                  <th className="py-1.5 pr-2 text-right font-semibold">Esperado según año anterior</th>
                  <th className="py-1.5 text-right font-semibold">Esperado según tendencia</th>
                </tr>
              </thead>
              <tbody>
                {esperados.map((e, i) => (
                  <tr key={e.mes} className="border-b border-slate-200 align-top">
                    <td className="py-2 pr-2">
                      <span className="font-semibold">{nombreMes(e.mes)}</span>
                      <span className="block text-xs text-slate-500">
                        {i === 0 ? 'Mes en curso' : 'Mes próximo'} · {e.diasDelMes} días
                      </span>
                    </td>
                    <td className="py-2 pr-2 text-right tabular-nums">
                      {e.mismoMesAnioAnterior ? (
                        <>
                          {fmtAR(e.mismoMesAnioAnterior.promedioDiario)} por día
                          <span className="block text-xs text-slate-500">
                            Total {fmtAR(e.mismoMesAnioAnterior.total)}
                          </span>
                        </>
                      ) : (
                        <span className="text-slate-400">Sin datos</span>
                      )}
                    </td>
                    <td className="py-2 pr-2 text-right tabular-nums">
                      {e.porAnioAnterior ? (
                        <>
                          <span className="font-semibold">{fmtAR(e.porAnioAnterior.promedioDiario)}</span> por día
                          <span className="block text-xs text-slate-500">
                            Total {fmtAR(e.porAnioAnterior.total)}
                            {!e.porAnioAnterior.ajustado && ' (sin ajustar)'}
                          </span>
                        </>
                      ) : (
                        <span className="text-slate-400">Sin datos</span>
                      )}
                    </td>
                    <td className="py-2 text-right tabular-nums">
                      {e.porTendencia ? (
                        <>
                          <span className="font-semibold">{fmtAR(e.porTendencia.promedioDiario)}</span> por día
                          <span className="block text-xs text-slate-500">Total {fmtAR(e.porTendencia.total)}</span>
                        </>
                      ) : (
                        <span className="text-slate-400">Pocos datos</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {data.promedioPorDiaSemana && (
            <section className="bloque">
              <h3 className="mb-2 text-sm font-bold">Promedio por día de la semana (últimas 8 semanas)</h3>
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-300 text-xs text-slate-500">
                    {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                      <th key={d} className="py-1.5 text-right font-semibold">{DIAS_SEMANA[d]}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                      <td key={d} className="py-2 text-right tabular-nums">
                        {fmtAR(data.promedioPorDiaSemana![d])}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </section>
          )}

          <section className="bloque space-y-1 border-t border-slate-200 pt-3 text-xs leading-relaxed text-slate-500">
            <p>
              <b className="text-slate-700">Según año anterior:</b> promedio diario del mismo mes del año pasado
              {anioAnteriorDisponible
                ? ', multiplicado por el crecimiento interanual (en pesos, incluye la inflación).'
                : '. Va a aparecer cuando haya un año de cierres cargados.'}
            </p>
            <p>
              <b className="text-slate-700">Según tendencia:</b> lo que vendió en promedio cada día de la semana en las
              últimas 8 semanas, aplicado a los días del mes (un mes con 5 sábados espera más que uno con 4).
            </p>
          </section>
        </>
      )}
    </div>
  )
}

function Dato({ titulo, valor, children }: { titulo: string; valor: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-slate-200 p-3">
      <p className="text-xs text-slate-500">{titulo}</p>
      <p className="mt-0.5 text-lg font-bold tabular-nums">{valor}</p>
      <p className="text-xs text-slate-500">{children}</p>
    </div>
  )
}
