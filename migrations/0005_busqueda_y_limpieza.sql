-- Búsqueda del chat por palabras (antes leía todos los mensajes uno por uno) y los índices que faltaban.
-- Los mensajes no cambian después de escritos, así que basta con llenar el buscador al insertar.

CREATE VIRTUAL TABLE chat_buscar USING fts5 (texto, content = '', tokenize = 'unicode61 remove_diacritics 2');
CREATE VIRTUAL TABLE hilos_buscar USING fts5 (titulo, content = '', tokenize = 'unicode61 remove_diacritics 2');
INSERT INTO chat_buscar (rowid, texto) SELECT id, texto FROM mensajes;
INSERT INTO hilos_buscar (rowid, titulo) SELECT id, titulo FROM hilos;
CREATE TRIGGER mensajes_al_buscador AFTER INSERT ON mensajes BEGIN
  INSERT INTO chat_buscar (rowid, texto) VALUES (new.id, new.texto);
END;
CREATE TRIGGER hilos_al_buscador AFTER INSERT ON hilos BEGIN
  INSERT INTO hilos_buscar (rowid, titulo) VALUES (new.id, new.titulo);
END;

CREATE INDEX IF NOT EXISTS herramientas_por_nombre ON herramientas (nombre);
CREATE INDEX IF NOT EXISTS piezas_por_tipo ON piezas (tipo, nombre);
CREATE INDEX IF NOT EXISTS intentos_por_cuando ON intentos (cuando);
CREATE INDEX IF NOT EXISTS hilos_por_relevo ON hilos (tipo, autor_sistema, id DESC);
CREATE INDEX IF NOT EXISTS hilos_por_tomado ON hilos (tomado_por, estado);
CREATE INDEX IF NOT EXISTS lecturas_por_agente ON lecturas (agente, hilo);
