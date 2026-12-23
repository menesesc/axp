import { prisma } from '@/lib/prisma'
import type { MesaEstado } from '@/components/pos/mapa-mesas'
import type { ElementoPlano } from '@/components/pos/plano-salon'

export interface SalonFiesta {
  id: string
  nombre: string
  mesas: number
  planoZoom: number
}

/**
 * El plano de la fiesta con la misma forma que el del POS, para dibujarlo y
 * diseñarlo con los mismos componentes. Los campos de pedido van vacíos.
 */
export async function planoDe(fiestaId: string) {
  const [sectores, mesas, elementos] = await Promise.all([
    prisma.$queryRaw<SalonFiesta[]>`
      SELECT s.id, s.nombre, s."planoZoom"::float8 AS "planoZoom",
             (SELECT count(*)::int FROM fiesta_mesas m WHERE m."salonId" = s.id) AS mesas
        FROM fiesta_salones s WHERE s."fiestaId" = ${fiestaId}::uuid ORDER BY s.orden, s.nombre
    `,
    prisma.$queryRaw<MesaEstado[]>`
      SELECT id, "salonId" AS "sectorId", nombre, capacidad, x::float8 AS x, y::float8 AS y, forma,
             ancho::float8 AS ancho, alto::float8 AS alto, rotacion, cabeceras,
             'libre' AS estado, 0 AS "enCocina"
        FROM fiesta_mesas WHERE "fiestaId" = ${fiestaId}::uuid ORDER BY length(nombre), nombre
    `,
    prisma.$queryRaw<ElementoPlano[]>`
      SELECT e.id, e."salonId" AS "sectorId", e.tipo, e.etiqueta, e.x::float8 AS x, e.y::float8 AS y,
             e.ancho::float8 AS ancho, e.alto::float8 AS alto, e.rotacion, e.color
        FROM fiesta_elementos e JOIN fiesta_salones s ON s.id = e."salonId"
       WHERE s."fiestaId" = ${fiestaId}::uuid ORDER BY e."createdAt"
    `,
  ])
  return { sectores, mesas, elementos }
}
