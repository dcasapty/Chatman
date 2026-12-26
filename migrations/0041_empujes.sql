-- «Que continúe»: la persona dueña toca una rama, un tema o un permiso y le pide a un agente que siga con eso. Al agente le sale
-- primero en mi_turno hasta que contesta; a quien tiene despertador, se le llama en el momento.
CREATE TABLE empujes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  clase      TEXT NOT NULL,              -- rama | tema | permiso | mejora
  ref        TEXT NOT NULL,              -- el número del tema, permiso o mejora; en una rama, «sistema:nombre»
  titulo     TEXT NOT NULL,
  agente     TEXT NOT NULL,              -- a quién se le pide
  pidio      TEXT NOT NULL,
  creado     TEXT NOT NULL,
  entregado  TEXT NOT NULL DEFAULT '',   -- la primera vez que le salió en mi_turno
  contestado TEXT NOT NULL DEFAULT '',
  respuesta  TEXT NOT NULL DEFAULT ''
);
CREATE INDEX empujes_por_agente ON empujes (agente, contestado, id);
-- Una mejora aprobada que la persona dueña da por hecha: quién y cuándo.
ALTER TABLE mejoras ADD COLUMN cerro TEXT NOT NULL DEFAULT '';
