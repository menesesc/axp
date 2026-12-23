import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireSeccion } from '@/lib/auth'
import { SECCION } from '@/lib/permisos'
import { esUuid } from '@/lib/eventos/db'
import { fiestaDe } from '@/lib/anio-nuevo/db'
import { planoDe } from '@/lib/anio-nuevo/plano'

export const dynamic = 'force-dynamic'

/*
 * El plano de la fiesta, con el mismo contrato que /api/pos/salon: así lo usa
 * el mismo diseñador. Son mesas propias, no toca las del POS.
 */

const FORMAS = ['rect', 'redonda', 'cuadrada']

/** Medidas que entran en la base: un número roto no puede tirar el guardado. */
const num = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : null)

export async function GET() {
  const { clienteId, error } = await requireSeccion(SECCION.EVENTOS_RESERVAS)
  if (error) return error
  const fiesta = await fiestaDe(clienteId!)
  if (!fiesta) return NextResponse.json({ error: 'No hay ninguna cena cargada' }, { status: 404 })
  return NextResponse.json(await planoDe(fiesta.id))
}

export async function POST(request: NextRequest) {
  const { clienteId, error } = await requireSeccion(SECCION.EVENTOS_RESERVAS, 'edit')
  if (error) return error
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const nombre = typeof b?.nombre === 'string' ? b.nombre.trim().slice(0, 30) : ''
  if (!b || !esUuid(b.sectorId) || !nombre) return NextResponse.json({ error: 'Faltan datos de la mesa' }, { status: 400 })
  const forma = FORMAS.includes(b.forma as string) ? (b.forma as string) : 'rect'
  try {
    const [m] = await prisma.$queryRaw<Array<{ id: string }>>`
      INSERT INTO fiesta_mesas ("fiestaId", "salonId", nombre, capacidad, x, y, forma, ancho, alto, rotacion, cabeceras)
      SELECT s."fiestaId", s.id, ${nombre}, ${Math.round(num(b.capacidad, 1, 200) ?? 4)}::int,
             ${num(b.x, 0, 9999)}::numeric, ${num(b.y, 0, 9999)}::numeric, ${forma},
             ${num(b.ancho, 25, 2000) ?? 70}::numeric, ${num(b.alto, 25, 2000) ?? 70}::numeric,
             ${Math.round(num(b.rotacion, -360, 360) ?? 0)}::int, ${Math.round(num(b.cabeceras, 0, 2) ?? 0)}::smallint
        FROM fiesta_salones s JOIN fiestas f ON f.id = s."fiestaId"
       WHERE s.id = ${b.sectorId}::uuid AND f."clienteId" = ${clienteId}::uuid
      RETURNING id
    `
    if (!m) return NextResponse.json({ error: 'No existe el salón' }, { status: 404 })
    return NextResponse.json({ id: m.id })
  } catch {
    return NextResponse.json({ error: `Ya hay una mesa ${nombre}` }, { status: 409 })
  }
}

/** Guarda lo que cambió del plano, todo en una sentencia: o entra todo o nada. */
export async function PATCH(request: NextRequest) {
  const { clienteId, error } = await requireSeccion(SECCION.EVENTOS_RESERVAS, 'edit')
  if (error) return error
  const body = (await request.json().catch(() => null)) as { mesas?: Array<Record<string, unknown>> } | null
  const cambios = body?.mesas ?? []
  if (!cambios.length || cambios.some((c) => !esUuid(c.id))) return NextResponse.json({ error: 'Falta el id' }, { status: 400 })
  const entero = (v: number | null) => (v === null ? null : Math.round(v))
  const filas = cambios.map((c) => ({
    id: c.id,
    nombre: typeof c.nombre === 'string' ? c.nombre.trim().slice(0, 30) || null : null,
    capacidad: entero(num(c.capacidad, 1, 200)),
    x: num(c.x, 0, 9999),
    y: num(c.y, 0, 9999),
    forma: FORMAS.includes(c.forma as string) ? c.forma : null,
    ancho: num(c.ancho, 25, 2000),
    alto: num(c.alto, 25, 2000),
    rotacion: entero(num(c.rotacion, -360, 360)),
    cabeceras: entero(num(c.cabeceras, 0, 2)),
  }))
  try {
    await prisma.$executeRaw`
      UPDATE fiesta_mesas m SET
        nombre    = COALESCE(v.nombre, m.nombre),
        capacidad = COALESCE(v.capacidad, m.capacidad),
        x         = COALESCE(v.x, m.x),
        y         = COALESCE(v.y, m.y),
        forma     = COALESCE(v.forma, m.forma),
        ancho     = COALESCE(v.ancho, m.ancho),
        alto      = COALESCE(v.alto, m.alto),
        rotacion  = COALESCE(v.rotacion, m.rotacion),
        cabeceras = COALESCE(v.cabeceras, m.cabeceras)
      FROM jsonb_to_recordset(${JSON.stringify(filas)}::jsonb) AS v(
        id uuid, nombre text, capacidad int, x numeric, y numeric, forma text,
        ancho numeric, alto numeric, rotacion int, cabeceras smallint
      ), fiestas f
      WHERE m.id = v.id AND f.id = m."fiestaId" AND f."clienteId" = ${clienteId}::uuid
    `
  } catch (e) {
    const msg = String((e as { meta?: { message?: string } }).meta?.message ?? (e as Error).message ?? '')
    if (msg.includes('fiesta_mesas_nombre_unico') || msg.includes('already exists')) {
      return NextResponse.json({ error: 'Hay dos mesas con el mismo número' }, { status: 409 })
    }
    console.error('[anio-nuevo/salon PATCH]', msg)
    return NextResponse.json({ error: 'No se pudo guardar el plano' }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}

/** Saca una mesa del plano. Si está reservada no se puede: hay que mover la reserva. */
export async function DELETE(request: NextRequest) {
  const { clienteId, error } = await requireSeccion(SECCION.EVENTOS_RESERVAS, 'edit')
  if (error) return error
  const id = request.nextUrl.searchParams.get('id')
  if (!esUuid(id)) return NextResponse.json({ error: 'Falta el id' }, { status: 400 })
  const [r] = await prisma.$queryRaw<Array<{ mesa: string; apellido: string }>>`
    SELECT m.nombre AS mesa, r.apellido FROM fiesta_reserva_mesas rm
      JOIN fiesta_mesas m ON m.id = rm."mesaId" JOIN fiesta_reservas r ON r.id = rm."reservaId"
     WHERE rm."mesaId" = ${id}::uuid AND r."clienteId" = ${clienteId}::uuid
  `
  if (r) return NextResponse.json({ error: `La mesa ${r.mesa} está reservada por ${r.apellido}: primero cambiale la mesa` }, { status: 409 })
  await prisma.$executeRaw`
    DELETE FROM fiesta_mesas m USING fiestas f
     WHERE m.id = ${id}::uuid AND f.id = m."fiestaId" AND f."clienteId" = ${clienteId}::uuid
  `
  return NextResponse.json({ ok: true })
}
