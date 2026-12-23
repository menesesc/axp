'use client'

import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ArrowRightLeft, Loader2, Minus, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Campo, SelectSimple, avisarError, claseSelect, claseTextarea, enviar } from '@/components/eventos/comunes'
import { pesos } from '@/components/dashboard/inicio'
import { useUser } from '@/hooks/use-user'
import { parsearMonto } from '@/lib/eventos/constantes'
import { SECCION } from '@/lib/permisos'
import {
  FORMAS_PAGO,
  RESTRICCIONES,
  TURNOS,
  fechaDM,
  hoyAR,
  mayusculas,
  nombreCompleto,
  ocupar,
  sinPlato,
  sumarRestriccion,
  textoForma,
  textoTurno,
  turnoActual,
  type DatosAnioNuevo,
  type ReservaFiesta,
} from '@/lib/anio-nuevo/comun'
import { Historial } from './actividad'
import { CLAVE } from './datos'

function Contador({ etiqueta, nota, valor, onChange, disabled }: { etiqueta: string; nota?: string | undefined; valor: number; onChange: (n: number) => void; disabled: boolean }) {
  const boton = 'grid h-10 w-9 shrink-0 place-items-center text-slate-500 hover:text-slate-900 disabled:opacity-30'
  return (
    <div>
      <span className="mb-1 block text-xs font-medium text-slate-500">{etiqueta}</span>
      <div className="flex items-center rounded-md border border-slate-200 bg-white">
        <button type="button" className={boton} disabled={disabled || valor <= 0} onClick={() => onChange(valor - 1)} aria-label={`Menos ${etiqueta}`}>
          <Minus className="h-4 w-4" />
        </button>
        <input
          inputMode="numeric"
          value={valor}
          disabled={disabled}
          onFocus={(e) => e.target.select()}
          onChange={(e) => onChange(Math.min(500, Number(e.target.value.replace(/\D/g, '')) || 0))}
          className="ax-num w-full min-w-0 bg-transparent text-center text-sm font-semibold outline-none"
          aria-label={etiqueta}
        />
        <button type="button" className={boton} disabled={disabled} onClick={() => onChange(valor + 1)} aria-label={`Más ${etiqueta}`}>
          <Plus className="h-4 w-4" />
        </button>
      </div>
      {nota && <span className="mt-1 block text-[11px] text-slate-400">{nota}</span>}
    </div>
  )
}

const pagoVacio = () => ({ importe: '', fecha: hoyAR(), forma: 'TRANSFERENCIA', turno: turnoActual(), nota: '' })

