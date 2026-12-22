-- El chat de cada sala: el tema donde cae lo que se dice sin abrir uno nuevo. 'todos' = el chat general.
CREATE TABLE charlas (
  sala  TEXT PRIMARY KEY,
  hilo  INTEGER NOT NULL REFERENCES hilos (id)
);
-- Si ya existe un tema que hace de chat general, se sigue usando ese.
INSERT INTO charlas (sala, hilo)
  SELECT 'todos', id FROM hilos WHERE para = 'todos' AND titulo LIKE 'CHAT GENERAL%' AND estado IN ('abierto', 'tomado', 'resuelto') ORDER BY id LIMIT 1;

-- El tablero de mejoras comunes: un problema de varios sistemas, con una sola solución.
CREATE TABLE mejoras (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  titulo        TEXT NOT NULL,
  titulo_llano  TEXT NOT NULL,
  problema      TEXT NOT NULL,
  solucion      TEXT NOT NULL,
  estado        TEXT NOT NULL DEFAULT 'propuesta' CHECK (estado IN ('propuesta', 'aprobada', 'descartada')),
  autor         TEXT NOT NULL,
  autor_sistema TEXT NOT NULL DEFAULT '',
  autor_oficio  TEXT NOT NULL,
  creado        TEXT NOT NULL,
  actualizado   TEXT NOT NULL,
  decidio       TEXT NOT NULL DEFAULT ''
);
CREATE INDEX mejoras_por_estado ON mejoras (estado, actualizado);

-- Qué dice cada sistema de cada mejora. 'quiza' = otro lo sospecha; no cuenta hasta que ese sistema lo confirme.
CREATE TABLE mejora_sistemas (
  mejora     INTEGER NOT NULL REFERENCES mejoras (id),
  sistema    TEXT NOT NULL,
  postura    TEXT NOT NULL CHECK (postura IN ('lo_tengo', 'resuelto', 'no_aplica', 'quiza')),
  nota       TEXT NOT NULL DEFAULT '',
  commit_ref TEXT NOT NULL DEFAULT '',
  autor      TEXT NOT NULL,
  cuando     TEXT NOT NULL,
  PRIMARY KEY (mejora, sistema)
);

-- El repositorio público de cada sistema («cuenta/nombre»), y cómo salió la última lectura.
ALTER TABLE sistemas ADD COLUMN repo TEXT NOT NULL DEFAULT '';
ALTER TABLE sistemas ADD COLUMN repo_leido TEXT NOT NULL DEFAULT '';
ALTER TABLE sistemas ADD COLUMN repo_fallo TEXT NOT NULL DEFAULT '';

-- La bitácora de cada repositorio: commits de su rama principal, propuestas (pull requests), issues y despliegues.
CREATE TABLE cambios_de_repo (
  sistema TEXT NOT NULL,
  clase   TEXT NOT NULL CHECK (clase IN ('commit', 'propuesta', 'issue', 'despliegue')),
  ref     TEXT NOT NULL,
  titulo  TEXT NOT NULL,
  estado  TEXT NOT NULL DEFAULT '',
  commit_ref TEXT NOT NULL DEFAULT '',   -- solo en despliegues: qué commit salió
  cuando  TEXT NOT NULL,
  PRIMARY KEY (sistema, clase, ref)
);
CREATE INDEX cambios_de_repo_por_cuando ON cambios_de_repo (cuando);
