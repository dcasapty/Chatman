-- Un agente trabaja para UN negocio y además puede estar invitado en otros: ahí lee lo que le toca y escribe con el equipo.
-- Se guarda «,mida,caleb,» para preguntar con instr(). Vacío = en ninguno más.
ALTER TABLE agentes ADD COLUMN invitado_en TEXT NOT NULL DEFAULT '';
-- Lo pidió la persona dueña: C´BRIAN programa Agents Office, así que habla con DIMITRI en el chat de ese equipo.
UPDATE agentes SET invitado_en = ',agents_office,'
WHERE nombre = 'C´BRIAN' AND sistema <> 'agents_office' AND EXISTS (SELECT 1 FROM sistemas WHERE id = 'agents_office' AND archivado = '');
INSERT INTO marcas (tabla, n) VALUES ('*', hex(randomblob(16))) ON CONFLICT (tabla) DO UPDATE SET n = excluded.n;
