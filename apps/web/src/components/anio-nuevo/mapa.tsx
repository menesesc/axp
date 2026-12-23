'use client'

import { useCallback, useEffect, useMemo, useRef } from 'react'
import { Maximize2, Minus, Plus } from 'lucide-react'
import { PlanoSalon, type ElementoPlano, type Marco } from '@/components/pos/plano-salon'
import type { MesaEstado } from '@/components/pos/mapa-mesas'
import { cn } from '@/lib/utils'

/** El rectángulo que ocupan de verdad las mesas y los objetos. */
function limites(mesas: MesaEstado[], elementos: ElementoPlano[]): Marco {
  const piezas = [
    ...mesas.map((m) => ({ x: m.x ?? 0, y: m.y ?? 0, ancho: m.ancho, alto: m.alto, rotacion: m.rotacion, aire: 18 })),
    ...elementos.map((e) => ({ ...e, aire: 4 })),
  ]
  if (!piezas.length) return { x: 0, y: 0, ancho: 1000, alto: 700 }
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const p of piezas) {
    const a = (p.rotacion * Math.PI) / 180
    const w = (Math.abs(Math.cos(a)) * p.ancho + Math.abs(Math.sin(a)) * p.alto) / 2 + p.aire
    const h = (Math.abs(Math.sin(a)) * p.ancho + Math.abs(Math.cos(a)) * p.alto) / 2 + p.aire
    x0 = Math.min(x0, p.x - w)
    y0 = Math.min(y0, p.y - h)
    x1 = Math.max(x1, p.x + w)
    y1 = Math.max(y1, p.y + h)
  }
  return { x: x0, y: y0, ancho: x1 - x0, alto: y1 - y0 }
}

/**
 * El plano que se mueve con el dedo o el mouse y se acerca con dos dedos, la
 * rueda o los botones. Mientras se mueve no vuelve a dibujar nada: sólo cambia
 * la transformación, así va fluido en cualquier teléfono.
 */
