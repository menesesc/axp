'use client'

import { useMemo, useState } from 'react'
import { Check, Map as IconoMapa, Paperclip, Plus, Rows3, Search, SlidersHorizontal, X } from 'lucide-react'
import { toast } from 'sonner'
import type { MesaEstado } from '@/components/pos/mapa-mesas'
import { pesos } from '@/components/dashboard/inicio'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import {
  COLOR_PAGO, coincide, compararMesa, fechaDM, nombreCompleto, ocupar, pintarMesas, porSalon, sinPlato, textoForma, textoPlatos, textoTurno,
  type DatosAnioNuevo, type ReservaFiesta,
} from '@/lib/anio-nuevo/comun'
import { verConstancia } from './constancia'
import { LeyendaPagos } from './datos'
import { Anillo } from './graficos'
import { MapaSalon } from './mapa'

const FILTROS: Array<{ id: string; texto: string; pasa: (r: ReservaFiesta) => boolean }> = [
  { id: 'todas', texto: 'Todas', pasa: (r) => !r.cancelada },
  { id: 'deben', texto: 'Con deuda', pasa: (r) => !r.cancelada && r.estadoPago !== 'PAGADA' },
  { id: 'pagadas', texto: 'Pagadas', pasa: (r) => !r.cancelada && r.estadoPago === 'PAGADA' },
  { id: 'sin-mesa', texto: 'Sin mesa', pasa: (r) => !r.cancelada && r.mesas.length === 0 },
  { id: 'sin-plato', texto: 'Plato a definir', pasa: (r) => !r.cancelada && sinPlato(r) > 0 },
  { id: 'restricciones', texto: 'Con restricciones', pasa: (r) => !r.cancelada && !!r.restricciones },
  { id: 'canceladas', texto: 'Canceladas', pasa: (r) => r.cancelada },
]
const ORDENES = [
  { id: 'apellido', texto: 'Apellido' },
  { id: 'mesa', texto: 'Mesa' },
  { id: 'fecha', texto: 'Fecha' },
] as const
type Orden = (typeof ORDENES)[number]['id']

export interface Mudanza {
  mesas: string[]
  /** La reserva que se mueve: sus mesas actuales también se pueden elegir. */
  reservaId: string
  onCambiar: (mesas: string[]) => void
}

/**
 * El salón a pantalla completa, en plano o en tabla. Es la misma vista para el
 * administrador y para el link de sólo lectura: cambia lo que se puede tocar.
 */
