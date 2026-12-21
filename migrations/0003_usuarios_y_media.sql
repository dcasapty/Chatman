-- Las personas que entran al panel (con su cuenta de Google) y los archivos que se adjuntan en el chat.

CREATE TABLE usuarios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  -- En minúsculas. Solo entra quien fue invitado con este correo.
  correo TEXT NOT NULL UNIQUE,
  nombre TEXT NOT NULL,
  rol TEXT NOT NULL CHECK (rol IN ('dueno', 'supervisor', 'lector')),
  activo INTEGER NOT NULL DEFAULT 1,
  tema TEXT NOT NULL DEFAULT 'auto' CHECK (tema IN ('auto', 'claro', 'oscuro')),
  -- La pantalla que ve al entrar.
  inicio TEXT NOT NULL DEFAULT '/' CHECK (inicio IN ('/', '/chat')),
  creado TEXT NOT NULL,
  ultimo_ingreso TEXT NOT NULL DEFAULT '',
  -- Sube en uno para cerrar todas sus sesiones abiertas.
  sesiones INTEGER NOT NULL DEFAULT 0
);

-- Los archivos viven en R2; aquí queda su ficha.
CREATE TABLE adjuntos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  hilo INTEGER NOT NULL REFERENCES hilos (id),
  mensaje INTEGER NOT NULL REFERENCES mensajes (id),
  nombre TEXT NOT NULL,
  -- El tipo lo decide Chatman mirando el contenido, no el nombre.
  tipo TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  clave TEXT NOT NULL UNIQUE,
  sha256 TEXT NOT NULL,
  autor TEXT NOT NULL,
  cuando TEXT NOT NULL,
  -- Si alguien lo retiró (traía un dato que no debía): el archivo se borra de R2 y queda la constancia.
  retirado TEXT NOT NULL DEFAULT '',
  retirado_por TEXT NOT NULL DEFAULT ''
);
CREATE INDEX adjuntos_por_hilo ON adjuntos (hilo, id);
CREATE INDEX adjuntos_por_dia ON adjuntos (cuando);
