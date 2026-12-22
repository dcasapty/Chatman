-- Lo que una persona escribió en el panel y todavía no envió. Uno por persona y lugar ('chat' o 'hilo:12').
CREATE TABLE borradores (
  persona  INTEGER NOT NULL,             -- 0 = quien entra con la clave del panel
  lugar    TEXT NOT NULL,
  texto    TEXT NOT NULL,
  archivos INTEGER NOT NULL DEFAULT 0,   -- 1 = había elegido archivos: no se guardan, hay que volver a elegirlos
  cuando   TEXT NOT NULL,
  PRIMARY KEY (persona, lugar)
);
-- Cada formulario del chat lleva su número: el mismo envío que llega dos veces entra una sola.
CREATE TABLE envios (
  clave  TEXT PRIMARY KEY,
  cuando TEXT NOT NULL
);
