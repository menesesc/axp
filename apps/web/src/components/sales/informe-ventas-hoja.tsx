'use client'

import type { InformeVentas, Periodo, Esperado } from '@/lib/sales/informe-ventas'
import { fmtFecha, fmtNumAR } from './shared'

/**
 * Importes redondeados para leer de un vistazo: $ 73,2 M, $ 42 mil. Es un
 * informe de tendencias, el peso exacto está en los cierres.
 */
function fmtAR(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—'
  const abs = Math.abs(n)
  if (abs >= 1_000_000) return `$ ${fmtNumAR(n / 1_000_000, 1)} M`
  if (abs >= 1_000) return `$ ${fmtNumAR(n / 1_000, 0)} mil`
  return `$ ${fmtNumAR(n, 0)}`
}

export type InformeVentasRespuesta = InformeVentas & { primerCierre: string | null; ultimoCierre: string | null }

const DIAS_SEMANA = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
const ORDEN_SEMANA = [1, 2, 3, 4, 5, 6, 0]

function nombreMes(mes: string): string {
  const [y, m] = mes.split('-').map(Number) as [number, number]
  const s = new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString('es-AR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** Porcentaje "30%" o "12,5%": sin decimales si es entero (redondeado a 0,1). */
const pctSimple = (tasa: number) => {
  const v = Math.round(tasa * 1000) / 10
  return `${fmtNumAR(v, Number.isInteger(v) ? 0 : 1)}%`
}

const pct = (v: number) => `${v >= 0 ? '+' : ''}${fmtNumAR(v * 100, 1)}%`

function Variacion({ v }: { v: number | null }) {
  if (v == null) return <span className="text-slate-400">—</span>
  return <span className={v >= 0 ? 'text-emerald-700' : 'text-rose-700'}>{pct(v)}</span>
}

const rango = (p: Periodo) => `${fmtFecha(p.desde).slice(0, 5)} al ${fmtFecha(p.hasta)}`

/** Celda de importe esperado: promedio por día arriba, total del mes abajo. */
function CeldaEsperada({ v, destacar }: { v: { promedioDiario: number; total: number } | null; destacar?: boolean }) {
  if (!v) return <span className="text-slate-400">Sin datos</span>
  return (
    <>
      <span className={destacar ? 'font-semibold' : undefined}>{fmtAR(v.promedioDiario)}</span> por día
      <span className="block text-xs text-slate-500">Total {fmtAR(v.total)}</span>
    </>
  )
}

/**
 * El informe en sí, igual en pantalla y en la hoja A4: la pestaña lo muestra y
 * la página de impresión lo envuelve. Estilos sobrios a propósito (tablas,
 * bordes finos) para que se lea bien impreso en blanco y negro.
 *
 * Las columnas que no tienen ningún dato (año anterior, crecimiento) no se
 * muestran: una columna entera de "—" solo ocupa lugar.
 */
export function InformeVentasHoja({ data, empresa }: { data: InformeVentasRespuesta; empresa?: string | null }) {
  const sinDatos = !data.primeraFecha
  const esperados: Esperado[] = [data.esperadoMesActual, data.esperadoMesProximo]

  const conAnioAnterior = data.bloques.some((b) => b.anioAnterior)
  const conMismoMes = esperados.some((e) => e.mismoMesAnioAnterior)
  const conInflacion = esperados.some((e) => e.porInflacion)
  const conEstacional = esperados.some((e) => e.estacional)
  const conTendencia = esperados.some((e) => e.porTendencia)
  const ajuste = esperados.find((e) => e.estacional)?.estacional
  const tituloEsperado = !ajuste
    ? ''
    : ajuste.ajuste === 'crecimiento'
      ? `Esperado (crecimiento ${pct(ajuste.factor - 1)})`
      : ajuste.ajuste === 'inflacion'
        ? `Esperado (inflación ${pctSimple(ajuste.factor - 1)})`
        : 'Esperado (sin ajustar)'
  const conInteranual = data.factorInteranual != null

  return (
    <div className="informe-ventas space-y-8 text-slate-900">
      <style>{`
        .informe-ventas .tabla th { padding-top: 6px; padding-bottom: 8px; }
        .informe-ventas .tabla td { padding-top: 10px; padding-bottom: 10px; }
        .informe-ventas .tabla td .block { margin-top: 2px; }
      `}</style>
      <header className="flex items-end justify-between gap-4 border-b border-slate-300 pb-3">
        <div>
          {empresa && <p className="text-sm text-slate-500">{empresa}</p>}
          <h2 className="text-xl font-bold leading-tight">Informe de ventas al {fmtFecha(data.fecha)}</h2>
        </div>
        <p className="text-right text-xs leading-relaxed text-slate-500">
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
            <h3 className="mb-3 text-sm font-bold">Ventas por período</h3>
            <table className="tabla w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-300 text-left text-xs text-slate-500">
                  <th className="pr-3 font-semibold">Período</th>
                  <th className="pr-3 text-right font-semibold">Días</th>
                  <th className="pr-3 text-right font-semibold">Total</th>
                  <th className="pr-3 text-right font-semibold">Promedio por día</th>
                  <th className="pr-3 text-right font-semibold">Por cubierto</th>
                  <th className={`text-right font-semibold ${conAnioAnterior ? 'pr-3' : ''}`}>vs. período anterior</th>
                  {conAnioAnterior && <th className="text-right font-semibold">vs. año anterior</th>}
                </tr>
              </thead>
              <tbody>
                {data.bloques.map((b) => (
                  <tr key={b.clave} className="border-b border-slate-200 align-top">
                    <td className="pr-3">
                      <span className="font-semibold">{b.titulo}</span>
                      <span className="block text-xs text-slate-500">{rango(b.actual)}</span>
                    </td>
                    <td className="pr-3 text-right tabular-nums">
                      {b.actual.diasConVenta}/{b.actual.dias}
                    </td>
                    <td className="pr-3 text-right font-semibold tabular-nums">{fmtAR(b.actual.total)}</td>
                    <td className="pr-3 text-right tabular-nums">{fmtAR(b.actual.promedioDiario)}</td>
                    <td className="pr-3 text-right tabular-nums">{fmtAR(b.actual.promedioCubierto)}</td>
                    <td className={`text-right tabular-nums ${conAnioAnterior ? 'pr-3' : ''}`}>
                      <Variacion v={b.variacionAnterior} />
                      {b.anterior && (
                        <span className="block text-xs text-slate-500">{fmtAR(b.anterior.total)}</span>
                      )}
                    </td>
                    {conAnioAnterior && (
                      <td className="text-right tabular-nums">
                        <Variacion v={b.variacionAnioAnterior} />
                        {b.anioAnterior && (
                          <span className="block text-xs text-slate-500">{fmtAR(b.anioAnterior.total)}</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-slate-500">
              Días: con venta / días del período. El promedio es por día de calendario, terminando el{' '}
              {fmtFecha(data.fecha)}.
            </p>
          </section>

          <section className={`bloque grid gap-4 ${conInteranual ? 'grid-cols-3' : 'grid-cols-2'}`}>
            <Dato titulo={`Vendido en ${nombreMes(data.mesEnCurso.mes).toLowerCase()}`} valor={fmtAR(data.mesEnCurso.vendido)}>
              {data.mesEnCurso.diasTranscurridos} días al {fmtFecha(data.fecha).slice(0, 5)}
            </Dato>
            <Dato titulo="Proyección al cierre del mes" valor={fmtAR(data.mesEnCurso.proyeccion)}>
              {data.mesEnCurso.diasRestantes === 0
                ? 'El mes ya está completo'
                : data.mesEnCurso.metodoProyeccion === 'estacional'
                  ? `Lo vendido + ${data.mesEnCurso.diasRestantes} días según el año anterior`
                  : `Lo vendido + ${data.mesEnCurso.diasRestantes} días al ritmo actual`}
            </Dato>
            {conInteranual && (
              <Dato titulo="Crecimiento interanual" valor={<Variacion v={data.factorInteranual! - 1} />}>
                {data.diasComparadosInteranual} días de los últimos 3 meses vs. los mismos del año anterior
              </Dato>
            )}
          </section>

          <section className="bloque">
            <h3 className="mb-3 text-sm font-bold">Venta esperada</h3>
            <table className="tabla w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-300 text-left text-xs text-slate-500">
                  <th className="pr-3 font-semibold">Mes</th>
                  {conMismoMes && <th className="pr-3 text-right font-semibold">Mismo mes año anterior</th>}
                  {conEstacional && <th className="pr-3 text-right font-semibold">{tituloEsperado}</th>}
                  {conInflacion && (
                    <th className="pr-3 text-right font-semibold">
                      Con inflación {pctSimple(data.inflacionAnual ?? 0)}
                    </th>
                  )}
                  <th className="text-right font-semibold">Ritmo últimas 8 semanas</th>
                </tr>
              </thead>
              <tbody>
                {esperados.map((e, i) => (
                  <tr key={e.mes} className="border-b border-slate-200 align-top">
                    <td className="pr-3">
                      <span className="font-semibold">{nombreMes(e.mes)}</span>
                      <span className="block text-xs text-slate-500">
                        {i === 0 ? 'Mes en curso' : 'Mes próximo'}, {e.diasDelMes} días
                      </span>
                    </td>
                    {conMismoMes && (
                      <td className="pr-3 text-right tabular-nums">
                        <CeldaEsperada v={e.mismoMesAnioAnterior} />
                      </td>
                    )}
                    {conEstacional && (
                      <td className="pr-3 text-right tabular-nums">
                        <CeldaEsperada v={e.estacional} destacar />
                      </td>
                    )}
                    {conInflacion && (
                      <td className="pr-3 text-right tabular-nums">
                        <CeldaEsperada v={e.porInflacion} />
                      </td>
                    )}
                    <td className="text-right tabular-nums">
                      {conTendencia ? (
                        <CeldaEsperada v={e.porTendencia} destacar={!conEstacional} />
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
              <h3 className="mb-3 text-sm font-bold">Promedio por día de la semana (últimas 8 semanas)</h3>
              <table className="tabla w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-300 text-xs text-slate-500">
                    {ORDEN_SEMANA.map((d) => (
                      <th key={d} className="text-right font-semibold">{DIAS_SEMANA[d]}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    {ORDEN_SEMANA.map((d) => (
                      <td key={d} className="text-right tabular-nums">
                        {fmtAR(data.promedioPorDiaSemana![d])}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </section>
          )}

          <section className="bloque space-y-1.5 border-t border-slate-200 pt-4 text-xs leading-relaxed text-slate-500">
            {conMismoMes && (
              <p>
                <b className="text-slate-700">Mismo mes año anterior:</b> lo que se vendió por día en ese mes, en pesos
                de entonces.
              </p>
            )}
            {conEstacional && (
              <p>
                <b className="text-slate-700">Esperado:</b> lo vendido los mismos días del año anterior (52 semanas
                antes, mismo día de la semana y misma temporada),{' '}
                {ajuste?.ajuste === 'crecimiento'
                  ? 'multiplicado por cuánto crecieron las ventas contra el año anterior (incluye la inflación).'
                  : ajuste?.ajuste === 'inflacion'
                    ? 'multiplicado por la inflación anual de referencia que cargaste.'
                    : 'en pesos de entonces: cargá una inflación de referencia para llevarlo a hoy.'}
              </p>
            )}
            {conInflacion && (
              <p>
                <b className="text-slate-700">Con inflación:</b> el mismo mes del año anterior multiplicado por la
                inflación de referencia que cargaste, para comparar.
              </p>
            )}
            <p>
              <b className="text-slate-700">Ritmo últimas 8 semanas:</b> lo que vendió en promedio cada día de la
              semana en las últimas 8 semanas, aplicado al mes. No tiene en cuenta la temporada.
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
      <p className="mt-1 text-lg font-bold tabular-nums">{valor}</p>
      <p className="mt-0.5 text-xs text-slate-500">{children}</p>
    </div>
  )
}
