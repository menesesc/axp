/**
 * Dónde se sientan.
 *
 * Las sillas no son decoración: una mesa de seis con dos cabeceras no se
 * ocupa igual que una de seis a lo largo, y el mozo lo mira para saber si la
 * mesa que tiene libre le sirve al grupo que está en la puerta.
 */
export function sillas(m: { capacidad: number; forma: string; ancho: number; alto: number; cabeceras: number }) {
  const out: Array<{ x: number; y: number; w: number; h: number }> = []
  const s = 12
  const sep = 4

  if (m.forma === 'redonda') {
    const n = Math.max(1, m.capacidad)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 - Math.PI / 2
      const rx = m.ancho / 2 + sep + s / 2
      const ry = m.alto / 2 + sep + s / 2
      out.push({ x: Math.cos(a) * rx - s / 2, y: Math.sin(a) * ry - s / 2, w: s, h: s })
    }
    return out
  }

  const cab = Math.min(m.cabeceras, m.capacidad)
  const lados = Math.max(0, m.capacidad - cab)
  const arriba = Math.ceil(lados / 2)
  const abajo = lados - arriba

  const fila = (cuantas: number, y: number) => {
    for (let i = 0; i < cuantas; i++) {
      const paso = m.ancho / (cuantas + 1)
      out.push({ x: -m.ancho / 2 + paso * (i + 1) - s / 2, y, w: s, h: s })
    }
  }
  fila(arriba, -m.alto / 2 - sep - s)
  fila(abajo, m.alto / 2 + sep)

  for (let i = 0; i < cab; i++) {
    const x = i === 0 ? -m.ancho / 2 - sep - s : m.ancho / 2 + sep
    out.push({ x, y: -s / 2, w: s, h: s })
  }
  return out
}
