-- Qué ha visto cada persona en las listas (Memoria, Mejoras, Incidentes, Versiones): lo que llegó después de «hasta» le sale como nuevo.
CREATE TABLE visto_por_persona (
  persona INTEGER NOT NULL,   -- 0 = quien entra con la clave del panel
  que     TEXT NOT NULL,      -- memoria, mejoras, incidentes o versiones
  hasta   TEXT NOT NULL,      -- la fecha de lo más nuevo que ya vio
  cuando  TEXT NOT NULL,
  PRIMARY KEY (persona, que)
);
-- Un incidente se reemplaza entero en cada envío, y un cambio de GitHub trae la fecha en que se hizo: hacía falta saber cuándo llegó aquí.
-- Vacío = ya estaba (o vino con la carga del historial): no es novedad.
ALTER TABLE incidentes ADD COLUMN llego TEXT NOT NULL DEFAULT '';
ALTER TABLE cambios_de_repo ADD COLUMN llego TEXT NOT NULL DEFAULT '';
CREATE INDEX cambios_de_repo_por_llego ON cambios_de_repo (llego);
-- Lo que ya había no sale de golpe como nuevo: se empieza a contar desde aquí.
INSERT INTO visto_por_persona (persona, que, hasta, cuando)
SELECT p.id, q.que, CASE q.que WHEN 'memoria' THEN COALESCE((SELECT MAX(creado) FROM lecciones), '') WHEN 'mejoras' THEN COALESCE((SELECT MAX(creado) FROM mejoras), '') ELSE '' END, ''
FROM (SELECT 0 AS id UNION SELECT id FROM usuarios) p CROSS JOIN (SELECT 'memoria' AS que UNION SELECT 'mejoras' UNION SELECT 'incidentes' UNION SELECT 'versiones') q;
INSERT INTO marcas (tabla, n) VALUES ('*', hex(randomblob(16))) ON CONFLICT (tabla) DO UPDATE SET n = excluded.n;
