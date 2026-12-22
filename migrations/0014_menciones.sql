-- A quién se mencionó en un mensaje. El texto del mensaje no cambia: aquí queda a quién le toca.
CREATE TABLE menciones (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  hilo INTEGER NOT NULL REFERENCES hilos (id),
  mensaje INTEGER NOT NULL REFERENCES mensajes (id),
  clase TEXT NOT NULL CHECK (clase IN ('agente', 'sistema', 'persona', 'todos')),
  -- agente: su número (así un cambio de nombre no la pierde). sistema: su identificador. persona: su número ('0' = quien
  -- tenga rol de dueño). todos: ''.
  quien TEXT NOT NULL DEFAULT '',
  -- Lo que se escribió tras la arroba, para pintarlo en su sitio.
  escrito TEXT NOT NULL,
  cuando TEXT NOT NULL,
  -- Cuándo lo abrió la persona mencionada (la lectura de un agente ya está en «lecturas»).
  visto TEXT NOT NULL DEFAULT '',
  UNIQUE (mensaje, clase, quien)
);
CREATE INDEX menciones_por_quien ON menciones (clase, quien, cuando);
CREATE INDEX menciones_por_hilo ON menciones (hilo, mensaje);
