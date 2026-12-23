import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { reservasDe } from '@/lib/anio-nuevo/db'
import { planoDe } from '@/lib/anio-nuevo/plano'
import type { DatosAnioNuevo, Fiesta } from '@/lib/anio-nuevo/comun'

export const dynamic = 'force-dynamic'

/**
 * El salón y las reservas para quien tiene el link. Es la única ruta que
 * acepta ese token y sólo lee. El token viaja en un encabezado para que no
 * quede en los registros del servidor.
 *
 * No manda teléfonos ni mails de los clientes ni quién cargó cada cosa: para
 * ubicar gente en la puerta no hacen falta, y un link se reenvía fácil.
 */
export async function GET(request: NextRequest) {
  const token = request.headers.get('x-acceso') ?? ''
  const [fiesta] = /^[\w-]{32}$/.test(token)
    ? await prisma.$queryRaw<Fiesta[]>`
        SELECT f.id, f.nombre, to_char(f.fecha, 'YYYY-MM-DD') AS fecha,
               f."precioAdulto"::float8 AS "precioAdulto", f."precioMenor"::float8 AS "precioMenor"
          FROM fiesta_accesos a JOIN fiestas f ON f.id = a."fiestaId"
         WHERE a.token = ${token} AND a."anuladoAt" IS NULL AND a."venceAt" > now()
      `
    : []
  if (!fiesta) return NextResponse.json({ error: 'Este link venció o fue anulado.' }, { status: 410 })
  const [reservas, plano] = await Promise.all([reservasDe(fiesta.id, true), planoDe(fiesta.id)])
  const datos: DatosAnioNuevo = {
    fiesta,
    ...plano,
    verImportes: true,
    reservas: reservas
      .filter((r) => !r.cancelada)
      .map((r) => ({ ...r, contacto: null, creadaPor: null, modificadaPor: null, pagos: r.pagos.map((p) => ({ ...p, nota: null, cargadoPor: null, constancia: false })) })),
  }
  return NextResponse.json(datos, { headers: { 'Cache-Control': 'no-store' } })
}
