-- Revisión de la auditoría (2026-12-28), pedido de la persona dueña: cada agente puede RETIRAR su propia propuesta mientras
-- siga sin decidir (ya se hizo, ya no hace falta, o la dueña se lo dijo en la sesión), y cuando ella contesta puede decir
-- con sus palabras qué propone en su lugar. El estado 'retirada' va en la misma columna (la tabla no tiene CHECK).
ALTER TABLE propuestas ADD COLUMN retiro TEXT NOT NULL DEFAULT '';      -- por qué la retiró el agente
ALTER TABLE propuestas ADD COLUMN nota_dueno TEXT NOT NULL DEFAULT '';  -- lo que la persona dueña propone en su lugar
