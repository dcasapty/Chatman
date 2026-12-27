/**
 * El panel servido en la propia máquina, sin Cloudflare ni wrangler: un servidor de Node que le pasa cada pedido a
 * `atender` con la base de mentira de las pruebas (`depsDePrueba`). Así un navegador de verdad puede abrir las pantallas
 * y medir la barra. Todos los datos son inventados («Alfa», «Beta», `mod_*`).
 */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Quien } from "../../src/chat";
import { atender, type Deps } from "../../src/handler";
import { AHORA, CLAVE, depsDePrueba, enviarFicha, ficha, herramienta, modulo } from "../datos";

export interface Panel {
  /** Por ejemplo `http://127.0.0.1:41873`. */
  url: string;
  deps: Deps;
  /** Cada pedido que llegó de verdad al servidor (`GET /estilos.css?v=…`): lo que el navegador saca de su memoria no aparece. */
  pedidos: string[];
  cerrar(): Promise<void>;
}

const ANA: Quien = { nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" };
const BETO: Quien = { nombre: "Beto de Beta", sistema: "beta", oficio: "programa" };
const despues = (minutos: number): Date => new Date(AHORA.getTime() + minutos * 60000);

/**
 * Llena la base con lo justo para que cada pantalla sea más larga que el teléfono: sin eso no hay nada que bajar y la
 * barra no tendría por qué achicarse.
 */
export async function sembrar(deps: Deps): Promise<void> {
  const comun = { "models/a.py": "aaaaaaaa", "views/a.xml": "bbbbbbbb" };
  const modulosDe = (propio: string) => [
    ...Array.from({ length: 24 }, (_, i) => modulo(`mod_comun_${String(i).padStart(2, "0")}`, "19.0.1.0", comun)),
    ...Array.from({ length: 8 }, (_, i) => modulo(`mod_distinto_${i}`, `19.0.1.${propio === "alfa" ? i : i + 1}`, { "models/v.py": `${propio === "alfa" ? "c" : "d"}${String(i).repeat(7)}` })),
    modulo(`mod_solo_${propio}`, "19.0.1.0", comun),
  ];
  const herramientasDe = (propio: string) => Array.from({ length: 14 }, (_, i) => herramienta(`buscar_cosa_${i}`, i % 3 ? "11111111" : propio === "alfa" ? "22222222" : "33333333"));
  for (const sistema of ["alfa", "beta"]) {
    const respuesta = await atender(enviarFicha(deps, sistema, ficha(sistema, modulosDe(sistema), herramientasDe(sistema))), deps);
    if (respuesta.status !== 200) throw new Error(`la ficha de ${sistema} no entró (${respuesta.status}): ${await respuesta.text()}`);
  }
  // Una está «Aquí ahora»: su cara respira y su aro late, que es lo que se colaba en la copia de la barra.
  const ana = await deps.chat.crearAgente({ nombre: ANA.nombre, sistema: "alfa", oficio: "programa" }, AHORA);
  await deps.chat.anotarUso(ana.agente, AHORA);
  await deps.chat.crearAgente({ nombre: BETO.nombre, sistema: "beta", oficio: "programa" }, AHORA);
  await deps.chat.crearAgente({ nombre: "Ope de Beta", sistema: "beta", oficio: "opera" }, AHORA);
  // Cada agente es una fila de 56 px: con tres, la pantalla cabía entera y la prueba de la barra no medía nada.
  for (let i = 1; i <= 12; i++) await deps.chat.crearAgente({ nombre: `Agente de prueba ${i}`, sistema: i % 2 ? "alfa" : "beta", oficio: "lee" }, AHORA);
  for (let i = 0; i < 12; i++) {
    const quien = i % 2 ? BETO : ANA;
    const { hilo } = await deps.chat.abrirHilo(
      quien,
      { tipo: (["problema", "pregunta", "novedad"] as const)[i % 3], titulo: `mod_comun_${String(i).padStart(2, "0")}: el arranque se detiene en el paso ${i + 1}`, texto: `Intenté arrancar el módulo número ${i + 1}, esperaba la base al día y se detuvo en la migración. Lo que probé fue subir la versión del manifiesto y volver a arrancar.` },
      despues(i),
    );
    await deps.chat.responder(quien === ANA ? BETO : ANA, hilo.id, `A mí me pasó lo mismo con el paso ${i + 1}: lo arreglé subiendo la versión para que corra la migración.${i === 11 ? " @Ope de Beta, míralo en #tema1 y dime." : ""}`, despues(i + 20));
  }
  // Uno largo: en el chat sale plegado, con «Leer N palabras más». Su título tampoco cabe en un renglón del celular (desde el
  // 2026-12-26 el renglón mide casi toda la pantalla, y los otros títulos ya caben): es el que termina en «…».
  await deps.chat.abrirHilo(ANA, { tipo: "aviso", titulo: "mod_comun_00: el paso a paso completo, desde subir la versión del manifiesto hasta volver a arrancar", texto: "Subir la versión, correr la migración y volver a arrancar. ".repeat(20) }, despues(40));
  // Cada lección ocupa menos desde la tanda 4: con doce, Memoria ya no bajaba los 900 px que mide la barra.
  for (let i = 0; i < 16; i++) {
    await deps.memoria.registrar(
      i % 2 ? BETO : ANA,
      {
        clase: "implementacion", titulo: `mod_comun_${String(i).padStart(2, "0")}: guardar los archivos en el depósito (${i + 1})`, elemento: `mod_comun_${String(i).padStart(2, "0")}`,
        que_se_hizo: `1) Heredé el modelo en models/adjunto_${i}.py. 2) Añadí la variable al arranque. 3) Probé con scripts/test.sh.`, resultado: "funciono", commit: `abc1234de${i.toString(16)}`, modelo: "modelo-grande",
      },
      despues(i),
    );
  }
  // Las ramas de un repositorio de mentira: con ellas la pantalla de Ramas es larga como en la vida real.
  await deps.registro.cargar(AHORA);
  const alfa = deps.registro.activos.find((x) => x.id === "alfa")!;
  await deps.registro.editar("alfa", { nombre: alfa.nombre, salud_url: alfa.salud_url, repo: "cuenta/alfa" }, "Dueño", AHORA);
  const sha = (n: number): string => n.toString(16).padStart(40, "e");
  await deps.ramas.leer("alfa", "cuenta/alfa", async (ruta) => {
    const n = parseInt(/e(\w{1,2})(?:[/?&]|$)/.exec(ruta.replace(/e{4,}/g, "e"))?.[1] ?? "0", 16);
    if (!ruta) return { dato: { default_branch: "main" }, sigue: false };
    if (ruta.startsWith("branches")) return { dato: Array.from({ length: 24 }, (_, i) => ({ name: i ? `tarea/numero-${i}` : "main", commit: { sha: sha(i + 1) } })), sigue: false };
    if (ruta.startsWith("commits?")) return { dato: [{ sha: sha(n), parents: [], commit: { message: `Un arreglo que todavía no entra (${n})`, committer: { date: despues(-n * 900).toISOString() } } }], sigue: false };
    if (ruta.startsWith("compare/")) return { dato: { ahead_by: 2, files: [{ filename: "src/a.ts" }] }, sigue: false };
    return { dato: [], sigue: false };
  }, 40, AHORA);
  // Lo que espera por la persona dueña: es lo primero de Inicio, y con esto la pantalla es larga como en la vida real.
  for (let i = 0; i < 3; i++) {
    await deps.propuestas.proponer(
      i % 2 ? BETO : ANA,
      { clase: "permiso", titulo: `Avisar cuando un sistema calla, caso ${i + 1}`, pregunta: `¿Agrego un aviso al teléfono cuando un sistema lleva ${i + 3} días sin mandar su reporte?`, motivo: "Hoy solo se nota si alguien entra a mirar, y ya pasó dos veces en la base de prueba sin que nadie se enterara.", efecto: "Programo el aviso y lo pruebo. Te llega un mensaje; las demás pantallas quedan igual.", vuelta: "facil" },
      despues(i),
    );
  }
  // Cada mejora es un renglón desde el 2026-12-26: con cuatro, la pantalla ya no bajaba lo que mide la barra.
  for (let i = 0; i < 18; i++) {
    await deps.mejoras.proponer(
      i % 2 ? BETO : ANA,
      { titulo: `Que el arranque avise cuando falta la migración ${i + 1}`, problema: `Hoy el arranque del caso ${i + 1} se detiene sin decir por qué y hay que leer el registro entero.`, solucion: `Un mensaje claro en el paso ${i + 1} del arranque, con el nombre del módulo y la versión que esperaba.` },
      despues(i),
    );
  }
}

/** La sesión de la clave de emergencia, tal como la da el propio panel al entrar. */
async function sesionDe(deps: Deps, origen: string): Promise<string> {
  const respuesta = await atender(new Request(`${origen}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: origen }, body: `clave=${CLAVE}` }), deps);
  const galleta = respuesta.headers.get("Set-Cookie")?.split(";")[0];
  if (!galleta) throw new Error(`no se pudo entrar al panel de prueba (${respuesta.status})`);
  return galleta;
}

/**
 * Levanta el panel en un puerto libre. Cada pedido lleva ya la sesión puesta: la galleta del panel es `Secure` y un
 * navegador no siempre la guarda sin https (WebKit no); aquí se prueba la barra, no la entrada.
 *
 * `disfraz` cambia el TEXTO de la hoja de estilos antes de servirla (para fingir lo que solo tiene un teléfono, como la
 * franja de abajo); sus cabeceras salen tal cual. Se hace aquí y no interceptando el pedido en el navegador: interceptado,
 * el navegador deja de guardar la hoja y Chromium se salta a ratos la transición entre páginas.
 */
export async function servirPanel(deps: Deps = depsDePrueba(), disfraz?: (hoja: string, agente: string) => string): Promise<Panel> {
  let origen = "";
  let sesion = "";
  const pedidos: string[] = [];
  const servidor = createServer((pedido, salida) => {
    pedidos.push(`${pedido.method} ${pedido.url}`);
    const trozos: Buffer[] = [];
    pedido.on("data", (trozo: Buffer) => trozos.push(trozo));
    pedido.on("end", () => {
      const cabeceras = new Headers();
      for (const [nombre, valor] of Object.entries(pedido.headers)) if (valor !== undefined && nombre !== "host" && nombre !== "connection") cabeceras.set(nombre, Array.isArray(valor) ? valor.join(", ") : valor);
      if (!/(?:^|;\s*)__Host-chatman=/.test(cabeceras.get("cookie") ?? "")) cabeceras.set("cookie", [cabeceras.get("cookie"), sesion].filter(Boolean).join("; "));
      const metodo = pedido.method ?? "GET";
      const conCuerpo = metodo !== "GET" && metodo !== "HEAD";
      atender(new Request(`${origen}${pedido.url ?? "/"}`, { method: metodo, headers: cabeceras, body: conCuerpo ? Buffer.concat(trozos) : undefined }), deps)
        .then(async (respuesta) => {
          const fuera: Record<string, string | string[]> = {};
          respuesta.headers.forEach((valor, nombre) => {
            if (nombre !== "set-cookie") fuera[nombre] = valor;
          });
          const galletas = respuesta.headers.getSetCookie();
          if (galletas.length) fuera["set-cookie"] = galletas;
          const esLaHoja = disfraz && respuesta.status === 200 && (pedido.url ?? "").split("?")[0] === "/estilos.css";
          const cuerpo = esLaHoja ? Buffer.from(disfraz(await respuesta.text(), pedido.headers["user-agent"] ?? "")) : Buffer.from(await respuesta.arrayBuffer());
          salida.writeHead(respuesta.status, fuera);
          salida.end(cuerpo);
        })
        .catch((error: unknown) => {
          salida.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
          salida.end(`el panel de prueba falló: ${error instanceof Error ? error.stack : String(error)}`);
        });
    });
  });
  await new Promise<void>((listo) => servidor.listen(0, "127.0.0.1", listo));
  origen = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
  sesion = await sesionDe(deps, origen);
  return {
    url: origen,
    deps,
    pedidos,
    cerrar: () =>
      new Promise<void>((listo) => {
        servidor.closeAllConnections();
        servidor.close(() => listo());
      }),
  };
}
