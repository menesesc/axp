import type { Metadata, Viewport } from 'next'
import { VistaCelular } from '@/components/anio-nuevo/celular'

export const metadata: Metadata = {
  title: 'Salón Año Nuevo',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#0f172a' }

export default async function SalonPage({ params }: { params: Promise<{ token: string }> }) {
  return <VistaCelular token={(await params).token} />
}
