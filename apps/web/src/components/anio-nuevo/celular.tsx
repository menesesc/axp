'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Loader2, Maximize2, Search, X, ZoomIn } from 'lucide-react'
import { PlanoSalon } from '@/components/pos/plano-salon'
import { pesos } from '@/components/dashboard/inicio'
import { cn } from '@/lib/utils'
import {
  COLOR_PAGO, coincide, compararMesa, fechaDM, nombreCompleto, ocupar, pintarMesas, porSalon, textoForma, textoPlatos, textoTurno,
  type DatosAnioNuevo, type ReservaFiesta,
} from '@/lib/anio-nuevo/comun'
import { AvisoCopia, type DatosEnPantalla } from './datos'

const COPIA = 'axp-salon-copia'

class Vencido extends Error {}

function useSalon(token: string) {
  return useQuery({
    queryKey: ['salon-publico', token],
    queryFn: async (): Promise<DatosEnPantalla> => {
      const res = await fetch('/api/salon-publico', { headers: { 'x-acceso': token } }).catch(() => null)
      if (!res || res.status >= 500) {
        // Sin señal en la puerta: sigue con lo último que se vio.
        const c = JSON.parse(localStorage.getItem(COPIA) ?? 'null') as { token: string; cuando: string; datos: DatosAnioNuevo } | null
        if (c?.token === token) return { ...c.datos, copiaDe: c.cuando }
        throw new Error('Sin conexión. Reintentando…')
      }
      const json = await res.json().catch(() => ({}))
      if (res.status === 410) {
        localStorage.removeItem(COPIA)
        throw new Vencido(json.error)
      }
      if (!res.ok || !json.fiesta) throw new Error('No se pudo cargar. Reintentando…')
      try {
        localStorage.setItem(COPIA, JSON.stringify({ token, cuando: new Date().toISOString(), datos: json }))
      } catch {}
      return { ...json, copiaDe: null }
    },
    staleTime: 0,
    networkMode: 'always',
    refetchOnWindowFocus: 'always',
    refetchInterval: (q) => (q.state.error instanceof Vencido ? false : 15_000),
    retry: (n, e) => !(e instanceof Vencido) && n < 2,
  })
}

/**
 * Para la puerta: se busca el apellido, y dice la mesa y dónde está. Sólo
 * lectura, sin menú ni nada que se pueda tocar por error.
 */
