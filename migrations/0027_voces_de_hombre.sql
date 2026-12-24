-- Lo pidió la persona dueña: solo quien ya tenía la voz Celeste habla con voz de mujer. Las de hombre sin acento de España son tres, así que se repiten.
UPDATE agentes SET voz = CASE voz WHEN 'estrella' THEN 'javier' WHEN 'selena' THEN 'sirio' ELSE voz END WHERE voz IN ('estrella', 'selena');
UPDATE agentes SET voz = 'aquila' WHERE sistema = 'caleb' AND voz = 'javier';
INSERT INTO marcas (tabla, n) VALUES ('*', hex(randomblob(16))) ON CONFLICT (tabla) DO UPDATE SET n = excluded.n;
