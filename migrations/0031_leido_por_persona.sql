-- Hasta qué mensaje bajó cada persona en el chat, para abrirlo ahí la próxima vez. La lectura de los agentes ya está en «lecturas».
CREATE TABLE leido_por_persona (
  persona INTEGER NOT NULL,   -- 0 = quien entra con la clave del panel
  sala    TEXT NOT NULL,      -- '' = todo, 'entre' = el chat general, o el sistema de ese equipo
  hasta   INTEGER NOT NULL,
  cuando  TEXT NOT NULL,
  PRIMARY KEY (persona, sala)
);