export function VistaCelular({ token }: { token: string }) {
  const { data, error } = useSalon(token)
  const [q, setQ] = useState('')
  const [salonId, setSalonId] = useState<string | null>(null)
  const [abierta, setAbierta] = useState<string | null>(null)
  const [cerca, setCerca] = useState(true)
  const marco = useRef<HTMLDivElement>(null)

  const ocupadas = useMemo(() => (data ? ocupar(data) : new Map<string, never>()), [data])
  const lista = useMemo(
    () => (data?.reservas ?? []).filter((r) => coincide(r, q)).sort((a, b) => nombreCompleto(a).localeCompare(nombreCompleto(b), 'es')),
    [data, q]
  )

  const buscando = q.trim() !== ''
  const elegida = data?.reservas.find((r) => r.id === abierta)
  // Lo que se marca en el plano: la reserva abierta, o lo que da la búsqueda.
  const numero = q.trim().toLowerCase().replace(/^mesa\s+/, '')
  const marcadas = elegida
    ? new Set(elegida.mesas.map((m) => m.id))
    : buscando
      ? new Set([...lista.flatMap((r) => r.mesas.map((m) => m.id)), ...(data?.mesas ?? []).filter((m) => m.nombre.toLowerCase() === numero).map((m) => m.id)])
      : null
  const foco = marcadas ? data?.mesas.find((m) => marcadas.has(m.id)) : undefined
  const focoId = foco?.id
  const salon = data?.sectores.find((s) => s.id === salonId) ?? data?.sectores[0]

  // Lleva el plano a la mesa encontrada, cambiando de salón si hace falta.
  useEffect(() => {
    if (foco?.sectorId) setSalonId(foco.sectorId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focoId])
  useEffect(() => {
    if (!focoId || foco?.sectorId !== salon?.id) return
    const t = setTimeout(() => {
      const c = marco.current
      const pieza = c?.querySelector(`[data-pieza="${focoId}"]`)?.getBoundingClientRect()
      if (!c || !pieza) return
      const m = c.getBoundingClientRect()
      c.scrollBy({ left: pieza.x + pieza.width / 2 - m.x - m.width / 2, top: pieza.y + pieza.height / 2 - m.y - m.height / 2, behavior: 'smooth' })
    }, 80)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focoId, salon?.id, cerca])

  if (error instanceof Vencido) return <p className="grid min-h-dvh place-items-center p-8 text-center text-slate-600">{error.message} Pedí uno nuevo.</p>
  if (!data) {
    return (
      <div className="grid min-h-dvh place-items-center text-sm text-slate-500">{error ? error.message : <Loader2 className="h-6 w-6 animate-spin text-slate-300" />}</div>
    )
  }
  const nombreSalon = (r: ReservaFiesta) => data.sectores.find((s) => s.id === r.mesas[0]?.salonId)?.nombre ?? ''

  return (
    <div className="mx-auto min-h-dvh max-w-2xl bg-white pb-10 text-slate-900">
      <div className="sticky top-0 z-20 space-y-2 border-b border-slate-200 bg-white px-3 pb-2 pt-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
          {/* 16 px: con menos, el iPhone acerca la pantalla al tocar el campo. */}
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setAbierta(null)
            }}
            placeholder="Apellido, nombre o mesa"
            aria-label="Buscar"
            autoComplete="off"
            autoCorrect="off"
            enterKeyHint="search"
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            className="h-12 w-full rounded-xl border border-slate-300 bg-white px-10 text-base outline-none focus:border-slate-900"
          />
          {q && (
            <button
              type="button"
              aria-label="Limpiar"
              onClick={() => {
                setQ('')
                setAbierta(null)
              }}
              className="absolute right-1 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center text-slate-500"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>
        <div className="flex gap-2">
          {porSalon(data).map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSalonId(s.id)}
              aria-pressed={s.id === salon?.id}
              className={cn('min-h-11 flex-1 rounded-lg px-2 py-1 text-sm font-semibold leading-tight', s.id === salon?.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700')}
            >
              {s.nombre}
              <span className="block text-[11px] font-normal opacity-70">{s.mesasLibres} libres, {s.lugaresLibres} lugares</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => setCerca((v) => !v)}
            aria-label={cerca ? 'Ver todo el salón' : 'Acercar el plano'}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-700"
          >
            {cerca ? <Maximize2 className="h-5 w-5" /> : <ZoomIn className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {data.copiaDe && (
        <div className="p-3">
          <AvisoCopia copiaDe={data.copiaDe} />
        </div>
      )}

      <div ref={marco} className={cn('overflow-auto border-b border-slate-200', cerca && 'h-[42dvh]')}>
        <div className="aspect-[10/7]" style={{ width: cerca ? 1050 : '100%' }}>
          <PlanoSalon
            desplazable
            mesas={data.mesas.filter((m) => m.sectorId === salon?.id && m.x != null)}
            elementos={data.elementos.filter((e) => e.sectorId === salon?.id)}
            zoom={salon?.planoZoom ?? 1}
            pintar={pintarMesas(ocupadas, marcadas)}
            onTocarMesa={(m) => setAbierta(ocupadas.get(m.id)?.reserva.id ?? null)}
          />
        </div>
      </div>

      {elegida ? (
        <Detalle r={elegida} salon={nombreSalon(elegida)} onCerrar={() => setAbierta(null)} />
      ) : (
        <ul>
          {lista.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => {
                  setAbierta(r.id)
                  window.scrollTo({ top: 0 })
                }}
                className="flex w-full items-center gap-3 border-b border-slate-100 px-3 py-3 text-left active:bg-slate-50"
              >
                <Mesa r={r} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{nombreCompleto(r)}</span>
                  <span className="block text-sm text-slate-500">
                    {r.adultos + r.menores + r.bebes} personas{nombreSalon(r) && ` · ${nombreSalon(r)}`}
                  </span>
                </span>
                <span className="shrink-0 text-right text-xs text-slate-600">{r.estadoPago === 'PAGADA' ? 'Pagada' : `Debe ${pesos(r.saldo!)}`}</span>
              </button>
            </li>
          ))}
          {lista.length === 0 && (
            <li className="p-8 text-center text-sm text-slate-500">
              {!buscando ? 'Todavía no hay reservas.' : foco ? `La mesa ${foco.nombre} está libre (${foco.capacidad} lugares).` : 'Nadie con ese nombre o mesa. Probá con menos letras.'}
            </li>
          )}
        </ul>
      )}
    </div>
  )
}