export function VistaSalon({
  datos,
  onReserva,
  onLibre,
  onNueva,
  abierta,
  mudanza,
  aviso,
  acciones,
  sobreMapa,
  soloLectura = false,
}: {
  datos: DatosAnioNuevo
  onReserva: (id: string) => void
  /** Tocar una mesa libre. Sin esto, no hace nada. */
  onLibre?: ((mesaId: string) => void) | undefined
  onNueva?: (() => void) | undefined
  /** Reserva con la ficha abierta sobre el plano. */
  abierta?: ReservaFiesta | undefined
  mudanza?: Mudanza | undefined
  aviso?: React.ReactNode
  acciones?: React.ReactNode
  sobreMapa?: React.ReactNode
  soloLectura?: boolean
}) {
  const [q, setQ] = useState('')
  const [filtro, setFiltro] = useState('todas')
  const [orden, setOrden] = useState<Orden>('apellido')
  const [salonId, setSalonId] = useState<string | null>(null)
  const [vista, setVista] = useState<'plano' | 'tabla'>('plano')
  const [menu, setMenu] = useState(false)
  const [sugiere, setSugiere] = useState(false)

  const ocupadas = useMemo(() => ocupar(datos), [datos])
  const salones = useMemo(() => porSalon(datos), [datos])
  const salon = datos.sectores.find((s) => s.id === salonId) ?? datos.sectores[0]
  const enPlano = vista === 'plano' || !!mudanza
  const buscando = q.trim() !== '' && !mudanza
  const filtra = filtro !== 'todas' && !mudanza
  const elFiltro = FILTROS.find((f) => f.id === filtro)!

  // Las que no tienen mesa van en los dos salones, para que ninguna se pierda.
  const delSalon = useMemo(() => datos.reservas.filter((r) => !r.mesas.length || r.mesas.some((m) => m.salonId === salon?.id)), [datos, salon?.id])
  const filas = useMemo(() => {
    const mesa = (r: ReservaFiesta) => r.mesas[0]?.nombre
    return (buscando ? datos.reservas : delSalon)
      .filter((r) => elFiltro.pasa(r) && coincide(r, q))
      .sort((a, b) => {
        if (orden === 'fecha') return b.fechaReserva.localeCompare(a.fechaReserva)
        if (orden === 'mesa' && mesa(a) !== mesa(b)) return !mesa(a) ? 1 : !mesa(b) ? -1 : compararMesa(mesa(a)!, mesa(b)!)
        return nombreCompleto(a).localeCompare(nombreCompleto(b), 'es')
      })
  }, [datos, delSalon, buscando, elFiltro, q, orden])

  const libreDe = (texto: string) => {
    const n = texto.trim().toLowerCase().replace(/^mesa\s+/, '')
    return n ? datos.mesas.find((m) => m.nombre.toLowerCase() === n && !ocupadas.has(m.id)) : undefined
  }
  const libre = buscando ? libreDe(q) : undefined

  // Lo que se marca en el plano: la ficha abierta, o lo buscado y filtrado.
  const marcadas = abierta
    ? new Set(abierta.mesas.map((m) => m.id))
    : buscando || filtra
      ? new Set([...filas.flatMap((r) => r.mesas.map((m) => m.id)), ...(libre ? [libre.id] : [])])
      : null
  const foco = abierta || buscando ? datos.mesas.find((m) => m.sectorId === salon?.id && marcadas!.has(m.id)) : undefined

  const irA = (r: ReservaFiesta | undefined, mesa?: MesaEstado) => {
    const sector = mesa?.sectorId ?? r?.mesas[0]?.salonId
    if (sector) setSalonId(sector)
  }
  const buscar = (texto: string) => {
    setQ(texto)
    setSugiere(true)
    if (!texto.trim()) return
    // Si lo que se busca está sólo en el otro salón, se muestra ese.
    const hallados = datos.reservas.filter((r) => elFiltro.pasa(r) && coincide(r, texto) && r.mesas.length)
    const suelta = libreDe(texto)
    if (hallados.some((r) => r.mesas.some((m) => m.salonId === salon?.id)) || suelta?.sectorId === salon?.id) return
    irA(hallados[0], suelta)
  }
  const elegir = (r: ReservaFiesta) => {
    setSugiere(false)
    irA(r)
    onReserva(r.id)
  }
  const tocar = (m: MesaEstado) => {
    const r = ocupadas.get(m.id)?.reserva
    if (mudanza) {
      if (r && r.id !== mudanza.reservaId) return void toast.error(`La mesa ${m.nombre} ya es de ${nombreCompleto(r)}`)
      mudanza.onCambiar(mudanza.mesas.includes(m.id) ? mudanza.mesas.filter((x) => x !== m.id) : [...mudanza.mesas, m.id])
    } else if (r) elegir(r)
    else onLibre?.(m.id)
  }

  const selector = (abajo: boolean) => (
    <div className={cn('gap-1 rounded-xl bg-slate-100 p-1', abajo ? 'flex min-w-0 flex-1' : 'hidden shrink-0 lg:flex')} role="group" aria-label="Salón">
      {salones.map((s) => (
        <button
          key={s.id}
          type="button"
          onClick={() => setSalonId(s.id)}
          aria-pressed={s.id === salon?.id}
          title={`${s.ocupacion}% ocupado. Quedan ${s.mesasLibres} mesas y ${s.lugaresLibres} lugares`}
          className={cn(
            'flex items-center justify-center gap-2 whitespace-nowrap rounded-lg px-2.5 text-sm font-semibold',
            abajo ? 'h-11 min-w-0 flex-1 !gap-1.5 !px-1' : 'h-9',
            s.id === salon?.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
          )}
        >
          <span className="truncate">{s.nombre}</span>
          <span className="flex items-center gap-1 text-xs font-medium tabular-nums">
            <span className={cn(abajo ? 'max-[379px]:hidden' : 'hidden xl:inline')}><Anillo valor={s.ocupacion} /></span> {s.ocupacion}%
          </span>
        </button>
      ))}
    </div>
  )

  return (
    <div className="flex h-full min-h-0 flex-col bg-white lg:rounded-2xl lg:border lg:border-slate-200">
      <div className="flex shrink-0 items-center gap-2 border-b border-slate-200 p-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          {/* 16 px: con menos, el iPhone acerca la pantalla al tocar el campo. */}
          <input
            value={q}
            onChange={(e) => buscar(e.target.value)}
            onFocus={() => setSugiere(true)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return
              e.currentTarget.blur()
              if (buscando && filas.length === 1) elegir(filas[0]!)
            }}
            placeholder="Apellido o mesa"
            aria-label="Buscar por apellido, nombre o mesa"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            className={cn('h-11 w-full rounded-xl border border-slate-200 bg-white pl-9 text-base outline-none focus:border-slate-900 lg:text-sm', filtra ? 'pr-44' : q ? 'pr-20' : 'pr-12')}
          />
          <div className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center">
            {q && (
              <button type="button" aria-label="Limpiar búsqueda" onClick={() => setQ('')} className="grid h-9 w-9 place-items-center text-slate-400 hover:text-slate-700">
                <X className="h-4 w-4" />
              </button>
            )}
            <Popover open={menu} onOpenChange={setMenu}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label={filtra ? `Filtro: ${elFiltro.texto}` : 'Filtrar'}
                  className={cn('flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium', filtra ? 'bg-slate-900 text-white' : 'text-slate-500 hover:bg-slate-100')}
                >
                  <SlidersHorizontal className="h-4 w-4 shrink-0" />
                  {filtra && <span className="max-w-[6.5rem] truncate">{elFiltro.texto}</span>}
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" sideOffset={8} className="w-64 p-1.5">
                {FILTROS.map((f) => {
                  const n = delSalon.filter(f.pasa).length
                  if (f.id === 'canceladas' && !n) return null
                  return (
                    <button
                      key={f.id}
                      type="button"
                      aria-pressed={f.id === filtro}
                      onClick={() => {
                        setFiltro(f.id)
                        setMenu(false)
                        // Éstas no están en ninguna mesa: en el plano no se verían.
                        if (f.id === 'sin-mesa' || f.id === 'canceladas') setVista('tabla')
                      }}
                      className={cn('flex h-10 w-full items-center gap-2 rounded-lg px-2.5 text-left text-sm', f.id === filtro ? 'bg-slate-100 font-semibold' : 'hover:bg-slate-50')}
                    >
                      <Check className={cn('h-4 w-4', f.id !== filtro && 'invisible')} />
                      <span className="flex-1">{f.texto}</span>
                      <span className="tabular-nums text-slate-400">{n}</span>
                    </button>
                  )
                })}
                {!enPlano && (
                  <div className="mt-1.5 flex gap-1 border-t border-slate-100 pt-1.5" role="group" aria-label="Ordenar por">
                    {ORDENES.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        aria-pressed={o.id === orden}
                        onClick={() => setOrden(o.id)}
                        className={cn('h-9 flex-1 rounded-lg text-xs', o.id === orden ? 'bg-slate-900 font-semibold text-white' : 'bg-slate-100 text-slate-600')}
                      >
                        {o.texto}
                      </button>
                    ))}
                  </div>
                )}
                <div className="mt-1.5 border-t border-slate-100 px-2.5 py-2 lg:hidden">
                  <LeyendaPagos />
                </div>
              </PopoverContent>
            </Popover>
          </div>

          {enPlano && buscando && sugiere && !abierta && (
            <ul className="absolute inset-x-0 top-full z-20 mt-1 max-h-[38dvh] overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
              {filas.slice(0, 20).map((r) => (
                <li key={r.id}>
                  <Fila r={r} datos={datos} onClick={() => elegir(r)} />
                </li>
              ))}
              {libre && (
                <li>
                  <button
                    type="button"
                    disabled={soloLectura || !onLibre}
                    onClick={() => {
                      setSugiere(false)
                      onLibre?.(libre.id)
                    }}
                    className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm"
                  >
                    <b className="grid h-11 min-w-12 place-items-center rounded-lg border-2 border-slate-300 text-base">{libre.nombre}</b>
                    <span>
                      Libre, {libre.capacidad} lugares
                      {!soloLectura && onLibre && <span className="block text-xs text-slate-500">Tocá para reservarla</span>}
                    </span>
                  </button>
                </li>
              )}
              {!filas.length && !libre && <li className="p-4 text-sm text-slate-500">Nadie con ese nombre o mesa{filtra ? ' en este filtro' : ''}.</li>}
            </ul>
          )}
        </div>

        {selector(false)}

        <div className="flex shrink-0 rounded-xl bg-slate-100 p-1" role="group" aria-label="Vista">
          {([['plano', 'Plano', IconoMapa], ['tabla', 'Tabla', Rows3]] as const).map(([id, texto, Icono]) => {
            const activa = (id === 'plano') === enPlano
            return (
              <button
                key={id}
                type="button"
                aria-pressed={activa}
                aria-label={texto}
                disabled={!!mudanza}
                onClick={() => setVista(id)}
                // En el celular es un solo botón: muestra la otra vista.
                className={cn('h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold', activa ? 'hidden bg-white text-slate-900 shadow-sm lg:flex' : 'flex text-slate-600 lg:text-slate-500')}
              >
                <Icono className="h-4 w-4" /> <span className="hidden xl:inline">{texto}</span>
              </button>
            )
          })}
        </div>
        {acciones}
        {onNueva && (
          <button type="button" onClick={onNueva} className="ax-boton ax-boton-primario shrink-0 max-lg:!hidden">
            <Plus className="h-4 w-4" /> <span>Nueva<span className="hidden xl:inline"> reserva</span></span>
          </button>
        )}
      </div>

      {aviso}

      <div className="relative min-h-0 flex-1 overflow-hidden" onPointerDown={() => setSugiere(false)}>
        {enPlano ? (
          <MapaSalon
            mesas={datos.mesas.filter((m) => m.sectorId === salon?.id && m.x != null)}
            elementos={datos.elementos.filter((e) => e.sectorId === salon?.id)}
            foco={foco}
            tapado={!!abierta}
            seleccion={mudanza?.mesas ?? null}
            pintar={pintarMesas(ocupadas, mudanza ? null : marcadas)}
            onTocarMesa={tocar}
          >
            {sobreMapa}
          </MapaSalon>
        ) : (
          <div className="h-full overflow-auto overscroll-contain">
            <ul className="lg:hidden">
              {filas.map((r) => (
                <li key={r.id}>
                  <Fila r={r} datos={datos} onClick={() => elegir(r)} />
                </li>
              ))}
            </ul>
            {filas.length > 0 && <Tabla filas={filas} conImportes={datos.verImportes} conContacto={!soloLectura} orden={orden} onOrden={setOrden} onElegir={elegir} />}
            {!filas.length && (
              <p className="p-10 text-center text-sm text-slate-500">{buscando || filtra ? 'Ninguna reserva coincide.' : 'Todavía no hay reservas en este salón.'}</p>
            )}
          </div>
        )}
      </div>

      <div className="hidden shrink-0 border-t border-slate-200 px-3 py-2 lg:block">
        <LeyendaPagos />
      </div>

      {/* Abajo, al alcance del pulgar. */}
      <div className="flex shrink-0 items-center gap-2 border-t border-slate-200 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:hidden">
        {selector(true)}
        {onNueva && (
          <button type="button" onClick={onNueva} aria-label="Nueva reserva" className="ax-boton ax-boton-primario !h-[3.25rem] !w-[3.25rem] shrink-0 !px-0">
            <Plus className="h-6 w-6" />
          </button>
        )}
      </div>
    </div>
  )
}

