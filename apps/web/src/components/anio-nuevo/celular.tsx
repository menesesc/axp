'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Loader2, X } from 'lucide-react'
import { pesos } from '@/components/dashboard/inicio'
import { cn } from '@/lib/utils'
import {
  fechaDM, nombreCompleto, textoForma, textoPlatos, textoTurno,
  type DatosAnioNuevo, type ReservaFiesta,
} from '@/lib/anio-nuevo/comun'
import { AvisoCopia, type DatosEnPantalla } from './datos'
import { InsigniaMesa, VistaSalon } from './vista-salon'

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
 * Para la puerta: se busca el apellido y el plano va a la mesa. Sólo lectura,
 * sin menú ni nada que se pueda tocar por error.
 */
export function VistaCelular({ token }: { token: string }) {
  const { data, error } = useSalon(token)
  const [id, setId] = useState<string | null>(null)

  if (error instanceof Vencido) return <p className="grid min-h-dvh place-items-center p-8 text-center text-slate-600">{error.message} Pedí uno nuevo.</p>
  if (!data) {
    return (
      <div className="grid min-h-dvh place-items-center text-sm text-slate-500">{error ? error.message : <Loader2 className="h-6 w-6 animate-spin text-slate-300" />}</div>
    )
  }
  const abierta = data.reservas.find((r) => r.id === id)
  return (
    <div className="fixed inset-x-0 top-0 flex h-dvh flex-col gap-2 bg-white text-slate-900 lg:bg-slate-100 lg:p-4">
      {data.copiaDe && (
        <div className="shrink-0 max-lg:px-2 max-lg:pt-2">
          <AvisoCopia copiaDe={data.copiaDe} />
        </div>
      )}
      <div className="min-h-0 flex-1">
        <VistaSalon datos={data} abierta={abierta} onReserva={setId} onLibre={() => setId(null)} soloLectura />
      </div>
      {abierta && <Detalle r={abierta} salon={data.sectores.find((s) => s.id === abierta.mesas[0]?.salonId)?.nombre ?? ''} onCerrar={() => setId(null)} />}
    </div>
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
    <article className="fixed inset-x-0 bottom-0 z-30 max-h-[62dvh] overflow-y-auto overscroll-contain rounded-t-2xl border-t border-slate-200 bg-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 shadow-[0_-12px_32px_-12px_rgba(15,23,42,0.3)] duration-200 animate-in slide-in-from-bottom-8 lg:inset-x-auto lg:bottom-8 lg:left-8 lg:w-[26rem] lg:rounded-2xl lg:border">
      <div className="flex items-start gap-4">
        <InsigniaMesa r={r} grande />
        <div className="min-w-0 flex-1">
          <h2 className="break-words text-xl font-bold leading-tight">{nombreCompleto(r)}</h2>
          <p className="mt-1 text-slate-600">
            {salon || 'Sin mesa asignada'}
            {r.eligioMesa && ' · ★ eligió la mesa'}
          </p>
        </div>
        <button type="button" onClick={onCerrar} aria-label="Cerrar" className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-slate-100">
          <X className="h-5 w-5" />
        </button>
      </div>
      <dl className="mt-3 divide-y divide-slate-100">
        {filas.map(([k, v]) => v && (
          <div key={k} className="flex gap-3 py-1.5">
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
