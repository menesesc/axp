import type { AuthUser } from '@/lib/auth'
import { nombreDe, type Tx } from '@/lib/eventos/db'
import { fechaDM } from './comun'

/**
 * Registro de actividad. Se escribe siempre dentro de la misma transacción
 * que el cambio: no puede quedar un cambio sin registrar, ni al revés. La
 * tabla no deja modificar ni borrar.
 */

type Accion = 'ALTA' | 'EDICION' | 'MOVIDA' | 'CANCELACION' | 'REACTIVACION' | 'PAGO' | 'PAGO_ANULADO' | 'PLANO' | 'ACCESO'

export async function registrar(
  tx: Tx,
  a: { fiestaId: string; reservaId?: string; accion: Accion; detalle: string; antes?: unknown; despues?: unknown; user: AuthUser | null }
) {
  await tx.$executeRaw`
    INSERT INTO fiesta_actividad ("fiestaId", "reservaId", accion, detalle, antes, despues, usuario)
    VALUES (${a.fiestaId}::uuid, ${a.reservaId ?? null}::uuid, ${a.accion}, ${a.detalle.slice(0, 4000)},
            ${a.antes === undefined ? null : JSON.stringify(a.antes)}::jsonb, ${a.despues === undefined ? null : JSON.stringify(a.despues)}::jsonb,
            ${quien(a.user)})
  `
}

/** Nombre y mail: dos personas pueden llamarse igual. */
const quien = (u: AuthUser | null) => (u?.nombre && u.email ? `${u.nombre} (${u.email})` : nombreDe(u)).slice(0, 160)

export interface FotoReserva {
  apellido: string
  nombre: string | null
  adultos: number
  menores: number
  bebes: number
  salmon: number
  cordero: number
  contacto: string | null
  restricciones: string | null
  observaciones: string | null
  fechaReserva: string
  eligioMesa: boolean
  cancelada: boolean
  version: number
  fiestaId: string
  mesas: string[]
}

/**
 * La reserva tal como está, tomándola para esta transacción: hasta que
 * termine, otra edición de la misma reserva espera.
 */
export async function fotoReserva(tx: Tx, id: string, clienteId: string): Promise<FotoReserva | null> {
  const [r] = await tx.$queryRaw<FotoReserva[]>`
    SELECT r.apellido, r.nombre, r.adultos, r.menores, r.bebes, r.salmon, r.cordero, r.contacto, r.restricciones,
           r.observaciones, to_char(r."fechaReserva", 'YYYY-MM-DD') AS "fechaReserva", r."eligioMesa",
           r."canceladaAt" IS NOT NULL AS cancelada, round(extract(epoch FROM r."updatedAt") * 1000)::float8 AS version,
           r."fiestaId",
           ARRAY(SELECT m.nombre::text FROM fiesta_reserva_mesas rm JOIN fiesta_mesas m ON m.id = rm."mesaId"
                  WHERE rm."reservaId" = r.id ORDER BY length(m.nombre), m.nombre) AS mesas
      FROM fiesta_reservas r
     WHERE r.id = ${id}::uuid AND r."clienteId" = ${clienteId}::uuid
       FOR UPDATE OF r
  `
  return r ?? null
}

const CAMPOS: Array<[keyof FotoReserva, string]> = [
  ['apellido', 'apellido'], ['nombre', 'nombre'], ['adultos', 'adultos'], ['menores', 'menores'], ['bebes', 'bebés'],
  ['salmon', 'salmón'], ['cordero', 'cordero'], ['mesas', 'mesa'], ['eligioMesa', 'eligió mesa'], ['restricciones', 'restricciones'],
  ['contacto', 'contacto'], ['observaciones', 'observaciones'], ['fechaReserva', 'fecha de reserva'],
]

export const textoMesas = (ms: string[]) => (ms.length ? ms.join(' + ') : 'sin mesa')

function mostrar(v: unknown): string {
  if (Array.isArray(v)) return textoMesas(v)
  if (typeof v === 'boolean') return v ? 'sí' : 'no'
  if (v === null || v === '') return 'vacío'
  const s = String(v).replace(/\s+/g, ' ')
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return fechaDM(s)
  return s.length > 80 ? `${s.slice(0, 79)}…` : s
}

/** "adultos 4 → 5 · mesa 22 → 24", o '' si no cambió nada. */
export function diferencias(a: FotoReserva, b: FotoReserva) {
  return CAMPOS.filter(([k]) => JSON.stringify(a[k]) !== JSON.stringify(b[k]))
    .map(([k, n]) => `${n} ${mostrar(a[k])} → ${mostrar(b[k])}`)
    .join(' · ')
}
