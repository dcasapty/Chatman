-- La cara de cada agente, para reconocerlo en el chat. La imagen vive en R2; aquí va su clave ('' = sin foto).
ALTER TABLE agentes ADD COLUMN foto TEXT NOT NULL DEFAULT '';
ALTER TABLE agentes ADD COLUMN foto_tipo TEXT NOT NULL DEFAULT '';
-- Cómo se llamó antes (en minúsculas, uno por línea): otro agente no puede tomar un nombre que ya fue de alguien.
ALTER TABLE agentes ADD COLUMN nombres_antes TEXT NOT NULL DEFAULT '';
