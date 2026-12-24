-- Los teléfonos y computadoras donde la persona dueña encendió las notificaciones. Cada uno se vuelve a encender desde Avisos.
CREATE TABLE aparatos (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  huella    TEXT NOT NULL UNIQUE,        -- la de la dirección: así la pantalla sabe si ESTE aparato ya está
  persona   INTEGER NOT NULL,            -- 0: quien entra con la clave
  aparato   TEXT NOT NULL,               -- «iPhone», «Computadora»…
  direccion TEXT NOT NULL,               -- a dónde se manda (Apple, Google, Mozilla o Microsoft)
  p256dh    TEXT NOT NULL,
  secreto   TEXT NOT NULL,
  creado    TEXT NOT NULL
);
