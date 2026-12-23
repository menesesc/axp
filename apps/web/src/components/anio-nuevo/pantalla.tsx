'use client'

import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import Link from 'next/link'
import type { Route } from 'next'
import { History, Loader2, MoreHorizontal, Pencil, Printer, Share2 } from 'lucide-react'
import { DashboardLayout } from '@/components/layout/dashboard-layout'
import { Escena } from '@/components/layout/escenas'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { pesos } from '@/components/dashboard/inicio'
import { avisarError, enviar } from '@/components/eventos/comunes'
import { useUser } from '@/hooks/use-user'
import { SECCION } from '@/lib/permisos'
import { nombreCompleto } from '@/lib/anio-nuevo/comun'
import { CompartirLink, PanelActividad } from './actividad'
import { AvisoCopia, CLAVE, useAnioNuevo } from './datos'
import { FichaReserva } from './ficha'
import { Resumen } from './graficos'
import { VistaSalon } from './vista-salon'

const icono = 'grid h-11 w-10 shrink-0 place-items-center rounded-xl text-slate-600 hover:bg-slate-100'

/**
 * El plano o la tabla ocupan todo lo que hay. En el celular no queda más que
 * eso, el buscador y el botón de reservar: igual que el link de sólo lectura.
 */
export function PantallaAnioNuevo() {
  const { canEdit } = useUser()
  const puede = canEdit(SECCION.ANIO_NUEVO_RESERVAS)
  const { data, error, isLoading } = useAnioNuevo()
  const [ficha, setFicha] = useState<{ id: string | null; mesa: string | null } | null>(null)
  const [panel, setPanel] = useState(false)
  const [compartiendo, setCompartiendo] = useState(false)
  // Mover una reserva: se eligen las mesas nuevas tocando el plano.
  const [mudanza, setMudanza] = useState<{ id: string; mesas: string[] } | null>(null)
  const qc = useQueryClient()

  const reservas = data?.reservas ?? []
  const abierta = ficha?.id ? reservas.find((r) => r.id === ficha.id) : undefined
  const seMuda = mudanza ? reservas.find((r) => r.id === mudanza.id) : undefined
  const mover = useMutation({
    mutationFn: () => enviar('/api/anio-nuevo/reservas', 'PATCH', { id: mudanza!.id, mover: mudanza!.mesas, forzar: true }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: CLAVE })
      toast.success('Reserva movida')
      setMudanza(null)
    },
    onError: avisarError,
  })
  const confirmarMudanza = () => {
    if (!seMuda) return
    if (seMuda.eligioMesa && !window.confirm(`${nombreCompleto(seMuda)} eligió la mesa ${seMuda.mesas.map((m) => m.nombre).join(' + ')}. ¿Moverla igual?`)) return
    mover.mutate()
  }
  const destino = (mudanza?.mesas ?? []).flatMap((id) => data?.mesas.find((m) => m.id === id) ?? [])
  const lugares = destino.reduce((n, m) => n + m.capacidad, 0)
  const sentados = seMuda ? seMuda.adultos + seMuda.menores : 0

  return (
    <DashboardLayout>
      <div className="flex flex-col gap-3 max-lg:-mx-4 max-lg:-my-6 max-lg:h-[calc(100dvh-4rem)] sm:max-lg:-mx-6 lg:-my-3 lg:h-[calc(100dvh-5.5rem)] lg:min-h-[44rem]">
        <header className="flex shrink-0 items-center justify-between gap-4 max-lg:sr-only">
          <div className="min-w-0">
            <h1 className="ax-display text-[1.7rem] font-semibold leading-tight text-[var(--texto)]">Reservas de Año Nuevo</h1>
            {data && (
              <p className="truncate text-[15px] text-[var(--sec)]">
                Adultos {pesos(data.fiesta.precioAdulto)}, menores de 12 {pesos(data.fiesta.precioMenor)}, bebés sin cargo.
              </p>
            )}
          </div>
          <div className="relative -my-3 h-24 w-32 shrink-0" aria-hidden>
            <Escena nombre="brindis" />
          </div>
        </header>

        {isLoading && <Loader2 className="m-auto h-6 w-6 animate-spin text-slate-300" />}
        {error && !data && <p className="ax-card m-4 p-5 text-sm text-red-600">{error.message}</p>}

        {data && (
          <>
            {data.copiaDe && (
              <div className="shrink-0 max-lg:px-2 max-lg:pt-2">
                <AvisoCopia copiaDe={data.copiaDe} />
              </div>
            )}
            <div className="hidden lg:block">
              <Resumen datos={data} />
            </div>
            <div className="min-h-0 flex-1">
              <VistaSalon
                datos={data}
                onReserva={(id) => setFicha({ id, mesa: null })}
                onLibre={puede ? (mesa) => setFicha({ id: null, mesa }) : undefined}
                onNueva={puede ? () => setFicha({ id: null, mesa: null }) : undefined}
                mudanza={mudanza && seMuda ? { reservaId: mudanza.id, mesas: mudanza.mesas, onCambiar: (mesas) => setMudanza({ ...mudanza, mesas }) } : undefined}
                aviso={
                  mudanza &&
                  seMuda && (
                    <div className="flex shrink-0 flex-wrap items-center gap-2 bg-slate-900 px-3 py-2.5 text-sm text-white">
                      <p className="min-w-0 flex-1 basis-60">
                        <b>{nombreCompleto(seMuda)}</b>, {sentados} personas{seMuda.mesas.length ? `, mesa ${seMuda.mesas.map((m) => m.nombre).join(' + ')}` : ''}
                        {seMuda.eligioMesa && ' ★ eligió mesa'}.{' '}
                        {destino.length
                          ? `Va a la ${destino.map((m) => m.nombre).join(' + ')} (${lugares} lugares${lugares < sentados ? ', no alcanzan' : ''}).`
                          : 'Tocá la mesa libre a la que va. Pueden ser varias.'}
                      </p>
                      <div className="ml-auto flex gap-2">
                        <Button size="sm" variant="ghost" className="text-white hover:bg-white/10 hover:text-white" onClick={() => setMudanza(null)}>
                          Dejar como estaba
                        </Button>
                        <Button size="sm" disabled={!destino.length || mover.isPending} onClick={confirmarMudanza}>
                          {mover.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Mover
                        </Button>
                      </div>
                    </div>
                  )
                }
                acciones={
                  <div className="flex shrink-0 items-center">
                    <button type="button" className={icono} onClick={() => setPanel(true)} aria-label="Registro de actividad" title="Registro de actividad">
                      <History className="h-[18px] w-[18px]" />
                    </button>
                    <Link href={'/anio-nuevo/imprimir' as Route} className={`${icono} max-xl:hidden`} aria-label="Imprimir" title="Imprimir">
                      <Printer className="h-[18px] w-[18px]" />
                    </Link>
                    {data.verImportes && (
                      <button type="button" className={`${icono} max-xl:hidden`} onClick={() => setCompartiendo(true)} aria-label="Compartir link" title="Compartir link">
                        <Share2 className="h-[18px] w-[18px]" />
                      </button>
                    )}
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button type="button" className={`${icono} xl:hidden`} aria-label="Más opciones">
                          <MoreHorizontal className="h-5 w-5" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-56 rounded-2xl p-1.5 [&>*]:h-11 [&>*]:gap-3 [&>*]:rounded-xl">
                        {data.verImportes && (
                          <DropdownMenuItem onSelect={() => setCompartiendo(true)}>
                            <Share2 className="h-4 w-4" /> Compartir link
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem asChild>
                          <Link href={'/anio-nuevo/imprimir' as Route}>
                            <Printer className="h-4 w-4" /> Imprimir
                          </Link>
                        </DropdownMenuItem>
                        {puede && (
                          <DropdownMenuItem asChild>
                            <Link href={'/anio-nuevo/plano' as Route}>
                              <Pencil className="h-4 w-4" /> Editar plano
                            </Link>
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                }
                sobreMapa={
                  puede &&
                  !mudanza && (
                    <Button variant="outline" size="sm" asChild className="absolute right-3 top-3 max-lg:hidden">
                      <Link href={'/anio-nuevo/plano' as Route}>
                        <Pencil className="h-4 w-4" /> Editar plano
                      </Link>
                    </Button>
                  )
                }
              />
            </div>
          </>
        )}
      </div>

      {data && ficha && (!ficha.id || abierta) && (
        <FichaReserva
          key={ficha.id ?? `nueva-${ficha.mesa}`}
          datos={data}
          reserva={abierta ?? null}
          mesaInicial={ficha.mesa}
          onCerrar={() => setFicha(null)}
          onMover={() => {
            setMudanza({ id: ficha.id!, mesas: [] })
            setFicha(null)
          }}
        />
      )}
      {compartiendo && <CompartirLink puede={puede} onCerrar={() => setCompartiendo(false)} />}
      {panel && data && (
        <PanelActividad
          puede={puede}
          conImportes={data.verImportes}
          onCerrar={() => setPanel(false)}
          onReserva={(id) => {
            setPanel(false)
            setFicha({ id, mesa: null })
          }}
          existe={(id) => reservas.some((r) => r.id === id)}
        />
      )}
    </DashboardLayout>
  )
}
