import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireSeccion } from '@/lib/auth'
import { SECCION } from '@/lib/permisos'
import { esUuid } from '@/lib/eventos/db'
import { TIPO_CONSTANCIA, type ExtConstancia } from '@/lib/anio-nuevo/constancia'
import { downloadFromR2 } from '@/lib/r2/client'

export const dynamic = 'force-dynamic'

/** Muestra la constancia de un pago. Tiene montos y datos bancarios: pide ver importes. */
export async function GET(request: NextRequest) {
  const { clienteId, verImportes, error } = await requireSeccion(SECCION.ANIO_NUEVO_RESERVAS)
  if (error) return error
  if (!verImportes) return NextResponse.json({ error: 'No tenés permiso para ver importes' }, { status: 403 })
  const pago = request.nextUrl.searchParams.get('pago')
  if (!esUuid(pago)) return NextResponse.json({ error: 'Falta el pago' }, { status: 400 })
  const [p] = await prisma.$queryRaw<Array<{ key: string | null }>>`
    SELECT p."constanciaKey" AS key FROM fiesta_pagos p JOIN fiesta_reservas r ON r.id = p."reservaId"
     WHERE p.id = ${pago}::uuid AND r."clienteId" = ${clienteId}::uuid
  `
  if (!p?.key) return NextResponse.json({ error: 'Ese pago no tiene constancia' }, { status: 404 })
  try {
    const buf = await downloadFromR2(process.env.R2_BUCKET_NAME || '', p.key)
    const ext = p.key.split('.').pop() as ExtConstancia
    return new Response(new Uint8Array(buf), {
      headers: {
        'Content-Type': TIPO_CONSTANCIA[ext],
        'Content-Disposition': `inline; filename="constancia.${ext}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      },
    })
  } catch (e) {
    console.error('[anio-nuevo/constancia]', e)
    return NextResponse.json({ error: 'No se pudo abrir la constancia. Probá de nuevo.' }, { status: 502 })
  }
}