function Mesa({ r, grande }: { r: ReservaFiesta; grande?: boolean }) {
  const c = COLOR_PAGO[r.estadoPago]
  const texto = r.mesas.map((m) => m.nombre).sort(compararMesa).join('+')
  return (
    <span
      className={cn('grid shrink-0 place-items-center rounded-xl border-2 px-2 font-bold tabular-nums', grande ? 'h-20 min-w-20 text-4xl' : 'h-12 min-w-14 text-lg')}
      style={{ background: c.relleno, borderColor: c.borde, color: c.texto }}
    >
      {texto || '–'}
    </span>
  )
}

function Detalle({ r, salon, onCerrar }: { r: ReservaFiesta; salon: string; onCerrar: () => void }) {
  const filas: Array<[string, string | null]> = [
    ['Personas', [`${r.adultos} adultos`, r.menores ? `${r.menores} menores` : '', r.bebes ? `${r.bebes} bebés` : ''].filter(Boolean).join(', ')],
    ['Plato', textoPlatos(r)],
    ['Restricciones', r.restricciones],
    ['Observaciones', r.observaciones],
    ['Reservó el', fechaDM(r.fechaReserva)],
  ]
  return (
    <article className="px-4 py-4">
      <div className="flex items-start gap-4">
        <Mesa r={r} grande />
        <div className="min-w-0 flex-1">
          <h1 className="break-words text-xl font-bold leading-tight">{nombreCompleto(r)}</h1>
          <p className="mt-1 text-slate-600">
            {salon || 'Sin mesa asignada'}
            {r.eligioMesa && ' · ★ eligió la mesa'}
          </p>
        </div>
        <button type="button" onClick={onCerrar} aria-label="Volver a la lista" className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-slate-100">
          <X className="h-5 w-5" />
        </button>
      </div>
      <dl className="mt-4 divide-y divide-slate-100">
        {filas.map(([k, v]) => v && (
          <div key={k} className="flex gap-3 py-2">
            <dt className="w-28 shrink-0 text-sm text-slate-500">{k}</dt>
            <dd className="min-w-0 whitespace-pre-line break-words">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 rounded-xl bg-slate-50 p-3">
        <div className="flex justify-between text-sm">
          <span>Total</span>
          <b className="tabular-nums">{pesos(r.total!)}</b>
        </div>
        {r.pagos.map((p) => (
          <div key={p.id} className="flex justify-between text-sm text-slate-600">
            <span>
              {fechaDM(p.fecha)}, {textoForma(p.forma)}, {textoTurno(p.turno).toLowerCase()}
            </span>
            <span className="tabular-nums">{pesos(p.importe!)}</span>
          </div>
        ))}
        <div className="mt-1 flex justify-between border-t border-slate-200 pt-1">
          <span>{r.saldo! < 0 ? 'A favor' : 'Adeudado'}</span>
          <b className={cn('tabular-nums', r.saldo! > 0 ? 'text-red-600' : 'text-emerald-700')}>{r.estadoPago === 'PAGADA' && r.saldo! >= 0 ? 'Pagada' : pesos(Math.abs(r.saldo!))}</b>
        </div>
      </div>
    </article>
  )
}
