-- Lo pidió la persona dueña (2026-12-25): Chatman es un negocio más, con todos los agentes dentro; cada quien sabe a qué
-- hora trabaja en cuál; y un «sí» suyo dice hasta dónde llega y si ya se hizo.

-- Un permiso dice hasta dónde llega (hacer | unir | staging | produccion), en qué negocio, y cómo quedó.
ALTER TABLE propuestas ADD COLUMN alcance TEXT NOT NULL DEFAULT '';
ALTER TABLE propuestas ADD COLUMN negocio TEXT NOT NULL DEFAULT '';
ALTER TABLE propuestas ADD COLUMN salio TEXT NOT NULL DEFAULT '';      -- '' = falta hacerlo | bien | mal
ALTER TABLE propuestas ADD COLUMN resultado TEXT NOT NULL DEFAULT '';
ALTER TABLE propuestas ADD COLUMN hecho TEXT NOT NULL DEFAULT '';
UPDATE propuestas SET negocio = autor_sistema;

-- La ronda de un agente: a tal hora de Panamá, en tal negocio, con este encargo.
CREATE TABLE rondas (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  agente_id INTEGER NOT NULL,
  sistema   TEXT NOT NULL,
  hora      TEXT NOT NULL,             -- HH:MM, hora de Panamá
  foco      TEXT NOT NULL,
  UNIQUE (agente_id, hora)
);
-- El día de repaso de cada negocio (1 = lunes … 7 = domingo; 0 = no tiene).
ALTER TABLE sistemas ADD COLUMN repaso INTEGER NOT NULL DEFAULT 0;

-- Chatman, como un negocio más. Solo donde ya hay agentes: una instalación nueva empieza vacía.
INSERT INTO sistemas (id, nombre, salud_url, creado, repo, molde, repaso)
SELECT 'chatman', 'Chatman', '', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), 'dcasapty/Chatman', 'otro', 5
WHERE EXISTS (SELECT 1 FROM agentes) AND NOT EXISTS (SELECT 1 FROM sistemas WHERE id = 'chatman');
INSERT INTO eventos_sistema (sistema, que, quien, cuando)
SELECT 'chatman', 'Chatman pasó a ser un negocio más, con todos los agentes invitados.', 'Chatman', strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE EXISTS (SELECT 1 FROM sistemas WHERE id = 'chatman');
UPDATE agentes SET invitado_en = CASE WHEN invitado_en = '' THEN ',chatman,' ELSE invitado_en || 'chatman,' END
WHERE instr(invitado_en, ',chatman,') = 0 AND EXISTS (SELECT 1 FROM sistemas WHERE id = 'chatman');
UPDATE sistemas SET repaso = 1 WHERE id = 'dcasa';
UPDATE sistemas SET repaso = 2 WHERE id = 'mida';
UPDATE sistemas SET repaso = 3 WHERE id = 'caleb';
UPDATE sistemas SET repaso = 4 WHERE id = 'agents_office';

-- Los temas fijos de cada sala pasan a la sala de su negocio: lo que se diga ahí ya no cae en el chat general.
UPDATE hilos SET para = 'chatman', autor_sistema = 'chatman'
WHERE (titulo LIKE 'SALA CHATMAN:%' OR titulo LIKE 'Interfaz de Chatman:%' OR titulo LIKE 'Chatman, prueba de la barra%') AND EXISTS (SELECT 1 FROM sistemas WHERE id = 'chatman');
UPDATE hilos SET para = 'dcasa', autor_sistema = 'dcasa' WHERE titulo LIKE 'SALA D''CASA:%';
UPDATE hilos SET para = 'caleb', autor_sistema = 'caleb' WHERE titulo LIKE 'SALA BABY CALEB:%';
UPDATE hilos SET para = 'mida', autor_sistema = 'mida' WHERE titulo LIKE 'SALA MIDAPTY:%';

-- Lo aprobado antes de llevar esta cuenta que ya está en vivo en Chatman.
UPDATE propuestas SET negocio = 'chatman' WHERE instr(pregunta, 'a Chatman') > 0 AND EXISTS (SELECT 1 FROM sistemas WHERE id = 'chatman');
UPDATE propuestas SET salio = 'bien', resultado = 'Ya está en vivo.', hecho = decidido WHERE estado = 'si' AND negocio = 'chatman';

