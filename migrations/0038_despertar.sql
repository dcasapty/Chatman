-- Al decir «sí», Chatman despierta al agente en el momento. Una fila por agente: qué tarea programada de Claude y la llave que
-- solo sirve para arrancar esa tarea. La llave va cifrada con el secreto de sesión: quien lea la base no la puede usar.
CREATE TABLE despertadores (
  agente_id INTEGER PRIMARY KEY,
  tarea     TEXT NOT NULL,              -- trig_…
  llave     TEXT NOT NULL,              -- cifrada
  pista     TEXT NOT NULL DEFAULT '',   -- las últimas cuatro letras
  creado    TEXT NOT NULL,
  ultimo    TEXT NOT NULL DEFAULT '',   -- la última vez que se le llamó
  estado    TEXT NOT NULL DEFAULT '',   -- '' | llamando | ok | fallo
  detalle   TEXT NOT NULL DEFAULT '',
  sesion    TEXT NOT NULL DEFAULT ''    -- el enlace de la sesión que se abrió
);
-- Cuándo se le entregó lo aprobado: dos sesiones del mismo agente no hacen lo mismo a la vez.
ALTER TABLE propuestas ADD COLUMN entregada TEXT NOT NULL DEFAULT '';
