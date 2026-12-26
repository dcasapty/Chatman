/** La ficha que manda cada sistema (cliente/ficha_chatman.py) y su comprobación al entrar. */
import { limpiar } from "./limpiador";

export const FICHA_VERSION = 1;
export const MAX_PIEZAS = 400;
export const MAX_HERRAMIENTAS = 2000;
export const MAX_ARCHIVOS = 4000;

export type TipoPieza = "modulo" | "componente";

export interface Pieza {
  tipo: TipoPieza;
  nombre: string;
  version: string;
  titulo: string;
  huella: string;
  n_archivos: number;
  n_pruebas: number;
  n_migraciones: number;
  depende: string[];
  /** ruta relativa → huella corta del archivo */
  archivos: Record<string, string>;
}

export interface Herramienta {
  nombre: string;
  descripcion: string;
  nivel: string;
  categoria: string;
  modulo: string;
  agentes: boolean;
  parametros: string[];
  huella: string;
}

export interface Ficha {
  ficha_version: number;
  sistema: string;
  /** «odoo» u «otro»; vacío si el script es viejo. */
  molde: string;
  generada: string;
  commit: { sha: string; fecha: string; rama: string };
  piezas: Pieza[];
  herramientas: Herramienta[];
  /** Los commits recientes de la rama: la prueba de lo que otros citan. Vacío si el script es viejo. */
  commits: Array<{ sha: string; fecha: string }>;
  /** Cuántos datos con forma de teléfono, correo, monto o llave se quitaron al entrar. */
  quitados: number;
}

export class FichaInvalida extends Error {}

const NOMBRE_TECNICO = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/;
const HUELLA = /^[a-f0-9]{8,64}$/;
const RUTA = /^[^\0\\]{1,300}$/;

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

function texto(valor: unknown, maximo: number): string {
  return typeof valor === "string" ? valor.slice(0, maximo) : "";
}

function entero(valor: unknown): number {
  return typeof valor === "number" && Number.isFinite(valor) && valor >= 0 ? Math.floor(valor) : 0;
}

function nombreTecnico(valor: unknown, que: string): string {
  if (typeof valor !== "string" || !NOMBRE_TECNICO.test(valor)) throw new FichaInvalida(`${que}: nombre no válido.`);
  return valor;
}

function listaDeNombres(valor: unknown): string[] {
  if (!Array.isArray(valor)) return [];
  return valor.filter((v): v is string => typeof v === "string" && NOMBRE_TECNICO.test(v)).slice(0, 200);
}

/**
 * Convierte lo recibido en una ficha comprobada o lanza `FichaInvalida`. Lo que no reconoce lo descarta; los textos
 * libres (título, descripción) pasan por el limpiador.
 */
/** El commit de una ficha es un identificador de git de verdad: de él depende el aviso de «mensaje viejo». */
function shaValido(valor: unknown): string {
  const sha = typeof valor === "string" ? valor.trim().toLowerCase() : "";
  // Vacío se acepta (un repositorio sin git a mano): solo se pierde el aviso de «mensaje viejo».
  if (sha && !/^[0-9a-f]{7,64}$/.test(sha)) throw new FichaInvalida("commit.sha debe ser el identificador del commit (de 7 a 64 letras y números en hexadecimal).");
  return sha;
}

const MAX_COMMITS = 300;

/** Una fecha con cualquier zona, en hora universal y sin milésimas, para poder compararlas entre sí. */
export function fechaUniversal(valor: unknown): string {
  const n = typeof valor === "string" ? Date.parse(valor) : NaN;
  return Number.isFinite(n) ? `${new Date(n).toISOString().slice(0, 19)}Z` : "";
}

