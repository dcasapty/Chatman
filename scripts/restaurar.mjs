/**
 * Convierte un respaldo de Chatman (la carpeta bajada de R2) en un archivo SQL para una base NUEVA con las migraciones
 * puestas. No toca ninguna base: solo escribe el SQL. Si a la carpeta le falta algo o está dañada, no escribe nada.
 *
 *   node scripts/restaurar.mjs respaldo/2026-12-22 > restaurar.sql
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const NOMBRE = /^[a-z][a-z0-9_]*$/;

function valor(v) {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "NULL";
  if (typeof v === "boolean") return v ? "1" : "0";
  return `'${String(v).replace(/'/g, "''")}'`;
}

/** `leer(nombre)` devuelve los bytes de un archivo del respaldo. */
export function armarSql(leer) {
  const indice = JSON.parse(Buffer.from(leer("indice.json")).toString("utf8"));
  if (indice.respaldo_version !== 1) throw new Error("Versión de respaldo no admitida.");
  const salida = ["PRAGMA defer_foreign_keys = true;"];
  let filas = 0;
  for (const a of indice.archivos) {
    if (!NOMBRE.test(a.tabla)) throw new Error(`Nombre de tabla no válido: ${a.tabla}`);
    const bytes = Buffer.from(leer(a.archivo));
    if (createHash("sha256").update(bytes).digest("hex") !== a.sha256) throw new Error(`«${a.archivo}» está dañado o no es el de este respaldo.`);
    const lista = JSON.parse(bytes.toString("utf8"));
    if (lista.length !== a.filas) throw new Error(`«${a.archivo}» no trae las filas que dice el índice.`);
    for (const fila of lista) {
      const columnas = Object.keys(fila);
      if (columnas.some((c) => !NOMBRE.test(c))) throw new Error(`Columna no válida en «${a.archivo}».`);
      salida.push(`INSERT INTO ${a.tabla} (${columnas.join(", ")}) VALUES (${columnas.map((c) => valor(fila[c])).join(", ")});`);
      filas++;
    }
  }
  if (filas !== indice.filas) throw new Error("El total de filas no coincide con el índice.");
  // Los buscadores del chat se llenan solos al insertar; el de lecciones, no.
  salida.push(
    `INSERT INTO lecciones_buscar (rowid, titulo, elemento, que_se_hizo, sintoma, registro, causa, arreglo)
SELECT id, titulo, replace(replace(replace(replace(replace(elemento, '_', ' '), '.', ' '), ':', ' '), '/', ' '), '-', ' '), que_se_hizo, sintoma, registro, causa, arreglo FROM lecciones;`,
  );
  // La restauración escribe por fuera del programa: se cambia el sello general para que nada recordado se dé por bueno.
  salida.push("INSERT INTO marcas (tabla, n) VALUES ('*', hex(randomblob(16))) ON CONFLICT (tabla) DO UPDATE SET n = excluded.n;");
  return { sql: `${salida.join("\n")}\n`, filas, dia: indice.dia };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const carpeta = process.argv[2];
  if (!carpeta) {
    console.error("Uso: node scripts/restaurar.mjs <carpeta del respaldo> > restaurar.sql");
    process.exit(2);
  }
  try {
    const r = armarSql((nombre) => readFileSync(join(carpeta, nombre)));
    process.stdout.write(r.sql);
    console.error(`Respaldo del ${r.dia}: ${r.filas} filas, todas comprobadas.`);
  } catch (error) {
    console.error(`No se armó nada: ${error.message}`);
    process.exit(1);
  }
}
