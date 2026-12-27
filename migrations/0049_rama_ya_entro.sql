-- Una rama puede verse «sin unir» aunque su trabajo ya esté en la principal: entró por otro pull request, por un cambio
-- directo o junto con otra. 1 = cada archivo que cambia frente a la base común está hoy IGUAL en la punta de la principal.
-- Lo pidió la persona dueña el 2026-12-27: no decir que algo está frenado sin comprobar antes su contenido.
ALTER TABLE ramas ADD COLUMN ya_entro INTEGER NOT NULL DEFAULT 0;
