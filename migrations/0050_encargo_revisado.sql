-- Cuándo revisó un agente una tarea de la persona dueña y vio que todavía falta algo. Con la hora, cada revisión es un aviso
-- distinto aunque la nota diga lo mismo. Las de antes quedan en blanco: ya avisaron.
ALTER TABLE encargos ADD COLUMN revisado TEXT NOT NULL DEFAULT '';
