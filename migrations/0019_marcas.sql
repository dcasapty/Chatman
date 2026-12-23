-- El sello de cada tabla: cambia con cada escritura (lo cambia `src/base_rapida.ts`, en el mismo lote que la escritura).
-- Con él, una lectura ya hecha se puede volver a usar sin otro viaje a la base mientras su tabla no haya cambiado.
-- No guarda nada del negocio ni de los agentes: solo el nombre de la tabla y un sello al azar.
CREATE TABLE marcas (
  tabla TEXT PRIMARY KEY,
  n TEXT NOT NULL
);
