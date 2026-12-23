'use client'

import { DisenadorPlano } from '@/components/pos/disenador-plano'
import { SECCION } from '@/lib/permisos'

export default function PlanoAnioNuevoPage() {
  return (
    <DisenadorPlano
      api="/api/anio-nuevo/salon"
      seccion={SECCION.ANIO_NUEVO_RESERVAS}
      clave="anio-nuevo-plano"
      volver={{ href: '/anio-nuevo', texto: 'Reservas de Año Nuevo' }}
      titulo="Plano de Año Nuevo"
      descripcion="Sólo para la cena del 31: lo que cambies acá no toca el salón del punto de venta."
    />
  )
}
