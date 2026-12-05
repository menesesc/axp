/**
 * Informe de ventas a una fecha: totales y promedios de la última semana, el
 * último mes y los últimos 3 meses, más lo que se espera vender en el mes en
 * curso y en el próximo.
 *
 * Es puro (recibe las ventas por día ya agrupadas) para poder probarlo sin base.
 *
 * Criterios:
 * - Los períodos son móviles y terminan en la fecha pedida, incluida: 7, 30 y
 *   90 días. Así el informe del 02/12 compara lo mismo que el del 15/12.
 * - El promedio es por día de calendario (total / días), no por día abierto:
 *   así total = promedio × días también para lo esperado. Los días con venta se
 *   informan aparte.
 * - Si el período empieza antes del primer cierre cargado, se cuentan los días
 *   desde ese primer cierre: si no, los días sin datos bajarían el promedio.
 * - Lo esperado sale de tres lados:
 *   1. Inflación: el promedio diario del mismo mes del año pasado por
 *      (1 + inflación anual de referencia), que carga el usuario.
 *   2. Crecimiento: el mismo promedio ajustado por cuánto crecieron las ventas
 *      de verdad (últimos 90 días contra los mismos 90 días del año pasado).
 *      En pesos ese factor ya incluye la inflación.
 *   3. Tendencia: el promedio de cada día de la semana en las últimas 8
 *      semanas, aplicado a los días del mes. Respeta que un sábado no vende lo
 *      mismo que un lunes. Sirve cuando todavía no hay año anterior.
 */

export interface DiaVenta {
  /** YYYY-MM-DD */
  fecha: string
  total: number
  cubiertos: number
  tickets: number
}

export interface Periodo {
  desde: string
  hasta: string
  /** Días de calendario con datos posibles (desde el primer cierre). */
  dias: number
  diasConVenta: number
  total: number
  promedioDiario: number
  cubiertos: number
  /** Total / cubiertos. null si no hay cubiertos. */
  promedioCubierto: number | null
}

export interface BloqueInforme {
  clave: 'semana' | 'mes' | 'trimestre'
  titulo: string
  actual: Periodo
  /** El período inmediatamente anterior, de igual largo. null sin datos. */
  anterior: Periodo | null
  /** Variación del total contra el período anterior (0.12 = +12%). */
  variacionAnterior: number | null
  /** El mismo período un año antes. null sin datos. */
  anioAnterior: Periodo | null
  variacionAnioAnterior: number | null
}

export interface Esperado {
  /** YYYY-MM */
  mes: string
  diasDelMes: number
  /** Ventas reales del mismo mes del año anterior. null si no hay. */
  mismoMesAnioAnterior: { total: number; promedioDiario: number; diasConVenta: number } | null
  /** Mismo mes del año anterior × (1 + inflación de referencia). null sin una de las dos. */
  porInflacion: { promedioDiario: number; total: number; tasa: number } | null
  /** Mismo mes del año anterior × crecimiento interanual real. null sin datos. */
  porCrecimiento: { promedioDiario: number; total: number; factor: number } | null
  /** Según el promedio por día de la semana de las últimas 8 semanas. */
  porTendencia: { promedioDiario: number; total: number } | null
}

export interface MesEnCurso {
  mes: string
  vendido: number
  diasTranscurridos: number
  diasRestantes: number
  /** Vendido + lo esperado para los días que faltan (por tendencia). */
  proyeccion: number | null
}

export interface InformeVentas {
  fecha: string
  /** Inflación anual de referencia usada (0.3 = 30%). null si no se indicó. */
  inflacionAnual: number | null
  /** Primer día con cierre cargado, o null si no hay ninguno. */
  primeraFecha: string | null
  bloques: BloqueInforme[]
  /** Crecimiento interanual usado para ajustar (1.35 = +35%). null sin datos. */
  factorInteranual: number | null
  /** Promedio por día de la semana (0 = domingo) usado para la tendencia. */
  promedioPorDiaSemana: number[] | null
  mesEnCurso: MesEnCurso
  esperadoMesActual: Esperado
  esperadoMesProximo: Esperado
}

// ---------------------------------------------------------------------------
// Fechas (YYYY-MM-DD, en UTC: son días de calendario sin hora)
// ---------------------------------------------------------------------------

const DIA = 86_400_000
const t = (iso: string) => Date.parse(`${iso}T00:00:00Z`)
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10)

export function sumarDiasIso(f: string, n: number): string {
  return iso(t(f) + n * DIA)
}

function diasEntreIncl(desde: string, hasta: string): number {
  return Math.round((t(hasta) - t(desde)) / DIA) + 1
}

