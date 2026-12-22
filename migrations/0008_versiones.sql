-- La historia de lo que estuvo en vivo: cada vez que la salud de un sistema reporta una versión distinta de la última
-- anotada, es que hubo un despliegue. Chatman no despliega nada: solo lo ve pasar.
CREATE TABLE despliegues (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  sistema TEXT NOT NULL,
  version TEXT NOT NULL,            -- los primeros caracteres del commit que quedó en vivo
  visto   TEXT NOT NULL             -- cuándo lo vio Chatman por primera vez (revisa cada hora: no es la hora exacta)
);
CREATE INDEX despliegues_por_sistema ON despliegues (sistema, id);
