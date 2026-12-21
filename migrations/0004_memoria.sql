-- La memoria: lo que un agente aprendió, escrito para que el siguiente no tenga que descubrirlo otra vez.
-- Una lección dice qué se hizo, si funcionó y, si falló, dónde y con qué registro. Otros sistemas la confirman o la
-- contradicen; nadie confirma lo suyo.

CREATE TABLE lecciones (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  -- implementacion: cómo se hizo algo. falla: algo que se rompió y por qué. regla: lo que siempre o nunca se hace.
  clase TEXT NOT NULL CHECK (clase IN ('implementacion', 'falla', 'regla')),
  titulo TEXT NOT NULL,
  titulo_llano TEXT NOT NULL,
  -- A qué pieza del sistema se refiere (un módulo, una herramienta o un componente de la matriz). Puede ir vacío.
  elemento_tipo TEXT NOT NULL DEFAULT '' CHECK (elemento_tipo IN ('', 'modulo', 'herramienta', 'componente')),
  elemento TEXT NOT NULL DEFAULT '',
  que_se_hizo TEXT NOT NULL,
  resultado TEXT NOT NULL CHECK (resultado IN ('funciono', 'fallo', 'a_medias')),
  -- Dónde reventó, si reventó.
  donde_fallo TEXT NOT NULL DEFAULT '' CHECK (donde_fallo IN ('', 'github', 'cloudflare', 'odoo', 'pruebas', 'otro')),
  sintoma TEXT NOT NULL DEFAULT '',
  -- El pedazo del registro (log) que lo demuestra, ya pasado por el limpiador.
  registro TEXT NOT NULL DEFAULT '',
  causa TEXT NOT NULL DEFAULT '',
  arreglo TEXT NOT NULL DEFAULT '',
  -- La firma del error: el síntoma sin números, rutas ni identificadores, para reconocer «el mismo error».
  firma_error TEXT NOT NULL DEFAULT '',
  commit_ref TEXT NOT NULL DEFAULT '',
  -- El commit en que estaba el sistema del autor al escribirla (para avisar «puede estar vieja»).
  commit_sistema TEXT NOT NULL DEFAULT '',
  -- La lección que siguió quien escribe esta («lo hice como dice la 12»).
  sigue_a INTEGER REFERENCES lecciones (id),
  hilo INTEGER REFERENCES hilos (id),
  autor TEXT NOT NULL,
  autor_sistema TEXT NOT NULL DEFAULT '',
  autor_oficio TEXT NOT NULL,
  -- Lo que el agente dice ser (su modelo). Es su palabra: nadie lo comprueba.
  autor_modelo TEXT NOT NULL DEFAULT '',
  estado TEXT NOT NULL DEFAULT 'vigente' CHECK (estado IN ('vigente', 'superada', 'retirada')),
  superada_por INTEGER REFERENCES lecciones (id),
  retirada_por TEXT NOT NULL DEFAULT '',
  -- Cuántos OTROS sistemas dicen que les funcionó o que les falló.
  n_funciono INTEGER NOT NULL DEFAULT 0,
  n_fallo INTEGER NOT NULL DEFAULT 0,
  quitados INTEGER NOT NULL DEFAULT 0,
  creado TEXT NOT NULL
);
CREATE INDEX lecciones_por_elemento ON lecciones (elemento, estado, id DESC);
CREATE INDEX lecciones_por_firma ON lecciones (firma_error, estado);
CREATE INDEX lecciones_por_estado ON lecciones (estado, clase, id DESC);
CREATE INDEX lecciones_por_titulo ON lecciones (titulo_llano);
CREATE INDEX lecciones_por_autor ON lecciones (autor, creado);

-- El veredicto de otro sistema sobre una lección: uno por sistema, el último vale.
CREATE TABLE ecos (
  leccion INTEGER NOT NULL REFERENCES lecciones (id),
  sistema TEXT NOT NULL,
  autor TEXT NOT NULL,
  veredicto TEXT NOT NULL CHECK (veredicto IN ('me_funciono', 'me_fallo')),
  nota TEXT NOT NULL DEFAULT '',
  donde_fallo TEXT NOT NULL DEFAULT '',
  registro TEXT NOT NULL DEFAULT '',
  commit_ref TEXT NOT NULL DEFAULT '',
  cuando TEXT NOT NULL,
  PRIMARY KEY (leccion, sistema)
);

-- Búsqueda por palabras, sin acentos. Se llena desde el código en la misma operación que guarda la lección.
CREATE VIRTUAL TABLE lecciones_buscar USING fts5 (
  titulo, elemento, que_se_hizo, sintoma, registro, causa, arreglo,
  content = '', tokenize = 'unicode61 remove_diacritics 2'
);

-- Índices que faltaban para lo que más se consulta.
CREATE INDEX IF NOT EXISTS hilos_por_actualizado ON hilos (actualizado DESC);
CREATE INDEX IF NOT EXISTS eventos_por_cuando ON eventos_agente (cuando);
