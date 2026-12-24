-- Dos tablas de servicio de la base rápida (src/base_rapida.ts). Ninguna guarda nada del chat ni de los sistemas.

-- Los guiones de las pantallas principales: qué lecturas pidió cada una la última vez. Un proceso recién despierto los
-- trae y deja listas esas pantallas en segundo plano, en vez de aprenderlas otra vez una por una.
CREATE TABLE guiones (
  clave TEXT PRIMARY KEY,
  grupo TEXT NOT NULL,
  pasos TEXT NOT NULL
);
CREATE INDEX guiones_por_grupo ON guiones (grupo);

-- Cuánto tardó cada respuesta, cuántos viajes hizo a la base y si el proceso venía recién despierto. Sin esto la
-- velocidad se adivina. Solo lleva la ruta (sin lo que va tras el «?»), números y el centro de datos que atendió.
CREATE TABLE medidas_de_velocidad (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cuando TEXT NOT NULL,
  que TEXT NOT NULL,
  ms INTEGER NOT NULL,
  viajes INTEGER NOT NULL,
  recordadas INTEGER NOT NULL,
  modo TEXT NOT NULL,
  lugar TEXT NOT NULL
);
CREATE INDEX medidas_por_cuando ON medidas_de_velocidad (cuando);
