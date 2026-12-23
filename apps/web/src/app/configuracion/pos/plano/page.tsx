'use client'

import { DisenadorPlano } from '@/components/pos/disenador-plano'
import { SECCION } from '@/lib/permisos'

export default function PlanoPage() {
  return (
    <DisenadorPlano
      api="/api/pos/salon"
      seccion={SECCION.POS}
      clave="pos-salon"
      conSucursales
      volver={{ href: '/configuracion/pos', texto: 'Punto de venta' }}
      titulo="Plano del salón"
      descripcion="Cómo está puesto el salón de verdad: mesas, barra, baños, entrada."
    />
  )
}
