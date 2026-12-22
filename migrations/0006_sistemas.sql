-- Los sistemas hermanos pasan a vivir en la base: sumar un cliente nuevo se hace desde el panel, sin desplegar.
-- Los que vienen en la variable SISTEMAS se siembran solos la primera vez (son «de fábrica»).
CREATE TABLE sistemas (
  id          TEXT PRIMARY KEY,              -- corto, en minúsculas; no cambia nunca (lo usan fichas, chat y lecciones)
  nombre      TEXT NOT NULL,
  salud_url   TEXT NOT NULL DEFAULT '',
  llave_hash  TEXT NOT NULL DEFAULT '',      -- la huella de la llave con que manda su ficha; la llave no se guarda
  llave_pista TEXT NOT NULL DEFAULT '',
  creado      TEXT NOT NULL,
  archivado   TEXT NOT NULL DEFAULT ''       -- fecha en que se archivó; vacío = activo
);

-- El libro de lo que pasa con los sistemas. No se edita ni se borra.
CREATE TABLE eventos_sistema (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  sistema TEXT NOT NULL,
  que     TEXT NOT NULL,
  quien   TEXT NOT NULL,
  cuando  TEXT NOT NULL
);
CREATE INDEX eventos_sistema_por_cuando ON eventos_sistema (cuando);
