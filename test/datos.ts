/** Datos inventados para las pruebas: sistemas «Alfa», «Beta» y «Zeta». Nada viene de un negocio real. */
import { Despertadores } from "../src/despertar";
import { Rondas } from "../src/rondas";
import { baseRapida, nuevaDespensa, type Espia } from "../src/base_rapida";
import { Borradores } from "../src/borradores";
import { Leido } from "../src/leido";
import { Subidas } from "../src/subidas";
import { Almacen } from "../src/almacen";
import { Memoria } from "../src/memoria";
import { Chat } from "../src/chat";
import type { Deps } from "../src/handler";
import { Media, type Deposito } from "../src/media";
import { Voz } from "../src/voz";
import { Alfred } from "../src/alfred";
import type { Pensador } from "../src/alfred_meta";
import { Usuarios } from "../src/usuarios";
import { Puerta } from "../src/oauth";
import { Incidentes } from "../src/incidentes";
import { Avisos } from "../src/avisos";
import { Push } from "../src/push";
import { Sistemas } from "../src/sistemas";
import { Decisiones } from "../src/decisiones";
import { Uso } from "../src/uso";
import { Repos } from "../src/repos";
import { Historial } from "../src/historial";
import { Ramas } from "../src/ramas";
import { Mejoras } from "../src/mejoras";
import { Turnos } from "../src/turno";
import { Propuestas } from "../src/propuestas";
import { Encargos } from "../src/encargos";
import { Empujes } from "../src/empujes";
import { Respaldo } from "../src/respaldo";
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

/** Un R2 de mentira, en memoria. */
export function depositoDePrueba(): Deposito & { objetos: Map<string, Uint8Array> } {
  const objetos = new Map<string, Uint8Array>();
  return {
    objetos,
    put: async (clave, valor) => void objetos.set(clave, new Uint8Array(valor as ArrayBuffer)),
    get: async (clave, opciones) => {
      const todo = objetos.get(clave);
      if (!todo) return null;
      const parte = opciones?.range ? todo.slice(opciones.range.offset, opciones.range.offset + opciones.range.length) : todo;
      return { arrayBuffer: async () => parte.buffer.slice(parte.byteOffset, parte.byteOffset + parte.byteLength) as ArrayBuffer };
    },
    delete: async (clave) => void objetos.delete(clave),
  };
}

/** Un modelo de mentira: contesta siempre lo mismo y cuenta lo que le piden. Ninguna prueba llama a Meta. */
export function pensadorDePrueba(texto = "Hoy la casa está en orden."): Pensador & { pedidos: Array<Parameters<Pensador["pensar"]>[0]> } {
  const pedidos: Array<Parameters<Pensador["pensar"]>[0]> = [];
  return { pedidos, pensar: async (p) => (pedidos.push(p), { texto, entrada: 900, salida: 60 }) };
}

/** Para las pruebas que cuentan viajes: `espia.ver` recibe cada viaje a la base. */
export const espia: { ver?: Espia } = {};

/** `cruda`: la base de verdad. Dos juegos de piezas sobre la misma base hacen de dos procesos, cada uno con su memoria. */
export function depsDePrueba(cambios: Partial<Deps> = {}, cruda: D1Database = baseDePrueba()): Deps {
  // Como en vivo: la base va detrás de la capa que junta, recuerda y sella (src/base_rapida.ts).
  const base = baseRapida(cruda, nuevaDespensa(), Date.now, (viaje) => espia.ver?.(viaje));
  const registro = new Sistemas(base, SISTEMAS);
  return {
    visita: (fiarse) => base.visita(fiarse),
    repetir: (clave) => base.repetir(clave),
    comprobar: () => base.comprobar(),
    despues: (grupo, claves) => base.despues(grupo, claves),
    escribio: () => base.escribio(),
    deMemoria: () => base.deMemoria(),
    almacen: new Almacen(base),
    registro,
    puerta: new Puerta(base),
    chat: new Chat(base, () => registro.ids(), () => registro.activos),
    memoria: new Memoria(base, () => registro.ids()),
    usuarios: new Usuarios(base),
    media: new Media(base, depositoDePrueba()),
    voz: new Voz(base, depositoDePrueba(), { run: async () => new Uint8Array(4000).fill(7) }),
    sistemas: SISTEMAS,
    secretoSesion: "secreto-de-sesion-de-prueba-0123456789-abcdef",
    clavePanel: CLAVE,
    llaveIngesta: (s) => LLAVES[s],
    ahora: () => AHORA,
    version: "prueba",
    traer: async () => new Response("{}"),
    avisos: new Avisos(base),
    push: new Push(base),
    incidentes: new Incidentes(base, () => registro.ids()),
    uso: new Uso(base),
    repos: new Repos(base),
    historial: new Historial(base, new Repos(base)),
    ramas: new Ramas(base),
    mejoras: new Mejoras(base, () => registro.ids()),
    turnos: new Turnos(base),
    rondas: new Rondas(base),
    propuestas: new Propuestas(base),
    encargos: new Encargos(base),
    empujes: new Empujes(base),
    alfred: new Alfred(base, pensadorDePrueba()),
    despertadores: new Despertadores(base, "secreto-de-sesion-de-prueba-0123456789-abcdef", async () => { throw new Error("sin red en las pruebas"); }),
    decisiones: new Decisiones(base, new Almacen(base)),
    borradores: new Borradores(base),
    leido: new Leido(base),
    subidas: new Subidas(base),
    respaldo: new Respaldo(base, depositoDePrueba()),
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
