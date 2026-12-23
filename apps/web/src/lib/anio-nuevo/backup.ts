import { prisma } from '@/lib/prisma'
import { sendEmail } from '@/lib/email/resend'
import { fiestaDe, reservasDe } from './db'
import { planoDe } from './plano'
import { generarPdf } from './pdf'
import {
  fechaDM, nombreCompleto, porSalon, resumir, textoForma, textoPlatos, textoTurno,
  type DatosAnioNuevo, type Fiesta, type LineaActividad, type ReservaFiesta,
} from './comun'

/**
 * Copia completa por mail al administrador: el PDF para trabajar sin sistema,
 * una planilla para Excel y los datos crudos para poder recargar todo.
 */

const CADA_MS = 2 * 60 * 60 * 1000
const FROM = 'AXP Reservas <reservas@axp.com.ar>'

export async function datosCompletos(fiesta: Fiesta): Promise<DatosAnioNuevo> {
  const [reservas, plano] = await Promise.all([reservasDe(fiesta.id, true), planoDe(fiesta.id)])
  return { fiesta, reservas, ...plano, verImportes: true }
}

const hora = (d: Date | string) =>
  new Date(d).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
const plata = (n: number) => `$ ${Math.round(n).toLocaleString('es-AR')}`
const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const mesasDe = (r: ReservaFiesta) => r.mesas.map((m) => m.nombre).join(' + ')

export function generarCsv(d: DatosAnioNuevo) {
  const celda = (v: unknown) => {
    let s = String(v ?? '')
    // Un texto que empieza como fórmula, Excel lo ejecutaría. "+54 11…" no.
    if (/^[=@]|^[+-](?![\d\s])/.test(s)) s = `'${s}`
    return `"${s.replace(/"/g, '""')}"`
  }
  const filas = d.reservas.map((r) => [
    mesasDe(r), r.apellido, r.nombre, r.adultos, r.menores, r.bebes, r.salmon, r.cordero, r.eligioMesa ? 'SI' : '', r.restricciones, r.contacto,
    r.observaciones, r.fechaReserva,
    r.pagos.map((p) => `${fechaDM(p.fecha)} ${plata(p.importe ?? 0)} ${textoForma(p.forma)} ${textoTurno(p.turno)}${p.constancia ? ' (con constancia)' : ''}`).join(' | '),
    r.total, r.saldo, r.cancelada ? 'CANCELADA' : '',
  ])
  const titulos = ['Mesa', 'Apellido', 'Nombre', 'Adultos', 'Menores', 'Bebés', 'Salmón', 'Cordero', 'Eligió mesa', 'Restricciones', 'Contacto', 'Observaciones', 'Fecha de reserva', 'Pagos', 'Total', 'Adeudado', 'Estado']
  // Con BOM y punto y coma: así lo abre bien el Excel en español.
  return `﻿${[titulos, ...filas].map((f) => f.map(celda).join(';')).join('\r\n')}`
}

function generarHtml(d: DatosAnioNuevo, cambios: LineaActividad[]) {
  const t = resumir(d.reservas)
  const td = 'style="border:1px solid #cbd5e1;padding:5px 7px;vertical-align:top"'
  const filas = d.reservas
    .filter((r) => !r.cancelada)
    .map(
      (r) => `<tr><td ${td}><b>${esc(mesasDe(r) || '-')}</b></td><td ${td}><b>${esc(nombreCompleto(r))}</b></td>
<td ${td}>${r.adultos} / ${r.menores} / ${r.bebes}</td><td ${td}>${esc(textoPlatos(r))}</td><td ${td}>${esc(r.restricciones)}</td>
<td ${td}>${esc(r.contacto).replace(/\n/g, '<br>')}</td><td ${td}>${r.saldo! > 0 ? plata(r.saldo!) : 'Pagada'}</td></tr>`
    )
    .join('')
  return `<div style="font-family:Arial,sans-serif;font-size:14px;color:#0f172a">
<h2 style="margin:0 0 4px">${esc(d.fiesta.nombre)}: copia de las reservas</h2>
<p style="margin:0 0 14px;color:#475569">Al ${hora(new Date())}. Adjuntos: el PDF con la planilla y los planos, la planilla para Excel y los datos completos.</p>
<p>${t.reservas} reservas, ${t.adultos + t.menores + t.bebes} personas (${t.adultos} adultos, ${t.menores} menores, ${t.bebes} bebés).<br>
${porSalon(d).map((s) => `${esc(s.nombre)}: ${s.personas} personas, ${s.mesasLibres} mesas libres (${s.lugaresLibres} lugares)`).join('<br>')}<br>
Adeudado: <b>${plata(t.saldo)}</b></p>
${cambios.length ? `<h3 style="margin:16px 0 6px">Cambios desde la copia anterior</h3><ul style="padding-left:18px;margin:0">${cambios.map((c) => `<li style="margin-bottom:4px">${hora(c.createdAt)}, ${esc(c.usuario)}: ${esc(c.detalle)}</li>`).join('')}</ul>` : ''}
<h3 style="margin:16px 0 6px">Reservas</h3>
<table style="border-collapse:collapse;font-size:12px"><tr style="background:#f1f5f9">${['Mesa', 'Apellido y nombre', 'Ad. / Men. / Beb.', 'Plato', 'Restricciones', 'Contacto', 'Adeudado'].map((x) => `<th ${td} align="left">${x}</th>`).join('')}</tr>${filas}</table>
</div>`
}

