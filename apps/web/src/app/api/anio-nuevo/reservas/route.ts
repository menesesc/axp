import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireSeccion } from '@/lib/auth'
import { SECCION } from '@/lib/permisos'
import { esUuid, nombreDe } from '@/lib/eventos/db'
import { MesaOcupada, asignarMesas, fiestaDe, insertarPago, leerPago, leerReserva, type DatosPago } from '@/lib/anio-nuevo/db'

export const dynamic = 'force-dynamic'

function fallo(e: unknown) {
  if (e instanceof MesaOcupada) return NextResponse.json({ error: e.message }, { status: 409 })
  console.error('[anio-nuevo/reservas]', e)
  return NextResponse.json({ error: 'No se pudo guardar la reserva' }, { status: 500 })
}

/** Alta, con sus mesas y los pagos que ya haya hecho, todo o nada. */
export async function POST(request: NextRequest) {
  const { clienteId, user, error } = await requireSeccion(SECCION.EVENTOS_RESERVAS, 'edit')
  if (error) return error
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!b) return NextResponse.json({ error: 'Faltan los datos' }, { status: 400 })
  const l = leerReserva(b)
  if ('error' in l) return NextResponse.json({ error: l.error }, { status: 400 })

  const pagos: DatosPago[] = []
  if (Array.isArray(b.pagos) && b.pagos.length) {
    const cobros = await requireSeccion(SECCION.EVENTOS_COBROS, 'edit')
    if (cobros.error) return cobros.error
    for (const p of b.pagos) {
      const lp = leerPago(p as Record<string, unknown>)
      if ('error' in lp) return NextResponse.json({ error: lp.error }, { status: 400 })
      pagos.push(lp.datos)
    }
  }

  const fiesta = await fiestaDe(clienteId!)
  if (!fiesta) return NextResponse.json({ error: 'No hay ninguna cena cargada' }, { status: 404 })
  const d = l.datos
  const por = nombreDe(user)
  try {
    const id = await prisma.$transaction(async (tx) => {
      const [r] = await tx.$queryRaw<Array<{ id: string }>>`
        INSERT INTO fiesta_reservas ("clienteId", "fiestaId", apellido, nombre, adultos, menores, bebes, salmon, cordero,
                                     contacto, restricciones, observaciones, "fechaReserva", "precioAdulto", "precioMenor", "creadaPor")
        VALUES (${clienteId}::uuid, ${fiesta.id}::uuid, ${d.apellido}, ${d.nombre}, ${d.adultos}::int, ${d.menores}::int, ${d.bebes}::int,
                ${d.salmon}::int, ${d.cordero}::int, ${d.contacto}, ${d.restricciones}, ${d.observaciones}, ${d.fechaReserva}::date,
                ${fiesta.precioAdulto}::numeric, ${fiesta.precioMenor}::numeric, ${por})
        RETURNING id
      `
      await asignarMesas(tx, fiesta.id, r!.id, d.mesaIds)
      for (const p of pagos) await insertarPago(tx, r!.id, p, por)
      return r!.id
    })
    return NextResponse.json({ id })
  } catch (e) {
    return fallo(e)
  }
}

/**
 * Edita la reserva entera, o la cancela / reactiva con `{ id, cancelada }`.
 * Cancelar libera la mesa; los pagos quedan, porque hay que decidir qué se
 * hace con esa plata.
 */
export async function PATCH(request: NextRequest) {
  const { clienteId, user, error } = await requireSeccion(SECCION.EVENTOS_RESERVAS, 'edit')
  if (error) return error
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!b || !esUuid(b.id)) return NextResponse.json({ error: 'Falta el id' }, { status: 400 })
  const id = b.id
  const por = nombreDe(user)
  const [actual] = await prisma.$queryRaw<Array<{ fiestaId: string; cancelada: boolean }>>`
    SELECT "fiestaId", "canceladaAt" IS NOT NULL AS cancelada FROM fiesta_reservas
     WHERE id = ${id}::uuid AND "clienteId" = ${clienteId}::uuid
  `
  if (!actual) return NextResponse.json({ error: 'No existe esa reserva' }, { status: 404 })

  try {
    if (typeof b.cancelada === 'boolean') {
      const cancelar = b.cancelada
      await prisma.$transaction(async (tx) => {
        if (cancelar) await tx.$executeRaw`DELETE FROM fiesta_reserva_mesas WHERE "reservaId" = ${id}::uuid`
        await tx.$executeRaw`
          UPDATE fiesta_reservas SET "canceladaAt" = CASE WHEN ${cancelar} THEN now() END,
                 "modificadaPor" = ${por}, "updatedAt" = now()
           WHERE id = ${id}::uuid
        `
      })
      return NextResponse.json({ ok: true })
    }

    if (actual.cancelada) return NextResponse.json({ error: 'La reserva está cancelada: reactivala primero' }, { status: 409 })
    const l = leerReserva(b)
    if ('error' in l) return NextResponse.json({ error: l.error }, { status: 400 })
    const d = l.datos
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        UPDATE fiesta_reservas SET apellido = ${d.apellido}, nombre = ${d.nombre}, adultos = ${d.adultos}::int, menores = ${d.menores}::int,
               bebes = ${d.bebes}::int, salmon = ${d.salmon}::int, cordero = ${d.cordero}::int, contacto = ${d.contacto},
               restricciones = ${d.restricciones}, observaciones = ${d.observaciones}, "fechaReserva" = ${d.fechaReserva}::date,
               "modificadaPor" = ${por}, "updatedAt" = now()
         WHERE id = ${id}::uuid
      `
      await asignarMesas(tx, actual.fiestaId, id, d.mesaIds)
    })
    return NextResponse.json({ ok: true })
  } catch (e) {
    return fallo(e)
  }
}
