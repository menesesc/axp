import { NextResponse } from 'next/server'
import { requireSeccion } from '@/lib/auth'
import { SECCION } from '@/lib/permisos'
import { nombreDe } from '@/lib/eventos/db'
import { fiestaDe } from '@/lib/anio-nuevo/db'
import { datosCompletos, enviarBackup } from '@/lib/anio-nuevo/backup'
import { generarPdf } from '@/lib/anio-nuevo/pdf'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** La copia en PDF, para bajarla en el momento. Lleva importes. */
export async function GET() {
  const { clienteId, verImportes, error } = await requireSeccion(SECCION.ANIO_NUEVO_RESERVAS)
  if (error) return error
  if (!verImportes) return NextResponse.json({ error: 'La copia tiene importes y tu usuario no los ve' }, { status: 403 })
  const fiesta = await fiestaDe(clienteId!)
  if (!fiesta) return NextResponse.json({ error: 'No hay ninguna cena cargada' }, { status: 404 })
  const pdf = await generarPdf(await datosCompletos(fiesta))
  return new NextResponse(new Uint8Array(pdf), {
    headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="reservas-anio-nuevo.pdf"', 'Cache-Control': 'no-store' },
  })
}

/** Manda el backup ahora, siempre a la casilla del administrador. */
export async function POST() {
  const { clienteId, user, error } = await requireSeccion(SECCION.ANIO_NUEVO_RESERVAS, 'edit')
  if (error) return error
  const fiesta = await fiestaDe(clienteId!)
  if (!fiesta) return NextResponse.json({ error: 'No hay ninguna cena cargada' }, { status: 404 })
  const r = await enviarBackup(fiesta, nombreDe(user))
  if (r.estado === 'ERROR') return NextResponse.json({ error: `No se pudo mandar el mail: ${r.error}` }, { status: 502 })
  if (r.estado === 'NADA') return NextResponse.json({ error: 'Ya se está mandando uno. Probá en un minuto.' }, { status: 409 })
  return NextResponse.json({ ok: true, destinatario: r.destinatario })
}