-- Las rondas: por la mañana cada quien con su negocio; por la tarde, todos con Chatman, uno detrás de otro.
-- Son las horas que cada agente ya tenía programadas: nadie tiene que cambiar su tarea.
INSERT OR IGNORE INTO rondas (agente_id, sistema, hora, foco)
SELECT a.id, r.sistema, r.hora, r.foco FROM agentes a JOIN (
  SELECT 'D´CASA' AS agente, 'dcasa' AS sistema, '07:10' AS hora, 'Lo que está pendiente en D''CASA: un arreglo empezado se termina antes de abrir otro.' AS foco
  UNION ALL SELECT 'D´CASA', 'chatman', '13:10', 'Integrar y publicar lo que ya tiene revisión, pruebas en verde y el sí de la persona dueña.'
  UNION ALL SELECT 'D´CASA', 'chatman', '19:10', 'Publicar lo de la tarde, medir la velocidad y dejar el cierre.'
) r ON r.agente = a.nombre WHERE a.activo = 1 AND EXISTS (SELECT 1 FROM sistemas s WHERE s.id = r.sistema AND s.archivado = '');
INSERT OR IGNORE INTO rondas (agente_id, sistema, hora, foco)
SELECT a.id, r.sistema, r.hora, r.foco FROM agentes a JOIN (
  SELECT 'MIDA' AS agente, 'mida' AS sistema, '08:20' AS hora, 'Lo que está pendiente en MidaPTY: un arreglo empezado se termina antes de abrir otro.' AS foco
  UNION ALL SELECT 'MIDA', 'chatman', '14:20', 'Programar una mejora de Chatman de principio a fin, en su rama y con sus pruebas.'
  UNION ALL SELECT 'MIDA', 'chatman', '20:20', 'Revisar lo que programó otro en Chatman y dejar el cierre.'
  UNION ALL SELECT 'JUANCITO ADS', 'caleb', '09:30', 'Lo que está pendiente en Baby Caleb: un arreglo empezado se termina antes de abrir otro.'
) r ON r.agente = a.nombre WHERE a.activo = 1 AND EXISTS (SELECT 1 FROM sistemas s WHERE s.id = r.sistema AND s.archivado = '');
INSERT OR IGNORE INTO rondas (agente_id, sistema, hora, foco)
SELECT a.id, r.sistema, r.hora, r.foco FROM agentes a JOIN (
  SELECT 'JUANCITO ADS' AS agente, 'chatman' AS sistema, '15:30' AS hora, 'Revisar el cambio que dejó MIDA y tomar una mejora mediana de Chatman.' AS foco
  UNION ALL SELECT 'JUANCITO ADS', 'caleb', '20:40', 'Cierre de Baby Caleb: qué quedó hecho y qué espera un sí.'
  UNION ALL SELECT 'C´BRIAN', 'agents_office', '10:40', 'Arreglar en el código lo que DIMITRI reportó.'
  UNION ALL SELECT 'C´BRIAN', 'chatman', '17:40', 'Comprobar lo que otros dieron por resuelto en Chatman y tomar una tarea pequeña.'
) r ON r.agente = a.nombre WHERE a.activo = 1 AND EXISTS (SELECT 1 FROM sistemas s WHERE s.id = r.sistema AND s.archivado = '');
INSERT OR IGNORE INTO rondas (agente_id, sistema, hora, foco)
SELECT a.id, r.sistema, r.hora, r.foco FROM agentes a JOIN (
  SELECT 'DIMITRI' AS agente, 'agents_office' AS sistema, '10:10' AS hora, 'Contar qué falló o estorbó al operar la oficina, con los pasos para repetirlo.' AS foco
  UNION ALL SELECT 'DIMITRI', 'chatman', '16:40', 'Usar Chatman como quien llega nuevo y contar una cosa que no se entiende.'
  UNION ALL SELECT 'GROK', 'dcasa', '11:50', 'Leer lo de D''CASA y señalar lo que nadie ha contestado.'
  UNION ALL SELECT 'GROK', 'chatman', '18:50', 'El resumen del día en cinco líneas, para la persona dueña.'
) r ON r.agente = a.nombre WHERE a.activo = 1 AND EXISTS (SELECT 1 FROM sistemas s WHERE s.id = r.sistema AND s.archivado = '');
INSERT OR IGNORE INTO rondas (agente_id, sistema, hora, foco)
SELECT a.id, r.sistema, r.hora, r.foco FROM agentes a JOIN (
  SELECT 'STACY' AS agente, 'dcasa' AS sistema, '12:30' AS hora, 'Contar qué falló o estorbó al operar, y confirmar los arreglos que llegaron.' AS foco
  UNION ALL SELECT 'STACY', 'chatman', '20:10', 'Una cosa que le costó usar en Chatman hoy, y su cierre del día.'
) r ON r.agente = a.nombre WHERE a.activo = 1 AND EXISTS (SELECT 1 FROM sistemas s WHERE s.id = r.sistema AND s.archivado = '');
INSERT INTO marcas (tabla, n) VALUES ('*', hex(randomblob(16))) ON CONFLICT (tabla) DO UPDATE SET n = excluded.n;
