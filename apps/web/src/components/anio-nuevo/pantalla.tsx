'use client'

import { useMemo, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import Link from 'next/link'
import type { Route } from 'next'
import { Armchair, ChefHat, CircleDollarSign, History, Loader2, Pencil, Plus, Printer, Search, Share2, Users, WheatOff, X } from 'lucide-react'
import { DashboardLayout } from '@/components/layout/dashboard-layout'
import { Header } from '@/components/layout/header'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { pesos } from '@/components/dashboard/inicio'
import { avisarError, enviar } from '@/components/eventos/comunes'
import { PlanoSalon } from '@/components/pos/plano-salon'
import { useUser } from '@/hooks/use-user'
import { SECCION } from '@/lib/permisos'
import { cn } from '@/lib/utils'
import {
  COLOR_PAGO,
  coincide,
  compararMesa,
  fechaDM,
  nombreCompleto,
  ocupar,
  otraRestriccion,
  pintarMesas,
  porSalon,
  resumir,
  sinPlato,
  textoForma,
  textoPlatos,
  textoTurno,
  type ReservaFiesta,
} from '@/lib/anio-nuevo/comun'
import { CompartirLink, PanelActividad } from './actividad'
import { AvisoCopia, CLAVE, LeyendaPagos, useAnioNuevo } from './datos'
import { FichaReserva } from './ficha'

const FILTROS: Array<{ id: string; texto: string; pasa: (r: ReservaFiesta) => boolean }> = [
  { id: 'todas', texto: 'Todas', pasa: (r) => !r.cancelada },
  { id: 'deben', texto: 'Con deuda', pasa: (r) => !r.cancelada && r.estadoPago !== 'PAGADA' },
  { id: 'pagadas', texto: 'Pagadas', pasa: (r) => !r.cancelada && r.estadoPago === 'PAGADA' },
  { id: 'sin-mesa', texto: 'Sin mesa', pasa: (r) => !r.cancelada && r.mesas.length === 0 },
  { id: 'sin-plato', texto: 'Plato a definir', pasa: (r) => !r.cancelada && sinPlato(r) > 0 },
  { id: 'restricciones', texto: 'Con restricciones', pasa: (r) => !r.cancelada && !!r.restricciones },
  { id: 'canceladas', texto: 'Canceladas', pasa: (r) => r.cancelada },
]

/** Tarjeta de resumen con el detalle en renglones. */
function Tarjeta({ titulo, valor, icono: Icono, color, lineas }: { titulo: string; valor: string; icono: typeof Users; color: string; lineas: Array<[string, string | number]> }) {
  return (
    <div className="ax-card p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm text-[var(--sec)]">{titulo}</p>
        <span className="ax-icono h-8 w-8 shrink-0" style={{ '--c1': color } as React.CSSProperties}>
          <Icono className="h-4 w-4" />
        </span>
      </div>
      <p className="ax-display ax-num text-[1.6rem] font-semibold leading-none">{valor}</p>
      <dl className="mt-3 space-y-0.5 text-xs text-slate-600">
        {lineas.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-2">
            <dt>{k}</dt>
            <dd className="ax-num whitespace-nowrap font-semibold text-slate-800">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

type Orden = 'mesa' | 'apellido' | 'fecha'

export function PantallaAnioNuevo() {
  const { canEdit } = useUser()
  const puede = canEdit(SECCION.EVENTOS_RESERVAS)
  const { data, error, isLoading } = useAnioNuevo()
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState('todas')
  const [orden, setOrden] = useState<Orden>('apellido')
  const [salonId, setSalonId] = useState<string | null>(null)
  const [ficha, setFicha] = useState<{ id: string | null; mesa: string | null } | null>(null)

  const reservas = useMemo(() => data?.reservas ?? [], [data])
  const ocupadas = useMemo(() => (data ? ocupar(data) : new Map<string, never>()), [data])
  const salones = useMemo(() => (data ? porSalon(data) : []), [data])
  const [panel, setPanel] = useState(false)
  const [compartiendo, setCompartiendo] = useState(false)
  // Mover una reserva: se eligen las mesas nuevas tocando el plano.
  const [mudanza, setMudanza] = useState<{ id: string; mesas: string[] } | null>(null)
  const plano = useRef<HTMLElement>(null)
  const qc = useQueryClient()
  const total = useMemo(() => resumir(reservas), [reservas])
  const salon = data?.sectores.find((s) => s.id === salonId) ?? data?.sectores[0]

  /** Las mesas que coinciden con la búsqueda: las reservadas, o la libre con ese número. */
  const mesasDe = (q: string) => {
    const n = q.trim().replace(/^mesa\s+/i, '').toLowerCase()
    return (data?.mesas ?? []).filter((m) => {
      const r = ocupadas.get(m.id)?.reserva
      return m.nombre.toLowerCase() === n || (r && coincide(r, q))
    })
  }
  const halladas = busqueda.trim() ? mesasDe(busqueda) : null

  const buscar = (q: string) => {
    setBusqueda(q)
    // Si lo que se busca está en el otro salón, se muestra ese.
    const ms = q.trim() ? mesasDe(q) : []
    if (ms.length && salon && !ms.some((m) => m.sectorId === salon.id)) setSalonId(ms[0]!.sectorId)
  }

  const visibles = useMemo(() => {
    const pasa = FILTROS.find((f) => f.id === filtro)!.pasa
    const mesa = (r: ReservaFiesta) => r.mesas[0]?.nombre
    return reservas
      .filter((r) => pasa(r) && coincide(r, busqueda))
      .sort((a, b) => {
        if (orden === 'fecha') return b.fechaReserva.localeCompare(a.fechaReserva)
        if (orden === 'mesa' && mesa(a) !== mesa(b)) return !mesa(a) ? 1 : !mesa(b) ? -1 : compararMesa(mesa(a)!, mesa(b)!)
        return nombreCompleto(a).localeCompare(nombreCompleto(b), 'es')
      })
  }, [reservas, filtro, busqueda, orden])

  const abierta = ficha?.id ? reservas.find((r) => r.id === ficha.id) : undefined
  const conImportes = data?.verImportes ?? false

  const seMuda = mudanza ? reservas.find((r) => r.id === mudanza.id) : undefined
  const mover = useMutation({
    mutationFn: () => enviar('/api/anio-nuevo/reservas', 'PATCH', { id: mudanza!.id, mover: mudanza!.mesas, forzar: true }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: CLAVE })
      toast.success('Reserva movida')
      setMudanza(null)
    },
    onError: avisarError,
  })
  const confirmarMudanza = () => {
    if (!seMuda) return
    if (seMuda.eligioMesa && !window.confirm(`${nombreCompleto(seMuda)} eligió la mesa ${seMuda.mesas.map((m) => m.nombre).join(' + ')}. ¿Moverla igual?`)) return
    mover.mutate()
  }
  const nombreMesa = (id: string) => data?.mesas.find((m) => m.id === id)?.nombre ?? ''
  const lugaresMudanza = (mudanza?.mesas ?? []).reduce((n, id) => n + (data?.mesas.find((m) => m.id === id)?.capacidad ?? 0), 0)

  return (
    <DashboardLayout>
      <div className="space-y-5">
        <Header
          title="Reservas de Año Nuevo"
          description={data ? `Cena del 31 de diciembre. Adultos ${pesos(data.fiesta.precioAdulto)}, menores de 12 ${pesos(data.fiesta.precioMenor)}, bebés sin cargo.` : 'Cena del 31 de diciembre'}
        />

        {isLoading && (
          <div className="grid h-64 place-items-center">
            <Loader2 className="h-6 w-6 animate-spin text-slate-300" />
          </div>
        )}
        {error && !data && <p className="ax-card p-5 text-sm text-red-600">{error.message}</p>}

        {data && (
          <>
            <AvisoCopia copiaDe={data.copiaDe} />
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
              <Tarjeta
                titulo="Personas"
                valor={String(total.adultos + total.menores + total.bebes)}
                icono={Users}
                color="#3b9bff"
                lineas={[
                  ...salones.map((s): [string, string | number] => [s.nombre, s.personas]),
                  ...(total.sinMesa ? [['Sin mesa', reservas.reduce((n, r) => n + (!r.cancelada && !r.mesas.length ? r.adultos + r.menores + r.bebes : 0), 0)] as [string, number]] : []),
                  ['Adultos', total.adultos],
                  ['Menores y bebés', `${total.menores} + ${total.bebes}`],
                ]}
              />
              <Tarjeta
                titulo="Mesas libres"
                valor={String(salones.reduce((n, s) => n + s.mesasLibres, 0))}
                icono={Armchair}
                color="#10b981"
                lineas={[
                  ['Lugares disponibles', salones.reduce((n, s) => n + s.lugaresLibres, 0)],
                  ...salones.map((s): [string, string] => [s.nombre, `${s.mesasLibres} (${s.lugaresLibres} lug.)`]),
                ]}
              />
              <Tarjeta titulo="Platos elegidos" valor={String(total.salmon + total.cordero)} icono={ChefHat} color="#f5a524" lineas={[['Salmón', total.salmon], ['Cordero', total.cordero], ['A definir', total.aDefinir]]} />
              <Tarjeta
                titulo="Restricciones"
                valor={String(total.restricciones.reduce((n, x) => n + x.cantidad, 0))}
                icono={WheatOff}
                color="#a855f7"
                lineas={[
                  ['Vegetarianos', total.restricciones[0]!.cantidad],
                  ['Celíacos', total.restricciones[1]!.cantidad],
                  ['Veganos', total.restricciones[2]!.cantidad],
                  ['Reservas con otra', reservas.filter((r) => !r.cancelada && otraRestriccion(r.restricciones)).length],
                ]}
              />
              <Tarjeta
                titulo="Adeudado"
                valor={conImportes ? pesos(total.saldo) : String(total.reservas - total.pagadas)}
                icono={CircleDollarSign}
                color="#ef4444"
                lineas={[['Reservas con deuda', total.reservas - total.pagadas], ['Reservas pagadas', total.pagadas]]}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-80">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input value={busqueda} onChange={(e) => buscar(e.target.value)} placeholder="Buscar por mesa, apellido o nombre" aria-label="Buscar reserva" className="px-9" />
              {busqueda && (
                <button type="button" onClick={() => setBusqueda('')} aria-label="Limpiar búsqueda" className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
              {puede && (
                <Button onClick={() => setFicha({ id: null, mesa: null })}>
                  <Plus className="h-4 w-4" /> Nueva reserva
                </Button>
              )}
              <Button variant="outline" asChild>
                <Link href={'/anio-nuevo/imprimir' as Route}>
                  <Printer className="h-4 w-4" /> Imprimir
                </Link>
              </Button>
              {conImportes && (
                <Button variant="outline" onClick={() => setCompartiendo(true)}>
                  <Share2 className="h-4 w-4" /> Compartir link
                </Button>
              )}
              <Button variant="outline" onClick={() => setPanel(true)}>
                <History className="h-4 w-4" /> Actividad
              </Button>
            </div>

            <section ref={plano} className="ax-card scroll-mt-20 p-4">
              {mudanza && seMuda && (
                <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm text-white">
                  <p className="min-w-0 flex-1">
                    <b>{nombreCompleto(seMuda)}</b>, {seMuda.adultos + seMuda.menores} personas{seMuda.mesas.length ? `, mesa ${seMuda.mesas.map((m) => m.nombre).join(' + ')}` : ''}
                    {seMuda.eligioMesa && ' ★ eligió mesa'}.{' '}
                    {mudanza.mesas.length
                      ? `Va a la ${mudanza.mesas.map(nombreMesa).join(' + ')} (${lugaresMudanza} lugares${lugaresMudanza < seMuda.adultos + seMuda.menores ? ', no alcanzan' : ''}).`
                      : 'Tocá en el plano la mesa libre a la que va. Pueden ser varias.'}
                  </p>
                  <Button size="sm" variant="ghost" className="text-white hover:bg-white/10 hover:text-white" onClick={() => setMudanza(null)}>
                    Dejar como estaba
                  </Button>
                  <Button size="sm" disabled={!mudanza.mesas.length || mover.isPending} onClick={confirmarMudanza}>
                    {mover.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Mover
                  </Button>
                </div>
              )}
              <div className="mb-3 flex flex-wrap items-center gap-2">
                {data.sectores.map((s) => {
                  const x = salones.find((y) => y.id === s.id)!
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSalonId(s.id)}
                      aria-pressed={s.id === salon?.id}
                      className={cn('h-10 rounded-lg px-3 text-sm font-semibold', s.id === salon?.id ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200')}
                    >
                      {s.nombre} <span className="font-normal opacity-60">{x.mesasLibres} libres, {x.lugaresLibres} lugares</span>
                    </button>
                  )
                })}
                {puede && (
                  <Button variant="outline" size="sm" asChild className="ml-auto">
                    <Link href={'/anio-nuevo/plano' as Route}>
                      <Pencil className="h-4 w-4" /> Editar plano
                    </Link>
                  </Button>
                )}
              </div>
              <div className="mx-auto aspect-[10/7] w-full overflow-hidden rounded-xl border border-slate-200 bg-white">
                <PlanoSalon
                  mesas={data.mesas.filter((m) => m.sectorId === salon?.id && m.x != null)}
                  elementos={data.elementos.filter((e) => e.sectorId === salon?.id)}
                  zoom={salon?.planoZoom ?? 1}
                  seleccion={mudanza?.mesas ?? null}
                  pintar={pintarMesas(ocupadas, halladas ? new Set(halladas.map((m) => m.id)) : null)}
                  onTocarMesa={(m) => {
                    const r = ocupadas.get(m.id)?.reserva
                    if (mudanza) {
                      if (r && r.id !== mudanza.id) return void toast.error(`La mesa ${m.nombre} ya es de ${nombreCompleto(r)}`)
                      setMudanza({ ...mudanza, mesas: mudanza.mesas.includes(m.id) ? mudanza.mesas.filter((x) => x !== m.id) : [...mudanza.mesas, m.id] })
                      return
                    }
                    if (r) setFicha({ id: r.id, mesa: null })
                    else if (puede) setFicha({ id: null, mesa: m.id })
                  }}
                />
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <LeyendaPagos />
                {puede && <p className="text-xs text-slate-500">Tocá una mesa libre para reservarla, o una ocupada para abrir su reserva.</p>}
              </div>
            </section>

            <section className="ax-card overflow-hidden">
              <div className="flex flex-wrap items-center gap-2 p-4">
                {FILTROS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFiltro(f.id)}
                    aria-pressed={filtro === f.id}
                    className={cn('rounded-full px-3 py-1.5 text-xs font-medium', filtro === f.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200')}
                  >
                    {f.texto} <span className="opacity-60">{reservas.filter(f.pasa).length}</span>
                  </button>
                ))}
                <label className="ml-auto flex items-center gap-2 text-xs text-slate-500">
                  Ordenar por
                  <select value={orden} onChange={(e) => setOrden(e.target.value as Orden)} className="h-9 rounded-md border border-slate-200 bg-white px-2 text-sm text-slate-700">
                    <option value="apellido">Apellido</option>
                    <option value="mesa">Mesa</option>
                    <option value="fecha">Fecha de reserva</option>
                  </select>
                </label>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1150px] text-sm">
                  <thead className="border-y border-slate-200 bg-slate-50 text-left text-xs text-slate-500">
                    <tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:font-medium">
                      <th>Mesa</th>
                      <th>Apellido y nombre</th>
                      <th className="text-right">Adultos</th>
                      <th className="text-right">Menores</th>
                      <th className="text-right">Bebés</th>
                      <th>Plato</th>
                      <th>Restricciones</th>
                      <th>Contacto</th>
                      <th>Reservó</th>
                      <th>Pagos</th>
                      {conImportes && <th className="text-right">Total</th>}
                      {conImportes && <th className="text-right">Adeudado</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {visibles.map((r) => (
                      <tr key={r.id} onClick={() => setFicha({ id: r.id, mesa: null })} className="cursor-pointer border-b border-slate-100 align-top hover:bg-slate-50 [&>td]:px-3 [&>td]:py-2.5">
                        <td>
                          {r.mesas.length ? (
                            <span
                              className="inline-block whitespace-nowrap rounded-md border px-2 py-0.5 font-semibold"
                              title={COLOR_PAGO[r.estadoPago].nombre}
                              style={{ background: COLOR_PAGO[r.estadoPago].relleno, borderColor: COLOR_PAGO[r.estadoPago].borde, color: COLOR_PAGO[r.estadoPago].texto }}
                            >
                              {r.mesas.map((m) => m.nombre).join(' + ')}{r.eligioMesa && <span title="Eligió la mesa"> ★</span>}
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">{r.cancelada ? 'Cancelada' : 'Sin mesa'}</span>
                          )}
                        </td>
                        <td>
                          <button type="button" className="text-left font-medium hover:underline">{nombreCompleto(r)}</button>
                          {r.observaciones && <p className="max-w-[14rem] text-xs text-slate-500">{r.observaciones}</p>}
                        </td>
                        <td className="ax-num text-right">{r.adultos}</td>
                        <td className="ax-num text-right">{r.menores || ''}</td>
                        <td className="ax-num text-right">{r.bebes || ''}</td>
                        <td className="whitespace-nowrap">{textoPlatos(r).split(' · ').map((x) => <p key={x}>{x}</p>)}</td>
                        <td className="max-w-[12rem] whitespace-pre-line break-words">{r.restricciones}</td>
                        <td className="max-w-[13rem] whitespace-pre-line break-words">{r.contacto}</td>
                        <td className="ax-num">{fechaDM(r.fechaReserva)}</td>
                        <td className="whitespace-nowrap text-xs">
                          {r.pagos.map((p) => (
                            <p key={p.id}>
                              {fechaDM(p.fecha)} {p.importe != null && <b className="ax-num">{pesos(p.importe)}</b>} {textoForma(p.forma)}, {textoTurno(p.turno).toLowerCase()}
                            </p>
                          ))}
                          {!r.pagos.length && <span className="text-slate-400">Sin pagos</span>}
                        </td>
                        {conImportes && <td className="ax-num whitespace-nowrap text-right">{pesos(r.total!)}</td>}
                        {conImportes && (
                          <td className={cn('ax-num whitespace-nowrap text-right font-semibold', r.saldo! > 0 ? 'text-red-600' : 'text-emerald-700')}>
                            {r.saldo! < 0 ? `A favor ${pesos(-r.saldo!)}` : pesos(r.saldo!)}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {visibles.length === 0 && (
                <p className="p-8 text-center text-sm text-slate-500">
                  {reservas.length === 0 ? 'Todavía no hay reservas. Tocá una mesa libre del plano para cargar la primera.' : 'Ninguna reserva coincide con la búsqueda o el filtro.'}
                </p>
              )}
            </section>
          </>
        )}
      </div>

      {data && ficha && (!ficha.id || abierta) && (
        <FichaReserva key={ficha.id ?? `nueva-${ficha.mesa}`} datos={data} reserva={abierta ?? null} mesaInicial={ficha.mesa} onCerrar={() => setFicha(null)}
          onMover={() => {
            setMudanza({ id: ficha.id!, mesas: [] })
            setBusqueda('')
            setFicha(null)
            setTimeout(() => plano.current?.scrollIntoView({ behavior: 'smooth' }), 350)
          }}
        />
      )}
      {compartiendo && <CompartirLink puede={puede} onCerrar={() => setCompartiendo(false)} />}
      {panel && <PanelActividad puede={puede} conImportes={conImportes} onCerrar={() => setPanel(false)} />}
    </DashboardLayout>
  )
}