/** La misma fecha un año antes; el 29/02 cae en el 28/02. */
export function menosUnAnio(f: string): string {
  const [y, m, d] = f.split('-').map(Number) as [number, number, number]
  const ultimo = new Date(Date.UTC(y - 1, m, 0)).getUTCDate()
  return `${y - 1}-${String(m).padStart(2, '0')}-${String(Math.min(d, ultimo)).padStart(2, '0')}`
}

function finDeMes(mes: string): string {
  const [y, m] = mes.split('-').map(Number) as [number, number]
  return iso(Date.UTC(y, m, 0))
}

function mesSiguiente(mes: string): string {
  const [y, m] = mes.split('-').map(Number) as [number, number]
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
}

function mesAnioAnterior(mes: string): string {
  const [y, m] = mes.split('-')
  return `${Number(y) - 1}-${m}`
}

const diaSemana = (f: string) => new Date(t(f)).getUTCDay()

/**
 * Rango que hay que traer de la base para armar el informe de `fecha`: desde el
 * inicio del mismo mes del año anterior o 90 días antes de esa fecha (lo que
 * sea antes), hasta `fecha`.
 */
export function rangoNecesario(fecha: string): { desde: string; hasta: string } {
  const haceUnAnio = menosUnAnio(fecha)
  const a = sumarDiasIso(haceUnAnio, -(2 * 90))
  const b = `${haceUnAnio.slice(0, 7)}-01`
  return { desde: a < b ? a : b, hasta: fecha }
}

// ---------------------------------------------------------------------------
// Cálculo
// ---------------------------------------------------------------------------

const BLOQUES: Array<{ clave: BloqueInforme['clave']; titulo: string; dias: number }> = [
  { clave: 'semana', titulo: 'Última semana', dias: 7 },
  { clave: 'mes', titulo: 'Último mes', dias: 30 },
  { clave: 'trimestre', titulo: 'Últimos 3 meses', dias: 90 },
]

/** Semanas que se miran para el promedio por día de la semana. */
const SEMANAS_TENDENCIA = 8

export interface OpcionesInforme {
  /** Inflación anual de referencia (0.3 = 30%) para ajustar el año anterior. */
  inflacionAnual?: number | null
}

