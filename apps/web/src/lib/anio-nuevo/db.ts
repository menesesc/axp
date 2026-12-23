import { prisma } from '@/lib/prisma'
import { esFecha, entero, esUuid, numero, texto, type Tx } from '@/lib/eventos/db'
import { FORMAS_PAGO, TURNOS, estadoPago, fechaDM, mayusculas, textoForma, textoTurno, type Fiesta, type ReservaFiesta } from './comun'

/**
 * Acceso a las tablas de Año Nuevo, con SQL crudo como el resto de eventos:
 * el cliente Prisma de producción no conoce estos modelos.
 */

/** La próxima fiesta de la empresa (o la última, si ya pasó). */
export async function fiestaDe(clienteId: string): Promise<Fiesta | null> {
  const [f] = await prisma.$queryRaw<Fiesta[]>`
    SELECT id, nombre, to_char(fecha, 'YYYY-MM-DD') AS fecha,
           "precioAdulto"::float8 AS "precioAdulto", "precioMenor"::float8 AS "precioMenor"
      FROM fiestas WHERE "clienteId" = ${clienteId}::uuid
     ORDER BY fiestas.fecha DESC LIMIT 1
  `
  return f ?? null
}

type Fila = Omit<ReservaFiesta, 'total' | 'pagado' | 'saldo' | 'estadoPago' | 'precioAdulto' | 'precioMenor'> & {
  precioAdulto: number
  precioMenor: number
}

export async function reservasDe(fiestaId: string, verImportes: boolean): Promise<ReservaFiesta[]> {
  const filas = await prisma.$queryRaw<Fila[]>`
    SELECT r.id, r.apellido, r.nombre, r.adultos, r.menores, r.bebes, r.salmon, r.cordero,
           r.contacto, r.restricciones, r.observaciones,
           to_char(r."fechaReserva", 'YYYY-MM-DD') AS "fechaReserva",
           r."precioAdulto"::float8 AS "precioAdulto", r."precioMenor"::float8 AS "precioMenor",
           r."canceladaAt" IS NOT NULL AS cancelada, r."eligioMesa",
           round(extract(epoch FROM r."updatedAt") * 1000)::float8 AS version, r."creadaPor", r."modificadaPor",
           COALESCE((SELECT json_agg(json_build_object('id', m.id, 'nombre', m.nombre, 'salonId', m."salonId") ORDER BY length(m.nombre), m.nombre)
                       FROM fiesta_reserva_mesas rm JOIN fiesta_mesas m ON m.id = rm."mesaId"
                      WHERE rm."reservaId" = r.id), '[]') AS mesas,
           COALESCE((SELECT json_agg(json_build_object('id', p.id, 'fecha', to_char(p.fecha, 'YYYY-MM-DD'), 'importe', p.importe,
                                                       'forma', p.forma, 'turno', p.turno, 'nota', p.nota, 'cargadoPor', p."cargadoPor",
                                                       'constancia', p."constanciaKey" IS NOT NULL)
                                     ORDER BY p.fecha, p."createdAt")
                       FROM fiesta_pagos p WHERE p."reservaId" = r.id AND p."anuladoAt" IS NULL), '[]') AS pagos
      FROM fiesta_reservas r
     WHERE r."fiestaId" = ${fiestaId}::uuid
     ORDER BY r.apellido, r.nombre
  `
  return filas.map((f) => {
    const total = f.adultos * f.precioAdulto + f.menores * f.precioMenor
    const pagado = f.pagos.reduce((s, p) => s + Number(p.importe), 0)
    const estado = estadoPago(total, pagado)
    // Sin permiso de importes se ve si está paga, pero no los números.
    if (!verImportes) {
      return {
        ...f, precioAdulto: null, precioMenor: null, total: null, pagado: null, saldo: null, estadoPago: estado,
        pagos: f.pagos.map((p) => ({ ...p, importe: null })),
      }
    }
    return { ...f, total, pagado, saldo: total - pagado, estadoPago: estado, pagos: f.pagos.map((p) => ({ ...p, importe: Number(p.importe) })) }
  })
}

export interface DatosReservaFiesta {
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
  mesaIds: string[]
}

