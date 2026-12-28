-- Etapa 2 de la auditoría (2026-12-28): «la tomo yo» en lo aprobado. Las sesiones de un mismo agente comparten nombre, así
-- que la toma se guarda con una clave que solo tiene la sesión que la tomó, y con plazo (como un tema: 4 horas).
ALTER TABLE propuestas ADD COLUMN tomada_por TEXT NOT NULL DEFAULT '';
ALTER TABLE propuestas ADD COLUMN tomada_hasta TEXT NOT NULL DEFAULT '';
ALTER TABLE propuestas ADD COLUMN tomada_clave TEXT NOT NULL DEFAULT '';
