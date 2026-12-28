-- La búsqueda por significado (2026-12-28): de cada lección, un vector que dice de qué habla, hecho con la IA de Cloudflare.
-- Va achicado (un número por posición, de -127 a 127) y en texto. Si se pierde, se vuelve a hacer solo, de a pocas por hora.
CREATE TABLE lecciones_vector (
  leccion_id INTEGER PRIMARY KEY,
  modelo TEXT NOT NULL,
  vector TEXT NOT NULL,
  creado TEXT NOT NULL
);
