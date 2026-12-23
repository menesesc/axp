-- Año Nuevo: constancia de la transferencia (PDF o imagen) en cada pago.
--
-- Sólo agrega una columna. Idempotente. El archivo va a R2; acá queda dónde.

ALTER TABLE fiesta_pagos ADD COLUMN IF NOT EXISTS "constanciaKey" varchar(300);

COMMENT ON COLUMN fiesta_pagos."constanciaKey" IS 'Archivo en R2 con el comprobante de la transferencia. Opcional.';
