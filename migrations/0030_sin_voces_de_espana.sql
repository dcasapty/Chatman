-- A la persona dueña no le gustaron las voces de España: quien las tenía vuelve a una latina (y, al compartirla, se dice su nombre).
UPDATE agentes SET voz = CASE voz WHEN 'nestor' THEN 'aquila' ELSE 'sirio' END WHERE voz IN ('nestor', 'alvaro');
INSERT INTO marcas (tabla, n) VALUES ('*', hex(randomblob(16))) ON CONFLICT (tabla) DO UPDATE SET n = excluded.n;
