-- Quién lleva cada rama: el agente de Chatman que trabaja en ella (no la cuenta de GitHub que firmó el último cambio).
ALTER TABLE ramas ADD COLUMN responsable TEXT NOT NULL DEFAULT '';        -- el nombre del agente ('' = nadie)
-- Cómo se supo: 'dicho' (lo declaró con llevar_rama), 'chat' (habló de ella en el chat) o 'suelta' (la dejó: no se le vuelve a poner sola).
ALTER TABLE ramas ADD COLUMN responsable_por TEXT NOT NULL DEFAULT '';
ALTER TABLE ramas ADD COLUMN responsable_desde TEXT NOT NULL DEFAULT '';  -- cuándo lo declaró
ALTER TABLE ramas ADD COLUMN responsable_antes TEXT NOT NULL DEFAULT '';  -- a quién relevó, o quién la soltó
