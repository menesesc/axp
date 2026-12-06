'use client'

import { Suspense, useEffect, useRef } from 'react'
import { useSearchParams } from 'next/navigation'
import { Printer } from 'lucide-react'
import { useUser } from '@/hooks/use-user'
import { InformeVentasHoja } from '@/components/sales/informe-ventas-hoja'
import { useInformeVentas } from '@/components/sales/informe-tab'

/**
 * Informe de ventas en hoja A4, sin la barra lateral. Abre solo el diálogo de
 * impresión, que es también el camino a PDF ("Guardar como PDF").
 */
export default function InformeVentasImprimirPage() {
  return (
    <Suspense fallback={null}>
      <Hoja />
    </Suspense>
  )
}

function Hoja() {
  const sp = useSearchParams()
  const pedida = sp.get('fecha')
  const fecha = pedida && /^\d{4}-\d{2}-\d{2}$/.test(pedida) ? pedida : null
  const { clienteNombre } = useUser()
  const { data, error } = useInformeVentas(fecha, sp.get('inflacion') ?? '')
  // ?auto=0 muestra la hoja sin abrir el diálogo (para revisarla en pantalla).
  const auto = sp.get('auto') !== '0'
  const impreso = useRef(false)

  useEffect(() => {
    if (!data || !auto || impreso.current) return
    impreso.current = true
    const t = setTimeout(() => window.print(), 500)
    return () => clearTimeout(t)
  }, [data, auto])

  if (error) return <div className="p-10 text-sm text-rose-600">{(error as Error).message}</div>
  if (!data) return <div className="p-10 text-sm text-slate-400">Armando el informe…</div>

  return (
    <div className="mx-auto max-w-[800px] bg-white p-8 print:max-w-none print:p-0">
      <style>{`
        @page { size: A4 portrait; margin: 12mm; }
        @media print {
          /* Todo el informe está en rem: bajar la base achica letra y
             espacios parejo para que entre en una sola hoja A4. */
          html { font-size: 13px !important; }
          html, body { background: #fff !important; }
          .no-print { display: none !important; }
          .informe-ventas .bloque, .informe-ventas tr { break-inside: avoid; }
          .informe-ventas .tabla td { padding-top: 7px; padding-bottom: 7px; }
          * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>
      <button
        onClick={() => window.print()}
        className="no-print mb-6 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold hover:bg-slate-50"
      >
        <Printer className="h-4 w-4" />
        Imprimir / Guardar PDF
      </button>
      <InformeVentasHoja data={data} empresa={clienteNombre} />
    </div>
  )
}
