-- Las voces de ElevenLabs que escogió la persona dueña, una por agente. Si ya le puso otra de allá en Ajustes › Voces, se respeta.
UPDATE agentes SET voz = CASE nombre
  WHEN 'D´CASA' THEN 'xi-m-Yb8JGzcZyW5YYzenhRCm'
  WHEN 'MIDA' THEN 'xi-m-yGNe7OI6Adc7EwVdKPUh'
  WHEN 'JUANCITO ADS' THEN 'xi-m-57D8YIbQSuE3REDPO6Vm'
  WHEN 'C´BRIAN' THEN 'xi-m-JIfdwGbJNfJKbPNRYqP2'
  WHEN 'GROK' THEN 'xi-m-k1LcwPlB8fqtr2BOqzNo'
  WHEN 'STACY' THEN 'xi-f-p7sm2zw5Us66lZr2brDW' ELSE voz END
WHERE voz NOT LIKE 'xi-%';
INSERT INTO marcas (tabla, n) VALUES ('*', hex(randomblob(16))) ON CONFLICT (tabla) DO UPDATE SET n = excluded.n;
