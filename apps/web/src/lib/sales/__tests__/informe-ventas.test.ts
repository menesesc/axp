import { describe, expect, test } from 'bun:test'
import { armarInformeVentas, menosUnAnio, rangoNecesario, sumarDiasIso, type DiaVenta } from '../informe-ventas'

/** Un día de venta por fecha entre desde y hasta, con el importe que devuelva `f`. */
function serie(desde: string, hasta: string, f: (fecha: string) => number): DiaVenta[] {
  const out: DiaVenta[] = []
  for (let d = desde; d <= hasta; d = sumarDiasIso(d, 1)) {
    out.push({ fecha: d, total: f(d), cubiertos: 10, tickets: 5 })
  }
  return out
}

describe('armarInformeVentas', () => {
  test('totales y promedios de 7, 30 y 90 días terminando en la fecha', () => {
    const inf = armarInformeVentas('2026-12-02', serie('2026-01-01', '2026-12-02', () => 100))
    const [sem, mes, tri] = inf.bloques
    expect(sem!.actual).toMatchObject({ desde: '2026-11-26', hasta: '2026-12-02', dias: 7, total: 700, promedioDiario: 100 })
    expect(mes!.actual).toMatchObject({ desde: '2026-11-03', dias: 30, total: 3000 })
    expect(tri!.actual).toMatchObject({ desde: '2026-09-04', dias: 90, total: 9000 })
    expect(sem!.actual.promedioCubierto).toBe(10)
    expect(sem!.variacionAnterior).toBe(0)
    // Sin datos del año anterior no se compara ni se ajusta.
    expect(sem!.anioAnterior).toBeNull()
    expect(inf.factorInteranual).toBeNull()
    expect(inf.esperadoMesActual.porCrecimiento).toBeNull()
    expect(inf.esperadoMesActual.porInflacion).toBeNull()
  })

  test('los días sin cierre cuentan como cero, los anteriores al primer cierre no', () => {
    // Arranca el 28/11 y el 30/11 no abrió.
    const dias = serie('2026-11-28', '2026-12-02', (f) => (f === '2026-11-30' ? 0 : 100))
      .filter((d) => d.total > 0)
    const sem = armarInformeVentas('2026-12-02', dias).bloques[0]!
    expect(sem.actual.dias).toBe(5)
    expect(sem.actual.diasConVenta).toBe(4)
    expect(sem.actual.promedioDiario).toBe(80)
    expect(sem.anterior).toBeNull()
  })

  test('esperado por tendencia respeta el día de la semana', () => {
    // Sábados venden 700, el resto 100.
    const dias = serie('2026-09-01', '2026-12-02', (f) => (new Date(`${f}T00:00:00Z`).getUTCDay() === 6 ? 700 : 100))
    const inf = armarInformeVentas('2026-12-02', dias)
    expect(inf.promedioPorDiaSemana![6]).toBe(700)
    expect(inf.promedioPorDiaSemana![1]).toBe(100)
    // Enero 2027: 31 días, 5 sábados → 26×100 + 5×700
    expect(inf.esperadoMesProximo.mes).toBe('2027-01')
    expect(inf.esperadoMesProximo.porTendencia!.total).toBe(26 * 100 + 5 * 700)
    // Diciembre: vendido 1 y 2 (mar/mié, 200) + 3..31 por tendencia (4 sábados: 5,12,19,26)
    expect(inf.mesEnCurso.vendido).toBe(200)
    expect(inf.mesEnCurso.diasRestantes).toBe(29)
    expect(inf.mesEnCurso.proyeccion).toBe(200 + 25 * 100 + 4 * 700)
  })

  test('esperado por año anterior ajustado por crecimiento interanual', () => {
    // 2025 vende 100 por día; 2026 vende 150 (crece 50%).
    const dias = [
      ...serie('2025-06-01', '2025-12-31', () => 100),
      ...serie('2026-01-01', '2026-01-31', () => 120),
      ...serie('2026-06-01', '2026-12-02', () => 150),
    ]
    const inf = armarInformeVentas('2026-12-02', dias)
    expect(inf.factorInteranual).toBeCloseTo(1.5)
    expect(inf.bloques[0]!.variacionAnioAnterior).toBeCloseTo(0.5)
    const dic = inf.esperadoMesActual
    expect(dic.mismoMesAnioAnterior!.promedioDiario).toBe(100)
    expect(dic.porCrecimiento!.promedioDiario).toBeCloseTo(150)
    expect(dic.porCrecimiento!.total).toBeCloseTo(150 * 31)
    const ene = inf.esperadoMesProximo
    expect(ene.mismoMesAnioAnterior!.promedioDiario).toBe(120)
    expect(ene.porCrecimiento!.promedioDiario).toBeCloseTo(180)
  })

  test('ajuste por inflación de referencia aunque no haya crecimiento interanual', () => {
    // Solo diciembre 2025 cargado: hay mismo mes, no hay trimestre del año anterior.
    const dias = [...serie('2025-12-01', '2025-12-31', () => 100), ...serie('2026-05-01', '2026-12-02', () => 150)]
    const inf = armarInformeVentas('2026-12-02', dias, { inflacionAnual: 0.3 })
    expect(inf.factorInteranual).toBeNull()
    expect(inf.esperadoMesActual.porCrecimiento).toBeNull()
    expect(inf.esperadoMesActual.porInflacion!.promedioDiario).toBeCloseTo(130)
    expect(inf.esperadoMesActual.porInflacion!.total).toBeCloseTo(130 * 31)
    expect(inf.esperadoMesProximo.porInflacion).toBeNull()
  })

  test('sin ventas no rompe', () => {
    const inf = armarInformeVentas('2026-12-02', [])
    expect(inf.primeraFecha).toBeNull()
    expect(inf.bloques[0]!.actual.total).toBe(0)
    expect(inf.mesEnCurso.proyeccion).toBeNull()
    expect(inf.esperadoMesProximo.porTendencia).toBeNull()
  })
})

describe('fechas', () => {
  test('menosUnAnio con 29/02', () => {
    expect(menosUnAnio('2028-02-29')).toBe('2027-02-28')
    expect(menosUnAnio('2026-12-02')).toBe('2025-12-02')
  })
  test('rangoNecesario cubre el mes del año anterior y su trimestre', () => {
    const r = rangoNecesario('2026-12-02')
    expect(r.hasta).toBe('2026-12-02')
    expect(r.desde <= '2025-09-03').toBe(true)
  })
})
