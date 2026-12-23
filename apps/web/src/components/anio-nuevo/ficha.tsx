'use client'

import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ArrowRightLeft, ChevronDown, Loader2, Minus, Paperclip, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Campo, SelectSimple, avisarError, claseSelect, claseTextarea, enviar } from '@/components/eventos/comunes'
import { pesos } from '@/components/dashboard/inicio'
import { useUser } from '@/hooks/use-user'
import { cn } from '@/lib/utils'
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
  textoPlatos,
  textoTurno,
  turnoActual,
  type DatosAnioNuevo,
  type ReservaFiesta,
} from '@/lib/anio-nuevo/comun'
import { Historial } from './actividad'
import { ElegirConstancia, llevaConstancia, subirConstancia, verConstancia } from './constancia'
import { CLAVE } from './datos'

function Contador({ etiqueta, nota, valor, onChange, disabled }: { etiqueta: string; nota?: string | undefined; valor: number; onChange: (n: number) => void; disabled: boolean }) {
  const boton = 'grid h-11 w-12 shrink-0 place-items-center text-slate-500 sm:h-10 sm:w-9 hover:text-slate-900 disabled:opacity-30'
  return (
    <div className="flex items-center gap-3 sm:block">
      <span className="flex-1 text-[15px] sm:mb-1 sm:block sm:text-xs sm:font-medium sm:text-slate-500">
        {etiqueta}
        {nota && <span className="block text-xs text-slate-400 sm:hidden">{nota}</span>}
      </span>
      <div className="flex w-40 items-center rounded-xl border border-slate-200 bg-white sm:w-auto sm:rounded-md">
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
      {nota && <span className="mt-1 hidden text-[11px] text-slate-400 sm:block">{nota}</span>}
    </div>
  )
}

/**
 * Grupo de datos. En el celular se pliega mostrando un resumen, así lo
 * indispensable entra en una pantalla; en la compu está siempre abierto.
 */
