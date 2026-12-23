/**
 * Tipos y cuentas de las reservas de Año Nuevo que usan tanto las rutas como
 * las pantallas. Sin acceso a la base, para poder importarlo del navegador.
 */

export const FORMAS_PAGO = [
  { valor: 'EFECTIVO', texto: 'Efectivo' },
  { valor: 'TRANSFERENCIA', texto: 'Transferencia' },
  { valor: 'DEBITO', texto: 'Débito' },
  { valor: 'CREDITO', texto: 'Crédito' },
  { valor: 'MERCADO_PAGO', texto: 'Mercado Pago' },
  { valor: 'OTRO', texto: 'Otro' },
] as const
export const TURNOS = [
  { valor: 'MEDIODIA', texto: 'Mediodía' },
  { valor: 'NOCHE', texto: 'Noche' },
] as const

export const textoForma = (v: string) => FORMAS_PAGO.find((f) => f.valor === v)?.texto ?? v
export const textoTurno = (v: string) => TURNOS.find((t) => t.valor === v)?.texto ?? v

export interface PagoFiesta {
  id: string
  fecha: string
  /** null si el usuario no puede ver importes. */
  importe: number | null
  forma: string
  turno: string
  nota: string | null
  cargadoPor: string | null
}

export type EstadoPago = 'SIN_PAGO' | 'PARCIAL' | 'PAGADA'

export interface ReservaFiesta {
  id: string
  apellido: string
  nombre: string | null
  adultos: number
  menores: number
  bebes: number
  salmon: number
  cordero: number
  contacto: string | null
  restricciones: string | null
  observaciones: string | null
  fechaReserva: string
  precioAdulto: number | null
  precioMenor: number | null
  cancelada: boolean
  creadaPor: string | null
  modificadaPor: string | null
  mesas: Array<{ id: string; nombre: string; salonId: string }>
  pagos: PagoFiesta[]
  total: number | null
  pagado: number | null
  saldo: number | null
  estadoPago: EstadoPago
}

export interface Fiesta {
  id: string
  nombre: string
  fecha: string
  precioAdulto: number
  precioMenor: number
}

export const COLOR_PAGO: Record<EstadoPago | 'LIBRE', { relleno: string; borde: string; texto: string; nombre: string }> = {
  LIBRE: { relleno: '#ffffff', borde: '#cbd5e1', texto: '#64748b', nombre: 'Libre' },
  SIN_PAGO: { relleno: '#fecdd3', borde: '#e11d48', texto: '#881337', nombre: 'Reservada, sin pago' },
  PARCIAL: { relleno: '#fde68a', borde: '#d97706', texto: '#78350f', nombre: 'Reservada, debe saldo' },
  PAGADA: { relleno: '#a7f3d0', borde: '#059669', texto: '#064e3b', nombre: 'Pagada total' },
}

export function estadoPago(total: number, pagado: number): EstadoPago {
  if (pagado >= total - 0.01) return 'PAGADA'
  return pagado > 0 ? 'PARCIAL' : 'SIN_PAGO'
}

export const nombreCompleto = (r: { apellido: string; nombre: string | null }) => [r.apellido, r.nombre].filter(Boolean).join(', ')

/** Adultos que todavía no eligieron plato. */
export const sinPlato = (r: { adultos: number; salmon: number; cordero: number }) => Math.max(0, r.adultos - r.salmon - r.cordero)

export function textoPlatos(r: { adultos: number; salmon: number; cordero: number }) {
  const falta = sinPlato(r)
  return [r.salmon ? `${r.salmon} salmón` : '', r.cordero ? `${r.cordero} cordero` : '', falta ? `${falta} a definir` : ''].filter(Boolean).join(' · ')
}

/** Orden natural de mesas: 2 antes que 10. */
export const compararMesa = (a: string, b: string) => a.localeCompare(b, 'es', { numeric: true })

const plano = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/**
 * Busca por mesa, apellido, nombre o contacto. Un número solo busca la mesa
 * exacta: "4" no tiene que traer la 40, la 14 y todos los teléfonos con un 4.
 */
export function coincide(r: ReservaFiesta, busqueda: string) {
  const q = plano(busqueda.trim()).replace(/^mesa\s+/, '')
  if (!q) return true
  if (r.mesas.some((m) => plano(m.nombre) === q)) return true
  if (/^\d{1,3}$/.test(q)) return false
  const texto = plano([r.apellido, r.nombre, r.contacto].filter(Boolean).join(' '))
  return q.split(/[\s,]+/).filter(Boolean).every((p) => texto.includes(p))
}

export const RESTRICCIONES = [
  { texto: 'vegetariano', re: /(?:(\d+)\s+)?vegetarian[oa]s?/gi },
  { texto: 'celíaco', re: /(?:(\d+)\s+)?cel[ií]ac[oa]s?/gi },
  { texto: 'vegano', re: /(?:(\d+)\s+)?vegan[oa]s?/gi },
] as const

/**
 * Los botones rápidos escriben en el texto libre: el primer toque agrega
 * "1 celíaco" y los siguientes suben el número.
 */
export function sumarRestriccion(texto: string, i: number) {
  const r = RESTRICCIONES[i]!
  const hallado = [...texto.matchAll(r.re)][0]
  if (hallado) return texto.replace(hallado[0], `${(Number(hallado[1]) || 1) + 1} ${r.texto}`)
  return `${texto.trim()}${texto.trim() ? ', ' : ''}1 ${r.texto}`
}

/** Cuántos hay de cada restricción, leyendo el texto libre ("2 celíacos, vegano"). */
export function contarRestricciones(textos: Array<string | null>) {
  return RESTRICCIONES.map((r) => ({
    texto: r.texto,
    cantidad: textos.reduce((s, t) => s + [...(t ?? '').matchAll(r.re)].reduce((n, m) => n + (Number(m[1]) || 1), 0), 0),
  }))
}

export function resumir(reservas: ReservaFiesta[]) {
  const vivas = reservas.filter((r) => !r.cancelada)
  const suma = (f: (r: ReservaFiesta) => number | null) => vivas.reduce((s, r) => s + (f(r) ?? 0), 0)
  return {
    reservas: vivas.length,
    adultos: suma((r) => r.adultos),
    menores: suma((r) => r.menores),
    bebes: suma((r) => r.bebes),
    salmon: suma((r) => r.salmon),
    cordero: suma((r) => r.cordero),
    aDefinir: suma(sinPlato),
    total: suma((r) => r.total),
    pagado: suma((r) => r.pagado),
    saldo: suma((r) => Math.max(0, r.saldo ?? 0)),
    sinMesa: vivas.filter((r) => r.mesas.length === 0).length,
    pagadas: vivas.filter((r) => r.estadoPago === 'PAGADA').length,
    restricciones: contarRestricciones(vivas.map((r) => r.restricciones)),
  }
}

export const fechaDM = (f: string) => `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}`

/** Hoy en Argentina, YYYY-MM-DD. */
export const hoyAR = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' })
/** El turno que corre ahora: hasta las 18 es mediodía. */
export const turnoActual = () =>
  Number(new Date().toLocaleTimeString('en-GB', { timeZone: 'America/Argentina/Buenos_Aires', hour: '2-digit' }).slice(0, 2)) < 18 ? 'MEDIODIA' : 'NOCHE'
