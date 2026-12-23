import { pesos } from '@/components/dashboard/inicio'
import { COLOR_PAGO, otraRestriccion, porSalon, porcentajeOcupado, resumir, type DatosAnioNuevo } from '@/lib/anio-nuevo/comun'

/** Anillo de ocupación: lo pintado es lo que ya está reservado. */
export function Anillo({ valor, lado = 16 }: { valor: number; lado?: number }) {
  return (
    <svg viewBox="0 0 36 36" width={lado} height={lado} aria-hidden className="shrink-0 -rotate-90">
      <circle cx="18" cy="18" r="14" fill="none" stroke="#cfe3fb" strokeWidth="7" />
      {valor > 0 && <circle cx="18" cy="18" r="14" fill="none" stroke="#2f7fe0" strokeWidth="7" pathLength={100} strokeDasharray={`${valor} 100`} />}
    </svg>
  )
}

// Los mismos tonos que las mesas del plano.
const COLOR_PAGADA = COLOR_PAGO.PAGADA.borde
const COLOR_DEUDA = COLOR_PAGO.SIN_PAGO.borde
const GRIS = '#cbd5e1'
interface Parte {
  texto: string
  n: number
  color: string
}

/** Barra partida con su referencia: el número va siempre escrito. */
function Barra({ partes }: { partes: Parte[] }) {
  const con = partes.filter((p) => p.n > 0)
  return (
    <>
      <div className="mt-2.5 flex h-2 gap-0.5 overflow-hidden rounded-full bg-slate-100">
        {con.map((p) => (
          <span key={p.texto} title={`${p.texto}: ${p.n}`} style={{ flexGrow: p.n, background: p.color }} />
        ))}
      </div>
      <p className="mt-2 flex flex-wrap gap-x-2.5 text-[11px] leading-4 text-slate-500">
        {partes.map((p) => (
          <span key={p.texto} className="inline-flex items-center gap-1 whitespace-nowrap">
            <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
            {p.texto} <b className="ax-num font-semibold text-slate-800">{p.n}</b>
          </span>
        ))}
      </p>
    </>
  )
}

function Tarjeta({ titulo, valor, detalle, children }: { titulo: string; valor: string | number; detalle?: string; children: React.ReactNode }) {
  return (
    <div className="ax-card min-w-0 px-3.5 py-3" title={detalle}>
      <p className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <span className="truncate text-xs text-[var(--sec)]">{titulo}</span>
        <span className="ax-display ax-num whitespace-nowrap text-xl font-semibold leading-none">{valor}</span>
      </p>
      {children}
    </div>
  )
}

export function Resumen({ datos }: { datos: DatosAnioNuevo }) {
  const t = resumir(datos.reservas)
  const salones = porSalon(datos)
  const personas = t.adultos + t.menores + t.bebes
  const sentadas = salones.reduce((n, s) => n + s.personas, 0)
  const lugares = salones.reduce((n, s) => n + s.lugares, 0)
  const libres = salones.reduce((n, s) => n + s.lugaresLibres, 0)
  const ocupado = porcentajeOcupado(lugares, libres)
  const [veg, cel, vegano] = t.restricciones.map((x) => x.cantidad) as [number, number, number]
  const otras = datos.reservas.filter((r) => !r.cancelada && otraRestriccion(r.restricciones)).length
  const deben = t.reservas - t.pagadas
  return (
    <div className="grid shrink-0 grid-cols-5 gap-2.5">
      <Tarjeta titulo="Personas" valor={personas} detalle={`${t.adultos} adultos, ${t.menores} menores, ${t.bebes} bebés`}>
        <Barra
          partes={[
            ...salones.map((s, i) => ({ texto: s.nombre, n: s.personas, color: ['#2f7fe0', '#e8912d'][i] ?? GRIS })),
            ...(personas > sentadas ? [{ texto: 'Sin mesa', n: personas - sentadas, color: GRIS }] : []),
          ]}
        />
      </Tarjeta>
      <div className="ax-card flex min-w-0 items-center gap-2.5 px-3 py-3">
        <div className="relative grid shrink-0 place-items-center">
          <Anillo valor={ocupado} lado={52} />
          <b className="ax-num absolute text-xs">{ocupado}%</b>
        </div>
        <div className="min-w-0">
          <p className="text-xs leading-tight text-[var(--sec)]">Mesas libres</p>
          <p className="ax-display ax-num text-xl font-semibold leading-tight">{salones.reduce((n, s) => n + s.mesasLibres, 0)}</p>
          <p className="whitespace-nowrap text-[11px] text-slate-500">
            <b className="ax-num font-semibold text-slate-800">{libres}</b> lugares
          </p>
        </div>
      </div>
      <Tarjeta titulo="Platos elegidos" valor={t.salmon + t.cordero}>
        <Barra
          partes={[
            { texto: 'Salmón', n: t.salmon, color: '#e5654b' },
            { texto: 'Cordero', n: t.cordero, color: '#6d5bd0' },
            { texto: 'A definir', n: t.aDefinir, color: GRIS },
          ]}
        />
      </Tarjeta>
      <Tarjeta titulo="Restricciones" valor={veg + cel + vegano + otras} detalle="Vegetarianos, celíacos, veganos y reservas con otra restricción">
        <Barra
          partes={[
            { texto: 'Veget.', n: veg, color: '#159a6c' },
            { texto: 'Celíacos', n: cel, color: '#d98a0b' },
            { texto: 'Veganos', n: vegano, color: '#8b5cf6' },
            { texto: 'Otra', n: otras, color: GRIS },
          ]}
        />
      </Tarjeta>
      <Tarjeta titulo="Adeudado" valor={datos.verImportes ? pesos(t.saldo) : deben}>
        <Barra
          partes={[
            { texto: 'Pagadas', n: t.pagadas, color: COLOR_PAGADA },
            { texto: 'Con deuda', n: deben, color: COLOR_DEUDA },
          ]}
        />
      </Tarjeta>
    </div>
  )
}
