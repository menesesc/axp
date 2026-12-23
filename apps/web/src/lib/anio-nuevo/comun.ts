import type { MesaEstado } from '@/components/pos/mapa-mesas'
import type { ElementoPlano } from '@/components/pos/plano-salon'
import type { SalonFiesta } from './plano'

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
  /** Tiene adjunta la constancia de la transferencia. */
  constancia: boolean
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
  /** El cliente eligió la ubicación: moverlo pide confirmación. */
  eligioMesa: boolean
  /** Cambia con cada edición: evita que dos personas se pisen los cambios. */
  version: number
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

/** Siempre en mayúsculas, como en la planilla de papel. */
export const mayusculas = (s: string) => s.toLocaleUpperCase('es-AR')
export const nombreCompleto = (r: { apellido: string; nombre: string | null }) => mayusculas([r.apellido, r.nombre].filter(Boolean).join(', '))

/** Adultos que todavía no eligieron plato. */
export const sinPlato = (r: { adultos: number; salmon: number; cordero: number }) => Math.max(0, r.adultos - r.salmon - r.cordero)

export function textoPlatos(r: { adultos: number; salmon: number; cordero: number }) {
  const falta = sinPlato(r)
  return [r.salmon ? `${r.salmon} salmón` : '', r.cordero ? `${r.cordero} cordero` : '', falta ? `${falta} a definir` : ''].filter(Boolean).join(' · ')
}

/** Abreviado, para las hojas impresas. */
export const platosCorto = (r: { adultos: number; salmon: number; cordero: number }) => textoPlatos(r).replace('salmón', 'SAL').replace('cordero', 'CORD')

/** Orden natural de mesas: 2 antes que 10. */
export const compararMesa = (a: string, b: string) => a.localeCompare(b, 'es', { numeric: true })

export const sinAcentos = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/**
 * Busca por mesa, apellido, nombre o contacto. Un número solo busca la mesa
 * exacta: "4" no tiene que traer la 40, la 14 y todos los teléfonos con un 4.
 */
