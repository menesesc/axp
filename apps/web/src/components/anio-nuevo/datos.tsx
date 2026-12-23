'use client'

import { useQuery } from '@tanstack/react-query'
import type { MesaEstado } from '@/components/pos/mapa-mesas'
import type { ElementoPlano } from '@/components/pos/plano-salon'
import { COLOR_PAGO, type Fiesta, type ReservaFiesta } from '@/lib/anio-nuevo/comun'
import type { SalonFiesta } from '@/lib/anio-nuevo/plano'

export interface DatosAnioNuevo {
  fiesta: Fiesta
  reservas: ReservaFiesta[]
  sectores: SalonFiesta[]
  mesas: MesaEstado[]
  elementos: ElementoPlano[]
  verImportes: boolean
}

export const CLAVE = ['anio-nuevo']

/** Se refresca solo: puede haber dos personas tomando reservas a la vez. */
export function useAnioNuevo() {
  return useQuery({
    queryKey: CLAVE,
    queryFn: async () => {
      const res = await fetch('/api/anio-nuevo')
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'No se pudieron cargar las reservas')
      return json as DatosAnioNuevo
    },
    staleTime: 0,
    refetchOnMount: 'always',
    refetchInterval: 30_000,
  })
}

/** Qué reserva tiene cada mesa. */
export function reservaPorMesa(reservas: ReservaFiesta[]) {
  const m = new Map<string, ReservaFiesta>()
  for (const r of reservas) if (!r.cancelada) for (const x of r.mesas) m.set(x.id, r)
  return m
}

const TEXTO_PAGO = { SIN_PAGO: 's/pago', PARCIAL: 'debe', PAGADA: 'paga' } as const

/**
 * Cómo se pinta cada mesa. El estado va también escrito, no sólo en color:
 * el plano se imprime, y muchas veces en blanco y negro.
 */
export function pintarMesas(porMesa: Map<string, ReservaFiesta>, resaltadas: Set<string> | null) {
  return (m: MesaEstado) => {
    const r = porMesa.get(m.id)
    const c = COLOR_PAGO[r ? r.estadoPago : 'LIBRE']
    const apagada = resaltadas !== null && !resaltadas.has(m.id)
    if (!r) return { ...c, lineas: [`${m.capacidad} lug.`], apagada }
    // El texto va siempre derecho: en una mesa girada el ancho útil es el alto.
    const util = m.rotacion % 180 === 90 ? m.alto : m.ancho
    const letras = Math.max(6, Math.floor(util / 7.2))
    const apellido = r.apellido.length > letras ? `${r.apellido.slice(0, letras - 1)}…` : r.apellido
    return { ...c, lineas: [apellido, `${r.adultos + r.menores} · ${TEXTO_PAGO[r.estadoPago]}`], apagada }
  }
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
    </div>
  )
}
