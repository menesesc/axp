import { NextResponse } from 'next/server'
import { requireSeccion } from '@/lib/auth'
import { SECCION } from '@/lib/permisos'
import { fiestaDe, reservasDe } from '@/lib/anio-nuevo/db'
import { planoDe } from '@/lib/anio-nuevo/plano'

export const dynamic = 'force-dynamic'

/**
 * Todo lo de la cena en un solo pedido: la planilla y el plano se miran
 * juntos y son unas cien reservas, no hace falta paginar.
 */
export async function GET() {
  const { clienteId, verImportes, error } = await requireSeccion(SECCION.ANIO_NUEVO_RESERVAS)
  if (error) return error
  const fiesta = await fiestaDe(clienteId!)
  if (!fiesta) return NextResponse.json({ error: 'No hay ninguna cena cargada' }, { status: 404 })
  const [reservas, plano] = await Promise.all([reservasDe(fiesta.id, verImportes), planoDe(fiesta.id)])
  return NextResponse.json({ fiesta, reservas, ...plano, verImportes })
}
