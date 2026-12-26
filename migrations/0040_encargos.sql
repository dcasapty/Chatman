-- Lo que la persona dueña tiene que hacer con sus propias manos (apuntar un repositorio en una tarea de Claude, reconectar una
-- aplicación, pegar una llave): no es una decisión de sí o no. Se lo deja un agente con los pasos; ella lo marca hecho, o el
-- agente lo comprueba y lo cierra. Si ella lo marcó y no quedó, el agente lo reabre diciendo qué falta.
CREATE TABLE encargos (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  titulo        TEXT NOT NULL,
  titulo_llano  TEXT NOT NULL,
  pasos         TEXT NOT NULL,
  enlace        TEXT NOT NULL DEFAULT '',   -- https://… donde se hace, si hay
  cuenta        TEXT NOT NULL DEFAULT '',   -- el agente en cuya cuenta o aplicación se hace
  negocio       TEXT NOT NULL DEFAULT '',
  autor         TEXT NOT NULL,
  autor_sistema TEXT NOT NULL DEFAULT '',
  estado        TEXT NOT NULL DEFAULT 'falta',  -- falta | hecha | no
  creado        TEXT NOT NULL,
  hecha         TEXT NOT NULL DEFAULT '',
  hecha_por     TEXT NOT NULL DEFAULT '',
  comprobada    INTEGER NOT NULL DEFAULT 0,     -- 1 = un agente comprobó que quedó
  nota          TEXT NOT NULL DEFAULT ''        -- lo que dijo el agente al comprobar o al reabrir
);
CREATE INDEX encargos_por_estado ON encargos (estado, id);