export function coincide(r: ReservaFiesta, busqueda: string) {
  const q = sinAcentos(busqueda.trim()).replace(/^mesa\s+/, '')
  if (!q) return true
  if (r.mesas.some((m) => sinAcentos(m.nombre) === q)) return true
  if (/^\d{1,3}$/.test(q)) return false
  const texto = sinAcentos([r.apellido, r.nombre, r.contacto].filter(Boolean).join(' '))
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

/** Tiene algo escrito que no es ninguna de las tres (una alergia, por ejemplo). */
export const otraRestriccion = (t: string | null) => !!t && !RESTRICCIONES.some((r) => new RegExp(r.re.source, 'i').test(t))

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

export interface DatosAnioNuevo {
  fiesta: Fiesta
  reservas: ReservaFiesta[]
  sectores: SalonFiesta[]
  mesas: MesaEstado[]
  elementos: ElementoPlano[]
  verImportes: boolean
}

export interface Ocupacion {
  reserva: ReservaFiesta
  /** Cuántas sillas de esta mesa se ocupan. */
  sillas: number
}

/**
 * Qué reserva tiene cada mesa y cuántas sillas usa. Un grupo en varias mesas
 * las va llenando en orden. Los bebés no ocupan silla.
 */
export function ocupar(d: Pick<DatosAnioNuevo, 'reservas' | 'mesas'>) {
  const capacidad = new Map(d.mesas.map((m) => [m.id, m.capacidad]))
  const out = new Map<string, Ocupacion>()
  for (const r of d.reservas) {
    if (r.cancelada) continue
    let faltan = r.adultos + r.menores
    for (const m of r.mesas) {
      const sillas = Math.min(faltan, capacidad.get(m.id) ?? 0)
      faltan -= sillas
      out.set(m.id, { reserva: r, sillas })
    }
  }
  return out
}

/** Una reserva sola no puede verse como 0 %, ni una mesa libre como 100 %. */
export function porcentajeOcupado(lugares: number, libres: number) {
  if (!lugares || libres >= lugares) return 0
  if (libres === 0) return 100
  return Math.min(99, Math.max(1, Math.round((1 - libres / lugares) * 100)))
}

/**
 * Por salón: gente sentada y lo que queda para vender. Las sillas que sobran
 * en una mesa ya reservada no cuentan como lugar disponible.
 */
export function porSalon(d: DatosAnioNuevo) {
  const ocupadas = ocupar(d)
  return d.sectores.map((s) => {
    const mesas = d.mesas.filter((m) => m.sectorId === s.id)
    const libres = mesas.filter((m) => !ocupadas.has(m.id))
    const lugares = mesas.reduce((n, m) => n + m.capacidad, 0)
    const lugaresLibres = libres.reduce((n, m) => n + m.capacidad, 0)
    return {
      id: s.id,
      nombre: s.nombre,
      // Un grupo repartido en dos salones cuenta en el de su primera mesa.
      personas: d.reservas.reduce((n, r) => n + (!r.cancelada && r.mesas[0]?.salonId === s.id ? r.adultos + r.menores + r.bebes : 0), 0),
      mesasLibres: libres.length,
      lugares,
      lugaresLibres,
      /** Porcentaje de lugares que ya no se pueden vender. */
      ocupacion: porcentajeOcupado(lugares, lugaresLibres),
    }
  })
}

const TEXTO_PAGO = { SIN_PAGO: 's/pago', PARCIAL: 'debe', PAGADA: 'paga' } as const
export const COLOR_SILLA = '#334155'

/**
 * Cómo se pinta cada mesa, en la pantalla y en el PDF. El estado va también
 * escrito, no sólo en color: muchas veces se imprime en blanco y negro.
 */
export function pintarMesas(ocupadas: Map<string, Ocupacion>, resaltadas: Set<string> | null) {
  return (m: MesaEstado) => {
    const o = ocupadas.get(m.id)
    const c = COLOR_PAGO[o ? o.reserva.estadoPago : 'LIBRE']
    const apagada = resaltadas !== null && !resaltadas.has(m.id)
    if (!o) return { ...c, lineas: [`${m.capacidad} lug.`], apagada, sillasOcupadas: 0, marca: false }
    const r = o.reserva
    // El texto va siempre derecho: en una mesa girada el ancho útil es el alto.
    const util = m.rotacion % 180 === 90 ? m.alto : m.ancho
    const letras = Math.max(6, Math.floor(util / 8.2))
    const apellido = mayusculas(r.apellido)
    return {
      ...c,
      lineas: [apellido.length > letras ? `${apellido.slice(0, letras - 1)}.` : apellido, `${r.adultos + r.menores} · ${TEXTO_PAGO[r.estadoPago]}`],
      apagada,
      sillasOcupadas: o.sillas,
      marca: r.eligioMesa,
    }
  }
}

export interface LineaActividad {
  id: string
  reservaId: string | null
  accion: string
  detalle: string
  usuario: string
  createdAt: string
}

/** Filtros del registro. Mover mesas en el diseñador no es tocar una reserva: va aparte. */
export const GRUPOS_ACTIVIDAD: Array<{ id: string; texto: string; acciones: string[] }> = [
  { id: 'reservas', texto: 'Todo', acciones: ['ALTA', 'EDICION', 'MOVIDA', 'CANCELACION', 'REACTIVACION', 'PAGO', 'PAGO_ANULADO'] },
  { id: 'altas', texto: 'Altas', acciones: ['ALTA'] },
  { id: 'cambios', texto: 'Cambios', acciones: ['EDICION'] },
  { id: 'movidas', texto: 'Mesas movidas', acciones: ['MOVIDA'] },
  { id: 'pagos', texto: 'Pagos', acciones: ['PAGO', 'PAGO_ANULADO'] },
  { id: 'canceladas', texto: 'Canceladas', acciones: ['CANCELACION', 'REACTIVACION'] },
  { id: 'plano', texto: 'Plano y link', acciones: ['PLANO', 'ACCESO', 'SISTEMA'] },
]

export interface EstadoBackup {
  estado: 'ENVIANDO' | 'OK' | 'ERROR'
  destinatario: string
  error: string | null
  createdAt: string
}
