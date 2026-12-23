import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireSeccion } from '@/lib/auth'
import { SECCION } from '@/lib/permisos'
import { esUuid, nombreDe } from '@/lib/eventos/db'
import { diferencias, fotoReserva, registrar, textoMesas } from '@/lib/anio-nuevo/actividad'
import { nombreCompleto } from '@/lib/anio-nuevo/comun'
import { MesaOcupada, asignarMesas, fiestaDe, insertarPago, leerPago, leerReserva, textoPago, type DatosPago } from '@/lib/anio-nuevo/db'

export const dynamic = 'force-dynamic'

/** Un corte con su mensaje: deshace la transacción y se lo dice al usuario. */
class Corte extends Error {
  constructor(message: string, readonly status: number, readonly codigo?: string) {
    super(message)
  }
}

function fallo(e: unknown) {
  if (e instanceof Corte) return NextResponse.json({ error: e.message, codigo: e.codigo }, { status: e.status })
  if (e instanceof MesaOcupada) return NextResponse.json({ error: e.message }, { status: 409 })
  console.error('[anio-nuevo/reservas]', e)
  return NextResponse.json({ error: 'No se pudo guardar la reserva' }, { status: 500 })
}

/** Alta, con sus mesas y los pagos que ya haya hecho, todo o nada. */
export async function POST(request: NextRequest) {
  const { clienteId, user, error } = await requireSeccion(SECCION.ANIO_NUEVO_RESERVAS, 'edit')
  if (error) return error
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!b) return NextResponse.json({ error: 'Faltan los datos' }, { status: 400 })
  const l = leerReserva(b)
  if ('error' in l) return NextResponse.json({ error: l.error }, { status: 400 })

  const pagos: DatosPago[] = []
  if (Array.isArray(b.pagos) && b.pagos.length) {
    const cobros = await requireSeccion(SECCION.ANIO_NUEVO_COBROS, 'edit')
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
    const creada = await prisma.$transaction(async (tx) => {
      const [r] = await tx.$queryRaw<Array<{ id: string }>>`
        INSERT INTO fiesta_reservas ("clienteId", "fiestaId", apellido, nombre, adultos, menores, bebes, salmon, cordero,
                                     contacto, restricciones, observaciones, "fechaReserva", "eligioMesa", "precioAdulto", "precioMenor", "creadaPor")
        VALUES (${clienteId}::uuid, ${fiesta.id}::uuid, ${d.apellido}, ${d.nombre}, ${d.adultos}::int, ${d.menores}::int, ${d.bebes}::int,
                ${d.salmon}::int, ${d.cordero}::int, ${d.contacto}, ${d.restricciones}, ${d.observaciones}, ${d.fechaReserva}::date, ${d.eligioMesa},
                ${fiesta.precioAdulto}::numeric, ${fiesta.precioMenor}::numeric, ${por})
        RETURNING id
      `
      await asignarMesas(tx, fiesta.id, r!.id, d.mesaIds)
      const foto = await fotoReserva(tx, r!.id, clienteId!)
      const linea = { fiestaId: fiesta.id, reservaId: r!.id, user }
      await registrar(tx, {
        ...linea,
        accion: 'ALTA',
        detalle: `Cargó la reserva de ${nombreCompleto(d)}: ${d.adultos} adultos, ${d.menores} menores, ${d.bebes} bebés, ${foto!.mesas.length ? 'mesa ' : ''}${textoMesas(foto!.mesas)}${d.eligioMesa ? ' (eligió mesa)' : ''}`,
        despues: foto,
      })
      const pagoIds: string[] = []
      for (const p of pagos) {
        pagoIds.push(await insertarPago(tx, r!.id, p, por))
        await registrar(tx, { ...linea, accion: 'PAGO', detalle: `Registró un pago de ${nombreCompleto(d)}: ${textoPago(p)}`, despues: p })
      }
      return { id: r!.id, pagoIds }
    })
    return NextResponse.json(creada)
  } catch (e) {
    return fallo(e)
  }
}

/**
 * Cambia una reserva. Tres formas:
 *  - `{ id, cancelada }` la cancela o reactiva. Cancelar libera la mesa; los
 *    pagos quedan, porque hay que decidir qué se hace con esa plata.
 *  - `{ id, mover: [mesaIds], forzar? }` la pasa a otras mesas. Si el cliente
 *    eligió la ubicación hay que confirmarlo (`forzar`).
 *  - la reserva entera, con la `version` que se estaba editando.
 * Todo queda en el registro de actividad.
 */
