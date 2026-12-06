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
 * - Lo esperado principal es estacional: lo vendido los mismos días 52 semanas
 *   antes (mismo día de la semana y misma temporada), llevado a hoy por el
 *   crecimiento interanual real (días comparables de los últimos 90) o, si no
 *   se puede medir, por la inflación de referencia que carga el usuario. Un
 *   restaurante de temporada vende el doble en enero que en noviembre: sin
 *   esto la proyección no sirve.
 * - Como referencia secundaria, el ritmo: el promedio de cada día de la semana en las últimas 8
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
  /** Días de calendario del período (desde el primer cierre). */
  dias: number
  /** Días con cierre o cerrados entre días con cierre (sin huecos de carga). */
  diasConDatos: number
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
  /**
   * El esperado principal: lo vendido los mismos días del año anterior
   * (52 semanas antes, así coincide el día de la semana) por el ajuste que haya.
   * Respeta la temporada. null si no hay año anterior.
   */
  estacional: { promedioDiario: number; total: number; ajuste: Ajuste; factor: number } | null
  /** Según el promedio por día de la semana de las últimas 8 semanas (no ve temporada). */
  porTendencia: { promedioDiario: number; total: number } | null
}

/** Con qué se lleva el año anterior a pesos de hoy. */
export type Ajuste = 'crecimiento' | 'inflacion' | 'sin_ajuste'

export interface MesEnCurso {
  mes: string
  vendido: number
  diasTranscurridos: number
  diasRestantes: number
  /** Vendido + lo esperado para los días que faltan. */
  proyeccion: number | null
  /** De dónde sale lo esperado para los días que faltan. */
  metodoProyeccion: 'estacional' | 'tendencia' | null
}

export interface InformeVentas {
  fecha: string
  /** Inflación anual de referencia usada (0.3 = 30%). null si no se indicó. */
  inflacionAnual: number | null
  /** Primer día con cierre cargado, o null si no hay ninguno. */
  primeraFecha: string | null
  bloques: BloqueInforme[]
  /**
   * Crecimiento interanual real (1.35 = +35%): de los últimos 90 días, los que
   * tienen venta este año y 52 semanas antes. null con menos de 4 semanas así.
   */
  factorInteranual: number | null
  /** Días con los que se midió el crecimiento interanual. */
  diasComparadosInteranual: number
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

/** 52 semanas: el "mismo día" del año anterior, con igual día de la semana. */
const DIAS_ANIO = 364

/** Días comparables mínimos para medir el crecimiento interanual. */
const MIN_DIAS_INTERANUAL = 28

/** Días seguidos sin cierre que todavía cuentan como local cerrado. */
const HUECO_MAX = 3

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

  /**
   * ¿Hay datos para ese día? Un día sin cierre con cierres a pocos días es un
   * día cerrado (venta 0); un hueco largo es que no se cargaron cierres (no
   * hay dato, y no debe bajar los promedios).
   */
  const cubierto = (f: string): boolean => {
    if (porFecha.has(f)) return true
    for (let k = 1; k <= HUECO_MAX; k++) {
      if (porFecha.has(sumarDiasIso(f, -k)) && porFecha.has(sumarDiasIso(f, k))) return true
    }
    return false
  }

  /** Período [desde, hasta]; null si cae entero antes del primer cierre o después de `fecha`. */
  const periodo = (desde: string, hasta: string): Periodo | null => {
    if (!primeraFecha || hasta < primeraFecha) return null
    const ini = desde < primeraFecha ? primeraFecha : desde
    const n = diasEntreIncl(ini, hasta)
    if (n <= 0) return null
    let total = 0
    let cubiertos = 0
    let diasConVenta = 0
    let diasConDatos = 0
    for (let i = 0; i < n; i++) {
      const f = sumarDiasIso(ini, i)
      if (cubierto(f)) diasConDatos++
      const d = porFecha.get(f)
      if (!d) continue
      total += d.total
      cubiertos += d.cubiertos
      if (d.total > 0) diasConVenta++
    }
    return {
      desde,
      hasta,
      dias: n,
      diasConDatos,
      diasConVenta,
      total,
      // Sobre los días con datos: un hueco sin cierres cargados no es venta 0.
      promedioDiario: diasConDatos > 0 ? total / diasConDatos : 0,
      cubiertos,
      promedioCubierto: cubiertos > 0 ? total / cubiertos : null,
    }
  }

  // Para comparar contra otro período exigimos que tenga datos de verdad, y
  // que cubra casi todo el largo pedido: comparar 90 días contra 10 engaña.
  const comparable = (p: Periodo | null, largo: number): Periodo | null =>
    p && p.diasConVenta > 0 && p.diasConDatos >= largo * 0.8 ? p : null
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

