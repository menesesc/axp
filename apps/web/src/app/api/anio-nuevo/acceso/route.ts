import { randomBytes } from 'node:crypto'
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireSeccion } from '@/lib/auth'
import { SECCION } from '@/lib/permisos'
import { nombreDe } from '@/lib/eventos/db'
import { fiestaDe } from '@/lib/anio-nuevo/db'
import { registrar } from '@/lib/anio-nuevo/actividad'

export const dynamic = 'force-dynamic'

/** El link muestra importes: sólo lo maneja quien los ve. */
async function entrar(nivel: 'view' | 'edit') {
  const { clienteId, user, verImportes, error } = await requireSeccion(SECCION.ANIO_NUEVO_RESERVAS, nivel)
  if (error) return { error }
  if (!verImportes) return { error: NextResponse.json({ error: 'No tenés permiso para el link' }, { status: 403 }) }
  const fiesta = await fiestaDe(clienteId!)
  if (!fiesta) return { error: NextResponse.json({ error: 'No hay ninguna cena cargada' }, { status: 404 }) }
  return { fiesta, user }
}

export async function GET() {
  const e = await entrar('view')
  if ('error' in e) return e.error
  const [a] = await prisma.$queryRaw<Array<{ token: string; venceAt: Date }>>`
    SELECT token, "venceAt" FROM fiesta_accesos
     WHERE "fiestaId" = ${e.fiesta.id}::uuid AND "anuladoAt" IS NULL AND "venceAt" > now()
  `
  return NextResponse.json(a ?? { token: null, venceAt: null })
}

/** Crea el link; el anterior, si había, deja de andar. */
export async function POST() {
  const e = await entrar('edit')
  if ('error' in e) return e.error
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`UPDATE fiesta_accesos SET "anuladoAt" = now() WHERE "fiestaId" = ${e.fiesta.id}::uuid AND "anuladoAt" IS NULL`
    // Vence a las 4 de la mañana del día siguiente a la cena, hora argentina.
    await tx.$executeRaw`
      INSERT INTO fiesta_accesos ("fiestaId", token, "venceAt", "creadoPor")
      SELECT id, ${randomBytes(24).toString('base64url')}, ((fecha + 1) + time '04:00') AT TIME ZONE 'America/Argentina/Buenos_Aires', ${nombreDe(e.user)}
        FROM fiestas WHERE id = ${e.fiesta.id}::uuid
    `
    await registrar(tx, { fiestaId: e.fiesta.id, user: e.user, accion: 'ACCESO', detalle: 'Creó el link de sólo lectura para celular' })
  })
  return NextResponse.json({ ok: true })
}

export async function DELETE() {
  const e = await entrar('edit')
  if ('error' in e) return e.error
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`UPDATE fiesta_accesos SET "anuladoAt" = now() WHERE "fiestaId" = ${e.fiesta.id}::uuid AND "anuladoAt" IS NULL`
    await registrar(tx, { fiestaId: e.fiesta.id, user: e.user, accion: 'ACCESO', detalle: 'Anuló el link de sólo lectura para celular' })
  })
  return NextResponse.json({ ok: true })
}
