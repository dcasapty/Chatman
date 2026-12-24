-- Cada agente con una voz distinta: entran dos de España, con el visto bueno de la persona dueña.
UPDATE agentes SET voz = 'nestor' WHERE nombre = 'C´BRIAN' AND voz = 'aquila';
UPDATE agentes SET voz = 'alvaro' WHERE nombre = 'GROK' AND voz = 'sirio';
INSERT INTO marcas (tabla, n) VALUES ('*', hex(randomblob(16))) ON CONFLICT (tabla) DO UPDATE SET n = excluded.n;