  // Crecimiento interanual: de los últimos 90 días, solo los que tienen venta
  // este año y 52 semanas antes (mismo día de la semana, misma temporada).
  // Así sirve aunque falten cierres sueltos en alguno de los dos años.
  let sumaActual = 0
  let sumaAnterior = 0
  let diasComparadosInteranual = 0
  for (let i = 0; i < 90; i++) {
    const f = sumarDiasIso(fecha, -i)
    const hoy = porFecha.get(f)?.total ?? 0
    const antes = porFecha.get(sumarDiasIso(f, -DIAS_ANIO))?.total ?? 0
    if (hoy > 0 && antes > 0) {
      sumaActual += hoy
      sumaAnterior += antes
      diasComparadosInteranual++
    }
  }
  const factorInteranual =
    diasComparadosInteranual >= MIN_DIAS_INTERANUAL && sumaAnterior > 0 ? sumaActual / sumaAnterior : null

  // Ajuste para llevar el año anterior a hoy: el crecimiento real si se pudo
  // medir; si no, la inflación de referencia; si no, nada.
  const ajuste: { tipo: Ajuste; factor: number } =
    factorInteranual != null
      ? { tipo: 'crecimiento', factor: factorInteranual }
      : inflacionAnual != null
        ? { tipo: 'inflacion', factor: 1 + inflacionAnual }
        : { tipo: 'sin_ajuste', factor: 1 }

  /**
   * Venta esperada entre desde y hasta según los mismos días 52 semanas antes,
   * por el ajuste. Los días sin dato del año anterior se completan con el
   * promedio de los que sí tienen; si falta más del 20%, null.
   */
  const esperadoEstacional = (desde: string, hasta: string): number | null => {
    let n = 0
    let conDato = 0
    let suma = 0
    for (let f = desde; f <= hasta; f = sumarDiasIso(f, 1)) {
      n++
      const antes = sumarDiasIso(f, -DIAS_ANIO)
      if (cubierto(antes)) {
        conDato++
        suma += porFecha.get(antes)?.total ?? 0
      }
    }
    if (n === 0 || conDato < n * 0.8 || suma <= 0) return null
    return (suma / conDato) * n * ajuste.factor
  }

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
    const okAnt =
      pAnt && pAnt.diasConVenta > 0 && pAnt.diasConDatos >= diasEntreIncl(`${mesAnt}-01`, finDeMes(mesAnt)) * 0.8
    const mismoMesAnioAnterior = okAnt
      ? { total: pAnt.total, promedioDiario: pAnt.promedioDiario, diasConVenta: pAnt.diasConVenta }
      : null
    // Con inflación de referencia, como comparación, solo si el principal no
    // la usa ya.
    const porInflacion =
      mismoMesAnioAnterior && inflacionAnual != null && ajuste.tipo !== 'inflacion'
        ? (() => {
            const prom = mismoMesAnioAnterior.promedioDiario * (1 + inflacionAnual)
            return { promedioDiario: prom, total: prom * diasDelMes, tasa: inflacionAnual }
          })()
        : null

    const est = esperadoEstacional(desde, hasta)
    const tot = esperadoTendencia(desde, hasta)
    return {
      mes,
      diasDelMes,
      mismoMesAnioAnterior,
      porInflacion,
      estacional:
        est == null
          ? null
          : { promedioDiario: est / diasDelMes, total: est, ajuste: ajuste.tipo, factor: ajuste.factor },
      porTendencia: tot == null ? null : { promedioDiario: tot / diasDelMes, total: tot },
    }
  }

  const mesActual = fecha.slice(0, 7)
  const enCurso = periodo(`${mesActual}-01`, fecha)
  const finMes = finDeMes(mesActual)
  const diasRestantes = diasEntreIncl(fecha, finMes) - 1
  // Lo que falta del mes: por temporada si hay año anterior, si no por ritmo.
  let restante: number | null = 0
  let metodoProyeccion: MesEnCurso['metodoProyeccion'] = null
  if (diasRestantes > 0) {
    const est = esperadoEstacional(sumarDiasIso(fecha, 1), finMes)
    if (est != null) {
      restante = est
      metodoProyeccion = 'estacional'
    } else {
      restante = esperadoTendencia(sumarDiasIso(fecha, 1), finMes)
      metodoProyeccion = restante == null ? null : 'tendencia'
    }
  }
  const vendido = enCurso?.total ?? 0

  return {
    fecha,
    inflacionAnual,
    primeraFecha,
    bloques,
    factorInteranual,
    diasComparadosInteranual,
    promedioPorDiaSemana,
    mesEnCurso: {
      mes: mesActual,
      vendido,
      diasTranscurridos: diasEntreIncl(`${mesActual}-01`, fecha),
      diasRestantes,
      proyeccion: restante == null ? null : vendido + restante,
      metodoProyeccion,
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
    diasConDatos: 0,
    diasConVenta: 0,
    total: 0,
    promedioDiario: 0,
    cubiertos: 0,
    promedioCubierto: null,
  }
}
