-- Las voces vuelven a ser las de Cloudflare (sin cuentas ni llaves aparte), y lo gratis se cuenta por día.
UPDATE agentes SET voz = CASE voz
  WHEN 'dalia' THEN 'celeste' WHEN 'jorge' THEN 'sirio' WHEN 'gonzalo' THEN 'estrella'
  WHEN 'juan' THEN 'javier' WHEN 'gerardo' THEN 'aquila' WHEN 'yago' THEN 'selena' ELSE '' END;
DELETE FROM voz_gasto;
ALTER TABLE voz_gasto RENAME COLUMN mes TO dia;
INSERT INTO marcas (tabla, n) VALUES ('*', hex(randomblob(16))) ON CONFLICT (tabla) DO UPDATE SET n = excluded.n;
