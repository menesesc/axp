import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireSeccion } from '@/lib/auth'
import { SECCION } from '@/lib/permisos'
import { esUuid } from '@/lib/eventos/db'
import { registrar } from '@/lib/anio-nuevo/actividad'
import { nombreCompleto } from '@/lib/anio-nuevo/comun'
import { MAX_CONSTANCIA, TIPO_CONSTANCIA, extensionDe } from '@/lib/anio-nuevo/constancia'
import { textoPago } from '@/lib/anio-nuevo/db'
import { uploadToR2 } from '@/lib/r2/client'

export const dynamic = 'force-dynamic'

const BUCKET = process.env.R2_BUCKET_NAME || ''

/**
 * Adjunta la constancia a un pago ya registrado. Va aparte del pago a
 * propósito: si falla la subida, la plata queda anotada igual. Cambiarla no
 * borra el archivo anterior, y en el registro queda cuál era.
 */
export async function POST(request: NextRequest) {
  const { clienteId, user, error } = await requireSeccion(SECCION.ANIO_NUEVO_COBROS, 'edit')
  if (error) return error
  if (!BUCKET) return NextResponse.json({ error: 'El almacenamiento de archivos no está configurado' }, { status: 503 })

  const form = await request.formData().catch(() => null)
  const pago = form?.get('pago')
  const archivo = form?.get('archivo')
  if (!esUuid(pago) || !(archivo instanceof File)) return NextResponse.json({ error: 'Falta el archivo' }, { status: 400 })
  if (archivo.size > MAX_CONSTANCIA) return NextResponse.json({ error: 'El archivo supera los 8 MB' }, { status: 400 })
  const buf = Buffer.from(await archivo.arrayBuffer())
  const ext = extensionDe(buf)
  if (!ext) return NextResponse.json({ error: 'Tiene que ser un PDF o una imagen (JPG, PNG o WEBP)' }, { status: 400 })

  const [p] = await prisma.$queryRaw<
    Array<{ r2Prefix: string; fiestaId: string; reservaId: string; apellido: string; nombre: string | null; fecha: string; importe: number; forma: string; turno: string }>
  >`
    SELECT c."r2Prefix", r."fiestaId", r.id AS "reservaId", r.apellido, r.nombre,
           to_char(p.fecha, 'YYYY-MM-DD') AS fecha, p.importe::float8 AS importe, p.forma, p.turno
      FROM fiesta_pagos p JOIN fiesta_reservas r ON r.id = p."reservaId" JOIN clientes c ON c.id = r."clienteId"
     WHERE p.id = ${pago}::uuid AND r."clienteId" = ${clienteId}::uuid AND p."anuladoAt" IS NULL
  `
  if (!p) return NextResponse.json({ error: 'No existe ese pago, o está anulado' }, { status: 404 })

  const key = `${p.r2Prefix}/anio-nuevo/constancias/${pago}-${Date.now()}.${ext}`
  try {
    await uploadToR2(BUCKET, key, buf, undefined, TIPO_CONSTANCIA[ext])
  } catch (e) {
    console.error('[anio-nuevo/constancia]', e)
    return NextResponse.json({ error: 'No se pudo subir la constancia. Probá de nuevo.' }, { status: 502 })
  }

  await prisma.$transaction(async (tx) => {
    const [antes] = await tx.$queryRaw<Array<{ key: string | null }>>`SELECT "constanciaKey" AS key FROM fiesta_pagos WHERE id = ${pago}::uuid FOR UPDATE`
    await tx.$executeRaw`UPDATE fiesta_pagos SET "constanciaKey" = ${key} WHERE id = ${pago}::uuid`
    await registrar(tx, {
      fiestaId: p.fiestaId, reservaId: p.reservaId, user, accion: 'PAGO',
      detalle: `${antes?.key ? 'Cambió' : 'Adjuntó'} la constancia de un pago de ${nombreCompleto(p)}: ${textoPago(p)}`,
      antes: { constancia: antes?.key ?? null }, despues: { constancia: key },
    })
  })
  return NextResponse.json({ ok: true })
}
