'use client'

import { useEffect, useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ArrowRightLeft, Ban, ChevronRight, CircleDollarSign, Copy, Download, Link2, Loader2, Mail, Map as IconoMapa, Pencil, Plus, Search, Share2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { avisarError, enviar } from '@/components/eventos/comunes'
import { cn } from '@/lib/utils'
import { GRUPOS_ACTIVIDAD, type EstadoBackup, type LineaActividad } from '@/lib/anio-nuevo/comun'

const cuando = (f: string) => new Date(f).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })

function useActividad(filtros: Record<string, string>) {
  const consulta = new URLSearchParams(filtros).toString()
  return useQuery({
    queryKey: ['anio-nuevo-actividad', consulta],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const res = await fetch(`/api/anio-nuevo/actividad?${consulta}`)
      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json.lineas) throw new Error(json.error || 'No se pudo cargar la actividad')
      return json as { lineas: LineaActividad[]; usuarios: string[]; backup: EstadoBackup | null }
    },
    staleTime: 0,
  })
}

function Lineas({ lineas }: { lineas: LineaActividad[] }) {
  return (
    <ul className="divide-y divide-slate-100">
      {lineas.map((l) => (
        <li key={l.id} className="py-2.5 text-sm">
          <p className="break-words">{l.detalle}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {cuando(l.createdAt)} · {l.usuario}
          </p>
        </li>
      ))}
    </ul>
  )
}

/** Lo que se hizo con una reserva, dentro de su ficha. */
export function Historial({ reservaId }: { reservaId: string }) {
  const { data, error } = useActividad({ reservaId })
  return (
    <section className="border-t border-slate-200 pt-4">
      <h3 className="text-sm font-semibold">Historial</h3>
      {error && <p className="mt-1 text-sm text-red-600">{error.message}</p>}
      {data && (data.lineas.length ? <Lineas lineas={data.lineas} /> : <p className="mt-1 text-sm text-slate-500">Sin cambios registrados.</p>)}
    </section>
  )
}

/** Link de sólo lectura para mirar el salón desde el celular, sin usuario. */
export function CompartirLink({ puede, onCerrar }: { puede: boolean; onCerrar: () => void }) {
  const qc = useQueryClient()
  const clave = ['anio-nuevo-acceso']
  const { data, error } = useQuery({
    queryKey: clave,
    queryFn: async () => {
      const res = await fetch('/api/anio-nuevo/acceso')
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'No se pudo cargar el link')
      return json as { token: string | null; venceAt: string | null }
    },
    staleTime: 0,
  })
  const cambiar = useMutation({
    mutationFn: (metodo: 'POST' | 'DELETE') => enviar('/api/anio-nuevo/acceso', metodo),
    onSuccess: (_, metodo) => toast.success(metodo === 'POST' ? 'Link creado' : 'Link anulado: ya no abre'),
    onError: avisarError,
    onSettled: () => {
      qc.invalidateQueries({ queryKey: clave })
      qc.invalidateQueries({ queryKey: ['anio-nuevo-actividad'] })
    },
  })
  const url = data?.token ? `${window.location.origin}/salon/${data.token}` : ''
  const copiar = () => navigator.clipboard.writeText(url).then(() => toast.success('Link copiado'), () => window.prompt('Copiá el link:', url))
  // En el celular abre el menú de compartir (WhatsApp); en la compu, copia.
  const compartir = () => {
    if (!navigator.share) return void copiar()
    navigator.share({ title: 'Salón Año Nuevo', url }).catch(() => {})
  }
  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Link para celular</DialogTitle>
          <DialogDescription>
            Muestra el plano, las reservas y sus pagos para ubicar a la gente cuando llega. No pide usuario ni deja cambiar nada, y no incluye los datos de contacto.
          </DialogDescription>
        </DialogHeader>
        {error && <p className="text-sm text-red-600">{error.message}</p>}
        {!data && !error && <Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-300" />}
        {data?.token && (
          <div className="space-y-3 text-sm">
            <Input readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Link" />
            <p className="text-slate-600">Quien tenga el link puede entrar. Vence el {cuando(data.venceAt!)}.</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={compartir}>
                <Share2 className="h-4 w-4" /> Compartir
              </Button>
              <Button size="sm" variant="outline" onClick={copiar}>
                <Copy className="h-4 w-4" /> Copiar
              </Button>
              <Button size="sm" variant="outline" asChild>
                <a href={url} target="_blank" rel="noreferrer">Abrir</a>
              </Button>
              {puede && (
                <Button size="sm" variant="ghost" className="ml-auto text-red-600" disabled={cambiar.isPending} onClick={() => window.confirm('¿Anular el link? Deja de funcionar para todos los que lo tienen.') && cambiar.mutate('DELETE')}>
                  Anular
                </Button>
              )}
            </div>
          </div>
        )}
        {data && !data.token &&
          (puede ? (
            <Button disabled={cambiar.isPending} onClick={() => cambiar.mutate('POST')}>
              <Link2 className="h-4 w-4" /> Crear link
            </Button>
          ) : (
            <p className="text-sm text-slate-600">Todavía no hay un link creado.</p>
          ))}
      </DialogContent>
    </Dialog>
  )
}

