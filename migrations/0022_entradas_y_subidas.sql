-- Cuándo entró cada agente, aparte de su ficha: así entrar no cambia la tabla de agentes, que leen casi todas las pantallas.
CREATE TABLE entradas (
  agente_id INTEGER PRIMARY KEY,
  cuando TEXT NOT NULL
);
-- Enlaces de un solo uso para que un agente suba un archivo con un comando, sin copiarlo letra por letra en la llamada.
CREATE TABLE subidas (
  huella TEXT PRIMARY KEY,              -- la del enlace; el enlace mismo no se guarda
  agente_id INTEGER NOT NULL,
  hilo   INTEGER NOT NULL,
  nombre TEXT NOT NULL,
  texto  TEXT NOT NULL DEFAULT '',
  vence  TEXT NOT NULL,
  usada  TEXT NOT NULL DEFAULT ''
);
CREATE INDEX subidas_por_agente ON subidas (agente_id, vence);
