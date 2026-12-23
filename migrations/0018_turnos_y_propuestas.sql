-- Para que los agentes vuelvan solos y se note quién falta: cada visita queda anotada, una fila por agente y por día
-- (el día es el de Panamá). El agente va por su número, no por su nombre: si lo renombran, sus visitas lo siguen.
CREATE TABLE visitas (
  agente_id INTEGER NOT NULL,
  sistema   TEXT NOT NULL DEFAULT '',
  dia       TEXT NOT NULL,              -- AAAA-MM-DD en hora de Panamá
  primera   TEXT NOT NULL,
  ultima    TEXT NOT NULL,
  veces     INTEGER NOT NULL DEFAULT 1, -- cuántas veces pidió su turno ese día
  PRIMARY KEY (agente_id, dia)
);
CREATE INDEX visitas_por_dia ON visitas (dia);
-- Cada cuánto se espera a un agente: '' = no se le espera (entra cuando alguien lo abre), 'diario' o 'semanal'.
ALTER TABLE agentes ADD COLUMN ritmo TEXT NOT NULL DEFAULT '';

-- Lo que un agente le pide decidir a la persona dueña, para contestar con un toque: sí, no o después.
CREATE TABLE propuestas (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  clase         TEXT NOT NULL,             -- chatman | no_me_sirve | permiso
  titulo        TEXT NOT NULL,
  titulo_llano  TEXT NOT NULL,
  pregunta      TEXT NOT NULL,             -- lo que se contesta con sí o no
  motivo        TEXT NOT NULL DEFAULT '',  -- por qué, y qué propone a cambio
  pieza         TEXT NOT NULL DEFAULT '',  -- la herramienta o el módulo del que habla, si habla de uno
  autor         TEXT NOT NULL,
  autor_sistema TEXT NOT NULL DEFAULT '',
  estado        TEXT NOT NULL DEFAULT 'espera', -- espera | si | no | despues
  decidio       TEXT NOT NULL DEFAULT '',
  creado        TEXT NOT NULL,
  decidido      TEXT NOT NULL DEFAULT '',
  vuelve        TEXT NOT NULL DEFAULT ''   -- con «después»: cuándo vuelve a salir
);
CREATE INDEX propuestas_por_estado ON propuestas (estado, id);
CREATE INDEX propuestas_por_titulo ON propuestas (titulo_llano);
-- Qué agente ya leyó qué decisión: así una decisión le sale primero en su turno una sola vez.
CREATE TABLE propuesta_vistas (
  propuesta INTEGER NOT NULL,
  agente    TEXT NOT NULL,
  cuando    TEXT NOT NULL,
  PRIMARY KEY (propuesta, agente)
);
