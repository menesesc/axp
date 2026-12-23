import { revisarBackups } from './backup'

/**
 * Reloj de los backups, dentro del propio servidor web: no depende de que el
 * worker esté andando. Un error acá se registra y no toca al resto.
 */
export function iniciarProgramador() {
  const g = globalThis as { __relojBackups?: NodeJS.Timeout }
  if (g.__relojBackups) return
  const revisar = () => void revisarBackups().catch((e) => console.error('[anio-nuevo/programador]', e instanceof Error ? e.message : e))
  g.__relojBackups = setInterval(revisar, 5 * 60 * 1000)
  setTimeout(revisar, 60 * 1000)
}
