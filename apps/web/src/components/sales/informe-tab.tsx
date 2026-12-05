'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { format } from 'date-fns'
import { FileDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import { useUser } from '@/hooks/use-user'
import { InformeVentasHoja, type InformeVentasRespuesta } from './informe-ventas-hoja'

/** Sin fecha, el servidor arma el informe al último cierre con ventas. */
export function useInformeVentas(fecha: string | null) {
  return useQuery({
    queryKey: ['sales-informe', fecha],
    queryFn: async () => {
      const res = await fetch(`/api/sales/informe${fecha ? `?fecha=${fecha}` : ''}`)
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error || 'No se pudo armar el informe')
      return body as InformeVentasRespuesta
    },
    staleTime: 60_000,
  })
}

const aDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number]
  return new Date(y, m - 1, d)
}

/**
 * Pestaña "Informe": una sola fecha y el resumen de ventas a ese día. El PDF
 * sale de la página de impresión (A4), que abre el diálogo del navegador:
 * "Guardar como PDF".
 */
export function InformeTab() {
  const { clienteNombre } = useUser()
  const [elegida, setElegida] = useState<string | null>(null)
  const { data, isLoading, error } = useInformeVentas(elegida)
  const fecha = elegida ?? data?.fecha ?? null

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-slate-600">Informe al</span>
        <DatePicker
          className="w-44"
          date={fecha ? aDate(fecha) : undefined}
          placeholder="Último cierre"
          onDateChange={(d) => d && setElegida(format(d, 'yyyy-MM-dd'))}
        />
        <Button
          variant="outline"
          className="ml-auto"
          disabled={!data || !fecha}
          onClick={() => window.open(`/ventas/informe/imprimir?fecha=${fecha}`, '_blank')}
        >
          <FileDown className="h-4 w-4" />
          Exportar PDF
        </Button>
      </div>

      <div className="ax-card p-6">
        {isLoading ? (
          <p className="py-10 text-center text-sm text-slate-400">Armando el informe…</p>
        ) : error ? (
          <p className="py-10 text-center text-sm text-rose-600">{(error as Error).message}</p>
        ) : data ? (
          <InformeVentasHoja data={data} empresa={clienteNombre} />
        ) : null}
      </div>
    </div>
  )
}
