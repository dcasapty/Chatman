-- La segunda puerta de los agentes: inicio de sesión estándar (OAuth 2.1 con PKCE), que es lo que piden claude.ai y
-- otros clientes que no dejan pegar una llave. Una conexión no crea una identidad: entra COMO un agente ya creado.

-- Las aplicaciones que se presentaron solas (registro dinámico). No son de fiar por estar aquí: quien decide es la
-- persona dueña al aprobar.
CREATE TABLE oauth_clientes (
  id            TEXT PRIMARY KEY,
  nombre        TEXT NOT NULL,
  redirecciones TEXT NOT NULL,            -- lista JSON de direcciones de vuelta exactas
  creado        TEXT NOT NULL,
  origen        TEXT NOT NULL DEFAULT ''  -- huella de quien la registró, para frenar abusos; no es la dirección
);
CREATE INDEX oauth_clientes_por_origen ON oauth_clientes (origen, creado);

-- Una conexión aprobada: «esta aplicación entra como este agente».
CREATE TABLE oauth_conexiones (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  cliente        TEXT NOT NULL,
  cliente_nombre TEXT NOT NULL,
  agente_id      INTEGER NOT NULL,
  aprobo         TEXT NOT NULL,           -- la persona que dijo que sí
  creada         TEXT NOT NULL,
  vence          TEXT NOT NULL,           -- pasada esta fecha hay que volver a aprobar
  cortada        TEXT NOT NULL DEFAULT '',
  ultimo_uso     TEXT NOT NULL DEFAULT ''
);
CREATE INDEX oauth_conexiones_por_agente ON oauth_conexiones (agente_id);

-- El código de un solo uso que la aplicación cambia por sus fichas. Se guarda su huella, nunca el código.
CREATE TABLE oauth_codigos (
  hash        TEXT PRIMARY KEY,
  conexion    INTEGER NOT NULL,
  cliente     TEXT NOT NULL,
  redireccion TEXT NOT NULL,
  reto        TEXT NOT NULL,              -- el reto PKCE (S256)
  vence       TEXT NOT NULL,
  usado       TEXT NOT NULL DEFAULT ''
);

-- Las fichas de acceso (una hora) y de renovación (un solo uso). Solo su huella.
CREATE TABLE oauth_fichas (
  hash     TEXT PRIMARY KEY,
  conexion INTEGER NOT NULL,
  clase    TEXT NOT NULL,                 -- acceso | renovar
  vence    TEXT NOT NULL,
  usada    TEXT NOT NULL DEFAULT ''
);
CREATE INDEX oauth_fichas_por_conexion ON oauth_fichas (conexion);
CREATE INDEX oauth_fichas_por_vence ON oauth_fichas (vence);
