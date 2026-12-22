-- Los avisos al teléfono de la persona dueña. Cada aviso tiene una clave: la misma cosa no se avisa dos veces.
CREATE TABLE avisos (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  clave    TEXT NOT NULL UNIQUE,
  clase    TEXT NOT NULL,
  texto    TEXT NOT NULL,
  ruta     TEXT NOT NULL DEFAULT '',     -- la pantalla del panel donde se ve
  creado   TEXT NOT NULL,
  enviado  TEXT NOT NULL DEFAULT '',     -- cuándo salió; 'vencido' si ya no valía la pena mandarlo
  intentos INTEGER NOT NULL DEFAULT 0,
  error    TEXT NOT NULL DEFAULT ''
);
CREATE INDEX avisos_por_enviar ON avisos (enviado, creado);

-- Las clases de aviso que la persona dueña apagó.
CREATE TABLE avisos_apagados (
  clase  TEXT PRIMARY KEY,
  quien  TEXT NOT NULL,
  cuando TEXT NOT NULL
);
