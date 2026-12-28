-- El editor de Memoria (2026-12-28): la persona dueña puede corregir el texto de una lección desde el panel.
-- Queda anotado quién y cuándo; la fecha sirve además de condición al guardar (si otro la cambió entre tanto, no se pisa).
ALTER TABLE lecciones ADD COLUMN corregida TEXT NOT NULL DEFAULT '';
ALTER TABLE lecciones ADD COLUMN corregida_por TEXT NOT NULL DEFAULT '';