export function InsigniaMesa({ r, grande }: { r: ReservaFiesta; grande?: boolean }) {
  const c = COLOR_PAGO[r.estadoPago]
  return (
    <span
      title={c.nombre}
      className={cn('grid shrink-0 place-items-center rounded-lg border-2 px-1.5 font-bold tabular-nums', grande ? 'h-16 min-w-16 text-3xl' : 'h-11 min-w-12 text-base')}
      style={r.cancelada || !r.mesas.length ? { borderColor: '#cbd5e1', color: '#64748b' } : { background: c.relleno, borderColor: c.borde, color: c.texto }}
    >
      {r.mesas.map((m) => m.nombre).sort(compararMesa).join('+') || '–'}
    </span>
  )
}

/** Renglón para el celular y para los resultados de la búsqueda. */
function Fila({ r, datos, onClick }: { r: ReservaFiesta; datos: DatosAnioNuevo; onClick: () => void }) {
  const salon = datos.sectores.find((s) => s.id === r.mesas[0]?.salonId)?.nombre
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 border-b border-slate-100 px-3 py-2.5 text-left active:bg-slate-50">
      <InsigniaMesa r={r} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold">
          {nombreCompleto(r)}
          {r.eligioMesa && ' ★'}
        </span>
        <span className="block truncate text-xs text-slate-500">
          {[`${r.adultos + r.menores + r.bebes} personas`, r.cancelada ? 'Cancelada' : (salon ?? 'Sin mesa'), r.restricciones].filter(Boolean).join(' · ')}
        </span>
      </span>
      <span className={cn('shrink-0 text-xs font-medium', r.estadoPago === 'PAGADA' ? 'text-emerald-700' : 'text-slate-600')}>
        {r.estadoPago === 'PAGADA' ? 'Pagada' : r.saldo != null ? `Debe ${pesos(r.saldo)}` : 'Debe'}
      </span>
    </button>
  )
}