export function MapaSalon({
  mesas,
  elementos,
  foco,
  tapado = false,
  children,
  ...plano
}: {
  mesas: MesaEstado[]
  elementos: ElementoPlano[]
  /** Mesa a la que se lleva el plano. */
  foco?: MesaEstado | undefined
  /** Hay una ficha abierta sobre la parte de abajo: la mesa se centra más arriba. */
  tapado?: boolean
  pintar: React.ComponentProps<typeof PlanoSalon>['pintar']
  seleccion?: string[] | null
  onTocarMesa: (m: MesaEstado) => void
  children?: React.ReactNode
}) {
  const caja = useRef<HTMLDivElement>(null)
  const hoja = useRef<HTMLDivElement>(null)
  const v = useRef({ s: 1, x: 0, y: 0 })
  const tocado = useRef(false)
  const dedos = useRef(new Map<number, { x: number; y: number }>())
  const gesto = useRef({ x: 0, y: 0, movio: false })

  const m = limites(mesas, elementos)
  const clave = [m.x, m.y, m.ancho, m.alto].map(Math.round).join()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const marco = useMemo(() => m, [clave])
  const tapa = useRef(tapado)
  tapa.current = tapado

  const medidas = useCallback(() => {
    const W = caja.current?.clientWidth || 1
    const H = caja.current?.clientHeight || 1
    const k = Math.min(W / marco.ancho, H / marco.alto)
    return { W, H, k, w: marco.ancho * k, h: marco.alto * k }
  }, [marco])

  /** Aplica la vista sin dejar que el salón se vaya de la pantalla. */
  const poner = useCallback(
    (s: number, x: number, y: number, suave = false) => {
      const { W, H, k, w, h } = medidas()
      s = Math.max(1, Math.min(s, Math.max(3 / k, 1)))
      const eje = (t: number, total: number, util: number, fin: number) => {
        const borde = (total - util) / 2
        if (util * s <= total && !fin) return ((1 - s) * total) / 2
        const a = 10 - s * borde
        const b = total - 10 - fin - s * (borde + util)
        return Math.min(Math.max(a, b), Math.max(Math.min(a, b), t))
      }
      v.current = { s, x: eje(x, W, w, 0), y: eje(y, H, h, tapa.current ? H * 0.6 : 0) }
      const el = hoja.current
      if (!el) return
      el.style.transition = suave ? 'transform 260ms cubic-bezier(.2,.8,.2,1)' : 'none'
      el.style.transform = `translate(${v.current.x}px, ${v.current.y}px) scale(${v.current.s})`
    },
    [medidas]
  )

  /** En un teléfono parado el salón entero queda ilegible: arranca llenando el alto. */
  const inicial = useCallback(
    (suave = false) => {
      const { W, H, k, w, h } = medidas()
      const s = W < 768 ? Math.min(Math.max(W / w, H / h), Math.max(1, 1.5 / k)) : 1
      poner(s, ((1 - s) * W) / 2, ((1 - s) * H) / 2, suave)
    },
    [medidas, poner]
  )

  const acercar = useCallback(
    (factor: number, px?: number, py?: number, suave = false) => {
      const { W, H } = medidas()
      const { s, x, y } = v.current
      const n = Math.max(1, s * factor)
      const cx = px ?? W / 2
      const cy = py ?? H / 2
      tocado.current = true
      poner(n, cx - ((cx - x) * n) / s, cy - ((cy - y) * n) / s, suave)
    },
    [medidas, poner]
  )

  const verTodo = () => {
    tocado.current = true
    // Si ya se ve entero, vuelve a la vista cómoda.
    if (v.current.s <= 1.01) inicial(true)
    else poner(1, 0, 0, true)
  }

  // Al cambiar de salón o de tamaño de pantalla.
  useEffect(() => {
    tocado.current = false
    inicial()
    const el = caja.current
    if (!el) return
    const obs = new ResizeObserver(() => (tocado.current ? poner(v.current.s, v.current.x, v.current.y) : inicial()))
    obs.observe(el)
    return () => obs.disconnect()
  }, [inicial, poner])

  const focoId = foco?.id
  useEffect(() => {
    if (!foco) return
    const { W, H, k, w, h } = medidas()
    const s = Math.max(v.current.s, W < 768 ? 1.3 / k : 1)
    const px = (W - w) / 2 + ((foco.x ?? 0) - marco.x) * k
    const py = (H - h) / 2 + ((foco.y ?? 0) - marco.y) * k
    tocado.current = true
    poner(s, W / 2 - px * s, H * (tapado ? 0.22 : 0.5) - py * s, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focoId, tapado, marco])

  // React registra la rueda como pasiva y no deja frenar el desplazamiento.
  useEffect(() => {
    const el = caja.current
    if (!el) return
    const rueda = (e: WheelEvent) => {
      // Ya se ve entero y sigue alejando: que se desplace la página.
      if (e.deltaY > 0 && v.current.s <= 1.001) return
      e.preventDefault()
      const r = el.getBoundingClientRect()
      acercar(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), e.clientX - r.x, e.clientY - r.y)
    }
    el.addEventListener('wheel', rueda, { passive: false })
    return () => el.removeEventListener('wheel', rueda)
  }, [acercar])

  const soltar = (e: React.PointerEvent) => {
    dedos.current.delete(e.pointerId)
  }
  const boton = 'grid h-10 w-10 place-items-center text-slate-600 hover:bg-slate-50 active:bg-slate-100'

  return (
    <div className="relative h-full w-full overflow-hidden bg-white">
      <div
        ref={caja}
        className="absolute inset-0 cursor-grab touch-none select-none active:cursor-grabbing"
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return
          if (dedos.current.size === 0) gesto.current = { x: e.clientX, y: e.clientY, movio: false }
          dedos.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
        }}
        onPointerMove={(e) => {
          const antes = dedos.current.get(e.pointerId)
          if (!antes) return
          const ahora = { x: e.clientX, y: e.clientY }
          const otro = [...dedos.current].find(([id]) => id !== e.pointerId)?.[1]
          if (!gesto.current.movio) {
            // Un toque con el dedo siempre tiembla un poco: no es un arrastre.
            if (!otro && Math.hypot(ahora.x - gesto.current.x, ahora.y - gesto.current.y) < 8) return
            gesto.current.movio = true
          }
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.setPointerCapture(e.pointerId)
          dedos.current.set(e.pointerId, ahora)
          tocado.current = true
          const r = e.currentTarget.getBoundingClientRect()
          const { s, x, y } = v.current
          if (otro) {
            const f = Math.hypot(ahora.x - otro.x, ahora.y - otro.y) / Math.max(1, Math.hypot(antes.x - otro.x, antes.y - otro.y))
            const n = Math.max(1, s * f)
            const cx0 = (antes.x + otro.x) / 2 - r.x
            const cy0 = (antes.y + otro.y) / 2 - r.y
            const cx = (ahora.x + otro.x) / 2 - r.x
            const cy = (ahora.y + otro.y) / 2 - r.y
            poner(n, cx - ((cx0 - x) * n) / s, cy - ((cy0 - y) * n) / s)
          } else poner(s, x + ahora.x - antes.x, y + ahora.y - antes.y)
        }}
        onPointerUp={soltar}
        onPointerCancel={soltar}
        onPointerLeave={(e) => !gesto.current.movio && soltar(e)}
        onClickCapture={(e) => {
          if (gesto.current.movio) e.stopPropagation()
        }}
      >
        <div ref={hoja} className="h-full w-full origin-top-left">
          <PlanoSalon mesas={mesas} elementos={elementos} marco={marco} {...plano} />
        </div>
      </div>
      <div className={cn('absolute bottom-3 right-3 flex flex-col divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm', tapado && 'max-lg:hidden')}>
        <button type="button" className={boton} onClick={() => acercar(1.5, undefined, undefined, true)} aria-label="Acercar">
          <Plus className="h-4 w-4" />
        </button>
        <button type="button" className={boton} onClick={() => acercar(1 / 1.5, undefined, undefined, true)} aria-label="Alejar">
          <Minus className="h-4 w-4" />
        </button>
        <button type="button" className={boton} onClick={verTodo} aria-label="Ver todo el salón" title="Ver todo el salón">
          <Maximize2 className="h-4 w-4" />
        </button>
      </div>
      {children}
    </div>
  )
}
