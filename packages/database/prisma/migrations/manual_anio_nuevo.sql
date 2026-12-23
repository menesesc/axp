-- Reservas de la cena de Año Nuevo (31/12).
--
-- Una sección rápida, aparte del módulo de Eventos: una planilla de reservas
-- con sus pagos y un plano de mesas propio. No toca ninguna tabla existente.
--
-- El plano es propio, no el del POS: esa noche se juntan y
-- se agrandan mesas, y eso no tiene que mover el salón de todos los días.
--
-- Idempotente: se puede correr dos veces. No borra datos.

BEGIN;

-- 1. La fiesta: fecha y precios ------------------------------------------------

CREATE TABLE IF NOT EXISTS fiestas (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "clienteId"    uuid NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  nombre         varchar(120) NOT NULL,
  fecha          date NOT NULL,
  "precioAdulto" numeric(14,2) NOT NULL,
  "precioMenor"  numeric(14,2) NOT NULL,
  "createdAt"    timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT fiestas_fecha_unica UNIQUE ("clienteId", fecha)
);

-- 2. El plano -------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS fiesta_salones (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "fiestaId" uuid NOT NULL REFERENCES fiestas(id) ON DELETE CASCADE,
  nombre     varchar(60) NOT NULL,
  orden      integer NOT NULL DEFAULT 0,
  "planoZoom" numeric(4,2) NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS fiesta_salones_fiesta_idx ON fiesta_salones ("fiestaId");

CREATE TABLE IF NOT EXISTS fiesta_mesas (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "fiestaId" uuid NOT NULL REFERENCES fiestas(id) ON DELETE CASCADE,
  "salonId"  uuid NOT NULL REFERENCES fiesta_salones(id) ON DELETE CASCADE,
  nombre     varchar(30) NOT NULL,
  capacidad  integer NOT NULL DEFAULT 4,
  x          numeric(7,2),
  y          numeric(7,2),
  forma      varchar(12) NOT NULL DEFAULT 'rect',
  ancho      numeric(7,2) NOT NULL DEFAULT 70,
  alto       numeric(7,2) NOT NULL DEFAULT 70,
  rotacion   integer NOT NULL DEFAULT 0,
  cabeceras  smallint NOT NULL DEFAULT 0,
  CONSTRAINT fiesta_mesas_forma_check CHECK (forma IN ('rect', 'redonda', 'cuadrada')),
  CONSTRAINT fiesta_mesas_cabeceras_check CHECK (cabeceras BETWEEN 0 AND 2),
  -- Se controla al final de la sentencia: así se pueden intercambiar los
  -- números de dos mesas guardando el plano una sola vez.
  CONSTRAINT fiesta_mesas_nombre_unico UNIQUE ("fiestaId", nombre) DEFERRABLE INITIALLY IMMEDIATE
);
CREATE INDEX IF NOT EXISTS fiesta_mesas_salon_idx ON fiesta_mesas ("salonId");

CREATE TABLE IF NOT EXISTS fiesta_elementos (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "salonId"   uuid NOT NULL REFERENCES fiesta_salones(id) ON DELETE CASCADE,
  tipo        varchar(20) NOT NULL,
  etiqueta    varchar(40),
  x           numeric(7,2) NOT NULL DEFAULT 0,
  y           numeric(7,2) NOT NULL DEFAULT 0,
  ancho       numeric(7,2) NOT NULL DEFAULT 100,
  alto        numeric(7,2) NOT NULL DEFAULT 60,
  rotacion    integer NOT NULL DEFAULT 0,
  color       varchar(16),
  "createdAt" timestamptz(3) NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fiesta_elementos_salon_idx ON fiesta_elementos ("salonId");

-- 3. La planilla ---------------------------------------------------------------

CREATE TABLE IF NOT EXISTS fiesta_reservas (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "clienteId"     uuid NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  "fiestaId"      uuid NOT NULL REFERENCES fiestas(id) ON DELETE RESTRICT,
  apellido        varchar(100) NOT NULL,
  nombre          varchar(100),
  adultos         integer NOT NULL DEFAULT 0,
  menores         integer NOT NULL DEFAULT 0,
  bebes           integer NOT NULL DEFAULT 0,
  -- Plato principal: opcional. Lo que falta para llegar a los adultos queda
  -- "a definir".
  salmon          integer NOT NULL DEFAULT 0,
  cordero         integer NOT NULL DEFAULT 0,
  contacto        text,
  restricciones   text,
  observaciones   text,
  "fechaReserva"  date NOT NULL,
  -- El precio con el que se tomó: si el de la fiesta cambia, lo ya vendido no.
  "precioAdulto"  numeric(14,2) NOT NULL,
  "precioMenor"   numeric(14,2) NOT NULL,
  -- No se borran: se cancelan, y la mesa queda libre.
  "canceladaAt"   timestamptz(3),
  "creadaPor"     varchar(160),
  "modificadaPor" varchar(160),
  "createdAt"     timestamptz(3) NOT NULL DEFAULT now(),
  "updatedAt"     timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT fiesta_reservas_personas_check
    CHECK (adultos >= 0 AND menores >= 0 AND bebes >= 0 AND adultos + menores > 0),
  CONSTRAINT fiesta_reservas_platos_check
    CHECK (salmon >= 0 AND cordero >= 0 AND salmon + cordero <= adultos + menores)
);
CREATE INDEX IF NOT EXISTS fiesta_reservas_fiesta_idx ON fiesta_reservas ("fiestaId");

-- Un grupo grande puede ocupar varias mesas, pero una mesa tiene una sola
-- reserva: la clave primaria es la mesa, y la base frena la doble reserva
-- aunque dos personas la carguen al mismo tiempo.
CREATE TABLE IF NOT EXISTS fiesta_reserva_mesas (
  "mesaId"    uuid PRIMARY KEY REFERENCES fiesta_mesas(id) ON DELETE RESTRICT,
  "reservaId" uuid NOT NULL REFERENCES fiesta_reservas(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS fiesta_reserva_mesas_reserva_idx ON fiesta_reserva_mesas ("reservaId");

CREATE TABLE IF NOT EXISTS fiesta_pagos (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "reservaId"    uuid NOT NULL REFERENCES fiesta_reservas(id) ON DELETE RESTRICT,
  fecha          date NOT NULL,
  importe        numeric(14,2) NOT NULL,
  forma          varchar(20) NOT NULL,
  -- En qué turno entró la plata, para cruzarla con el cierre de caja.
  turno          varchar(10) NOT NULL,
  nota           varchar(200),
  "cargadoPor"   varchar(160),
  "createdAt"    timestamptz(3) NOT NULL DEFAULT now(),
  -- Un pago mal cargado se anula: queda quién y cuándo.
  "anuladoAt"    timestamptz(3),
  "anuladoPor"   varchar(160),
  CONSTRAINT fiesta_pagos_importe_check CHECK (importe > 0),
  CONSTRAINT fiesta_pagos_turno_check CHECK (turno IN ('MEDIODIA', 'NOCHE')),
  CONSTRAINT fiesta_pagos_forma_check
    CHECK (forma IN ('EFECTIVO', 'TRANSFERENCIA', 'DEBITO', 'CREDITO', 'MERCADO_PAGO', 'OTRO'))
);
CREATE INDEX IF NOT EXISTS fiesta_pagos_reserva_idx ON fiesta_pagos ("reservaId");

ALTER TABLE fiestas              ENABLE ROW LEVEL SECURITY;
ALTER TABLE fiesta_salones       ENABLE ROW LEVEL SECURITY;
ALTER TABLE fiesta_mesas         ENABLE ROW LEVEL SECURITY;
ALTER TABLE fiesta_elementos     ENABLE ROW LEVEL SECURITY;
ALTER TABLE fiesta_reservas      ENABLE ROW LEVEL SECURITY;
ALTER TABLE fiesta_reserva_mesas ENABLE ROW LEVEL SECURITY;
ALTER TABLE fiesta_pagos         ENABLE ROW LEVEL SECURITY;

-- 4. La cena del 31/12/2026 ------------------------------------------------------

INSERT INTO fiestas ("clienteId", nombre, fecha, "precioAdulto", "precioMenor")
SELECT id, 'Cena de Año Nuevo', '2026-12-31', 250000, 125000
  FROM clientes WHERE cuit = '30719238692'
ON CONFLICT ON CONSTRAINT fiestas_fecha_unica DO NOTHING;

-- Los dos planos, pasados del dibujo "Plazas arriba / Plazas abajo" de la casa.
-- Sólo si la fiesta todavía no tiene plano: volver a correr esto no pisa lo que
-- se haya editado.
CREATE TEMP TABLE _planos ON COMMIT DROP AS
SELECT f.id AS "fiestaId", gen_random_uuid() AS id, v.nombre, v.orden, v.zoom
  FROM fiestas f, (VALUES ('Planta baja', 0, 0.70), ('Primer piso', 1, 0.64)) AS v(nombre, orden, zoom)
 WHERE f.fecha = '2026-12-31'
   AND NOT EXISTS (SELECT 1 FROM fiesta_salones x WHERE x."fiestaId" = f.id);

INSERT INTO fiesta_salones (id, "fiestaId", nombre, orden, "planoZoom")
SELECT id, "fiestaId", nombre, orden, zoom FROM _planos;

INSERT INTO fiesta_mesas ("fiestaId", "salonId", nombre, capacidad, x, y, forma, ancho, alto, rotacion, cabeceras)
SELECT p."fiestaId", p.id, v.nombre, v.capacidad, v.x, v.y, v.forma, v.ancho, v.alto, v.rotacion, v.cabeceras
  FROM _planos p JOIN (VALUES
    ('Primer piso', '40', 10, 105, 152, 'rect', 190, 72, 90, 0),
    ('Primer piso', '41', 6, 229, 123, 'rect', 130, 72, 90, 0),
    ('Primer piso', '42', 4, 344, 105, 'rect', 84, 72, 90, 0),
    ('Primer piso', '43', 4, 463, 105, 'rect', 84, 72, 90, 0),
    ('Primer piso', '44', 4, 584, 105, 'rect', 84, 72, 90, 0),
    ('Primer piso', '45', 4, 707, 105, 'rect', 84, 72, 90, 0),
    ('Primer piso', '46', 4, 828, 105, 'rect', 84, 72, 90, 0),
    ('Primer piso', '47', 4, 952, 105, 'rect', 84, 72, 90, 0),
    ('Primer piso', '80', 2, 225, 237, 'rect', 72, 62, 0, 2),
    ('Primer piso', '79', 2, 344, 213, 'rect', 72, 62, 0, 2),
    ('Primer piso', '78', 2, 463, 213, 'rect', 72, 62, 0, 2),
    ('Primer piso', '77', 2, 582, 213, 'rect', 72, 62, 0, 2),
    ('Primer piso', '76', 2, 707, 213, 'rect', 72, 62, 0, 2),
    ('Primer piso', '49', 2, 828, 213, 'rect', 72, 62, 0, 2),
    ('Primer piso', '48', 2, 952, 213, 'rect', 72, 62, 0, 2),
    ('Primer piso', '73', 8, 122, 342, 'rect', 182, 62, 0, 0),
    ('Primer piso', '74', 8, 120, 476, 'rect', 182, 62, 0, 0),
    ('Primer piso', '75', 8, 125, 629, 'rect', 182, 62, 0, 0),
    ('Primer piso', '72', 2, 297, 347, 'rect', 72, 62, 0, 0),
    ('Primer piso', '81', 2, 297, 474, 'rect', 72, 62, 0, 0),
    ('Primer piso', '71', 4, 437, 342, 'rect', 84, 72, 90, 0),
    ('Primer piso', '70', 4, 564, 342, 'rect', 84, 72, 90, 0),
    ('Primer piso', '53', 4, 1030, 328, 'rect', 90, 62, 0, 0),
    ('Primer piso', '54', 4, 1030, 439, 'rect', 90, 62, 0, 0),
    ('Primer piso', '55', 4, 1033, 569, 'rect', 90, 62, 0, 0),
    ('Primer piso', '50', 4, 1125, 154, 'rect', 90, 66, 320, 0),
    ('Primer piso', '51', 4, 1219, 248, 'rect', 90, 66, 320, 0),
    ('Primer piso', '52', 10, 1242, 408, 'rect', 202, 62, 0, 0),
    ('Primer piso', '56', 2, 1150, 567, 'rect', 72, 62, 0, 0),
    ('Primer piso', '60', 8, 1251, 728, 'rect', 182, 62, 0, 0),
    ('Primer piso', '61', 8, 1251, 841, 'rect', 182, 62, 0, 0),
    ('Primer piso', '62', 8, 1251, 953, 'rect', 182, 62, 0, 0),
    ('Primer piso', '63', 8, 1050, 736, 'redonda', 118, 118, 0, 0),
    ('Primer piso', '64', 2, 1046, 953, 'rect', 72, 62, 0, 0),
    ('Planta baja', '23', 4, 87, 113, 'rect', 84, 72, 90, 0),
    ('Planta baja', '22', 4, 231, 113, 'rect', 84, 72, 90, 0),
    ('Planta baja', '24', 4, 87, 232, 'rect', 84, 72, 90, 0),
    ('Planta baja', '21', 4, 231, 232, 'rect', 84, 72, 90, 0),
    ('Planta baja', '25', 4, 90, 344, 'rect', 90, 62, 0, 0),
    ('Planta baja', '26', 4, 90, 458, 'rect', 90, 62, 0, 0),
    ('Planta baja', '28', 2, 187, 442, 'rect', 72, 62, 0, 0),
    ('Planta baja', '27', 5, 83, 580, 'redonda', 82, 82, 0, 0),
    ('Planta baja', '20', 2, 345, 186, 'rect', 72, 62, 0, 0),
    ('Planta baja', '9', 2, 549, 218, 'rect', 72, 62, 0, 0),
    ('Planta baja', '8', 2, 601, 96, 'rect', 72, 60, 0, 2),
    ('Planta baja', '108', 2, 601, 156, 'rect', 72, 60, 0, 2),
    ('Planta baja', '7', 2, 727, 96, 'rect', 72, 60, 0, 2),
    ('Planta baja', '107', 2, 727, 156, 'rect', 72, 60, 0, 2),
    ('Planta baja', '6', 2, 858, 96, 'rect', 72, 60, 0, 2),
    ('Planta baja', '106', 2, 858, 156, 'rect', 72, 60, 0, 2),
    ('Planta baja', '5', 5, 991, 124, 'redonda', 86, 86, 0, 0),
    ('Planta baja', '10', 2, 681, 250, 'rect', 72, 62, 0, 0),
    ('Planta baja', '11', 2, 773, 250, 'rect', 72, 62, 0, 0),
    ('Planta baja', '12', 2, 865, 250, 'rect', 72, 62, 0, 0),
    ('Planta baja', '13', 2, 952, 250, 'rect', 72, 62, 0, 0),
    ('Planta baja', '14', 2, 1067, 258, 'rect', 72, 62, 0, 0),
    ('Planta baja', '18', 4, 692, 384, 'rect', 84, 72, 90, 0),
    ('Planta baja', '17', 4, 813, 384, 'rect', 84, 72, 90, 0),
    ('Planta baja', '16', 4, 929, 384, 'rect', 84, 72, 90, 0),
    ('Planta baja', '15', 4, 1059, 384, 'rect', 84, 72, 90, 0),
    ('Planta baja', '4', 2, 1163, 139, 'rect', 66, 66, 310, 0),
    ('Planta baja', '104', 2, 1121, 190, 'rect', 66, 66, 310, 0),
    ('Planta baja', '3', 2, 1270, 266, 'rect', 66, 66, 325, 0),
    ('Planta baja', '103', 2, 1216, 304, 'rect', 66, 66, 325, 0),
    ('Planta baja', '2', 2, 1312, 434, 'rect', 66, 66, 0, 0),
    ('Planta baja', '102', 2, 1246, 434, 'rect', 66, 66, 0, 0),
    ('Planta baja', '1', 2, 1173, 474, 'rect', 72, 62, 270, 1)
  ) AS v(salon, nombre, capacidad, x, y, forma, ancho, alto, rotacion, cabeceras) ON v.salon = p.nombre;

INSERT INTO fiesta_elementos ("salonId", tipo, etiqueta, x, y, ancho, alto, rotacion, color)
SELECT p.id, v.tipo, v.etiqueta, v.x, v.y, v.ancho, v.alto, v.rotacion, v.color
  FROM _planos p JOIN (VALUES
    ('Primer piso', 'texto', 'CALLE PALACIOS', 569, 28, 230, 23, 0, NULL),
    ('Primer piso', 'texto', 'CALLE VICE ALTE. O’CONNOR', 1388, 724, 230, 23, 90, NULL),
    ('Primer piso', 'escalera', 'ESCALERA', 498, 465, 313, 148, 0, NULL),
    ('Primer piso', 'pared', 'ESCENARIO', 1274, 569, 158, 204, 0, '#e2e8f0'),
    ('Primer piso', 'columna', NULL, 335, 275, 44, 44, 0, NULL),
    ('Primer piso', 'columna', NULL, 649, 275, 44, 44, 0, NULL),
    ('Primer piso', 'columna', NULL, 948, 275, 44, 44, 0, NULL),
    ('Primer piso', 'columna', NULL, 948, 514, 44, 44, 0, NULL),
    ('Primer piso', 'columna', NULL, 948, 657, 44, 44, 0, NULL),
    ('Primer piso', 'pared', NULL, 509, 52, 999, 7, 0, NULL),
    ('Primer piso', 'pared', NULL, 12, 559, 1019, 7, 90, NULL),
    ('Primer piso', 'pared', NULL, 683, 1067, 1347, 7, 0, NULL),
    ('Primer piso', 'pared', NULL, 1355, 723, 692, 7, 90, NULL),
    ('Primer piso', 'pared', NULL, 1051, 57, 95, 7, 7, NULL),
    ('Primer piso', 'pared', NULL, 1138, 79, 94, 7, 21, NULL),
    ('Primer piso', 'pared', NULL, 1217, 122, 93, 7, 36, NULL),
    ('Primer piso', 'pared', NULL, 1280, 182, 92, 7, 51, NULL),
    ('Primer piso', 'pared', NULL, 1325, 255, 90, 7, 66, NULL),
    ('Primer piso', 'pared', NULL, 1349, 337, 90, 7, 82, NULL),
    ('Primer piso', 'pared', NULL, 431, 727, 832, 4, 0, '#cbd5e1'),
    ('Primer piso', 'pared', NULL, 873, 733, 61, 4, 12, '#cbd5e1'),
    ('Primer piso', 'pared', NULL, 924, 755, 62, 4, 35, '#cbd5e1'),
    ('Primer piso', 'pared', NULL, 963, 796, 63, 4, 58, '#cbd5e1'),
    ('Primer piso', 'pared', NULL, 985, 850, 64, 4, 79, '#cbd5e1'),
    ('Primer piso', 'pared', NULL, 990, 973, 191, 4, 90, '#cbd5e1'),
    ('Primer piso', 'barra', 'BARRA', 1084, 1042, 184, 39, 0, NULL),
    ('Planta baja', 'texto', 'CALLE PALACIOS', 621, 38, 230, 23, 0, NULL),
    ('Planta baja', 'texto', 'CALLE VICE ALTE. O’CONNOR', 1388, 598, 230, 23, 90, NULL),
    ('Planta baja', 'entrada', 'ENTRADA', 445, 168, 115, 191, 0, NULL),
    ('Planta baja', 'columna', NULL, 616, 250, 41, 41, 0, NULL),
    ('Planta baja', 'columna', NULL, 1007, 250, 41, 41, 0, NULL),
    ('Planta baja', 'columna', NULL, 331, 288, 41, 41, 0, NULL),
    ('Planta baja', 'escalera', 'ESCALERA', 416, 492, 334, 113, 0, NULL),
    ('Planta baja', 'bano', 'DAMAS', 356, 660, 179, 144, 0, NULL),
    ('Planta baja', 'bano', 'CABALLEROS', 535, 660, 179, 144, 0, NULL),
    ('Planta baja', 'planta', 'PALMERA', 1274, 592, 150, 152, 0, NULL),
    ('Planta baja', 'pared', NULL, 533, 64, 1029, 7, 0, NULL),
    ('Planta baja', 'pared', NULL, 21, 400, 676, 7, 90, NULL),
    ('Planta baja', 'pared', NULL, 1355, 564, 349, 7, 90, NULL),
    ('Planta baja', 'pared', NULL, 688, 736, 1338, 7, 0, NULL),
    ('Planta baja', 'pared', NULL, 1085, 70, 85, 7, 8, NULL),
    ('Planta baja', 'pared', NULL, 1163, 92, 85, 7, 24, NULL),
    ('Planta baja', 'pared', NULL, 1232, 134, 86, 7, 39, NULL),
    ('Planta baja', 'pared', NULL, 1289, 194, 88, 7, 54, NULL),
    ('Planta baja', 'pared', NULL, 1329, 267, 89, 7, 69, NULL),
    ('Planta baja', 'pared', NULL, 1349, 349, 89, 7, 83, NULL),
    ('Planta baja', 'pared', NULL, 824, 507, 403, 5, 0, '#cbd5e1'),
    ('Planta baja', 'pared', NULL, 1045, 513, 48, 5, 15, '#cbd5e1'),
    ('Planta baja', 'pared', NULL, 1082, 534, 48, 5, 45, '#cbd5e1'),
    ('Planta baja', 'pared', NULL, 1103, 571, 48, 5, 75, '#cbd5e1'),
    ('Planta baja', 'pared', NULL, 1109, 663, 145, 5, 90, '#cbd5e1'),
    ('Planta baja', 'pared', NULL, 624, 547, 83, 5, 90, '#cbd5e1')
  ) AS v(salon, tipo, etiqueta, x, y, ancho, alto, rotacion, color) ON v.salon = p.nombre;

COMMENT ON TABLE fiestas IS 'Cenas especiales con reserva y precio por persona (Año Nuevo).';
COMMENT ON TABLE fiesta_mesas IS 'Plano propio de la fiesta: se edita sin tocar el salón de todos los días del POS.';
COMMENT ON TABLE fiesta_reserva_mesas IS 'Mesa asignada a una reserva. La mesa es la clave: no puede tener dos reservas.';
COMMENT ON COLUMN fiesta_pagos.turno IS 'MEDIODIA | NOCHE: turno en el que se cobró, para cruzar con la caja.';

COMMIT;
