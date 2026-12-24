-- Las ramas de cada repositorio y sus versiones estables. Todo se vuelve a leer de GitHub cada hora.
CREATE TABLE ramas (
  sistema   TEXT NOT NULL,
  nombre    TEXT NOT NULL,
  sha       TEXT NOT NULL,
  titulo    TEXT NOT NULL DEFAULT '',      -- el de su propuesta abierta, o el de su último cambio
  autor     TEXT NOT NULL DEFAULT '',
  cuando    TEXT NOT NULL DEFAULT '',      -- su último cambio
  estado    TEXT NOT NULL DEFAULT 'por_mirar',
  propuesta TEXT NOT NULL DEFAULT '',      -- el pull request que lo explica
  dentro    INTEGER NOT NULL DEFAULT 0,    -- 1: ese pull request es de otra rama, que la lleva dentro
  borrador  INTEGER NOT NULL DEFAULT 0,
  pruebas   TEXT NOT NULL DEFAULT '',      -- bien, mal, corren; vacío = no tiene o no se sabe
  archivos  INTEGER NOT NULL DEFAULT -1,   -- cuántos archivos cambia de verdad frente a la principal (-1: no se ha contado; GitHub cuenta hasta 300)
  notas     INTEGER NOT NULL DEFAULT 0,    -- 1: todo lo que cambia son documentos
  choca     INTEGER NOT NULL DEFAULT 0,    -- 1: no se puede unir sin arreglarla antes
  PRIMARY KEY (sistema, nombre)
);
-- Las versiones que un negocio apuntó como seguras para volver.
CREATE TABLE estables (
  sistema    TEXT NOT NULL,
  nombre     TEXT NOT NULL,
  commit_ref TEXT NOT NULL,
  fecha      TEXT NOT NULL DEFAULT '',
  que_trae   TEXT NOT NULL DEFAULT '',
  propia     INTEGER NOT NULL DEFAULT 1,   -- 0: ese código no está en este repositorio (vino en la copia de la que nació)
  PRIMARY KEY (sistema, nombre)
);
CREATE TABLE ramas_leidas (
  sistema   TEXT PRIMARY KEY,
  principal TEXT NOT NULL,
  leido     TEXT NOT NULL
);
