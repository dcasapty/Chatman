-- Que «comprobada» tenga prueba, que se sepa quién pregunta antes de tocar, y que haya respaldo.

-- Los commits que cada sistema mandó con sus fichas (los recientes de su rama, no solo el último).
CREATE TABLE commits_vistos (
  sistema TEXT NOT NULL,
  sha     TEXT NOT NULL,
  fecha   TEXT NOT NULL DEFAULT '',   -- cuándo se hizo, en hora universal
  visto   TEXT NOT NULL,              -- cuándo llegó a Chatman
  PRIMARY KEY (sistema, sha)
);
INSERT OR IGNORE INTO commits_vistos (sistema, sha, fecha, visto)
  SELECT sistema, lower(commit_sha), COALESCE(strftime('%Y-%m-%dT%H:%M:%SZ', commit_fecha), ''), MIN(recibida) FROM fichas WHERE commit_sha <> '' GROUP BY sistema, lower(commit_sha);

-- 1 = el commit citado llegó en una ficha de ese mismo sistema y es posterior a la lección.
ALTER TABLE ecos ADD COLUMN visto INTEGER NOT NULL DEFAULT 0;
-- Los que dicen que les funcionó, pero sin prueba todavía. `n_funciono` cuenta solo los que la tienen.
ALTER TABLE lecciones ADD COLUMN n_sin_prueba INTEGER NOT NULL DEFAULT 0;
UPDATE ecos SET visto = 1 WHERE veredicto = 'me_funciono' AND length(commit_ref) >= 7 AND EXISTS (
  SELECT 1 FROM commits_vistos c, lecciones l WHERE l.id = ecos.leccion AND c.sistema = ecos.sistema
    AND substr(c.sha, 1, length(ecos.commit_ref)) = ecos.commit_ref AND c.fecha >= substr(l.creado, 1, 19));
UPDATE lecciones SET
  n_funciono = (SELECT COUNT(*) FROM ecos WHERE leccion = lecciones.id AND veredicto = 'me_funciono' AND visto = 1),
  n_sin_prueba = (SELECT COUNT(*) FROM ecos WHERE leccion = lecciones.id AND veredicto = 'me_funciono' AND visto = 0);

-- Qué preguntó cada agente y cuándo. Una fila por agente, herramienta, pieza y día: repetir no llena la tabla.
CREATE TABLE consultas (
  agente      TEXT NOT NULL,
  sistema     TEXT NOT NULL,
  herramienta TEXT NOT NULL,
  pieza       TEXT NOT NULL DEFAULT '',
  dia         TEXT NOT NULL,
  veces       INTEGER NOT NULL DEFAULT 1,
  cuando      TEXT NOT NULL,
  PRIMARY KEY (agente, herramienta, pieza, dia)
);
CREATE INDEX consultas_por_pieza ON consultas (sistema, pieza, cuando);
CREATE INDEX consultas_por_fecha ON consultas (cuando);

-- Cada pieza que cambió entre dos fichas, y si alguien de ese sistema preguntó antes.
CREATE TABLE cambios_de_pieza (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  sistema    TEXT NOT NULL,
  tipo       TEXT NOT NULL,
  nombre     TEXT NOT NULL,
  que        TEXT NOT NULL CHECK (que IN ('nueva', 'cambio', 'quitada')),
  commit_sha TEXT NOT NULL DEFAULT '',
  cuando     TEXT NOT NULL,
  consulto   TEXT NOT NULL DEFAULT ''  -- el agente que preguntó por ella; vacío = nadie
);
CREATE INDEX cambios_por_fecha ON cambios_de_pieza (cuando);
CREATE INDEX cambios_por_sistema ON cambios_de_pieza (sistema, id DESC);

-- Un respaldo por día. Solo «completo» cuenta: el índice se escribe al final.
CREATE TABLE respaldos (
  dia      TEXT PRIMARY KEY,
  estado   TEXT NOT NULL CHECK (estado IN ('empezado', 'completo', 'fallo', 'borrado')),
  cuando   TEXT NOT NULL,
  filas    INTEGER NOT NULL DEFAULT 0,
  bytes    INTEGER NOT NULL DEFAULT 0,
  archivos TEXT NOT NULL DEFAULT '[]',
  detalle  TEXT NOT NULL DEFAULT ''
);
