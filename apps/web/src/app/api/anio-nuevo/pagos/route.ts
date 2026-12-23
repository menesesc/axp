import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireSeccion } from '@/lib/auth'
import { SECCION } from '@/lib/permisos'
import { esUuid, nombreDe } from '@/lib/eventos/db'
import { insertarPago, leerPago } from '@/lib/anio-nuevo/db'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  const { clienteId, user, error } = await requireSeccion(SECCION.EVENTOS_COBROS, 'edit')
  if (error) return error
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!b || !esUuid(b.reservaId)) return NextResponse.json({ error: 'Falta la reserva' }, { status: 400 })
  const l = leerPago(b)
  if ('error' in l) return NextResponse.json({ error: l.error }, { status: 400 })
  const [r] = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM fiesta_reservas WHERE id = ${b.reservaId}::uuid AND "clienteId" = ${clienteId}::uuid AND "canceladaAt" IS NULL
  `
  if (!r) return NextResponse.json({ error: 'No existe esa reserva, o está cancelada' }, { status: 404 })
  await insertarPago(prisma, r.id, l.datos, nombreDe(user))
  return NextResponse.json({ ok: true })
}

/** Anula un pago mal cargado: no se borra, queda quién lo anuló. */
export async function DELETE(request: NextRequest) {
  const { clienteId, user, error } = await requireSeccion(SECCION.EVENTOS_COBROS, 'edit')
  if (error) return error
  const id = request.nextUrl.searchParams.get('id')
  if (!esUuid(id)) return NextResponse.json({ error: 'Falta el pago' }, { status: 400 })
  const n = await prisma.$executeRaw`
    UPDATE fiesta_pagos p SET "anuladoAt" = now(), "anuladoPor" = ${nombreDe(user)}
      FROM fiesta_reservas r
     WHERE p.id = ${id}::uuid AND r.id = p."reservaId" AND r."clienteId" = ${clienteId}::uuid AND p."anuladoAt" IS NULL
  `
  return n ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'No existe ese pago' }, { status: 404 })
}
