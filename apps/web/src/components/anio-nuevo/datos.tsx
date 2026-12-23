'use client'

import { useQuery } from '@tanstack/react-query'
import { COLOR_PAGO, type DatosAnioNuevo } from '@/lib/anio-nuevo/comun'

export const CLAVE = ['anio-nuevo']
const COPIA = 'axp-anio-nuevo-copia'

/** Datos y, si el servidor no contesta, de cuándo es la copia que se muestra. */
export type DatosEnPantalla = DatosAnioNuevo & { copiaDe: string | null }

const guardarCopia = (d: DatosAnioNuevo) => {
  try {
    localStorage.setItem(COPIA, JSON.stringify({ cuando: new Date().toISOString(), datos: d }))
  } catch {}
}

function leerCopia(): DatosEnPantalla | null {
  try {
    const c = JSON.parse(localStorage.getItem(COPIA) ?? 'null') as { cuando: string; datos: DatosAnioNuevo } | null
    return c ? { ...c.datos, copiaDe: c.cuando } : null
  } catch {
    return null
  }
}

/**
 * Se refresca solo: puede haber dos personas tomando reservas a la vez. Cada
 * carga queda guardada en el navegador; si se corta internet o el servidor no
 * contesta, se sigue viendo (e imprimiendo) la última.
 */
export function useAnioNuevo() {
  return useQuery({
    queryKey: CLAVE,
    queryFn: async (): Promise<DatosEnPantalla> => {
      const res = await fetch('/api/anio-nuevo').catch(() => null)
      if (!res || res.status >= 500) {
        const copia = leerCopia()
        if (copia) return copia
        throw new Error('No se pudieron cargar las reservas. Revisá la conexión.')
      }
      const json = await res.json().catch(() => ({}))
      if (res.status === 401 || res.status === 403) {
        try {
          localStorage.removeItem(COPIA)
        } catch {}
      }
      if (!res.ok || !json.fiesta) throw new Error(json.error || 'No se pudieron cargar las reservas. Volvé a entrar a AXP.')
      guardarCopia(json)
      return { ...json, copiaDe: null }
    },
    staleTime: 0,
    // Sin esto, sin internet la consulta queda en pausa y nunca usa la copia.
    networkMode: 'always',
    refetchOnMount: 'always',
    refetchInterval: 30_000,
  })
}

export function AvisoCopia({ copiaDe }: { copiaDe: string | null }) {
  if (!copiaDe) return null
  return (
    <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      Sin conexión con el servidor. Estás viendo la copia de las {new Date(copiaDe).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}: podés
      consultarla e imprimirla, pero no guardar cambios.
    </p>
  )
}

export function LeyendaPagos() {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
      {(['LIBRE', 'SIN_PAGO', 'PARCIAL', 'PAGADA'] as const).map((k) => (
        <span key={k} className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded border" style={{ background: COLOR_PAGO[k].relleno, borderColor: COLOR_PAGO[k].borde }} />
          {COLOR_PAGO[k].nombre}
        </span>
      ))}
      <span>★ Eligió la mesa</span>
    </div>
  )
}