const ICONO: Record<string, { icono: typeof Plus; color: string }> = {
  ALTA: { icono: Plus, color: 'bg-emerald-50 text-emerald-700' },
  EDICION: { icono: Pencil, color: 'bg-slate-100 text-slate-600' },
  MOVIDA: { icono: ArrowRightLeft, color: 'bg-sky-50 text-sky-700' },
  PAGO: { icono: CircleDollarSign, color: 'bg-emerald-50 text-emerald-700' },
  PAGO_ANULADO: { icono: CircleDollarSign, color: 'bg-red-50 text-red-600' },
  CANCELACION: { icono: Ban, color: 'bg-red-50 text-red-600' },
  REACTIVACION: { icono: Plus, color: 'bg-emerald-50 text-emerald-700' },
}
const OTRO = { icono: IconoMapa, color: 'bg-slate-100 text-slate-600' }
const hora = (f: string) => new Date(f).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })
const dia = (f: string) => {
  const d = new Date(f)
  const hoy = new Date()
  const ayer = new Date(hoy.getTime() - 86_400_000)
  if (d.toDateString() === hoy.toDateString()) return 'Hoy'
  if (d.toDateString() === ayer.toDateString()) return 'Ayer'
  return d.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'numeric' })
}

/** Quién hizo qué, con filtros. Tocar un renglón abre esa reserva. */
export function PanelActividad({ puede, conImportes, onCerrar, onReserva, existe }: {
  puede: boolean
  conImportes: boolean
  onCerrar: () => void
  onReserva: (id: string) => void
  existe: (id: string) => boolean
}) {
  const qc = useQueryClient()
  const [q, setQ] = useState('')
  const [texto, setTexto] = useState('')
  const [tipo, setTipo] = useState('reservas')
  const [desde, setDesde] = useState('')
  const [usuario, setUsuario] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setTexto(q.trim()), 250)
    return () => clearTimeout(t)
  }, [q])
  const { data, error, isLoading } = useActividad({ tipo, desde, usuario, q: texto })
  const mandar = useMutation({
    mutationFn: () => enviar('/api/anio-nuevo/backup', 'POST'),
    onSuccess: (r: { destinatario: string }) => toast.success(`Copia enviada a ${r.destinatario}`),
    onError: avisarError,
    onSettled: () => qc.invalidateQueries({ queryKey: ['anio-nuevo-actividad'] }),
  })
  const b = data?.backup
  const lineas = data?.lineas ?? []
  const selector = 'h-10 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 text-base sm:text-sm'

  return (
    <Sheet open onOpenChange={(v) => !v && onCerrar()}>
      <SheetContent className="flex !h-dvh w-full flex-col gap-0 p-0 data-[state=open]:!duration-200 sm:max-w-xl" onOpenAutoFocus={(e) => e.preventDefault()}>
        <SheetHeader className="space-y-0.5 px-4 pb-2 pt-3 pr-12 text-left">
          <SheetTitle>Registro de actividad</SheetTitle>
          <SheetDescription>No se puede modificar ni borrar.</SheetDescription>
        </SheetHeader>
        <div className="space-y-2 border-b border-slate-200 px-4 pb-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Apellido, mesa o usuario" aria-label="Buscar en el registro" className="h-11 pl-9 text-base sm:text-sm" />
          </div>
          <div className="ax-sin-barra -mx-4 flex gap-1.5 overflow-x-auto px-4" role="group" aria-label="Tipo de movimiento">
            {GRUPOS_ACTIVIDAD.map((g) => (
              <button
                key={g.id}
                type="button"
                aria-pressed={g.id === tipo}
                onClick={() => setTipo(g.id)}
                className={cn('h-9 shrink-0 rounded-full px-3.5 text-sm font-medium', g.id === tipo ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600')}
              >
                {g.texto}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <select value={desde} onChange={(e) => setDesde(e.target.value)} aria-label="Fecha" className={selector}>
              <option value="">Cualquier fecha</option>
              <option value="hoy">Hoy</option>
              <option value="semana">Últimos 7 días</option>
            </select>
            <select value={usuario} onChange={(e) => setUsuario(e.target.value)} aria-label="Usuario" className={selector}>
              <option value="">Todos los usuarios</option>
              {(data?.usuarios ?? []).map((u) => (
                <option key={u} value={u}>{u}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain">
          {isLoading && <Loader2 className="mx-auto mt-8 h-5 w-5 animate-spin text-slate-300" />}
          {error && <p className="p-4 text-sm text-red-600">{error.message}</p>}
          {data && !lineas.length && <p className="p-8 text-center text-sm text-slate-500">No hay movimientos con estos filtros.</p>}
          <ul>
            {lineas.map((l, i) => {
              const { icono: Icono, color } = ICONO[l.accion] ?? OTRO
              const fecha = dia(l.createdAt)
              const abre = !!l.reservaId && existe(l.reservaId)
              return (
                <li key={l.id}>
                  {(i === 0 || dia(lineas[i - 1]!.createdAt) !== fecha) && <p className="sticky top-0 z-10 bg-slate-50 px-4 py-1.5 text-xs font-medium capitalize text-slate-500">{fecha}</p>}
                  <button
                    type="button"
                    disabled={!abre}
                    onClick={() => onReserva(l.reservaId!)}
                    className="flex w-full items-start gap-3 border-b border-slate-100 px-4 py-2.5 text-left text-sm enabled:hover:bg-slate-50 enabled:active:bg-slate-100"
                  >
                    <span className={cn('grid h-8 w-8 shrink-0 place-items-center rounded-lg', color)}>
                      <Icono className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block break-words">{l.detalle}</span>
                      <span className="mt-0.5 block truncate text-xs text-slate-500">
                        {hora(l.createdAt)} · {l.usuario}
                      </span>
                    </span>
                    {abre && <ChevronRight className="mt-2 h-4 w-4 shrink-0 text-slate-300" />}
                  </button>
                </li>
              )
            })}
          </ul>
          {lineas.length === 300 && <p className="p-4 text-center text-xs text-slate-500">Se muestran los últimos 300. Usá los filtros para ver los anteriores.</p>}
        </div>

        <div className="flex items-center gap-2 border-t border-slate-200 bg-slate-50 px-4 pb-[max(0.625rem,env(safe-area-inset-bottom))] pt-2.5 text-xs">
          <p className={cn('min-w-0 flex-1', b?.estado === 'ERROR' ? 'text-red-600' : 'text-slate-600')} title={b?.destinatario}>
            {!b ? 'Todavía no se mandó ninguna copia.' : b.estado === 'ERROR' ? `Falló la copia del ${cuando(b.createdAt)}: ${b.error}` : `Última copia por mail: ${cuando(b.createdAt)}${b.estado === 'ENVIANDO' ? ' (enviándose)' : ''}`}
          </p>
          {puede && (
            <Button size="sm" variant="outline" disabled={mandar.isPending} onClick={() => mandar.mutate()} title="Mandar una copia ahora">
              {mandar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />} Mandar
            </Button>
          )}
          {conImportes && (
            <Button size="sm" variant="outline" asChild>
              <a href="/api/anio-nuevo/backup" download title="Bajar el PDF">
                <Download className="h-4 w-4" /> PDF
              </a>
            </Button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