export async function PATCH(request: NextRequest) {
  const { clienteId, user, error } = await requireSeccion(SECCION.ANIO_NUEVO_RESERVAS, 'edit')
  if (error) return error
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!b || !esUuid(b.id)) return NextResponse.json({ error: 'Falta el id' }, { status: 400 })
  const id = b.id
  const por = nombreDe(user)
  const mover = Array.isArray(b.mover) ? [...new Set(b.mover.filter(esUuid))] : null
  const cancelada = typeof b.cancelada === 'boolean' ? b.cancelada : null
  const l = mover || cancelada !== null ? null : leerReserva(b)
  if (l && 'error' in l) return NextResponse.json({ error: l.error }, { status: 400 })
  if (mover && !mover.length) return NextResponse.json({ error: 'Elegí a qué mesa va' }, { status: 400 })

  try {
    await prisma.$transaction(async (tx) => {
      const antes = await fotoReserva(tx, id, clienteId!)
      if (!antes) throw new Corte('No existe esa reserva', 404)
      const linea = { fiestaId: antes.fiestaId, reservaId: id, user }
      const quien = nombreCompleto(antes)

      if (cancelada !== null) {
        // Tocar dos veces el botón no registra dos cancelaciones.
        if (cancelada === antes.cancelada) return
        if (cancelada) await tx.$executeRaw`DELETE FROM fiesta_reserva_mesas WHERE "reservaId" = ${id}::uuid`
        await tx.$executeRaw`
          UPDATE fiesta_reservas SET "canceladaAt" = CASE WHEN ${cancelada} THEN now() END,
                 "eligioMesa" = false, "modificadaPor" = ${por}, "updatedAt" = now()
           WHERE id = ${id}::uuid
        `
        await registrar(tx, {
          ...linea,
          accion: cancelada ? 'CANCELACION' : 'REACTIVACION',
          detalle: cancelada ? `Canceló la reserva de ${quien} (${antes.mesas.length ? 'mesa ' : ''}${textoMesas(antes.mesas)})` : `Reactivó la reserva de ${quien}`,
          antes,
          despues: await fotoReserva(tx, id, clienteId!),
        })
        return
      }

      if (antes.cancelada) throw new Corte('La reserva está cancelada: reactivala primero', 409)

      if (mover) {
        if (antes.eligioMesa && b.forzar !== true) {
          throw new Corte(`${quien} eligió la mesa ${textoMesas(antes.mesas)}`, 409, 'ELIGIO_MESA')
        }
        await asignarMesas(tx, antes.fiestaId, id, mover)
        await tx.$executeRaw`UPDATE fiesta_reservas SET "modificadaPor" = ${por}, "updatedAt" = now() WHERE id = ${id}::uuid`
        const despues = await fotoReserva(tx, id, clienteId!)
        await registrar(tx, {
          ...linea,
          accion: 'MOVIDA',
          detalle: `Movió a ${quien} de mesa: ${textoMesas(antes.mesas)} → ${textoMesas(despues!.mesas)}${antes.eligioMesa ? ' (había elegido mesa)' : ''}`,
          antes,
          despues,
        })
        return
      }

      // Otra persona la cambió mientras esta la tenía abierta: guardar pisaría
      // ese cambio sin que nadie se entere.
      if (typeof b.version === 'number' && b.version !== antes.version) {
        throw new Corte('Alguien cambió esta reserva mientras la editabas. Cerrala y volvé a abrirla para ver lo último.', 409, 'VERSION')
      }
      const d = l!.datos
      await tx.$executeRaw`
        UPDATE fiesta_reservas SET apellido = ${d.apellido}, nombre = ${d.nombre}, adultos = ${d.adultos}::int, menores = ${d.menores}::int,
               bebes = ${d.bebes}::int, salmon = ${d.salmon}::int, cordero = ${d.cordero}::int, contacto = ${d.contacto},
               restricciones = ${d.restricciones}, observaciones = ${d.observaciones}, "fechaReserva" = ${d.fechaReserva}::date,
               "eligioMesa" = ${d.eligioMesa}, "modificadaPor" = ${por}, "updatedAt" = now()
         WHERE id = ${id}::uuid
      `
      await asignarMesas(tx, antes.fiestaId, id, d.mesaIds)
      const despues = await fotoReserva(tx, id, clienteId!)
      const cambios = diferencias(antes, despues!)
      if (cambios) await registrar(tx, { ...linea, accion: 'EDICION', detalle: `Cambió la reserva de ${quien}: ${cambios}`, antes, despues })
    })
    return NextResponse.json({ ok: true })
  } catch (e) {
    return fallo(e)
  }
}
