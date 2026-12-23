import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireSeccion } from '@/lib/auth'
import { SECCION } from '@/lib/permisos'
import { registrar } from '@/lib/anio-nuevo/actividad'
import { fiestaDe } from '@/lib/anio-nuevo/db'

export const dynamic = 'force-dynamic'

/** Lo del plano de la fiesta que no es mesa. Mismo contrato que el del POS. */

const TIPOS = [
  'entrada', 'puerta', 'barra', 'bano', 'cocina', 'caja',
  'escalera', 'pared', 'columna', 'planta', 'arbol', 'texto',
]

interface Cuerpo {
  id?: string
  sectorId?: string | null
  tipo?: string
  etiqueta?: string | null
  x?: number
  y?: number
  ancho?: number
  alto?: number
  rotacion?: number
  color?: string | null
}

/** Son adornos del plano: alcanza con saber quién los tocó. */
async function anotar(clienteId: string, user: Parameters<typeof registrar>[1]['user'], detalle: string) {
  const f = await fiestaDe(clienteId)
  if (f) await registrar(prisma, { fiestaId: f.id, user, accion: 'PLANO', detalle })
}

export async function POST(request: NextRequest) {
  const { clienteId, user, error } = await requireSeccion(SECCION.ANIO_NUEVO_RESERVAS, 'edit')
  if (error) return error

  const b = (await request.json().catch(() => null)) as Cuerpo | null
  if (!b?.sectorId) return NextResponse.json({ error: 'Falta el salón' }, { status: 400 })
  if (!b.tipo || !TIPOS.includes(b.tipo)) return NextResponse.json({ error: 'Tipo desconocido' }, { status: 400 })

  const [e] = await prisma.$queryRaw<Array<{ id: string }>>`
    INSERT INTO fiesta_elementos ("salonId", tipo, etiqueta, x, y, ancho, alto, rotacion, color)
    SELECT s.id, ${b.tipo}, ${b.etiqueta?.trim()?.slice(0, 40) || null},
           ${b.x ?? 0}::numeric, ${b.y ?? 0}::numeric, ${b.ancho ?? 100}::numeric, ${b.alto ?? 60}::numeric,
           ${Math.round(b.rotacion ?? 0)}::int, ${b.color || null}
      FROM fiesta_salones s JOIN fiestas f ON f.id = s."fiestaId"
     WHERE s.id = ${b.sectorId}::uuid AND f."clienteId" = ${clienteId}::uuid
    RETURNING id
  `
  if (!e) return NextResponse.json({ error: 'No existe el salón' }, { status: 404 })
  await anotar(clienteId!, user, `Agregó un elemento al plano: ${b.etiqueta || b.tipo}`)
  return NextResponse.json({ id: e.id })
}

export async function PATCH(request: NextRequest) {
  const { clienteId, user, error } = await requireSeccion(SECCION.ANIO_NUEVO_RESERVAS, 'edit')
  if (error) return error

  const body = (await request.json().catch(() => null)) as (Cuerpo & { elementos?: Cuerpo[] }) | null
  const cambios = body?.elementos ?? (body ? [body] : [])
  if (cambios.length === 0 || cambios.some((c) => !c.id)) {
    return NextResponse.json({ error: 'Falta el id' }, { status: 400 })
  }

  // Una sola sentencia para todos: atómica y en un solo viaje a la base.
  const filas = cambios.map((c) => ({
    id: c.id,
    etiqueta: c.etiqueta != null ? c.etiqueta.trim().slice(0, 40) : null,
    x: c.x ?? null,
    y: c.y ?? null,
    ancho: c.ancho ?? null,
    alto: c.alto ?? null,
    rotacion: c.rotacion != null ? Math.round(c.rotacion) : null,
    color: c.color ?? null,
  }))
  try {
    await prisma.$executeRaw`
      UPDATE fiesta_elementos e SET
        etiqueta = COALESCE(v.etiqueta, e.etiqueta),
        x        = COALESCE(v.x, e.x),
        y        = COALESCE(v.y, e.y),
        ancho    = COALESCE(v.ancho, e.ancho),
        alto     = COALESCE(v.alto, e.alto),
        rotacion = COALESCE(v.rotacion, e.rotacion),
        color    = COALESCE(v.color, e.color)
      FROM jsonb_to_recordset(${JSON.stringify(filas)}::jsonb) AS v(
        id uuid, etiqueta text, x numeric, y numeric, ancho numeric, alto numeric, rotacion int, color text
      ), fiesta_salones s, fiestas f
      WHERE e.id = v.id AND s.id = e."salonId" AND f.id = s."fiestaId" AND f."clienteId" = ${clienteId}::uuid
    `
  } catch (e) {
    const msg = String((e as { meta?: { message?: string } }).meta?.message ?? (e as Error).message ?? '')
    console.error('[anio-nuevo/salon/elementos PATCH]', msg)
    return NextResponse.json({ error: `No se pudo guardar el plano: ${msg.slice(0, 160)}` }, { status: 500 })
  }
  await anotar(clienteId!, user, `Cambió ${filas.length} ${filas.length === 1 ? 'elemento' : 'elementos'} del plano`)
  return NextResponse.json({ ok: true })
}

/** Acá sí se borra: un elemento del plano no tiene histórico que cuidar. */
export async function DELETE(request: NextRequest) {
  const { clienteId, user, error } = await requireSeccion(SECCION.ANIO_NUEVO_RESERVAS, 'edit')
  if (error) return error

  const id = request.nextUrl.searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'Falta el id' }, { status: 400 })

  await prisma.$executeRaw`
    DELETE FROM fiesta_elementos e USING fiesta_salones s, fiestas f
     WHERE e.id = ${id}::uuid AND s.id = e."salonId" AND f.id = s."fiestaId" AND f."clienteId" = ${clienteId}::uuid
  `
  await anotar(clienteId!, user, 'Sacó un elemento del plano')
  return NextResponse.json({ ok: true })
}
