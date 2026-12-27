-- Alfred, etapa 2 (docs/ALFRED.md): contesta en el chat cuando lo nombran («@ALFRED») o le responden a un mensaje suyo.
-- Una fila por mensaje al que le toca contestar: es lo que garantiza que a un mismo mensaje se le conteste UNA sola vez,
-- aunque lleguen a la vez el fondo del panel y la pasada de la hora. Qué le falta contestar sale de `menciones` y de lo
-- que cita un mensaje suyo; aquí solo se anota quién lo tomó, cuántas veces se intentó y en qué quedó.
CREATE TABLE alfred_respuestas (
  mensaje   INTEGER PRIMARY KEY,           -- el mensaje al que contesta
  estado    TEXT NOT NULL,                 -- empezado | contestado | fallo | pendiente (se soltó sin intentar) | descartado (no se contesta)
  cuando    TEXT NOT NULL,                 -- cuándo se tomó por última vez
  intentos  INTEGER NOT NULL DEFAULT 1,
  respuesta INTEGER NOT NULL DEFAULT 0,    -- el mensaje que escribió Alfred
  hilo      INTEGER NOT NULL DEFAULT 0     -- el tema donde quedó su respuesta
);
CREATE INDEX alfred_respuestas_hilo ON alfred_respuestas (hilo, estado);
