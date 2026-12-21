-- Etapa 1: lo que cada sistema TIENE (módulos, componentes y herramientas), su ficha y su salud en vivo.
-- Nada de esto guarda datos del negocio: solo nombres técnicos, versiones y huellas del código.

-- Una fila por ficha recibida (historial; nunca se borra).
CREATE TABLE fichas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sistema TEXT NOT NULL,
  ficha_version INTEGER NOT NULL,
  commit_sha TEXT NOT NULL DEFAULT '',
  commit_fecha TEXT NOT NULL DEFAULT '',
  rama TEXT NOT NULL DEFAULT '',
  generada TEXT NOT NULL DEFAULT '',
  recibida TEXT NOT NULL,
  n_modulos INTEGER NOT NULL DEFAULT 0,
  n_componentes INTEGER NOT NULL DEFAULT 0,
  n_herramientas INTEGER NOT NULL DEFAULT 0,
  n_pruebas INTEGER NOT NULL DEFAULT 0,
  quitados INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX fichas_por_sistema ON fichas (sistema, id DESC);

-- El estado ACTUAL de cada sistema: se reemplaza entero con cada ficha.
-- tipo: 'modulo' (addons/*) o 'componente' (edge, juan, puente-wa, docker, scripts).
CREATE TABLE piezas (
  sistema TEXT NOT NULL,
  tipo TEXT NOT NULL,
  nombre TEXT NOT NULL,
  version TEXT NOT NULL DEFAULT '',
  titulo TEXT NOT NULL DEFAULT '',
  huella TEXT NOT NULL DEFAULT '',
  n_archivos INTEGER NOT NULL DEFAULT 0,
  n_pruebas INTEGER NOT NULL DEFAULT 0,
  n_migraciones INTEGER NOT NULL DEFAULT 0,
  depende TEXT NOT NULL DEFAULT '[]',
  archivos TEXT NOT NULL DEFAULT '{}',
  PRIMARY KEY (sistema, tipo, nombre)
);

CREATE TABLE herramientas (
  sistema TEXT NOT NULL,
  nombre TEXT NOT NULL,
  descripcion TEXT NOT NULL DEFAULT '',
  nivel TEXT NOT NULL DEFAULT 'lectura',
  categoria TEXT NOT NULL DEFAULT 'general',
  modulo TEXT NOT NULL DEFAULT '',
  agentes INTEGER NOT NULL DEFAULT 0,
  parametros TEXT NOT NULL DEFAULT '[]',
  huella TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (sistema, nombre)
);

-- La última lectura de la salud en vivo de cada sistema (una fila por sistema).
CREATE TABLE salud (
  sistema TEXT PRIMARY KEY,
  cuando TEXT NOT NULL,
  estado TEXT NOT NULL,
  http INTEGER NOT NULL DEFAULT 0,
  version TEXT NOT NULL DEFAULT '',
  base_al_dia TEXT NOT NULL DEFAULT '',
  humo TEXT NOT NULL DEFAULT '',
  detalle TEXT NOT NULL DEFAULT ''
);

-- Misma cosa con nombre distinto: `nombre` se trata como `canonico` al comparar.
CREATE TABLE alias (
  tipo TEXT NOT NULL,
  nombre TEXT NOT NULL,
  canonico TEXT NOT NULL,
  PRIMARY KEY (tipo, nombre)
);

-- «Este sistema no necesita esto», con el motivo escrito.
CREATE TABLE no_aplica (
  tipo TEXT NOT NULL,
  nombre TEXT NOT NULL,
  sistema TEXT NOT NULL,
  motivo TEXT NOT NULL,
  cuando TEXT NOT NULL,
  PRIMARY KEY (tipo, nombre, sistema)
);

-- Intentos fallidos de entrar al panel (para frenar a quien prueba claves).
CREATE TABLE intentos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  origen TEXT NOT NULL,
  cuando TEXT NOT NULL
);
CREATE INDEX intentos_por_origen ON intentos (origen, cuando);
