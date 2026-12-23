-- El historial completo de cada repositorio: quién firmó cada cambio, qué archivos tocó, desde cuándo está en vivo y
-- hasta dónde se ha leído. Nunca el código: solo títulos, fechas y nombres de archivo.
ALTER TABLE cambios_de_repo ADD COLUMN llano     TEXT NOT NULL DEFAULT '';     -- el título sin acentos ni signos, para buscar
ALTER TABLE cambios_de_repo ADD COLUMN autor     TEXT NOT NULL DEFAULT '';     -- la cuenta que firmó
ALTER TABLE cambios_de_repo ADD COLUMN propuesta TEXT NOT NULL DEFAULT '';     -- commit: el número de la propuesta que dice su título
ALTER TABLE cambios_de_repo ADD COLUMN padres    TEXT NOT NULL DEFAULT '';     -- commit: de cuáles viene, separados por un espacio
ALTER TABLE cambios_de_repo ADD COLUMN archivos  INTEGER NOT NULL DEFAULT -1;  -- commit: cuántos tocó; -1 = sin leer, -2 = es una unión
ALTER TABLE cambios_de_repo ADD COLUMN en_vivo   TEXT NOT NULL DEFAULT '';     -- commit: el primer despliegue a producción que lo llevó
ALTER TABLE cambios_de_repo ADD COLUMN vuelta    INTEGER NOT NULL DEFAULT 0;   -- commit: en qué lectura completa se vio por última vez
ALTER TABLE cambios_de_repo ADD COLUMN fuera     TEXT NOT NULL DEFAULT '';     -- commit: cuándo se notó que ya no está en la rama principal
CREATE INDEX cambios_de_repo_por_sistema ON cambios_de_repo (sistema, clase, cuando);

CREATE TABLE archivos_de_cambio (
  sistema TEXT NOT NULL,
  sha     TEXT NOT NULL,
  ruta    TEXT NOT NULL,
  pieza   TEXT NOT NULL,               -- el módulo o la carpeta principal
  que     TEXT NOT NULL,               -- nuevo, cambiado, borrado o movido
  antes   TEXT NOT NULL DEFAULT '',    -- movido: cómo se llamaba
  PRIMARY KEY (sistema, sha, ruta)
);
CREATE INDEX archivos_de_cambio_por_pieza ON archivos_de_cambio (pieza, sistema, sha);
CREATE INDEX archivos_de_cambio_por_ruta ON archivos_de_cambio (ruta, sistema, sha);

-- Por dónde va la carga. Se lee desde un commit fijo (el ancla): así lo que entre mientras tanto no corre las páginas.
CREATE TABLE carga_de_repo (
  sistema  TEXT NOT NULL,
  clase    TEXT NOT NULL,
  vuelta   INTEGER NOT NULL DEFAULT 1,
  pagina   INTEGER NOT NULL DEFAULT 1,   -- la próxima por leer
  ancla    TEXT NOT NULL DEFAULT '',
  completo TEXT NOT NULL DEFAULT '',     -- cuándo se terminó de leer desde el principio
  cabeza   TEXT NOT NULL DEFAULT '',     -- commit: hasta dónde se está al día
  PRIMARY KEY (sistema, clase)
);
