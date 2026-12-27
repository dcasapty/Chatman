-- Lo pidió la persona dueña (2026-12-26): C´BRIAN habla con la voz que ella clonó en MiniMax. El número de una voz no es secreto.
-- Si falta la llave o MiniMax no contesta, lo lee una de la casa, de hombre: no se queda mudo.
UPDATE agentes SET voz = 'mm-m-moss_audio_da482a5c-0189-11f2-8b37-3ac353adfd1f' WHERE nombre = 'C´BRIAN';
INSERT INTO marcas (tabla, n) VALUES ('*', hex(randomblob(16))) ON CONFLICT (tabla) DO UPDATE SET n = excluded.n;