function Grupo({ titulo, resumen, abierto: inicial = false, children }: { titulo: string; resumen: string; abierto?: boolean; children: React.ReactNode }) {
  const [abierto, setAbierto] = useState(inicial)
  return (
    <section className="max-sm:rounded-xl max-sm:border max-sm:border-slate-200">
      <button type="button" onClick={() => setAbierto((v) => !v)} aria-expanded={abierto} className="flex min-h-12 w-full items-center gap-3 px-3 text-left sm:hidden">
        <span className="font-medium">{titulo}</span>
        <span className="min-w-0 flex-1 truncate text-right text-sm text-slate-500">{resumen}</span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-slate-400 transition-transform', abierto && 'rotate-180')} />
      </button>
      <div className={cn('space-y-5 max-sm:border-t max-sm:border-slate-100 max-sm:p-3', !abierto && 'max-sm:hidden')}>{children}</div>
    </section>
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
  const puede = canEdit(SECCION.ANIO_NUEVO_RESERVAS) && !r?.cancelada
  const cobra = canEdit(SECCION.ANIO_NUEVO_COBROS) && !r?.cancelada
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
  const [elegido, setArchivo] = useState<File | null>(null)
  // Si después cambia a efectivo, la constancia no va.
  const archivo = llevaConstancia(pago.forma) ? elegido : null
  const pagoAMedias = pago.importe.trim() !== '' || archivo !== null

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

  /** El pago ya quedó guardado: si esto falla se avisa, y se adjunta después. */
  const adjuntar = async (pagoId: string | undefined, a: File | null) => {
    if (!a || !pagoId) return
    try {
      await subirConstancia(pagoId, a)
    } catch (e) {
      toast.error(`El pago quedó registrado, pero sin la constancia: ${(e as Error).message}. Adjuntala desde la lista de pagos de la reserva.`, { duration: 12_000 })
    }
  }

  const guardar = useMutation({
    mutationFn: async () => {
      if (r) return enviar('/api/anio-nuevo/reservas', 'PATCH', { id: r.id, version, ...f })
      const creada: { pagoIds?: string[] } = await enviar('/api/anio-nuevo/reservas', 'POST', { ...f, pagos: pago.importe.trim() ? [pago] : [] })
      await adjuntar(creada.pagoIds?.[0], archivo)
    },
    onSuccess: async () => {
      await refrescar()
      toast.success(r ? 'Reserva guardada' : 'Reserva cargada')
      onCerrar()
    },
    onError: avisarError,
  })
  const cobrar = useMutation({
    mutationFn: async () => {
      const p: { id?: string } = await enviar('/api/anio-nuevo/pagos', 'POST', { reservaId: r!.id, ...pago })
      await adjuntar(p.id, archivo)
    },
    onSuccess: async () => {
      await refrescar()
      qc.invalidateQueries({ queryKey: ['anio-nuevo-actividad'] })
      setPago(pagoVacio())
      setArchivo(null)
      toast.success('Pago registrado')
    },
    onError: avisarError,
  })
  const agregar = useMutation({
    mutationFn: (x: { pago: string; archivo: File }) => subirConstancia(x.pago, x.archivo),
    onSuccess: async () => {
      await refrescar()
      qc.invalidateQueries({ queryKey: ['anio-nuevo-actividad'] })
      toast.success('Constancia guardada')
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
  const ocupado = guardar.isPending || cobrar.isPending || agregar.isPending || anular.isPending || cancelar.isPending

  const cerrar = () => {
    if (ocupado) return
    if ((tocado || pagoAMedias) && !window.confirm('Hay datos sin guardar. ¿Cerrar igual?')) return
    onCerrar()
  }

  const enviarForm = (e: React.FormEvent) => {
    e.preventDefault()
    if (!puede || ocupado) return
    // Un importe escrito y no registrado se perdería sin que nadie lo note.
    if (r && pagoAMedias) return void toast.error('Tenés un pago sin registrar: tocá "Registrar pago", o borrá el importe y la constancia')
    if (!r && archivo && !pago.importe.trim()) return void toast.error('Adjuntaste una constancia: poné también el importe de la seña')
    const cambioMesa = r && [...f.mesaIds].sort().join() !== r.mesas.map((m) => m.id).sort().join()
    if (cambioMesa && r.eligioMesa && !window.confirm(`${nombreCompleto(r)} eligió la mesa ${r.mesas.map((m) => m.nombre).join(' + ')}. ¿Cambiarla igual?`)) return
    guardar.mutate()
  }

  return (
    <Sheet open onOpenChange={(v) => !v && cerrar()}>
      <SheetContent className="flex !h-dvh w-full flex-col gap-0 p-0 data-[state=open]:!duration-200 sm:max-w-xl"
        // Al abrir una reserva para mirarla no tiene que saltar el teclado.
        onOpenAutoFocus={(e) => r && e.preventDefault()}
      >
        <SheetHeader className="space-y-0.5 border-b border-slate-200 px-4 py-3 pr-12 text-left sm:px-5 sm:py-4">
          <SheetTitle>{r ? nombreCompleto(r) : 'Nueva reserva'}</SheetTitle>
          <SheetDescription>
            {r?.cancelada
              ? 'Cancelada'
              : r
                ? [r.creadaPor && `Cargada por ${r.creadaPor}`, r.modificadaPor && `última modificación de ${r.modificadaPor}`].filter(Boolean).join(' · ') || 'Reserva'
                : `${datos.fiesta.nombre}, 31 de diciembre`}
          </SheetDescription>
        </SheetHeader>

        <form onSubmit={enviarForm} className="flex min-h-0 flex-1 flex-col max-sm:[&_input:not([type=checkbox])]:text-base max-sm:[&_input:not([type=checkbox])]:h-11 max-sm:[&_select]:h-11 max-sm:[&_select]:text-base max-sm:[&_textarea]:text-base">
          <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 sm:space-y-5 sm:px-5">
            <div className="grid grid-cols-2 gap-3">
              <Campo etiqueta="Apellido">
                <Input value={f.apellido} disabled={!puede} autoFocus={!r} maxLength={100} onChange={(e) => poner({ apellido: mayusculas(e.target.value) })} />
              </Campo>
              <Campo etiqueta="Nombre">
                <Input value={f.nombre} disabled={!puede} maxLength={100} onChange={(e) => poner({ nombre: mayusculas(e.target.value) })} />
              </Campo>
            </div>

            <div className="grid gap-2 sm:grid-cols-3 sm:gap-3">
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
                  <input type="checkbox" checked={f.eligioMesa} disabled={!puede} onChange={(e) => poner({ eligioMesa: e.target.checked })} className="h-5 w-5 accent-slate-900 sm:h-4 sm:w-4" />
                  Eligió mesa
                  <span className="text-xs text-slate-400">No mover sin consultarle</span>
                </label>
                {r && puede && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      if ((tocado || pagoAMedias) && !window.confirm('Hay datos sin guardar. ¿Seguir sin guardarlos?')) return
                      onMover()
                    }}
                  >
                    <ArrowRightLeft className="h-4 w-4" /> {r.mesas.length ? 'Mover a otra mesa' : 'Elegir en el plano'}
                  </Button>
                )}
              </div>
            </div>

            <Grupo titulo="Platos y restricciones" resumen={[f.adultos ? textoPlatos(f) : '', f.restricciones.trim()].filter(Boolean).join(' · ')}>
            <div>
              <div className="grid gap-2 sm:grid-cols-2 sm:gap-3">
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
                      className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs capitalize max-sm:py-2 max-sm:text-sm text-slate-600 hover:bg-slate-50"
                    >
                      + {x.texto}
                    </button>
                  ))}
                </div>
              )}
            </div>

            </Grupo>

            <Campo etiqueta="Contacto">
              <textarea value={f.contacto} disabled={!puede} maxLength={2000} placeholder="Teléfono, email, Instagram…" onChange={(e) => poner({ contacto: e.target.value })} className={claseTextarea} />
            </Campo>

            <Grupo titulo="Fecha y observaciones" resumen={[fechaDM(f.fechaReserva), f.observaciones].filter(Boolean).join(' · ')}>
            <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
              <Campo etiqueta="Fecha de reserva">
                <Input type="date" value={f.fechaReserva} disabled={!puede} onChange={(e) => poner({ fechaReserva: e.target.value })} />
              </Campo>
              <Campo etiqueta="Observaciones">
                <Input value={f.observaciones} disabled={!puede} maxLength={2000} onChange={(e) => poner({ observaciones: e.target.value })} />
              </Campo>
            </div>

            </Grupo>

            <Grupo titulo={r ? 'Pagos' : 'Seña'} abierto={!!r} resumen={r ? `${r.pagos.length || 'Sin'} pagos` : pago.importe.trim() ? `$ ${pago.importe}` : 'Opcional'}>
            <div className="space-y-3 sm:border-t sm:border-slate-200 sm:pt-4">
              <h3 className="hidden text-sm font-semibold sm:block">Pagos</h3>
              {r && r.pagos.length > 0 && (
                <ul className="divide-y divide-slate-100 rounded-md border border-slate-200 text-sm">
                  {r.pagos.map((p) => (
                    <li key={p.id} className="flex items-center gap-3 px-3 py-2">
                      <div className="min-w-0 flex-1">
                        <p>
                          {fechaDM(p.fecha)} · {textoForma(p.forma)} · {textoTurno(p.turno)}
                        </p>
                        {llevaConstancia(p.forma) && (
                          <p className="flex flex-wrap gap-x-3 text-xs">
                            {p.constancia && datos.verImportes && (
                              <a href={verConstancia(p.id)} target="_blank" rel="noreferrer" className="py-1 font-medium text-sky-700 hover:underline">
                                Ver constancia
                              </a>
                            )}
                            {cobra && (
                              <ElegirConstancia disabled={ocupado} onElegir={(a) => agregar.mutate({ pago: p.id, archivo: a })} className="py-1 text-slate-500 hover:text-slate-900">
                                {agregar.isPending && agregar.variables?.pago === p.id ? 'Subiendo…' : p.constancia ? 'Cambiar' : 'Adjuntar constancia'}
                              </ElegirConstancia>
                            )}
                          </p>
                        )}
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
                <div
                  className="space-y-3 rounded-md bg-slate-50 p-3"
                  // Una captura copiada (de WhatsApp Web, por ejemplo) se pega directo.
                  onPaste={(e) => {
                    const a = e.clipboardData.files[0]
                    if (!a || !llevaConstancia(pago.forma) || !/^(image\/|application\/pdf)/.test(a.type)) return
                    e.preventDefault()
                    setArchivo(a)
                  }}
                >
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
                  {llevaConstancia(pago.forma) &&
                    (archivo ? (
                      <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 py-1 pl-3 pr-1 text-sm text-emerald-900">
                        <Paperclip className="h-4 w-4 shrink-0" />
                        <span className="min-w-0 flex-1 truncate">{archivo.name}</span>
                        <button type="button" onClick={() => setArchivo(null)} aria-label="Sacar la constancia" className="grid h-9 w-9 shrink-0 place-items-center">
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <ElegirConstancia
                        disabled={ocupado}
                        onElegir={setArchivo}
                        className="h-11 w-full justify-center rounded-xl border border-dashed border-slate-300 bg-white text-sm text-slate-600 hover:border-slate-400"
                      >
                        Adjuntar constancia (opcional)
                      </ElegirConstancia>
                    ))}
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
            </div>
            </Grupo>

            {r && <Historial reservaId={r.id} />}

            {r && canEdit(SECCION.ANIO_NUEVO_RESERVAS) && (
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

          <div className="flex items-center gap-3 border-t border-slate-200 bg-white px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:gap-4 sm:px-5">
            {datos.verImportes && (
              <div className="flex flex-1 gap-4 whitespace-nowrap text-sm sm:gap-5">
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
              <Button type="submit" className="ml-auto max-sm:h-12 max-sm:px-6 max-sm:text-base" disabled={ocupado || !f.apellido.trim() || personas === 0}>
                {guardar.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Guardar
              </Button>
            )}
          </div>
        </form>
      </SheetContent>
    </Sheet>
  )
}