export function leerFicha(dato: unknown): Ficha {
  if (!esObjeto(dato)) throw new FichaInvalida("La ficha tiene que ser un objeto JSON.");
  if (dato.ficha_version !== FICHA_VERSION)
    throw new FichaInvalida(`Versión de ficha no admitida (se espera ${FICHA_VERSION}).`);
  const sistema = nombreTecnico(dato.sistema, "sistema");
  const commit = esObjeto(dato.commit) ? dato.commit : {};
  let quitados = 0;
  const limpio = (valor: unknown, maximo: number): string => {
    const resultado = limpiar(texto(valor, maximo));
    quitados += resultado.quitados;
    return resultado.texto;
  };

  const piezas: Pieza[] = [];
  const vistas = new Set<string>();
  for (const [tipo, clave] of [["modulo", "modulos"], ["componente", "componentes"]] as const) {
    const lista = dato[clave];
    if (lista === undefined) continue;
    if (!Array.isArray(lista)) throw new FichaInvalida(`«${clave}» tiene que ser una lista.`);
    for (const item of lista) {
      if (!esObjeto(item)) throw new FichaInvalida(`«${clave}»: cada elemento tiene que ser un objeto.`);
      const nombre = nombreTecnico(item.nombre, clave);
      if (vistas.has(`${tipo}/${nombre}`)) throw new FichaInvalida(`«${clave}»: «${nombre}» está repetido.`);
      vistas.add(`${tipo}/${nombre}`);
      const archivos: Record<string, string> = {};
      if (esObjeto(item.archivos)) {
        for (const [ruta, huella] of Object.entries(item.archivos).slice(0, MAX_ARCHIVOS)) {
          if (RUTA.test(ruta) && typeof huella === "string" && HUELLA.test(huella)) archivos[ruta] = huella;
        }
      }
      piezas.push({
        tipo,
        nombre,
        version: texto(item.version, 40),
        titulo: limpio(item.titulo, 200),
        huella: typeof item.huella === "string" && HUELLA.test(item.huella) ? item.huella : "",
        n_archivos: entero(item.n_archivos),
        n_pruebas: entero(item.n_pruebas),
        n_migraciones: entero(item.n_migraciones),
        depende: listaDeNombres(item.depende),
        archivos,
      });
    }
  }
  if (piezas.length > MAX_PIEZAS) throw new FichaInvalida("Demasiados módulos en la ficha.");

  const herramientas: Herramienta[] = [];
  const nombres = new Set<string>();
  const listaHerramientas = dato.herramientas ?? [];
  if (!Array.isArray(listaHerramientas)) throw new FichaInvalida("«herramientas» tiene que ser una lista.");
  if (listaHerramientas.length > MAX_HERRAMIENTAS) throw new FichaInvalida("Demasiadas herramientas en la ficha.");
  for (const item of listaHerramientas) {
    if (!esObjeto(item)) throw new FichaInvalida("«herramientas»: cada elemento tiene que ser un objeto.");
    const nombre = nombreTecnico(item.nombre, "herramientas");
    if (nombres.has(nombre)) throw new FichaInvalida(`«herramientas»: «${nombre}» está repetida.`);
    nombres.add(nombre);
    herramientas.push({
      nombre,
      descripcion: limpio(item.descripcion, 1200),
      nivel: texto(item.nivel, 30) || "lectura",
      categoria: texto(item.categoria, 40) || "general",
      modulo: typeof item.modulo === "string" && NOMBRE_TECNICO.test(item.modulo) ? item.modulo : "",
      agentes: item.agentes === true,
      parametros: listaDeNombres(item.parametros),
      huella: typeof item.huella === "string" && HUELLA.test(item.huella) ? item.huella : "",
    });
  }

  const propio = { sha: shaValido(commit.sha), fecha: fechaUniversal(commit.fecha) };
  const commits = [propio, ...(Array.isArray(dato.commits) ? dato.commits.slice(0, MAX_COMMITS) : []).map((c: unknown) => (esObjeto(c) && typeof c.sha === "string" ? { sha: c.sha.toLowerCase(), fecha: fechaUniversal(c.fecha) } : { sha: "", fecha: "" }))]
    .filter((c) => /^[0-9a-f]{40}$/.test(c.sha)); // uno mal escrito se salta: no tumba la ficha

  return {
    ficha_version: FICHA_VERSION,
    commits,
    sistema,
    molde: dato.molde === "odoo" || dato.molde === "otro" ? dato.molde : "",
    generada: texto(dato.generada, 40),
    commit: { sha: shaValido(commit.sha), fecha: texto(commit.fecha, 40), rama: texto(commit.rama, 120) },
    piezas,
    herramientas,
    quitados,
  };
}

/** Un sistema hermano, tal como se declara en la variable SISTEMAS de wrangler.jsonc. */
export interface Sistema {
  id: string;
  nombre: string;
  /** Dirección de su `/__edge/health`; vacío = todavía no está en vivo o no se vigila. */
  salud_url: string;
  /** Su repositorio en GitHub («cuenta/nombre»), cuándo se leyó por última vez y qué falló si no se pudo. */
  repo?: string;
  repo_leido?: string;
  repo_fallo?: string;
  /** De qué está hecho, según su reporte: «odoo» (el mismo molde que las tiendas) u «otro». Vacío = todavía no lo dijo, y se toma por Odoo. */
  molde?: string;
  /** El día en que todos lo repasan (1 = lunes … 7 = domingo; 0 = ninguno). */
  repaso?: number;
}

/** Chatman también es un negocio: todos los agentes están en él. No se compara pieza a pieza con ningún otro. */
export const ID_DE_CHATMAN = "chatman";

export function leerSistemas(crudo: string | undefined): Sistema[] {
  if (!crudo) return [];
  let dato: unknown;
  try {
    dato = JSON.parse(crudo);
  } catch {
    return [];
  }
  if (!Array.isArray(dato)) return [];
  const sistemas: Sistema[] = [];
  for (const item of dato) {
    if (!esObjeto(item) || typeof item.id !== "string" || !/^[a-z][a-z0-9_]{0,29}$/.test(item.id)) continue;
    if (sistemas.some((s) => s.id === item.id)) continue;
    const url = typeof item.salud_url === "string" && /^https:\/\//.test(item.salud_url) ? item.salud_url : "";
    const repo = typeof item.repo === "string" && /^[\w-]+\/[\w.-]+$/.test(item.repo) ? { repo: item.repo } : {};
    sistemas.push({ id: item.id, nombre: texto(item.nombre, 60) || item.id, salud_url: url, ...repo });
  }
  return sistemas;
}