export function leerReserva(b: Record<string, unknown>): { datos: DatosReservaFiesta } | { error: string } {
  const apellido = texto(b.apellido, 100)
  if (!apellido) return { error: 'Poné el apellido' }
  if (!esFecha(b.fechaReserva)) return { error: 'La fecha de la reserva no es válida' }
  const d: DatosReservaFiesta = {
    apellido: mayusculas(apellido),
    nombre: mayusculas(texto(b.nombre, 100) ?? '') || null,
    adultos: entero(b.adultos),
    menores: entero(b.menores),
    bebes: entero(b.bebes),
    salmon: entero(b.salmon),
    cordero: entero(b.cordero),
    contacto: texto(b.contacto, 2000),
    restricciones: texto(b.restricciones, 2000),
    observaciones: texto(b.observaciones, 2000),
    fechaReserva: b.fechaReserva,
    eligioMesa: b.eligioMesa === true,
    mesaIds: Array.isArray(b.mesaIds) ? [...new Set(b.mesaIds.filter(esUuid))] : [],
  }
  if (d.adultos + d.menores === 0) return { error: 'Cargá cuántas personas son' }
  if (d.salmon + d.cordero > d.adultos + d.menores) return { error: 'Hay más platos elegidos que personas' }
  return { datos: d }
}

export interface DatosPago {
  fecha: string
  importe: number
  forma: string
  turno: string
  nota: string | null
}

export function leerPago(b: Record<string, unknown> | null): { datos: DatosPago } | { error: string } {
  if (!b) return { error: 'Faltan los datos del pago' }
  const importe = numero(b.importe)
  if (!importe) return { error: 'Poné el importe del pago' }
  if (!esFecha(b.fecha)) return { error: 'La fecha del pago no es válida' }
  if (!FORMAS_PAGO.some((f) => f.valor === b.forma)) return { error: 'Elegí la forma de pago' }
  if (!TURNOS.some((t) => t.valor === b.turno)) return { error: 'Elegí el turno del pago' }
  return { datos: { fecha: b.fecha, importe, forma: b.forma as string, turno: b.turno as string, nota: texto(b.nota, 200) } }
}

export const textoPago = (p: { fecha: string; importe: number; forma: string; turno: string }) =>
  `$ ${Math.round(p.importe).toLocaleString('es-AR')} del ${fechaDM(p.fecha)}, ${textoForma(p.forma)}, ${textoTurno(p.turno).toLowerCase()}`

/** Devuelve el id, para poder adjuntarle después la constancia. */
export async function insertarPago(tx: Tx, reservaId: string, p: DatosPago, por: string): Promise<string> {
  const [fila] = await tx.$queryRaw<Array<{ id: string }>>`
  INSERT INTO fiesta_pagos ("reservaId", fecha, importe, forma, turno, nota, "cargadoPor")
  VALUES (${reservaId}::uuid, ${p.fecha}::date, ${p.importe}::numeric, ${p.forma}, ${p.turno}, ${p.nota}, ${por})
  RETURNING id
`
  return fila!.id
}

export class MesaOcupada extends Error {}

/**
 * Deja la reserva con estas mesas y ninguna otra. Si alguna ya es de otra
 * reserva corta todo, diciendo de quién es.
 */
export async function asignarMesas(tx: Tx, fiestaId: string, reservaId: string, mesaIds: string[]) {
  await tx.$executeRaw`DELETE FROM fiesta_reserva_mesas WHERE "reservaId" = ${reservaId}::uuid`
  if (!mesaIds.length) return
  const puestas = await tx.$queryRaw<Array<{ mesaId: string }>>`
    INSERT INTO fiesta_reserva_mesas ("mesaId", "reservaId")
    SELECT m.id, ${reservaId}::uuid FROM fiesta_mesas m
     WHERE m.id = ANY(${mesaIds}::uuid[]) AND m."fiestaId" = ${fiestaId}::uuid
     ORDER BY m.id
    ON CONFLICT ("mesaId") DO NOTHING
    RETURNING "mesaId"
  `
  if (puestas.length === mesaIds.length) return
  const ocupadas = await tx.$queryRaw<Array<{ mesa: string; apellido: string }>>`
    SELECT m.nombre AS mesa, r.apellido
      FROM fiesta_reserva_mesas rm JOIN fiesta_mesas m ON m.id = rm."mesaId" JOIN fiesta_reservas r ON r.id = rm."reservaId"
     WHERE rm."mesaId" = ANY(${mesaIds}::uuid[]) AND rm."reservaId" <> ${reservaId}::uuid
  `
  throw new MesaOcupada(
    ocupadas.length ? ocupadas.map((o) => `La mesa ${o.mesa} ya es de ${o.apellido}`).join('. ') : 'Una de las mesas ya no existe en el plano'
  )
}
