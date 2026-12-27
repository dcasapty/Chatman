-- Cuáles pruebas fallan en el último cambio de una rama (sus nombres en GitHub, separados por coma). Vacío = ninguna o no se sabe.
ALTER TABLE ramas ADD COLUMN falla TEXT NOT NULL DEFAULT '';
