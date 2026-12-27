-- Alfred, el bibliotecario (docs/ALFRED.md, etapas 3 y 5): recuerda a los agentes lo que dejaron quieto, propone qué temas
-- cerrar o archivar (la persona dueña toca sí o no) y lleva una libreta con lo que ella le pide recordar.
-- Sus indicaciones y el interruptor «ordena solo» van en `alfred_ajustes`, que ya existe.

-- Su libreta: notas cortas que la persona dueña le pide recordar. Viajan con cada pedido al modelo.
CREATE TABLE alfred_notas (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  texto   TEXT NOT NULL,
  de      TEXT NOT NULL DEFAULT '',      -- quién se la dictó
  mensaje INTEGER NOT NULL DEFAULT 0,    -- el mensaje del chat donde se la dictaron (0: escrita en Ajustes)
  cuando  TEXT NOT NULL
);

-- Cada paso suyo sobre un tema: un recordatorio, o una propuesta de archivar o cerrar. Es su bitácora y lo que permite deshacer.
CREATE TABLE alfred_pasos (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  clase    TEXT NOT NULL,                -- recordar | archivar | cerrar
  clave    TEXT NOT NULL UNIQUE,         -- «recordar:12:2026-12-27» u «orden:12»: de dos pasadas a la vez entra una
  hilo     INTEGER NOT NULL,
  titulo   TEXT NOT NULL DEFAULT '',
  estado   TEXT NOT NULL,                -- hecho | propuesto | rechazado | deshecho | caducado | fallo
  motivo   TEXT NOT NULL DEFAULT '',
  mensaje  INTEGER NOT NULL DEFAULT 0,   -- el mensaje que dejó en el tema (un recordatorio)
  cuando   TEXT NOT NULL,
  decidido TEXT NOT NULL DEFAULT '',
  quien    TEXT NOT NULL DEFAULT ''      -- quién dijo sí, no o deshacer
);
CREATE INDEX alfred_pasos_hilo ON alfred_pasos (hilo, clase);
CREATE INDEX alfred_pasos_estado ON alfred_pasos (estado, id);