type Resultado = { estado: 'OK'; destinatario: string } | { estado: 'ERROR'; error: string } | { estado: 'NADA' }

/**
 * Manda la copia. Automático (`pedidoPor` null): sólo si hubo cambios y
 * pasaron dos horas desde la última. Se toma el turno en la base antes de
 * mandar, así dos servidores a la vez (durante un deploy) no mandan dos.
 */
export async function enviarBackup(fiesta: Fiesta, pedidoPor: string | null): Promise<Resultado> {
  const turno = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('fiesta_backups'))`
    const [e] = await tx.$queryRaw<Array<{ email: string | null; movimientos: number; mandados: number; ultimoOk: Date | null; enCurso: boolean; falloReciente: boolean }>>`
      SELECT f."emailBackup" AS email,
             (SELECT count(*)::int FROM fiesta_actividad a WHERE a."fiestaId" = f.id) AS movimientos,
             COALESCE((SELECT max(b.movimientos) FROM fiesta_backups b WHERE b."fiestaId" = f.id AND b.estado = 'OK'), 0)::int AS mandados,
             (SELECT max(b."createdAt") FROM fiesta_backups b WHERE b."fiestaId" = f.id AND b.estado = 'OK') AS "ultimoOk",
             EXISTS (SELECT 1 FROM fiesta_backups b WHERE b."fiestaId" = f.id AND b.estado = 'ENVIANDO' AND b."createdAt" > now() - interval '3 minutes') AS "enCurso",
             EXISTS (SELECT 1 FROM fiesta_backups b WHERE b."fiestaId" = f.id AND b.estado = 'ERROR' AND b."createdAt" > now() - interval '15 minutes') AS "falloReciente"
        FROM fiestas f WHERE f.id = ${fiesta.id}::uuid
    `
    if (!e?.email || e.enCurso) return null
    if (!pedidoPor && (e.movimientos <= e.mandados || e.falloReciente || (e.ultimoOk && Date.now() - e.ultimoOk.getTime() < CADA_MS))) return null
    const [b] = await tx.$queryRaw<Array<{ id: string }>>`
      INSERT INTO fiesta_backups ("fiestaId", movimientos, destinatario, "pedidoPor")
      VALUES (${fiesta.id}::uuid, ${e.movimientos}::int, ${e.email}, ${pedidoPor}) RETURNING id
    `
    return { id: b!.id, email: e.email, nuevos: e.movimientos - e.mandados }
  })
  if (!turno) return { estado: 'NADA' }

  try {
    const [datos, cambios] = await Promise.all([
      datosCompletos(fiesta),
      prisma.$queryRaw<LineaActividad[]>`
        SELECT id::text AS id, "reservaId", accion, detalle, usuario, "createdAt" FROM fiesta_actividad
         WHERE "fiestaId" = ${fiesta.id}::uuid ORDER BY fiesta_actividad.id DESC LIMIT ${Math.min(200, turno.nuevos)}::int
      `,
    ])
    const sello = new Date().toLocaleString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' }).slice(0, 16).replace(' ', '_').replace(':', '')
    const r = await sendEmail({
      from: FROM,
      to: turno.email,
      subject: `Reservas Año Nuevo: copia del ${hora(new Date())}`,
      html: generarHtml(datos, cambios),
      attachments: [
        { filename: `reservas_${sello}.pdf`, content: Buffer.from(await generarPdf(datos)) },
        { filename: `reservas_${sello}.csv`, content: Buffer.from(generarCsv(datos)) },
        { filename: `datos_${sello}.json`, content: Buffer.from(JSON.stringify(datos)) },
      ],
    })
    if (r.error) throw new Error(r.error.message)
    await prisma.$executeRaw`UPDATE fiesta_backups SET estado = 'OK' WHERE id = ${turno.id}::uuid`
    return { estado: 'OK', destinatario: turno.email }
  } catch (e) {
    const error = (e instanceof Error ? e.message : String(e)).slice(0, 500)
    console.error('[anio-nuevo/backup]', error)
    await prisma.$executeRaw`UPDATE fiesta_backups SET estado = 'ERROR', error = ${error} WHERE id = ${turno.id}::uuid`
    return { estado: 'ERROR', error }
  }
}

/** Revisa las cenas vigentes. Hasta dos días después, por los últimos cobros. */
export async function revisarBackups() {
  const clientes = await prisma.$queryRaw<Array<{ clienteId: string }>>`
    SELECT DISTINCT "clienteId" FROM fiestas WHERE "emailBackup" IS NOT NULL AND fecha >= current_date - 2
  `
  for (const c of clientes) {
    const f = await fiestaDe(c.clienteId)
    if (f) await enviarBackup(f, null)
  }
}
