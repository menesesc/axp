'use client'

import { useRef } from 'react'
import { Paperclip } from 'lucide-react'
import { toast } from 'sonner'
import { MAX_CONSTANCIA } from '@/lib/anio-nuevo/constancia'
import { cn } from '@/lib/utils'

/** Las formas de pago que dejan un comprobante. */
export const llevaConstancia = (forma: string) => forma === 'TRANSFERENCIA' || forma === 'MERCADO_PAGO'

/** Una foto del celular pesa varios megas: se achica antes de subirla con datos móviles. */
async function achicar(f: File): Promise<Blob> {
  if (!f.type.startsWith('image/') || f.size < 1024 * 1024) return f
  try {
    const img = await createImageBitmap(f)
    const k = Math.min(1, 2200 / Math.max(img.width, img.height))
    const c = document.createElement('canvas')
    c.width = Math.round(img.width * k)
    c.height = Math.round(img.height * k)
    const x = c.getContext('2d')!
    x.fillStyle = '#fff'
    x.fillRect(0, 0, c.width, c.height)
    x.drawImage(img, 0, 0, c.width, c.height)
    const b = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.85))
    return b && b.size < f.size ? b : f
  } catch {
    return f
  }
}

export async function subirConstancia(pago: string, archivo: File) {
  const b = await achicar(archivo)
  if (b.size > MAX_CONSTANCIA) throw new Error('El archivo supera los 8 MB')
  const form = new FormData()
  form.set('pago', pago)
  form.set('archivo', b, 'constancia')
  const res = await fetch('/api/anio-nuevo/pagos/constancia', { method: 'POST', body: form })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.error || 'No se pudo subir la constancia')
}

/** Botón que elige un PDF, una foto o una captura. */
export function ElegirConstancia({ children, className, disabled, onElegir }: { children: React.ReactNode; className?: string; disabled?: boolean; onElegir: (f: File) => void }) {
  const campo = useRef<HTMLInputElement>(null)
  return (
    <>
      <button type="button" disabled={disabled} onClick={() => campo.current?.click()} className={cn('inline-flex items-center gap-1.5 disabled:opacity-40', className)}>
        <Paperclip className="h-4 w-4 shrink-0" /> {children}
      </button>
      {/* Con los tipos a la vista, el iPhone convierte solo sus fotos HEIC a JPG. */}
      <input
        ref={campo}
        type="file"
        hidden
        accept="image/jpeg,image/png,image/webp,application/pdf"
        aria-label="Constancia"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          if (f.type === 'application/pdf' && f.size > MAX_CONSTANCIA) return void toast.error('El PDF supera los 8 MB')
          onElegir(f)
        }}
      />
    </>
  )
}

export const verConstancia = (pago: string) => `/api/anio-nuevo/constancia?pago=${pago}`
