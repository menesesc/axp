import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireSeccion } from '@/lib/auth'
import { SECCION } from '@/lib/permisos'
import { esUuid, nombreDe } from '@/lib/eventos/db'
import { registrar } from '@/lib/anio-nuevo/actividad'
import { nombreCompleto } from '@/lib/anio-nuevo/comun'
import { insertarPago, leerPago, textoPago } from '@/lib/anio-nuevo/db'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  const { clienteId, user, error } = await requireSeccion(SECCION.ANIO_NUEVO_COBROS, 'edit')
  if (error) return error
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!b || !esUuid(b.reservaId)) return NextResponse.json({ error: 'Falta la reserva' }, { status: 400 })
  const l = leerPago(b)
  if ('error' in l) return NextResponse.json({ error: l.error }, { status: 400 })
  const [r] = await prisma.$queryRaw<Array<{ id: string; fiestaId: string; apellido: string; nombre: string | null }>>`
    SELECT id, "fiestaId", apellido, nombre FROM fiesta_reservas WHERE id = ${b.reservaId}::uuid AND "clienteId" = ${clienteId}::uuid AND "canceladaAt" IS NULL
  `
  if (!r) return NextResponse.json({ error: 'No existe esa reserva, o está cancelada' }, { status: 404 })
  const id = await prisma.$transaction(async (tx) => {
    const pagoId = await insertarPago(tx, r.id, l.datos, nombreDe(user))
    await registrar(tx, {
      fiestaId: r.fiestaId, reservaId: r.id, user, accion: 'PAGO',
      detalle: `Registró un pago de ${nombreCompleto(r)}: ${textoPago(l.datos)}`, despues: l.datos,
    })
    return pagoId
  })
  return NextResponse.json({ ok: true, id })
}

/** Anula un pago mal cargado: no se borra, queda quién lo anuló. */
export async function DELETE(request: NextRequest) {
  const { clienteId, user, error } = await requireSeccion(SECCION.ANIO_NUEVO_COBROS, 'edit')
  if (error) return error
  const id = request.nextUrl.searchParams.get('id')
  if (!esUuid(id)) return NextResponse.json({ error: 'Falta el pago' }, { status: 400 })
  const n = await prisma.$transaction(async (tx) => {
    const [p] = await tx.$queryRaw<Array<{ fiestaId: string; reservaId: string; apellido: string; nombre: string | null; fecha: string; importe: number; forma: string; turno: string }>>`
      UPDATE fiesta_pagos p SET "anuladoAt" = now(), "anuladoPor" = ${nombreDe(user)}
        FROM fiesta_reservas r
       WHERE p.id = ${id}::uuid AND r.id = p."reservaId" AND r."clienteId" = ${clienteId}::uuid AND p."anuladoAt" IS NULL
      RETURNING r."fiestaId", r.id AS "reservaId", r.apellido, r.nombre,
                to_char(p.fecha, 'YYYY-MM-DD') AS fecha, p.importe::float8 AS importe, p.forma, p.turno
    `
    if (!p) return false
    await registrar(tx, {
      fiestaId: p.fiestaId, reservaId: p.reservaId, user, accion: 'PAGO_ANULADO',
      detalle: `Anuló un pago de ${nombreCompleto(p)}: ${textoPago(p)}`, antes: p,
    })
    return true
  })
  return n ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'No existe ese pago' }, { status: 404 })
}
