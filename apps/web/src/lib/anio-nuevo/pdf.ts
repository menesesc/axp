import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib'
import { sillas } from '@/lib/pos/sillas'
import {
  COLOR_PAGO, COLOR_SILLA, compararMesa, fechaDM, nombreCompleto, ocupar, pintarMesas, platosCorto, porSalon, resumir, textoForma, textoTurno,
  type DatosAnioNuevo, type ReservaFiesta,
} from './comun'

/**
 * La planilla y los planos en A4 apaisado, armados en el servidor: es lo que
 * va en el mail de backup y sirve para trabajar sin sistema.
 */

const A4 = [841.89, 595.28] as const
const M = 22

const hex = (h: string) => {
  const n = parseInt(h.slice(1), 16)
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}
const NEGRO = hex('#0f172a')
const GRIS = hex('#64748b')
const LINEA = hex('#cbd5e1')

/** Las letras estándar del PDF no tienen emojis ni símbolos: se sacan. */
const limpio = (s: string) =>
  s.normalize('NFC').replace(/[‘’ʼ]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...').replace(/\t/g, ' ').replace(/[^\n\x20-\x7E\xA0-\xFF]/g, '')
const pesos = (n: number) => `$ ${Math.round(n).toLocaleString('es-AR')}`

function renglones(texto: string, font: PDFFont, size: number, ancho: number) {
  const out: string[] = []
  for (const parrafo of limpio(texto).split('\n')) {
    let actual = ''
    for (let palabra of parrafo.split(' ')) {
      if (font.widthOfTextAtSize(actual ? `${actual} ${palabra}` : palabra, size) <= ancho) {
        actual = actual ? `${actual} ${palabra}` : palabra
        continue
      }
      if (actual) out.push(actual)
      // Un mail largo no tiene dónde cortarse: se parte por letras.
      while (font.widthOfTextAtSize(palabra, size) > ancho && palabra.length > 1) {
        let n = palabra.length - 1
        while (n > 1 && font.widthOfTextAtSize(palabra.slice(0, n), size) > ancho) n--
        out.push(palabra.slice(0, n))
        palabra = palabra.slice(n)
      }
      actual = palabra
    }
    out.push(actual)
  }
  while (out.length > 1 && !out.at(-1)) out.pop()
  return out
}

export async function generarPdf(d: DatosAnioNuevo): Promise<Uint8Array> {
  const pdf = await PDFDocument.create()
  const normal = await pdf.embedFont(StandardFonts.Helvetica)
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold)
  const ahora = new Date().toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
  pdf.setTitle(limpio(`${d.fiesta.nombre} - reservas`))

  const hoja = (titulo: string) => {
    const p = pdf.addPage([A4[0], A4[1]])
    p.drawText(limpio(`${d.fiesta.nombre} - ${titulo}`), { x: M, y: A4[1] - M - 10, size: 13, font: negrita, color: NEGRO })
    const s = `${d.fiesta.fecha.split('-').reverse().join('/')} - copia del ${limpio(ahora)}`
    p.drawText(s, { x: A4[0] - M - normal.widthOfTextAtSize(s, 8), y: A4[1] - M - 9, size: 8, font: normal, color: GRIS })
    return p
  }

  // --- Planilla ---------------------------------------------------------------
  const COLS: Array<{ t: string; w: number; der?: boolean; v: (r: ReservaFiesta) => string; negrita?: boolean }> = [
    { t: 'Mesa', w: 50, negrita: true, v: (r) => `${r.mesas.map((m) => m.nombre).join(' + ')}${r.eligioMesa ? ' *' : ''}` },
    { t: 'Apellido y nombre', w: 122, negrita: true, v: (r) => nombreCompleto(r) + (r.observaciones ? `\n${r.observaciones}` : '') },
    { t: 'Ad.', w: 24, der: true, v: (r) => String(r.adultos) },
    { t: 'Men.', w: 26, der: true, v: (r) => String(r.menores || '') },
    { t: 'Beb.', w: 26, der: true, v: (r) => String(r.bebes || '') },
    { t: 'Plato', w: 82, v: platosCorto },
    { t: 'Restricciones', w: 100, v: (r) => r.restricciones ?? '' },
    { t: 'Contacto', w: 116, v: (r) => r.contacto ?? '' },
    { t: 'Reservó', w: 38, v: (r) => fechaDM(r.fechaReserva) },
    { t: 'Pagos', w: 102, v: (r) => r.pagos.map((p) => `${fechaDM(p.fecha)} ${pesos(p.importe ?? 0)}\n${textoForma(p.forma)}, ${textoTurno(p.turno).toLowerCase()}`).join('\n') },
    { t: 'Total', w: 55, der: true, v: (r) => pesos(r.total ?? 0) },
    { t: 'Adeudado', w: 56, der: true, negrita: true, v: (r) => (r.estadoPago === 'PAGADA' ? 'Pagada' : pesos(r.saldo ?? 0)) },
  ]
  const S = 7.5
  const ALTO = 9.2
  let p: PDFPage
  let y = 0
  const fila = (celdas: string[], opciones: { fondo?: string; negrita?: boolean } = {}) => {
    const textos = celdas.map((c, i) => renglones(c, opciones.negrita || COLS[i]!.negrita ? negrita : normal, S, COLS[i]!.w - 6))
    const alto = Math.max(...textos.map((t) => t.length)) * ALTO + 5
    return {
      alto,
      dibujar() {
        let x = M
        COLS.forEach((c, i) => {
          p.drawRectangle({ x, y: y - alto, width: c.w, height: alto, borderColor: LINEA, borderWidth: 0.5, ...(opciones.fondo ? { color: hex(opciones.fondo) } : {}) })
          const f = opciones.negrita || c.negrita ? negrita : normal
          textos[i]!.forEach((t, j) => {
            const tx = c.der ? x + c.w - 3 - f.widthOfTextAtSize(t, S) : x + 3
            p.drawText(t, { x: tx, y: y - 9 - j * ALTO, size: S, font: f, color: NEGRO })
          })
          x += c.w
        })
        y -= alto
      },
    }
  }
  const nueva = () => {
    p = hoja('Planilla de reservas')
    y = A4[1] - M - 20
    fila(COLS.map((c) => c.t), { fondo: '#f1f5f9', negrita: true }).dibujar()
  }
  nueva()
  const vivas = d.reservas
    .filter((r) => !r.cancelada)
    .sort((a, b) => {
      const [m, n] = [a.mesas[0]?.nombre, b.mesas[0]?.nombre]
      if (m !== n) return !m ? 1 : !n ? -1 : compararMesa(m, n)
      return nombreCompleto(a).localeCompare(nombreCompleto(b), 'es')
    })
  const t = resumir(d.reservas)
  const poner = (f: ReturnType<typeof fila>) => {
    if (y - f.alto < M + 12) nueva()
    f.dibujar()
  }
  for (const r of vivas) poner(fila(COLS.map((c) => c.v(r))))
  poner(
    fila(
      ['', `${t.reservas} reservas`, String(t.adultos), String(t.menores), String(t.bebes), `${t.salmon} SAL - ${t.cordero} CORD - ${t.aDefinir} a definir`,
        t.restricciones.filter((x) => x.cantidad).map((x) => `${x.cantidad} ${x.texto}`).join(', '), '', '', '', '', pesos(t.saldo)],
      { fondo: '#f1f5f9', negrita: true }
    )
  )
  p!.drawText('* Eligió la mesa: no mover sin consultarle.', { x: M, y: M, size: 7.5, font: normal, color: GRIS })

  // --- Un plano por hoja ------------------------------------------------------
  const ocupadas = ocupar(d)
  const pintar = pintarMesas(ocupadas, null)
  for (const s of porSalon(d)) {
    const mesas = d.mesas.filter((m) => m.sectorId === s.id && m.x != null)
    const elementos = d.elementos.filter((e) => e.sectorId === s.id)
    const pag = hoja(s.nombre)
    let lx = M
    const pie = A4[1] - M - 24
    for (const k of ['LIBRE', 'SIN_PAGO', 'PARCIAL', 'PAGADA'] as const) {
      pag.drawRectangle({ x: lx, y: pie, width: 8, height: 8, color: hex(COLOR_PAGO[k].relleno), borderColor: hex(COLOR_PAGO[k].borde), borderWidth: 0.8 })
      pag.drawText(COLOR_PAGO[k].nombre, { x: lx + 12, y: pie + 1, size: 8, font: normal, color: NEGRO })
      lx += 24 + normal.widthOfTextAtSize(COLOR_PAGO[k].nombre, 8)
    }
    pag.drawText(`${s.personas} personas - ${s.mesasLibres} mesas libres, ${s.lugaresLibres} lugares`, { x: lx + 10, y: pie + 1, size: 8, font: negrita, color: NEGRO })
    if (!mesas.length) continue

    // Encuadre: lo que ocupa el salón, lo más grande que entre.
    const cajas = [...mesas, ...elementos].map((q) => {
      const a = (q.rotacion * Math.PI) / 180
      const [c, n] = [Math.abs(Math.cos(a)), Math.abs(Math.sin(a))]
      return { x: q.x!, y: q.y!, w: (q.ancho * c + q.alto * n) / 2 + 18, h: (q.ancho * n + q.alto * c) / 2 + 18 }
    })
    const x0 = Math.min(...cajas.map((c) => c.x - c.w))
    const x1 = Math.max(...cajas.map((c) => c.x + c.w))
    const y0 = Math.min(...cajas.map((c) => c.y - c.h))
    const y1 = Math.max(...cajas.map((c) => c.y + c.h))
    const arriba = pie - 8
    const e = Math.min((A4[0] - 2 * M) / (x1 - x0), (arriba - M) / (y1 - y0))
    const ox = M + (A4[0] - 2 * M - (x1 - x0) * e) / 2 - x0 * e
    const oy = arriba + y0 * e

    /** Polígono en coordenadas del plano, girado alrededor de su centro. */
    const forma = (cx: number, cy: number, giro: number, puntos: Array<[number, number]>, relleno: string | null, borde: string | null, grosor = 1.6) => {
      const a = (giro * Math.PI) / 180
      const ruta = puntos.map(([px, py], i) => `${i ? 'L' : 'M'}${(cx + px * Math.cos(a) - py * Math.sin(a)).toFixed(2)} ${(cy + px * Math.sin(a) + py * Math.cos(a)).toFixed(2)}`).join(' ')
      pag.drawSvgPath(`${ruta} Z`, { x: ox, y: oy, scale: e, ...(relleno ? { color: hex(relleno) } : {}), ...(borde ? { borderColor: hex(borde), borderWidth: grosor } : {}) })
    }
    const rect = (w: number, h: number, x = -w / 2, z = -h / 2): Array<[number, number]> => [[x, z], [x + w, z], [x + w, z + h], [x, z + h]]
    const elipse = (w: number, h: number): Array<[number, number]> =>
      Array.from({ length: 40 }, (_, i) => [(Math.cos((i / 40) * 2 * Math.PI) * w) / 2, (Math.sin((i / 40) * 2 * Math.PI) * h) / 2])
    const texto = (s2: string, cx: number, cy: number, size: number, color: string, f = negrita, vertical = false) => {
      const v = limpio(s2)
      const w = f.widthOfTextAtSize(v, size * e)
      if (vertical) pag.drawText(v, { x: ox + cx * e, y: oy - cy * e + w / 2, size: size * e, font: f, color: hex(color), rotate: { type: 'degrees', angle: -90 } as never })
      else pag.drawText(v, { x: ox + cx * e - w / 2, y: oy - cy * e, size: size * e, font: f, color: hex(color) })
    }

    for (const q of elementos) {
      if (q.tipo === 'columna') forma(q.x, q.y, 0, elipse(q.ancho, q.alto), '#cbd5e1', '#94a3b8')
      else if (q.tipo !== 'texto') forma(q.x, q.y, q.rotacion, rect(q.ancho, q.alto), q.color?.startsWith('#') && q.color.length === 7 ? q.color : q.tipo === 'pared' ? '#94a3b8' : '#e2e8f0', '#94a3b8', 1)
      const nombre = q.etiqueta || (q.tipo === 'pared' || q.tipo === 'columna' ? '' : q.tipo.toUpperCase())
      if (nombre) texto(nombre, q.x, q.y + 5, 13, '#475569', negrita, q.rotacion % 180 === 90)
    }
    for (const m of mesas) {
      const c = pintar(m)
      sillas(m).forEach((z, i) => forma(m.x!, m.y!, m.rotacion, rect(z.w, z.h, z.x, z.y), i < c.sillasOcupadas ? COLOR_SILLA : '#e2e8f0', '#94a3b8', 0.4))
      forma(m.x!, m.y!, m.rotacion, m.forma === 'redonda' ? elipse(m.ancho, m.alto) : rect(m.ancho, m.alto), c.relleno, c.borde)
      texto(`${m.nombre}${c.marca ? '*' : ''}`, m.x!, m.y! - 6, 22, c.texto)
      c.lineas.forEach((l, i) => texto(l, m.x!, m.y! + 10 + i * 14, 12, c.texto))
    }
  }
  return pdf.save()
}
