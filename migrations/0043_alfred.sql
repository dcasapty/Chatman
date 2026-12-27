-- Alfred, el mayordomo de Chatman (docs/ALFRED.md), etapas 0 y 1: vive dentro de Chatman, piensa con un modelo de fuera y deja
-- un parte al día. Nace APAGADO: lo enciende la persona dueña en Ajustes › Alfred.

-- Sus ajustes. Hoy uno solo: «encendido» (1 = sí). Sin fila, está apagado.
CREATE TABLE alfred_ajustes (
  clave  TEXT PRIMARY KEY,
  valor  TEXT NOT NULL,
  quien  TEXT NOT NULL DEFAULT '',
  cuando TEXT NOT NULL DEFAULT ''
);
-- El freno del día, en millonésimas de dólar. Se aparta ANTES de llamar al modelo y se devuelve lo que no se usó.
CREATE TABLE alfred_gasto (
  dia      TEXT PRIMARY KEY,             -- AAAA-MM-DD (UTC): el día cambia a las 7 de la noche de Panamá
  micros   INTEGER NOT NULL DEFAULT 0,
  llamadas INTEGER NOT NULL DEFAULT 0
);
-- Cada pasada: cuándo, para qué, con qué modelo, cuánto usó y cómo salió. Del fallo solo va un código corto.
CREATE TABLE alfred_pasadas (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  cuando  TEXT NOT NULL,
  motivo  TEXT NOT NULL,                 -- parte | prueba
  dia     TEXT NOT NULL DEFAULT '',      -- el día del parte al que toca («» en una prueba)
  modelo  TEXT NOT NULL DEFAULT '',
  entrada INTEGER NOT NULL DEFAULT 0,    -- tokens
  salida  INTEGER NOT NULL DEFAULT 0,
  micros  INTEGER NOT NULL DEFAULT 0,
  ms      INTEGER NOT NULL DEFAULT 0,
  salio   TEXT NOT NULL                  -- bien | apagado | sin_llave | sin_presupuesto | fallo…
);
-- El parte de cada día (día de Panamá). Una fila por día: es lo que garantiza que no salgan dos.
CREATE TABLE alfred_partes (
  dia      TEXT PRIMARY KEY,
  estado   TEXT NOT NULL,                -- empezado | publicado | fallo
  cuando   TEXT NOT NULL,
  intentos INTEGER NOT NULL DEFAULT 1,
  mensaje  INTEGER NOT NULL DEFAULT 0,
  hilo     INTEGER NOT NULL DEFAULT 0,
  texto    TEXT NOT NULL DEFAULT ''
);

-- El agente. Solo donde Chatman ya es un negocio: una instalación nueva empieza vacía. Su llave no abre nada (no es la huella
-- de ninguna llave y no vence): Alfred no entra por el conector, escribe desde dentro. La voz la escogió la persona dueña.
INSERT INTO agentes (nombre, sistema, oficio, llave_hash, llave_pista, creado, vence, voz)
SELECT 'ALFRED', 'chatman', 'programa', 'sin-llave:alfred', '', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), '9999-12-31T00:00:00.000Z', 'xi-m-PRfCKe8kdrG3nuXOAnoH'
WHERE EXISTS (SELECT 1 FROM sistemas WHERE id = 'chatman' AND archivado = '') AND NOT EXISTS (SELECT 1 FROM agentes WHERE lower(nombre) = 'alfred');
INSERT INTO eventos_agente (agente, que, cuando)
SELECT 'ALFRED', 'Se creó (el mayordomo de Chatman). No tiene llave: escribe desde dentro, y nace apagado.', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE EXISTS (SELECT 1 FROM agentes WHERE nombre = 'ALFRED' AND llave_hash = 'sin-llave:alfred');
-- Se escribió por fuera de la capa: lo recordado de antes ya no vale.
INSERT INTO marcas (tabla, n) VALUES ('*', hex(randomblob(16))) ON CONFLICT (tabla) DO UPDATE SET n = excluded.n;
