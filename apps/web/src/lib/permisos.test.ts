import { expect, test } from 'bun:test'
import { landingDe, puedeAbrirRuta, puedeVer, sanitizePermisos } from './permisos'

const soloFiesta = { esAdmin: false, permisos: sanitizePermisos(['anio_nuevo.reservas:edit', 'anio_nuevo.reservas:importes']) }

test('con el permiso de Año Nuevo se entra a esa cena y a nada más', () => {
  expect(landingDe(soloFiesta)).toBe('/anio-nuevo')
  expect(puedeAbrirRuta(soloFiesta, '/anio-nuevo/plano', 'view')).toBe(true)
  expect(puedeAbrirRuta(soloFiesta, '/api/anio-nuevo/reservas', 'edit')).toBe(true)
  for (const r of ['/eventos', '/api/eventos', '/ventas', '/documentos', '/pagos', '/dashboard', '/configuracion/usuarios', '/api/configuracion/usuarios'])
    expect(puedeAbrirRuta(soloFiesta, r, 'view')).toBe(false)
})

test('cobrar es un permiso aparte', () => {
  expect(puedeAbrirRuta(soloFiesta, '/api/anio-nuevo/pagos', 'edit')).toBe(false)
  expect(puedeAbrirRuta({ esAdmin: false, permisos: [...soloFiesta.permisos, 'anio_nuevo.cobros:edit'] }, '/api/anio-nuevo/pagos', 'edit')).toBe(true)
})

test('el administrador lo tiene; el usuario sin permisos cargados, no', () => {
  expect(puedeAbrirRuta({ esAdmin: true, permisos: [] }, '/api/anio-nuevo/pagos', 'edit')).toBe(true)
  expect(puedeVer({ esAdmin: false, permisos: [] }, 'anio_nuevo.reservas')).toBe(false)
})