function Tabla({ filas, conImportes, conContacto, orden, onOrden, onElegir }: {
  filas: ReservaFiesta[]
  conImportes: boolean
  conContacto: boolean
  orden: Orden
  onOrden: (o: Orden) => void
  onElegir: (r: ReservaFiesta) => void
}) {
  const titulo = (id: Orden, texto: string) => (
    <th aria-sort={orden === id ? 'ascending' : undefined}>
      <button type="button" onClick={() => onOrden(id)} className={cn('hover:text-slate-900', orden === id && 'font-semibold text-slate-900')}>
        {texto}
        {orden === id && ' ↓'}
      </button>
    </th>
  )
  return (
    <table className="hidden w-full min-w-[1000px] text-sm lg:table">
      <thead className="sticky top-0 z-10 bg-slate-50 text-left text-xs text-slate-500 shadow-[0_1px_0_#e2e8f0]">
        <tr className="[&>th]:px-2.5 [&>th]:py-2.5 [&>th]:font-medium">
          {titulo('mesa', 'Mesa')}
          {titulo('apellido', 'Apellido y nombre')}
          <th className="text-right">Adultos</th>
          <th className="text-right">Menores</th>
          <th className="text-right">Bebés</th>
          <th>Plato</th>
          <th>Restricciones</th>
          {conContacto && <th>Contacto</th>}
          {titulo('fecha', 'Reservó')}
          <th>Pagos</th>
          {conImportes && <th className="text-right">Adeudado</th>}
        </tr>
      </thead>
      <tbody>
        {filas.map((r) => (
          <tr key={r.id} onClick={() => onElegir(r)} className="cursor-pointer border-b border-slate-100 align-top hover:bg-slate-50 [&>td]:px-2.5 [&>td]:py-2.5">
            <td>
              {r.mesas.length ? (
                <span
                  className="inline-block whitespace-nowrap rounded-md border px-2 py-0.5 font-semibold"
                  title={COLOR_PAGO[r.estadoPago].nombre}
                  style={{ background: COLOR_PAGO[r.estadoPago].relleno, borderColor: COLOR_PAGO[r.estadoPago].borde, color: COLOR_PAGO[r.estadoPago].texto }}
                >
                  {r.mesas.map((m) => m.nombre).join(' + ')}
                  {r.eligioMesa && <span title="Eligió la mesa"> ★</span>}
                </span>
              ) : (
                <span className="text-xs text-slate-400">{r.cancelada ? 'Cancelada' : 'Sin mesa'}</span>
              )}
            </td>
            <td>
              <button type="button" className="text-left font-medium hover:underline">{nombreCompleto(r)}</button>
              {r.observaciones && <p className="max-w-[14rem] text-xs text-slate-500">{r.observaciones}</p>}
            </td>
            <td className="ax-num text-right">{r.adultos}</td>
            <td className="ax-num text-right">{r.menores || ''}</td>
            <td className="ax-num text-right">{r.bebes || ''}</td>
            <td className="whitespace-nowrap">{textoPlatos(r).split(' · ').map((x) => <p key={x}>{x}</p>)}</td>
            <td className="max-w-[12rem] whitespace-pre-line break-words">{r.restricciones}</td>
            {conContacto && <td className="max-w-[13rem] whitespace-pre-line break-words">{r.contacto}</td>}
            <td className="ax-num">{fechaDM(r.fechaReserva)}</td>
            <td className="whitespace-nowrap text-xs">
              {r.pagos.map((p) => (
                <div key={p.id}>
                  {fechaDM(p.fecha)} {p.importe != null && <b className="ax-num">{pesos(p.importe)}</b>}
                  {p.constancia && conImportes && (
                    <a href={verConstancia(p.id)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} aria-label="Ver la constancia" title="Ver la constancia" className="ml-1 inline-block align-text-bottom text-sky-700">
                      <Paperclip className="h-3.5 w-3.5" />
                    </a>
                  )}
                  <p className="text-slate-500">{textoForma(p.forma)}, {textoTurno(p.turno).toLowerCase()}</p>
                </div>
              ))}
              {!r.pagos.length && <span className="text-slate-400">Sin pagos</span>}
            </td>
            {conImportes && (
              <td className={cn('ax-num whitespace-nowrap text-right font-semibold', r.saldo! > 0 ? 'text-red-600' : 'text-emerald-700')}>
                {r.saldo! < 0 ? `A favor ${pesos(-r.saldo!)}` : r.saldo ? pesos(r.saldo) : 'Pagada'}
                <p className="text-xs font-normal text-slate-500">de {pesos(r.total!)}</p>
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
