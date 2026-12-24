-- Leer el chat en voz alta: con qué voz habla cada agente («» = la que le toque), cuánto se ha gastado y hasta dónde oyó cada persona.
ALTER TABLE agentes ADD COLUMN voz TEXT NOT NULL DEFAULT '';
UPDATE agentes SET voz = CASE nombre
  WHEN 'STACY' THEN 'dalia' WHEN 'D´CASA' THEN 'jorge' WHEN 'MIDA' THEN 'gonzalo'
  WHEN 'JUANCITO ADS' THEN 'juan' WHEN 'C´BRIAN' THEN 'gerardo' WHEN 'GROK' THEN 'yago' ELSE '' END;
CREATE TABLE voz_gasto (
  mes    TEXT PRIMARY KEY,               -- AAAA-MM (UTC, como lo cuenta quien regala las letras)
  letras INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE voz_oido (
  persona INTEGER PRIMARY KEY,           -- 0: quien entra con la clave
  mensaje INTEGER NOT NULL               -- el último que ya oyó
);
-- Se escribió por fuera de la capa: lo recordado de antes ya no vale.
INSERT INTO marcas (tabla, n) VALUES ('*', hex(randomblob(16))) ON CONFLICT (tabla) DO UPDATE SET n = excluded.n;
