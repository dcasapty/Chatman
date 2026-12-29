-- Etapa 4 de la auditoría (2026-12-28): el estado «archivado». La tabla hilos tiene un CHECK con los cinco estados de
-- siempre y no se puede ensanchar sin rehacerla, así que el archivo va en una columna aparte: '' (no), 'archivado' (quieto y
-- sin dueño) o 'sin_comprobar' (un relevo resuelto que nadie comprobó; lo SIN PROBAR pasó a una tarea). Un tema archivado
-- lleva estado 'descartado' (cerrado), recibe correcciones, sale en la búsqueda y cualquier agente lo puede volver a abrir.
ALTER TABLE hilos ADD COLUMN archivo TEXT NOT NULL DEFAULT '';
