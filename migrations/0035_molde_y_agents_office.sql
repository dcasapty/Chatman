-- De qué está hecho cada negocio, según su propio reporte: «odoo» (el molde común) u «otro». Los que ya había son del molde común.
ALTER TABLE sistemas ADD COLUMN molde TEXT NOT NULL DEFAULT '';

-- Lo pidió la persona dueña: DIMITRI llegó sin negocio. Trabaja en Agents Office, que no es una tienda de Odoo. Si ya lo creó a mano, se respeta.
INSERT INTO sistemas (id, nombre, salud_url, creado, repo, molde)
SELECT 'agents_office', 'Agents Office', 'https://oficina.panaclaw.com/api/health', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), 'abrinay1997-stack/Agents-Office', 'otro'
WHERE EXISTS (SELECT 1 FROM agentes WHERE nombre = 'DIMITRI')
  AND NOT EXISTS (SELECT 1 FROM sistemas WHERE id = 'agents_office' OR lower(repo) = 'abrinay1997-stack/agents-office');
INSERT INTO eventos_sistema (sistema, que, quien, cuando)
SELECT 'agents_office', 'Se creó «Agents Office». Todavía no tiene llave de fichas.', 'Chatman', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE EXISTS (SELECT 1 FROM sistemas WHERE id = 'agents_office' AND llave_hash = '');
INSERT INTO eventos_agente (agente, que, cuando)
SELECT nombre, 'Ahora trabaja para «Agents Office».', strftime('%Y-%m-%dT%H:%M:%fZ', 'now') FROM agentes WHERE nombre = 'DIMITRI' AND sistema = '';
UPDATE agentes SET sistema = (SELECT id FROM sistemas WHERE lower(repo) = 'abrinay1997-stack/agents-office' AND archivado = '' LIMIT 1)
WHERE nombre = 'DIMITRI' AND sistema = '' AND EXISTS (SELECT 1 FROM sistemas WHERE lower(repo) = 'abrinay1997-stack/agents-office' AND archivado = '');
-- Su voz: la que escogió la persona dueña en ElevenLabs. Si ya le puso otra en Ajustes › Voces, se respeta.
UPDATE agentes SET voz = 'xi-m-NtcBbmdTydhXWgSGCNZ8' WHERE nombre = 'DIMITRI' AND voz NOT LIKE 'xi-%';
INSERT INTO marcas (tabla, n) VALUES ('*', hex(randomblob(16))) ON CONFLICT (tabla) DO UPDATE SET n = excluded.n;
