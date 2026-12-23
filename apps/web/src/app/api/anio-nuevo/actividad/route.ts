import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireSeccion } from '@/lib/auth'
import { SECCION } from '@/lib/permisos'
import { esUuid } from '@/lib/eventos/db'
import { fiestaDe } from '@/lib/anio-nuevo/db'
import type { EstadoBackup, LineaActividad } from '@/lib/anio-nuevo/comun'

export const dynamic = 'force-dynamic'

/** Últimos movimientos (todos, o los de una reserva) y el último backup. */
export async function GET(request: NextRequest) {
  const { clienteId, verImportes, error } = await requireSeccion(SECCION.EVENTOS_RESERVAS)
  if (error) return error
  const fiesta = await fiestaDe(clienteId!)
  if (!fiesta) return NextResponse.json({ error: 'No hay ninguna cena cargada' }, { status: 404 })
  const reserva = request.nextUrl.searchParams.get('reservaId')
  const reservaId = esUuid(reserva) ? reserva : null
  const [lineas, [backup]] = await Promise.all([
    prisma.$queryRaw<LineaActividad[]>`
      SELECT id::text AS id, "reservaId", accion, detalle, usuario, "createdAt" FROM fiesta_actividad
       WHERE "fiestaId" = ${fiesta.id}::uuid AND (${reservaId}::uuid IS NULL OR "reservaId" = ${reservaId}::uuid)
       ORDER BY fiesta_actividad.id DESC LIMIT 500
    `,
    prisma.$queryRaw<EstadoBackup[]>`
      SELECT estado, destinatario, error, "createdAt" FROM fiesta_backups
       WHERE "fiestaId" = ${fiesta.id}::uuid ORDER BY "createdAt" DESC LIMIT 1
    `,
  ])
  return NextResponse.json({
    lineas: verImportes ? lineas : lineas.map((l) => ({ ...l, detalle: l.detalle.replace(/\$ [\d.]+/g, '$ ···') })),
    backup: backup ?? null,
  })
}
