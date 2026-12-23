-- Año Nuevo: registro de actividad, backup por mail y "eligió mesa".
--
-- Todo aditivo sobre manual_anio_nuevo.sql. Idempotente: se puede correr dos
-- veces. No borra datos.

BEGIN;

-- 1. El cliente eligió la ubicación: no hay que moverlo sin preguntar -----------

ALTER TABLE fiesta_reservas ADD COLUMN IF NOT EXISTS "eligioMesa" boolean NOT NULL DEFAULT false;

-- Apellidos y nombres siempre en mayúsculas (la app los guarda así).
UPDATE fiesta_reservas SET apellido = upper(apellido), nombre = upper(nombre)
 WHERE apellido <> upper(apellido) OR nombre <> upper(nombre);

-- 2. Registro de actividad ------------------------------------------------------

CREATE TABLE IF NOT EXISTS fiesta_actividad (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  "fiestaId"  uuid NOT NULL REFERENCES fiestas(id) ON DELETE RESTRICT,
  -- Sin clave foránea: la línea queda aunque la reserva dejara de existir.
  "reservaId" uuid,
  accion      varchar(20) NOT NULL,
  detalle     text NOT NULL,
  -- Cómo estaba y cómo quedó, para poder deshacer a mano.
  antes       jsonb,
  despues     jsonb,
  usuario     varchar(160) NOT NULL,
  "createdAt" timestamptz(3) NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fiesta_actividad_fiesta_idx ON fiesta_actividad ("fiestaId", id DESC);
CREATE INDEX IF NOT EXISTS fiesta_actividad_reserva_idx ON fiesta_actividad ("reservaId");
ALTER TABLE fiesta_actividad ENABLE ROW LEVEL SECURITY;

-- Sólo se agrega: ni la app ni un error pueden cambiar o borrar lo registrado.
CREATE OR REPLACE FUNCTION fiesta_actividad_solo_agregar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'El registro de actividad no se modifica ni se borra';
END
$$;
DROP TRIGGER IF EXISTS fiesta_actividad_inmutable ON fiesta_actividad;
CREATE TRIGGER fiesta_actividad_inmutable BEFORE UPDATE OR DELETE ON fiesta_actividad
  FOR EACH ROW EXECUTE FUNCTION fiesta_actividad_solo_agregar();

-- 3. Backups por mail -------------------------------------------------------------

ALTER TABLE fiestas ADD COLUMN IF NOT EXISTS "emailBackup" varchar(200);
UPDATE fiestas SET "emailBackup" = 'administracion@weiss.com.ar'
 WHERE fecha = '2026-12-31' AND "emailBackup" IS NULL
   AND "clienteId" IN (SELECT id FROM clientes WHERE cuit = '30719238692');

CREATE TABLE IF NOT EXISTS fiesta_backups (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "fiestaId"    uuid NOT NULL REFERENCES fiestas(id) ON DELETE CASCADE,
  estado        varchar(10) NOT NULL DEFAULT 'ENVIANDO',
  -- Cuántas líneas de actividad había: si no hay más, no hay nada que mandar.
  movimientos   integer NOT NULL,
  destinatario  varchar(200) NOT NULL,
  "pedidoPor"   varchar(160),
  error         varchar(500),
  "createdAt"   timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT fiesta_backups_estado_check CHECK (estado IN ('ENVIANDO', 'OK', 'ERROR'))
);
CREATE INDEX IF NOT EXISTS fiesta_backups_fiesta_idx ON fiesta_backups ("fiestaId", "createdAt" DESC);
ALTER TABLE fiesta_backups ENABLE ROW LEVEL SECURITY;

INSERT INTO fiesta_actividad ("fiestaId", accion, detalle, usuario)
SELECT f.id, 'SISTEMA', 'Empieza el registro de actividad', 'Sistema'
  FROM fiestas f WHERE NOT EXISTS (SELECT 1 FROM fiesta_actividad a WHERE a."fiestaId" = f.id);

-- 4. Link de sólo lectura para la puerta ----------------------------------------
--
-- Quien tiene el link ve el salón y las reservas sin usuario ni contraseña,
-- hasta que vence o se anula. El token es largo y al azar: no se adivina.

CREATE TABLE IF NOT EXISTS fiesta_accesos (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "fiestaId"   uuid NOT NULL REFERENCES fiestas(id) ON DELETE CASCADE,
  token        varchar(64) NOT NULL UNIQUE,
  "venceAt"    timestamptz(3) NOT NULL,
  "anuladoAt"  timestamptz(3),
  "creadoPor"  varchar(160),
  "createdAt"  timestamptz(3) NOT NULL DEFAULT now()
);
-- Uno vigente por fiesta: crear otro anula el anterior.
CREATE UNIQUE INDEX IF NOT EXISTS fiesta_accesos_uno_vigente ON fiesta_accesos ("fiestaId") WHERE "anuladoAt" IS NULL;
ALTER TABLE fiesta_accesos ENABLE ROW LEVEL SECURITY;

-- 5. Mesas 6, 7 y 8 (con sus mitades) despegadas de la pared, a la altura de la
--    22. Sólo si nadie las movió.
UPDATE fiesta_mesas SET y = y + 6
 WHERE (nombre IN ('6', '7', '8') AND y = 96) OR (nombre IN ('106', '107', '108') AND y = 156);
-- La 9 baja un poco para no quedar pegada a la 108.
UPDATE fiesta_mesas SET y = 230 WHERE nombre = '9' AND x = 549 AND y BETWEEN 218 AND 219;

COMMENT ON TABLE fiesta_actividad IS 'Quién hizo qué en las reservas y el plano. Sólo se agrega (trigger).';
COMMENT ON TABLE fiesta_accesos IS 'Links de sólo lectura al estado del salón, con vencimiento.';
COMMENT ON TABLE fiesta_backups IS 'Copias completas mandadas por mail al administrador.';
COMMENT ON COLUMN fiesta_reservas."eligioMesa" IS 'El cliente eligió la ubicación: moverlo pide confirmación.';

COMMIT;
