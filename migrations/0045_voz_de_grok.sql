-- La pidió la persona dueña (2026-12-26) para GROK. El número de una voz no es secreto, y sonó con su llave antes de ponerla.
UPDATE agentes SET voz = 'xi-m-5IVIDaJ9euE4sYMwKwGA' WHERE nombre = 'GROK';
INSERT INTO marcas (tabla, n) VALUES ('*', hex(randomblob(16))) ON CONFLICT (tabla) DO UPDATE SET n = excluded.n;
