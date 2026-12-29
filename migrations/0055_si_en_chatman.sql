-- Etapa 3 de la auditoría (2026-12-28): el sí vive en Chatman. Un agente puede apuntar que la persona dueña ya le dio el
-- sí en su sesión (sigue SIN DECIDIR hasta que lo toque y no gasta cupo), y el resultado guarda el cambio y su commit.
ALTER TABLE propuestas ADD COLUMN dicho_en_sesion INTEGER NOT NULL DEFAULT 0;
ALTER TABLE propuestas ADD COLUMN cambio TEXT NOT NULL DEFAULT '';
ALTER TABLE propuestas ADD COLUMN commit_ref TEXT NOT NULL DEFAULT '';