export function armarInformeVentas(
  fecha: string,
  dias: DiaVenta[],
  opciones: OpcionesInforme = {}
): InformeVentas {
  const inflacionAnual =
    opciones.inflacionAnual != null && Number.isFinite(opciones.inflacionAnual) ? opciones.inflacionAnual : null
  const porFecha = new Map<string, DiaVenta>()
  for (const d of dias) {
    const prev = porFecha.get(d.fecha)
    porFecha.set(
      d.fecha,
      prev
        ? {
            fecha: d.fecha,
            total: prev.total + d.total,
            cubiertos: prev.cubiertos + d.cubiertos,
            tickets: prev.tickets + d.tickets,
          }
        : { ...d }
    )
  }
  const fechas = [...porFecha.keys()].sort()
  const primeraFecha = fechas[0] ?? null

  /** Período [desde, hasta]; null si cae entero antes del primer cierre o después de `fecha`. */
  const periodo = (desde: string, hasta: string): Periodo | null => {
    if (!primeraFecha || hasta < primeraFecha) return null
    const ini = desde < primeraFecha ? primeraFecha : desde
    const n = diasEntreIncl(ini, hasta)
    if (n <= 0) return null
    let total = 0
    let cubiertos = 0
    let diasConVenta = 0
    for (let i = 0; i < n; i++) {
      const d = porFecha.get(sumarDiasIso(ini, i))
      if (!d) continue
      total += d.total
      cubiertos += d.cubiertos
      if (d.total > 0) diasConVenta++
    }
    return {
      desde,
      hasta,
      dias: n,
      diasConVenta,
      total,
      promedioDiario: total / n,
      cubiertos,
      promedioCubierto: cubiertos > 0 ? total / cubiertos : null,
    }
  }

  // Para comparar contra otro período exigimos que tenga datos de verdad, y
  // que cubra casi todo el largo pedido: comparar 90 días contra 10 engaña.
  const comparable = (p: Periodo | null, largo: number): Periodo | null =>
    p && p.diasConVenta > 0 && p.dias >= largo * 0.8 ? p : null
  const variacion = (a: number, b: Periodo | null) =>
    b && b.total > 0 ? a / b.total - 1 : null

  const bloques: BloqueInforme[] = BLOQUES.map(({ clave, titulo, dias: n }) => {
    const desde = sumarDiasIso(fecha, -(n - 1))
    const actual = periodo(desde, fecha) ?? vacio(desde, fecha)
    const anterior = comparable(
      periodo(sumarDiasIso(desde, -n), sumarDiasIso(desde, -1)),
      n
    )
    const anioAnterior = comparable(periodo(menosUnAnio(desde), menosUnAnio(fecha)), n)
    return {
      clave,
      titulo,
      actual,
      anterior,
      variacionAnterior: variacion(actual.total, anterior),
      anioAnterior,
      variacionAnioAnterior: variacion(actual.total, anioAnterior),
    }
  })

  // Crecimiento interanual: últimos 90 días contra los mismos del año pasado.
  const trimestre = bloques[2]!
  const factorInteranual =
    trimestre.anioAnterior && trimestre.anioAnterior.total > 0 && trimestre.actual.total > 0
      ? trimestre.actual.total / trimestre.anioAnterior.total
      : null

  // Promedio por día de la semana de las últimas 8 semanas. Los días sin
  // cierre cuentan como 0 (el local cerró), salvo antes del primer cierre.
  let promedioPorDiaSemana: number[] | null = null
  if (primeraFecha && primeraFecha <= fecha) {
    const sumas = Array(7).fill(0) as number[]
    const cuentas = Array(7).fill(0) as number[]
    for (let i = 0; i < SEMANAS_TENDENCIA * 7; i++) {
      const f = sumarDiasIso(fecha, -i)
      if (f < primeraFecha) break
      const dw = diaSemana(f)
      sumas[dw]! += porFecha.get(f)?.total ?? 0
      cuentas[dw]!++
    }
    // Con menos de 2 semanas de historia la tendencia no dice nada.
    if (cuentas.every((c) => c >= 2)) {
      promedioPorDiaSemana = sumas.map((s, i) => s / cuentas[i]!)
    }
  }

  const esperadoTendencia = (desde: string, hasta: string): number | null => {
    if (!promedioPorDiaSemana) return null
    let total = 0
    for (let f = desde; f <= hasta; f = sumarDiasIso(f, 1)) {
      total += promedioPorDiaSemana[diaSemana(f)]!
    }
    return total
  }

  const esperado = (mes: string): Esperado => {
    const desde = `${mes}-01`
    const hasta = finDeMes(mes)
    const diasDelMes = diasEntreIncl(desde, hasta)

    const mesAnt = mesAnioAnterior(mes)
    const pAnt = periodo(`${mesAnt}-01`, finDeMes(mesAnt))
    // El mes del año anterior tiene que estar casi completo para usarlo.
    const okAnt = pAnt && pAnt.diasConVenta > 0 && pAnt.dias >= diasEntreIncl(`${mesAnt}-01`, finDeMes(mesAnt)) * 0.8
    const mismoMesAnioAnterior = okAnt
      ? { total: pAnt.total, promedioDiario: pAnt.promedioDiario, diasConVenta: pAnt.diasConVenta }
      : null
    const ajustar = (factor: number) => {
      const prom = mismoMesAnioAnterior!.promedioDiario * factor
      return { promedioDiario: prom, total: prom * diasDelMes }
    }
    const porInflacion =
      mismoMesAnioAnterior && inflacionAnual != null
        ? { ...ajustar(1 + inflacionAnual), tasa: inflacionAnual }
        : null
    const porCrecimiento =
      mismoMesAnioAnterior && factorInteranual != null
        ? { ...ajustar(factorInteranual), factor: factorInteranual }
        : null

    const tot = esperadoTendencia(desde, hasta)
    return {
      mes,
      diasDelMes,
      mismoMesAnioAnterior,
      porInflacion,
      porCrecimiento,
      porTendencia: tot == null ? null : { promedioDiario: tot / diasDelMes, total: tot },
    }
  }

  const mesActual = fecha.slice(0, 7)
  const enCurso = periodo(`${mesActual}-01`, fecha)
  const finMes = finDeMes(mesActual)
  const diasRestantes = diasEntreIncl(fecha, finMes) - 1
  const restante = diasRestantes > 0 ? esperadoTendencia(sumarDiasIso(fecha, 1), finMes) : 0
  const vendido = enCurso?.total ?? 0

  return {
    fecha,
    inflacionAnual,
    primeraFecha,
    bloques,
    factorInteranual,
    promedioPorDiaSemana,
    mesEnCurso: {
      mes: mesActual,
      vendido,
      diasTranscurridos: diasEntreIncl(`${mesActual}-01`, fecha),
      diasRestantes,
      proyeccion: restante == null ? null : vendido + restante,
    },
    esperadoMesActual: esperado(mesActual),
    esperadoMesProximo: esperado(mesSiguiente(mesActual)),
  }
}

function vacio(desde: string, hasta: string): Periodo {
  return {
    desde,
    hasta,
    dias: diasEntreIncl(desde, hasta),
    diasConVenta: 0,
    total: 0,
    promedioDiario: 0,
    cubiertos: 0,
    promedioCubierto: null,
  }
}
