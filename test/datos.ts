/** Datos inventados para las pruebas: sistemas «Alfa», «Beta» y «Zeta». Nada viene de un negocio real. */
import { Almacen } from "../src/almacen";
import { Chat } from "../src/chat";
import type { Deps } from "../src/handler";
import type { Sistema } from "../src/tipos";
import { baseDePrueba } from "./d1";

export const SISTEMAS: Sistema[] = [
  { id: "alfa", nombre: "Alfa", salud_url: "https://alfa.example/__edge/health" },
  { id: "beta", nombre: "Beta", salud_url: "" },
  { id: "zeta", nombre: "Zeta <b>", salud_url: "" },
];

export const CLAVE = "clave-del-panel-de-prueba";
export const LLAVES: Record<string, string> = {
  alfa: "llave-de-alfa-0123456789-abcdefgh",
  beta: "llave-de-beta-0123456789-abcdefgh",
};
export const AHORA = new Date("2026-12-21T15:00:00Z");

export function modulo(nombre: string, version: string, archivos: Record<string, string>, extra: Record<string, unknown> = {}) {
  return {
    nombre, version, titulo: `Módulo ${nombre}`, depende: ["base"], huella: huellaDe(archivos),
    n_archivos: Object.keys(archivos).length, n_pruebas: 1, n_migraciones: 0, archivos, ...extra,
  };
}

function huellaDe(archivos: Record<string, string>): string {
  // Una huella de prueba: cambia si cambia cualquier archivo.
  let n = 7;
  for (const [ruta, h] of Object.entries(archivos).sort()) for (const c of ruta + h) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return n.toString(16).padStart(8, "0").repeat(2);
}

export function herramienta(nombre: string, huella: string, extra: Record<string, unknown> = {}) {
  return { nombre, descripcion: `Hace ${nombre}.`, nivel: "lectura", categoria: "ventas", modulo: "mod_base", agentes: false, parametros: ["q"], huella, ...extra };
}

export function ficha(sistema: string, modulos: unknown[], herramientas: unknown[] = [], componentes: unknown[] = []) {
  return {
    ficha_version: 1, sistema, generada: "2026-12-21T14:00:00Z",
    commit: { sha: "0123456789abcdef0123456789abcdef01234567", fecha: "2026-12-21T13:00:00Z", rama: "main" },
    modulos, componentes, herramientas,
  };
}

export function depsDePrueba(cambios: Partial<Deps> = {}): Deps {
  const base = baseDePrueba();
  return {
    almacen: new Almacen(base),
    chat: new Chat(base, () => SISTEMAS.map((s) => s.id)),
    sistemas: SISTEMAS,
    clavePanel: CLAVE,
    llaveIngesta: (s) => LLAVES[s],
    ahora: () => AHORA,
    version: "prueba",
    traer: async () => new Response("{}"),
    ...cambios,
  };
}

export function enviarFicha(deps: Deps, sistema: string, cuerpo: unknown, llave = LLAVES[sistema]): Request {
  return new Request(`https://chatman.example/ingesta/${sistema}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" },
    body: typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo),
  });
}
