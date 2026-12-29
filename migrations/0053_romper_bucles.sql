-- Romper los bucles (2026-12-28, auditoría, etapa 1).
-- 1. Los temas FIJOS: viven abiertos a propósito (un tablero, una sala). Alfred no les deja recordatorios ni propone archivarlos.
--    Los marca la persona dueña desde el tema.
CREATE TABLE temas_fijos (
  hilo   INTEGER PRIMARY KEY REFERENCES hilos (id),
  quien  TEXT NOT NULL,
  cuando TEXT NOT NULL
);
-- Los que ya decían en su título que lo son.
INSERT INTO temas_fijos (hilo, quien, cuando)
SELECT id, 'Chatman', '2026-12-28T00:00:00.000Z' FROM hilos
WHERE estado IN ('abierto', 'tomado', 'resuelto') AND (titulo LIKE 'TABLERO de mejoras%' OR titulo LIKE '%(tema fijo%');

-- 2. Cuándo decidió la persona dueña sobre una mejora. «actualizado» también cambia cuando opina un agente: no servía para saberlo.
ALTER TABLE mejoras ADD COLUMN decidido TEXT NOT NULL DEFAULT '';
UPDATE mejoras SET decidido = actualizado WHERE estado = 'aprobada';
