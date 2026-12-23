/** Corre una vez al arrancar el servidor (Next.js). */
export async function register() {
  // En desarrollo no: apuntaría a la base real y mandaría mails.
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.NODE_ENV === 'production') {
    const { iniciarProgramador } = await import('./lib/anio-nuevo/programador')
    iniciarProgramador()
  }
}
