/** Constancias de transferencia: qué archivos se aceptan. Sirve en el servidor y en el navegador. */

// Debajo de los 10 MB a los que el middleware corta el pedido.
export const MAX_CONSTANCIA = 8 * 1024 * 1024

export const TIPO_CONSTANCIA = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' } as const
export type ExtConstancia = keyof typeof TIPO_CONSTANCIA

/** Por el contenido y no por el nombre: un .jpg puede ser cualquier cosa. */
export function extensionDe(b: Uint8Array): ExtConstancia | null {
  const s = String.fromCharCode(...b.subarray(0, 12))
  if (s.startsWith('%PDF-')) return 'pdf'
  if (s.startsWith('\x89PNG\r\n')) return 'png'
  if (s.startsWith('\xff\xd8\xff')) return 'jpg'
  if (s.startsWith('RIFF') && s.slice(8, 12) === 'WEBP') return 'webp'
  return null
}
