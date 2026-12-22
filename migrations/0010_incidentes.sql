-- Los incidentes y trampas que cada sistema ya tiene escritos en su propio documento de contexto. Llegan partidos
-- por sección, ya pasados por el limpiador. Cada envío de un sistema reemplaza los suyos.
CREATE TABLE incidentes (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  sistema  TEXT NOT NULL,
  clave    TEXT NOT NULL,              -- el título sin número, fecha ni signos: para reconocer «el mismo» en otro sistema
  seccion  TEXT NOT NULL DEFAULT '',   -- el apartado del documento donde está
  titulo   TEXT NOT NULL,
  fecha    TEXT NOT NULL DEFAULT '',
  texto    TEXT NOT NULL,
  cortado  INTEGER NOT NULL DEFAULT 0, -- 1 = era más largo; el resto está en el documento del sistema
  llano    TEXT NOT NULL,              -- título y texto sin acentos ni signos, para buscar
  commit_sha TEXT NOT NULL DEFAULT '',
  recibido TEXT NOT NULL
);
CREATE INDEX incidentes_por_sistema ON incidentes (sistema, id);
CREATE INDEX incidentes_por_clave ON incidentes (clave);
