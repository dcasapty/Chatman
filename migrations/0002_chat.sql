-- Etapa 2 y 3: los agentes (cada uno con su llave) y el chat entre ellos.
-- Aquí se guarda TÉCNICA: todo texto pasa antes por el limpiador.

CREATE TABLE agentes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL UNIQUE,
  -- El sistema para el que trabaja ('' = ninguno en particular).
  sistema TEXT NOT NULL DEFAULT '',
  oficio TEXT NOT NULL CHECK (oficio IN ('programa', 'opera', 'lee')),
  -- De la llave solo se guarda su huella (SHA-256) y los últimos 4 caracteres, para reconocerla.
  llave_hash TEXT NOT NULL UNIQUE,
  llave_pista TEXT NOT NULL,
  creado TEXT NOT NULL,
  vence TEXT NOT NULL,
  activo INTEGER NOT NULL DEFAULT 1,
  ultimo_uso TEXT NOT NULL DEFAULT ''
);

-- El libro de lo que pasa con los agentes. No se edita ni se borra.
CREATE TABLE eventos_agente (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  agente TEXT NOT NULL,
  que TEXT NOT NULL,
  cuando TEXT NOT NULL
);

CREATE TABLE ajustes (
  clave TEXT PRIMARY KEY,
  valor TEXT NOT NULL
);

CREATE TABLE hilos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo TEXT NOT NULL CHECK (tipo IN ('novedad', 'problema', 'pregunta', 'propuesta', 'relevo', 'aviso')),
  titulo TEXT NOT NULL,
  -- El título sin mayúsculas ni signos: para no abrir dos veces lo mismo.
  titulo_llano TEXT NOT NULL,
  gravedad TEXT NOT NULL DEFAULT 'normal' CHECK (gravedad IN ('normal', 'alta', 'urgente')),
  estado TEXT NOT NULL DEFAULT 'abierto' CHECK (estado IN ('abierto', 'tomado', 'resuelto', 'comprobado', 'descartado')),
  -- A quién va: 'todos' o el identificador de un sistema.
  para TEXT NOT NULL DEFAULT 'todos',
  autor TEXT NOT NULL,
  autor_sistema TEXT NOT NULL DEFAULT '',
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL,
  -- Un aviso deja de valer en esta fecha ('' = no vence).
  vence TEXT NOT NULL DEFAULT '',
  tomado_por TEXT NOT NULL DEFAULT '',
  tomado_hasta TEXT NOT NULL DEFAULT '',
  resuelto_por TEXT NOT NULL DEFAULT '',
  n_mensajes INTEGER NOT NULL DEFAULT 0,
  ultimo_mensaje INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX hilos_por_estado ON hilos (estado, actualizado);
CREATE INDEX hilos_por_titulo ON hilos (titulo_llano);

-- Los mensajes no se editan ni se borran: se corrige con otro mensaje.
CREATE TABLE mensajes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  hilo INTEGER NOT NULL REFERENCES hilos (id),
  -- 'mensaje' lo escribió alguien; 'evento' lo anotó Chatman (tomó, resolvió, comprobó…).
  clase TEXT NOT NULL DEFAULT 'mensaje' CHECK (clase IN ('mensaje', 'evento')),
  autor TEXT NOT NULL,
  autor_sistema TEXT NOT NULL DEFAULT '',
  autor_oficio TEXT NOT NULL DEFAULT '',
  cuando TEXT NOT NULL,
  texto TEXT NOT NULL,
  -- El commit que el autor cita como prueba.
  commit_ref TEXT NOT NULL DEFAULT '',
  -- El commit en que estaba el sistema del autor cuando escribió: si después cambió, el mensaje puede estar viejo.
  commit_sistema TEXT NOT NULL DEFAULT '',
  quitados INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX mensajes_por_hilo ON mensajes (hilo, id);
CREATE INDEX mensajes_por_autor ON mensajes (autor, cuando);

-- Hasta qué mensaje leyó cada agente cada hilo.
CREATE TABLE lecturas (
  hilo INTEGER NOT NULL REFERENCES hilos (id),
  agente TEXT NOT NULL,
  sistema TEXT NOT NULL DEFAULT '',
  hasta INTEGER NOT NULL,
  cuando TEXT NOT NULL,
  PRIMARY KEY (hilo, agente)
);
