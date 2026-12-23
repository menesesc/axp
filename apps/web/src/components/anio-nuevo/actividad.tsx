'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Copy, Download, Link2, Loader2, Mail, Share2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { avisarError, enviar } from '@/components/eventos/comunes'
import { sinAcentos, type EstadoBackup, type LineaActividad } from '@/lib/anio-nuevo/comun'

const cuando = (f: string) => new Date(f).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })

function useActividad(reservaId?: string) {
  return useQuery({
    queryKey: ['anio-nuevo-actividad', reservaId ?? 'todo'],
    queryFn: async () => {
      const res = await fetch(`/api/anio-nuevo/actividad${reservaId ? `?reservaId=${reservaId}` : ''}`)
      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json.lineas) throw new Error(json.error || 'No se pudo cargar la actividad')
      return json as { lineas: LineaActividad[]; backup: EstadoBackup | null }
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
  const { data, error } = useActividad(reservaId)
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

/** Todos los movimientos y el estado de los backups. */
export function PanelActividad({ puede, conImportes, onCerrar }: { puede: boolean; conImportes: boolean; onCerrar: () => void }) {
  const qc = useQueryClient()
  const { data, error, isLoading } = useActividad()
  const [q, setQ] = useState('')
  const mandar = useMutation({
    mutationFn: () => enviar('/api/anio-nuevo/backup', 'POST'),
    onSuccess: (r: { destinatario: string }) => toast.success(`Copia enviada a ${r.destinatario}`),
    onError: avisarError,
    onSettled: () => qc.invalidateQueries({ queryKey: ['anio-nuevo-actividad'] }),
  })
  const b = data?.backup
  const lineas = (data?.lineas ?? []).filter((l) => sinAcentos(`${l.detalle} ${l.usuario}`).includes(sinAcentos(q.trim())))

  return (
    <Sheet open onOpenChange={(v) => !v && onCerrar()}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-xl">
        <SheetHeader className="border-b border-slate-200 px-5 py-4 pr-12 text-left">
          <SheetTitle>Actividad y copias de seguridad</SheetTitle>
          <SheetDescription>Quién cargó, cambió, movió o cobró. Este registro no se puede borrar.</SheetDescription>
        </SheetHeader>
        <div className="space-y-3 border-b border-slate-200 bg-slate-50 px-5 py-4 text-sm">
          <p className={b?.estado === 'ERROR' ? 'text-red-600' : 'text-slate-600'}>
            {!b
              ? 'Todavía no se mandó ninguna copia.'
              : b.estado === 'ERROR'
                ? `Falló la copia del ${cuando(b.createdAt)}: ${b.error}`
                : `Última copia: ${cuando(b.createdAt)} a ${b.destinatario}${b.estado === 'ENVIANDO' ? ' (enviándose)' : ''}.`}{' '}
            Si hay cambios, sale una cada 2 horas.
          </p>
          <div className="flex flex-wrap gap-2">
            {puede && (
              <Button size="sm" variant="outline" disabled={mandar.isPending} onClick={() => mandar.mutate()}>
                {mandar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />} Mandar copia ahora
              </Button>
            )}
            {conImportes && (
              <Button size="sm" variant="outline" asChild>
                <a href="/api/anio-nuevo/backup" download>
                  <Download className="h-4 w-4" /> Bajar PDF
                </a>
              </Button>
            )}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por persona, mesa o usuario" aria-label="Buscar en la actividad" />
          {isLoading && <Loader2 className="mx-auto mt-8 h-5 w-5 animate-spin text-slate-300" />}
          {error && <p className="mt-4 text-sm text-red-600">{error.message}</p>}
          <Lineas lineas={lineas} />
        </div>
      </SheetContent>
    </Sheet>
  )
}
