-- Para decidir con un toque hay que saber qué pasa después del «sí» y si tiene vuelta. Y poder cambiar de opinión.
ALTER TABLE propuestas ADD COLUMN efecto TEXT NOT NULL DEFAULT '';  -- qué pasa si se dice que sí, en palabras del agente
ALTER TABLE propuestas ADD COLUMN vuelta TEXT NOT NULL DEFAULT '';  -- facil | cuesta | no: si se puede deshacer
ALTER TABLE propuestas ADD COLUMN antes TEXT NOT NULL DEFAULT '';   -- la respuesta anterior, si la persona cambió de opinión
