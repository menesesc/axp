import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { requireSeccion } from '@/lib/auth'
import { SECCION } from '@/lib/permisos'
import { ayerAR } from '@/lib/fechas'
import { armarInformeVentas, rangoNecesario, type DiaVenta } from '@/lib/sales/informe-ventas'

export const dynamic = 'force-dynamic'

/**
 * Informe de ventas a una fecha (?fecha=YYYY-MM-DD, por defecto ayer): última
 * semana, último mes, últimos 3 meses y lo esperado para el mes en curso y el
 * próximo. ?inflacion=NN ajusta el año anterior por esa inflación anual (%).
 * El cálculo vive en lib/sales/informe-ventas.
 */
export async function GET(request: NextRequest) {
  const { clienteId, verImportes, error } = await requireSeccion(SECCION.VENTAS_INFORME)
  if (error) return error
  // El informe es todo plata: sin importes no queda nada que mostrar.
  if (!verImportes) {
    return NextResponse.json({ error: 'Este informe muestra importes y tu usuario no los ve.' }, { status: 403 })
  }

  // Primer y último cierre con ventas: sin fecha pedida, el informe va al
  // último cierre (no a ayer: si el de ayer todavía no llegó, los días vacíos
  // contarían como cero y hundirían los promedios).
  const [extremos] = await prisma.$queryRaw<Array<{ primero: Date | null; ultimo: Date | null }>>`
    SELECT MIN(fecha) AS primero, MAX(fecha) FILTER (WHERE "totalVentas" > 0) AS ultimo
    FROM sales_closures WHERE "clienteId" = ${clienteId}::uuid
  `
  const primerCierre = extremos?.primero?.toISOString().slice(0, 10) ?? null
  const ultimoCierre = extremos?.ultimo?.toISOString().slice(0, 10) ?? null

  const pedida = request.nextUrl.searchParams.get('fecha')
  const fecha = pedida && /^\d{4}-\d{2}-\d{2}$/.test(pedida) ? pedida : (ultimoCierre ?? ayerAR())
  const { desde, hasta } = rangoNecesario(fecha)

  const filas = await prisma.$queryRaw<
    Array<{ fecha: Date; total: Prisma.Decimal | null; cubiertos: Prisma.Decimal | null; tickets: bigint | null }>
  >`
    SELECT fecha,
           SUM("totalVentas")   AS total,
           SUM("cantCubiertos") AS cubiertos,
           SUM("cantTickets")   AS tickets
    FROM sales_closures
    WHERE "clienteId" = ${clienteId}::uuid
      AND fecha BETWEEN ${desde}::date AND ${hasta}::date
    GROUP BY fecha
  `

  const dias: DiaVenta[] = filas.map((f) => ({
    fecha: f.fecha.toISOString().slice(0, 10),
    total: Number(f.total ?? 0),
    cubiertos: Number(f.cubiertos ?? 0),
    tickets: Number(f.tickets ?? 0),
  }))

  // ?inflacion=30 → 30% anual de referencia para ajustar el año anterior.
  const infl = Number(request.nextUrl.searchParams.get('inflacion'))
  const inflacionAnual = Number.isFinite(infl) && infl > 0 && infl < 1000 ? infl / 100 : null

  const informe = armarInformeVentas(fecha, dias, { inflacionAnual })
  return NextResponse.json({
    ...informe,
    primerCierre,
    ultimoCierre,
  })
}