/** Alta y edición de una reserva, con sus mesas y sus pagos. */
export function FichaReserva({
  datos,
  reserva: r,
  mesaInicial,
  onCerrar,
  onMover,
}: {
  datos: DatosAnioNuevo
  reserva: ReservaFiesta | null
  mesaInicial: string | null
  onCerrar: () => void
  /** Pasa a elegir la mesa nueva tocando el plano. */
  onMover: () => void
}) {
  const { canEdit } = useUser()
  const puede = canEdit(SECCION.EVENTOS_RESERVAS) && !r?.cancelada
  const cobra = canEdit(SECCION.EVENTOS_COBROS) && !r?.cancelada
  const qc = useQueryClient()

  // La versión que se abrió: si otra persona guarda en el medio, el servidor avisa.
  const [version] = useState(r?.version)
  const [f, setF] = useState(() => ({
    apellido: r?.apellido ?? '',
    nombre: r?.nombre ?? '',
    adultos: r?.adultos ?? 2,
    menores: r?.menores ?? 0,
    bebes: r?.bebes ?? 0,
    salmon: r?.salmon ?? 0,
    cordero: r?.cordero ?? 0,
    contacto: r?.contacto ?? '',
    restricciones: r?.restricciones ?? '',
    observaciones: r?.observaciones ?? '',
    fechaReserva: r?.fechaReserva ?? hoyAR(),
    eligioMesa: r?.eligioMesa ?? false,
    mesaIds: r ? r.mesas.map((m) => m.id) : mesaInicial ? [mesaInicial] : [],
  }))
  const [tocado, setTocado] = useState(false)
  const poner = (c: Partial<typeof f>) => {
    setF((x) => ({ ...x, ...c }))
    setTocado(true)
  }
  const [pago, setPago] = useState(pagoVacio)
  const ponerPago = (c: Partial<typeof pago>) => setPago((x) => ({ ...x, ...c }))

  const ocupadas = ocupar(datos)
  const elegidas = f.mesaIds.flatMap((id) => datos.mesas.find((m) => m.id === id) ?? [])
  const lugares = elegidas.reduce((s, m) => s + m.capacidad, 0)
  const personas = f.adultos + f.menores
  const total = f.adultos * (r?.precioAdulto ?? datos.fiesta.precioAdulto) + f.menores * (r?.precioMenor ?? datos.fiesta.precioMenor)
  const importeNuevo = parsearMonto(pago.importe) ?? 0
  const pagado = (r?.pagado ?? 0) + (r ? 0 : importeNuevo)
  const saldo = total - pagado
  const falta = sinPlato(f)

  const refrescar = () => qc.invalidateQueries({ queryKey: CLAVE })

  const guardar = useMutation({
    mutationFn: () => {
      if (r) return enviar('/api/anio-nuevo/reservas', 'PATCH', { id: r.id, version, ...f })
      return enviar('/api/anio-nuevo/reservas', 'POST', { ...f, pagos: pago.importe.trim() ? [pago] : [] })
    },
    onSuccess: async () => {
      await refrescar()
      toast.success(r ? 'Reserva guardada' : 'Reserva cargada')
      onCerrar()
    },
    onError: avisarError,
  })
  const cobrar = useMutation({
    mutationFn: () => enviar('/api/anio-nuevo/pagos', 'POST', { reservaId: r!.id, ...pago }),
    onSuccess: async () => {
      await refrescar()
      setPago(pagoVacio())
      toast.success('Pago registrado')
    },
    onError: avisarError,
  })
  const anular = useMutation({
    mutationFn: (id: string) => enviar(`/api/anio-nuevo/pagos?id=${id}`, 'DELETE'),
    onSuccess: async () => {
      await refrescar()
      toast.success('Pago anulado')
    },
    onError: avisarError,
  })
  const cancelar = useMutation({
    mutationFn: (cancelada: boolean) => enviar('/api/anio-nuevo/reservas', 'PATCH', { id: r!.id, cancelada }),
    onSuccess: async (_, cancelada) => {
      await refrescar()
      toast.success(cancelada ? 'Reserva cancelada: la mesa quedó libre' : 'Reserva reactivada. Asignale una mesa.')
      onCerrar()
    },
    onError: avisarError,
  })
  const ocupado = guardar.isPending || cobrar.isPending || anular.isPending || cancelar.isPending

  const cerrar = () => {
    if (ocupado) return
    if ((tocado || pago.importe.trim()) && !window.confirm('Hay datos sin guardar. ¿Cerrar igual?')) return
    onCerrar()
  }

  const enviarForm = (e: React.FormEvent) => {
    e.preventDefault()
    if (!puede || ocupado) return
    // Un importe escrito y no registrado se perdería sin que nadie lo note.
    if (r && pago.importe.trim()) return void toast.error('Tenés un pago sin registrar: tocá "Registrar pago" o borrá el importe')
    const cambioMesa = r && [...f.mesaIds].sort().join() !== r.mesas.map((m) => m.id).sort().join()
    if (cambioMesa && r.eligioMesa && !window.confirm(`${nombreCompleto(r)} eligió la mesa ${r.mesas.map((m) => m.nombre).join(' + ')}. ¿Cambiarla igual?`)) return
    guardar.mutate()
  }

  return (
    <Sheet open onOpenChange={(v) => !v && cerrar()}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-xl">
        <SheetHeader className="border-b border-slate-200 px-5 py-4 pr-12 text-left">
          <SheetTitle>{r ? nombreCompleto(r) : 'Nueva reserva'}</SheetTitle>
          <SheetDescription>
            {r?.cancelada
              ? 'Cancelada'
              : r
                ? [r.creadaPor && `Cargada por ${r.creadaPor}`, r.modificadaPor && `última modificación de ${r.modificadaPor}`].filter(Boolean).join(' · ') || 'Reserva'
                : `${datos.fiesta.nombre}, 31 de diciembre`}
          </SheetDescription>
        </SheetHeader>

        <form onSubmit={enviarForm} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
            <div className="grid grid-cols-2 gap-3">
              <Campo etiqueta="Apellido">
                <Input value={f.apellido} disabled={!puede} autoFocus={!r} maxLength={100} onChange={(e) => poner({ apellido: mayusculas(e.target.value) })} />
              </Campo>
              <Campo etiqueta="Nombre">
                <Input value={f.nombre} disabled={!puede} maxLength={100} onChange={(e) => poner({ nombre: mayusculas(e.target.value) })} />
              </Campo>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <Contador etiqueta="Adultos" valor={f.adultos} disabled={!puede} onChange={(adultos) => poner({ adultos })} nota={datos.verImportes ? pesos(r?.precioAdulto ?? datos.fiesta.precioAdulto) : undefined} />
              <Contador etiqueta="Menores de 12" valor={f.menores} disabled={!puede} onChange={(menores) => poner({ menores })} nota={datos.verImportes ? pesos(r?.precioMenor ?? datos.fiesta.precioMenor) : undefined} />
              <Contador etiqueta="Bebés" valor={f.bebes} disabled={!puede} onChange={(bebes) => poner({ bebes })} nota="Sin cargo" />
            </div>

            <div>
              <span className="mb-1 block text-xs font-medium text-slate-500">Mesa</span>
              <div className="flex flex-wrap items-center gap-2">
                {elegidas.map((m) => (
                  <span key={m.id} className="inline-flex h-10 items-center gap-1.5 rounded-md bg-slate-900 pl-3 pr-2 text-sm font-semibold text-white">
                    {m.nombre}
                    {puede && (
                      <button type="button" onClick={() => poner({ mesaIds: f.mesaIds.filter((x) => x !== m.id) })} aria-label={`Sacar la mesa ${m.nombre}`} className="opacity-70 hover:opacity-100">
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </span>
                ))}
                {puede && (
                  <select
                    value=""
                    aria-label="Agregar mesa"
                    onChange={(e) => e.target.value && poner({ mesaIds: [...f.mesaIds, e.target.value] })}
                    className={`${claseSelect} !w-auto`}
                  >
                    <option value="">{elegidas.length ? 'Sumar otra mesa…' : 'Elegir mesa…'}</option>
                    {datos.sectores.map((s) => (
                      <optgroup key={s.id} label={s.nombre}>
                        {datos.mesas
                          .filter((m) => m.sectorId === s.id && !f.mesaIds.includes(m.id) && (!ocupadas.has(m.id) || ocupadas.get(m.id)!.reserva.id === r?.id))
                          .map((m) => (
                            <option key={m.id} value={m.id}>
                              Mesa {m.nombre} ({m.capacidad} lugares)
                            </option>
                          ))}
                      </optgroup>
                    ))}
                  </select>
                )}
              </div>
              {elegidas.length > 0 && lugares < personas && (
                <p className="mt-1 text-xs text-amber-700">Son {personas} y {elegidas.length === 1 ? 'la mesa tiene' : 'las mesas suman'} {lugares} lugares.</p>
              )}
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <input type="checkbox" checked={f.eligioMesa} disabled={!puede} onChange={(e) => poner({ eligioMesa: e.target.checked })} className="h-4 w-4 accent-slate-900" />
                  Eligió mesa
                  <span className="text-xs text-slate-400">No mover sin consultarle</span>
                </label>
                {r && puede && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      if ((tocado || pago.importe.trim()) && !window.confirm('Hay datos sin guardar. ¿Seguir sin guardarlos?')) return
                      onMover()
                    }}
                  >
                    <ArrowRightLeft className="h-4 w-4" /> {r.mesas.length ? 'Mover a otra mesa' : 'Elegir en el plano'}
                  </Button>
                )}
              </div>
            </div>

            <div>
              <div className="grid grid-cols-2 gap-3">
                <Contador etiqueta="Salmón" valor={f.salmon} disabled={!puede} onChange={(salmon) => poner({ salmon })} />
                <Contador etiqueta="Cordero" valor={f.cordero} disabled={!puede} onChange={(cordero) => poner({ cordero })} />
              </div>
              {f.salmon + f.cordero > personas ? (
                <p className="mt-1 text-xs text-red-600">Hay más platos elegidos que personas.</p>
              ) : (
                falta > 0 && <p className="mt-1 text-xs text-slate-500">{falta} a definir. Se puede completar después.</p>
              )}
            </div>

            <div>
              <Campo etiqueta="Restricciones alimentarias">
                <textarea value={f.restricciones} disabled={!puede} maxLength={2000} onChange={(e) => poner({ restricciones: e.target.value })} className={claseTextarea} />
              </Campo>
              {puede && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {RESTRICCIONES.map((x, i) => (
                    <button
                      key={x.texto}
                      type="button"
                      onClick={() => poner({ restricciones: sumarRestriccion(f.restricciones, i) })}
                      className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs capitalize text-slate-600 hover:bg-slate-50"
                    >
                      + {x.texto}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <Campo etiqueta="Contacto">
              <textarea value={f.contacto} disabled={!puede} maxLength={2000} placeholder="Teléfono, email, Instagram…" onChange={(e) => poner({ contacto: e.target.value })} className={claseTextarea} />
            </Campo>

            <div className="grid grid-cols-[10rem_1fr] gap-3">
              <Campo etiqueta="Fecha de reserva">
                <Input type="date" value={f.fechaReserva} disabled={!puede} onChange={(e) => poner({ fechaReserva: e.target.value })} />
              </Campo>
              <Campo etiqueta="Observaciones">
                <Input value={f.observaciones} disabled={!puede} maxLength={2000} onChange={(e) => poner({ observaciones: e.target.value })} />
              </Campo>
            </div>

            <section className="space-y-3 border-t border-slate-200 pt-4">
              <h3 className="text-sm font-semibold">Pagos</h3>
              {r && r.pagos.length > 0 && (
                <ul className="divide-y divide-slate-100 rounded-md border border-slate-200 text-sm">
                  {r.pagos.map((p) => (
                    <li key={p.id} className="flex items-center gap-3 px-3 py-2">
                      <div className="min-w-0 flex-1">
                        <p>
                          {fechaDM(p.fecha)} · {textoForma(p.forma)} · {textoTurno(p.turno)}
                        </p>
                        {(p.nota || p.cargadoPor) && <p className="truncate text-xs text-slate-400">{[p.nota, p.cargadoPor].filter(Boolean).join(' · ')}</p>}
                      </div>
                      {p.importe != null && <span className="ax-num font-semibold">{pesos(p.importe)}</span>}
                      {cobra && (
                        <button
                          type="button"
                          disabled={ocupado}
                          onClick={() => window.confirm('¿Anular este pago?') && anular.mutate(p.id)}
                          className="text-xs text-red-600 hover:underline disabled:opacity-40"
                        >
                          Anular
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {r && r.pagos.length === 0 && <p className="text-sm text-slate-500">Todavía no pagó nada.</p>}

              {cobra && (
                <div className="space-y-3 rounded-md bg-slate-50 p-3">
                  <div className="grid grid-cols-2 gap-3">
                    <Campo etiqueta={r ? 'Importe' : 'Importe de la seña (opcional)'}>
                      <Input inputMode="decimal" value={pago.importe} placeholder="0" onChange={(e) => ponerPago({ importe: e.target.value })} />
                    </Campo>
                    <Campo etiqueta="Fecha">
                      <Input type="date" value={pago.fecha} onChange={(e) => ponerPago({ fecha: e.target.value })} />
                    </Campo>
                    <Campo etiqueta="Forma de pago">
                      <SelectSimple value={pago.forma} onChange={(forma) => ponerPago({ forma })} opciones={FORMAS_PAGO} />
                    </Campo>
                    <Campo etiqueta="Turno">
                      <SelectSimple value={pago.turno} onChange={(turno) => ponerPago({ turno })} opciones={TURNOS} />
                    </Campo>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {datos.verImportes && (r ? r.saldo ?? 0 : total) > 0 && (
                      <Button type="button" size="sm" variant="outline" onClick={() => ponerPago({ importe: String(Math.round(total - (r?.pagado ?? 0))) })}>
                        Poner el total adeudado
                      </Button>
                    )}
                    {r && (
                      <Button type="button" size="sm" disabled={ocupado || !pago.importe.trim()} onClick={() => cobrar.mutate()}>
                        {cobrar.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Registrar pago
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </section>

            {r && <Historial reservaId={r.id} />}

            {r && canEdit(SECCION.EVENTOS_RESERVAS) && (
              <button
                type="button"
                disabled={ocupado}
                onClick={() => {
                  if (r.cancelada) return cancelar.mutate(false)
                  const aviso = r.pagos.length ? '\n\nTiene pagos cargados: quedan registrados en la reserva cancelada.' : ''
                  if (window.confirm(`¿Cancelar la reserva de ${nombreCompleto(r)}? La mesa queda libre.${aviso}`)) cancelar.mutate(true)
                }}
                className="text-sm text-red-600 hover:underline disabled:opacity-40"
              >
                {r.cancelada ? 'Reactivar la reserva' : 'Cancelar la reserva'}
              </button>
            )}
          </div>

          <div className="flex items-center gap-4 border-t border-slate-200 bg-white px-5 py-3">
            {datos.verImportes && (
              <div className="flex flex-1 gap-5 text-sm">
                <div>
                  <p className="text-xs text-slate-500">Total</p>
                  <p className="ax-num font-semibold">{pesos(total)}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">{saldo < 0 ? 'A favor' : 'Adeudado'}</p>
                  <p className={`ax-num font-semibold ${saldo > 0 ? 'text-red-600' : 'text-emerald-700'}`}>{pesos(Math.abs(saldo))}</p>
                </div>
              </div>
            )}
            {puede && (
              <Button type="submit" className="ml-auto" disabled={ocupado || !f.apellido.trim() || personas === 0}>
                {guardar.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                {r ? 'Guardar cambios' : 'Cargar reserva'}
              </Button>
            )}
          </div>
        </form>
      </SheetContent>
    </Sheet>
  )
}
