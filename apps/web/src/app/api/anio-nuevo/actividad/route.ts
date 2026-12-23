import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireSeccion } from '@/lib/auth'
import { SECCION } from '@/lib/permisos'
import { esUuid } from '@/lib/eventos/db'
import { fiestaDe } from '@/lib/anio-nuevo/db'
import { GRUPOS_ACTIVIDAD, hoyAR, sinAcentos, type EstadoBackup, type LineaActividad } from '@/lib/anio-nuevo/comun'

export const dynamic = 'force-dynamic'

/** Últimos movimientos (todos, o los de una reserva) y el último backup. */
export async function GET(request: NextRequest) {
  const { clienteId, verImportes, error } = await requireSeccion(SECCION.ANIO_NUEVO_RESERVAS)
  if (error) return error
  const fiesta = await fiestaDe(clienteId!)
  if (!fiesta) return NextResponse.json({ error: 'No hay ninguna cena cargada' }, { status: 404 })
  const p = request.nextUrl.searchParams
  const reserva = p.get('reservaId')
  const reservaId = esUuid(reserva) ? reserva : null
  // Se filtra en la base: así un pago viejo aparece aunque después haya habido
  // cientos de movimientos.
  const acciones: string[] | null = GRUPOS_ACTIVIDAD.find((g) => g.id === p.get('tipo'))?.acciones ?? null
  const usuario = p.get('usuario') || null
  const texto = sinAcentos((p.get('q') ?? '').trim().slice(0, 80))
  const dias = { hoy: 0, semana: 6 }[p.get('desde') ?? ''] ?? null
  const hoy = hoyAR()
  const [lineas, usuarios, [backup]] = await Promise.all([
    prisma.$queryRaw<LineaActividad[]>`
      SELECT id::text AS id, "reservaId", accion, detalle, usuario, "createdAt" FROM fiesta_actividad
       WHERE "fiestaId" = ${fiesta.id}::uuid AND (${reservaId}::uuid IS NULL OR "reservaId" = ${reservaId}::uuid)
         AND (${acciones}::text[] IS NULL OR accion = ANY(${acciones}::text[]))
         AND (${usuario}::text IS NULL OR usuario = ${usuario}::text)
         AND (${dias}::int IS NULL OR "createdAt" >= (${hoy}::date - ${dias}::int)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires')
         AND (${texto} = '' OR position(${texto} IN translate(lower(detalle || ' ' || usuario), 'áéíóúüñ', 'aeiouun')) > 0)
       ORDER BY fiesta_actividad.id DESC LIMIT 300
    `,
    prisma.$queryRaw<Array<{ usuario: string }>>`
      SELECT DISTINCT usuario FROM fiesta_actividad WHERE "fiestaId" = ${fiesta.id}::uuid AND accion <> 'SISTEMA' ORDER BY usuario
    `,
    prisma.$queryRaw<EstadoBackup[]>`
      SELECT estado, destinatario, error, "createdAt" FROM fiesta_backups
       WHERE "fiestaId" = ${fiesta.id}::uuid ORDER BY "createdAt" DESC LIMIT 1
    `,
  ])
  return NextResponse.json({
    lineas: verImportes ? lineas : lineas.map((l) => ({ ...l, detalle: l.detalle.replace(/\$ [\d.]+/g, '$ ···') })),
    usuarios: usuarios.map((u) => u.usuario),
    backup: backup ?? null,
  })
}
