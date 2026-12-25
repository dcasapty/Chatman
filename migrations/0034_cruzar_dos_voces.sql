-- Lo pidió la persona dueña: C´BRIAN, que revisa, con la voz calmada; GROK, con la enérgica. Si ya cambió alguna a mano, se respeta.
UPDATE agentes SET voz = CASE nombre WHEN 'C´BRIAN' THEN 'xi-m-k1LcwPlB8fqtr2BOqzNo' ELSE 'xi-m-JIfdwGbJNfJKbPNRYqP2' END
WHERE (nombre = 'C´BRIAN' AND voz = 'xi-m-JIfdwGbJNfJKbPNRYqP2') OR (nombre = 'GROK' AND voz = 'xi-m-k1LcwPlB8fqtr2BOqzNo');
INSERT INTO marcas (tabla, n) VALUES ('*', hex(randomblob(16))) ON CONFLICT (tabla) DO UPDATE SET n = excluded.n;
