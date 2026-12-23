import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireSeccion } from '@/lib/auth'
import { SECCION } from '@/lib/permisos'
import { registrar } from '@/lib/anio-nuevo/actividad'
import { fiestaDe } from '@/lib/anio-nuevo/db'

export const dynamic = 'force-dynamic'

/** Zoom del plano de un salón de la fiesta. */
export async function PATCH(request: NextRequest) {
  const { clienteId, user, error } = await requireSeccion(SECCION.ANIO_NUEVO_RESERVAS, 'edit')
  if (error) return error

  const b = (await request.json().catch(() => null)) as { id?: string; planoZoom?: number } | null
  const zoom = Number(b?.planoZoom)
  if (!b?.id || !Number.isFinite(zoom)) return NextResponse.json({ error: 'Faltan datos' }, { status: 400 })

  const acotado = Math.min(1.5, Math.max(0.3, Math.round(zoom * 100) / 100))
  const n = await prisma.$executeRaw`
    UPDATE fiesta_salones s SET "planoZoom" = ${acotado} FROM fiestas f
     WHERE s.id = ${b.id}::uuid AND f.id = s."fiestaId" AND f."clienteId" = ${clienteId}::uuid
  `
  if (n === 0) return NextResponse.json({ error: 'No existe el sector' }, { status: 404 })
  const f = await fiestaDe(clienteId!)
  if (f) await registrar(prisma, { fiestaId: f.id, user, accion: 'PLANO', detalle: `Cambió el zoom de un plano a ${Math.round(acotado * 100)} %` })
  return NextResponse.json({ ok: true, planoZoom: acotado })
}
