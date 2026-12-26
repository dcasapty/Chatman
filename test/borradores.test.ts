import { describe, expect, it } from "vitest";
import { rutaPropia } from "../src/borradores";
import { atender } from "../src/handler";
import { ESTILOS } from "../src/estilos";
import { llevandoLoEscrito } from "../src/paginas";
import { tareasDeCadaHora } from "../src/tareas";
import { AHORA, CLAVE, depsDePrueba, enviarFicha, ficha, modulo } from "./datos";

const BASE = "https://chatman.example";
type Galletas = Map<string, string>;

/** Un navegador de mentira: guarda galletas y sigue la hora que se le ponga. */
function escenario() {
  let hora = AHORA;
  const deps = depsDePrueba({ ahora: () => hora });
  const galletas: Galletas = new Map();
  const pedir = async (ruta: string, cuerpo?: Record<string, string> | FormData, extra: Record<string, string> = {}) => {
    const f = cuerpo instanceof FormData || !cuerpo ? cuerpo : new URLSearchParams(cuerpo);
    const armada = new Request(BASE + ruta, { method: cuerpo ? "POST" : "GET", body: f });
    const bytes = cuerpo ? await armada.arrayBuffer() : undefined;
    const r = await atender(
      new Request(BASE + ruta, {
        method: cuerpo ? "POST" : "GET", body: bytes,
        headers: { Cookie: [...galletas].map(([k, v]) => `${k}=${v}`).join("; "), Origin: BASE, ...(bytes ? { "Content-Type": armada.headers.get("Content-Type")!, "Content-Length": String(bytes.byteLength) } : {}), ...extra },
      }),
      deps,
    );
    for (const g of r.headers.getSetCookie()) {
      const [par] = g.split(";");
      const [k, v] = [par.slice(0, par.indexOf("=")), par.slice(par.indexOf("=") + 1)];
      if (/Max-Age=0/.test(g)) galletas.delete(k);
      else galletas.set(k, v);
    }
    return { estado: r.status, a: r.headers.get("Location"), texto: await r.text() };
  };
  const entrar = () => pedir("/entrar", { clave: CLAVE });
  return { deps, galletas, pedir, entrar, pasan: (horas: number) => (hora = new Date(hora.getTime() + horas * 3600000)) };
}
const caja = (pagina: string) => /<textarea name="texto"[^>]*>([^<]*)<\/textarea>/.exec(pagina)![1];
const numero = (pagina: string) => /name="envio" value="([^"]+)"/.exec(pagina)![1];
const mensajes = async (deps: ReturnType<typeof depsDePrueba>) => (await deps.chat.corriente({ sala: "", de: "" })).mensajes.filter((m) => m.clase === "mensaje");

describe("lo escrito no se pierde", () => {
  it("al ir a otro lado se guarda y vuelve a salir, con sus menciones; al enviar, se borra", async () => {
    const { deps, pedir, entrar } = escenario();
    await entrar();
    await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
    const ana = (await deps.chat.agentes())[0].id;
    const ida = await pedir("/chat/ir", { a: "/chat?sala=alfa", texto: "Haz el respaldo\r\ny avisa", mencion: `agente:${ana}`, archivos: "foto.png" });
    expect([ida.estado, ida.a]).toEqual([303, "/chat?sala=alfa"]);
    const pagina = (await pedir("/chat?sala=alfa")).texto;
    expect(caja(pagina)).toBe("@Ana\nHaz el respaldo\ny avisa");
    expect(pagina).toContain("Sin enviar: va para el equipo de");
    expect(pagina).toContain("Los archivos hay que volver a elegirlos");
    await pedir("/chat/decir", { sala: "alfa", texto: "Listo", envio: numero(pagina) });
    expect(caja((await pedir("/chat")).texto)).toBe("");
  });

  it("en el chat no queda un enlace del panel que pierda el texto; quien solo lee conserva los enlaces", async () => {
    const { deps, pedir, entrar } = escenario();
    await entrar();
    await deps.chat.decir({ nombre: "Dueño", sistema: "", oficio: "dueno" }, { sala: "todos", texto: "hola" }, AHORA);
    const id = (await mensajes(deps))[0].hilo;
    for (const ruta of ["/chat", `/chat/hilo?id=${id}`]) {
      const pagina = (await pedir(ruta)).texto;
      expect(pagina.match(/<a [^>]*href="\/(?!media)[^>]*>/g)).toBeNull();
      expect(pagina).toContain('formaction="/chat/ir"');
    }
    expect((await pedir("/")).texto).toContain('<a class="marca" href="/">');
  });

  it("el botón conserva la dirección y el texto; un archivo o algo de fuera sigue siendo enlace", () => {
    const salida = llevandoLoEscrito('<a class="boton suave" href="/chat?a=1&amp;b=2" aria-current="true">Ir &gt;</a><a href="/media/3">foto</a><a href="https://x.example">fuera</a>', "escribir");
    expect(salida).toMatch(/^<button class="ir boton suave"[^>]*aria-current="true"[^>]*value="\/chat\?a=1&amp;b=2">Ir &gt;<\/button>/);
    expect(salida).toContain('<a href="/media/3">foto</a><a href="https://x.example">fuera</a>');
  });

  it("cada tema guarda lo suyo, y cada persona también", async () => {
    const { deps, pedir, entrar } = escenario();
    await entrar();
    const { hilo } = await deps.chat.decir({ nombre: "Dueño", sistema: "", oficio: "dueno" }, { sala: "todos", texto: "hola" }, AHORA);
    await pedir("/chat/ir", { a: "/", hilo: String(hilo), texto: "para el tema" });
    expect(caja((await pedir("/chat")).texto)).toBe("");
    expect(caja((await pedir(`/chat/hilo?id=${hilo}`)).texto)).toBe("para el tema");
    expect(await deps.borradores.leer(7, `hilo:${hilo}`, AHORA)).toBeNull();
  });

  it("citar no mete el código en el texto cada vez que se toca algo", async () => {
    const { deps, pedir, entrar } = escenario();
    await entrar();
    const { hilo, mensaje } = await deps.chat.decir({ nombre: "Dueño", sistema: "", oficio: "dueno" }, { sala: "todos", texto: "hola" }, AHORA);
    await pedir("/chat/ir", { a: "/", hilo: String(hilo), texto: "sí", traer: `mensaje:${mensaje}`, cita: `mensaje:${mensaje}` });
    expect((await deps.borradores.leer(0, `hilo:${hilo}`, AHORA))!.texto).toBe("sí");
  });

  it("nunca lleva fuera del panel", async () => {
    for (const mala of ["https://x.example", "//x.example", "/\\x.example", "javascript:1", "", "/a b", undefined]) expect(rutaPropia(mala)).toBeNull();
    const { pedir, entrar } = escenario();
    await entrar();
    expect((await pedir("/chat/ir", { a: "//x.example", texto: "hola" })).a).toBe("/chat");
  });

  it("lo guardado pasa por el limpiador, y se borra solo a los siete días", async () => {
    const { deps, pedir, entrar, pasan } = escenario();
    await entrar();
    await pedir("/chat/ir", { a: "/", texto: "escribe a alguien@correo.example" });
    expect((await deps.borradores.leer(0, "chat", AHORA))!.texto).not.toContain("alguien@");
    pasan(24 * 8);
    await tareasDeCadaHora(deps);
    expect(await deps.borradores.leer(0, "chat", AHORA)).toBeNull();
  });
});

describe("la sesión se vence", () => {
  it("el mensaje no se envía, se dice claro, y tras entrar espera en el mismo lugar", async () => {
    const { deps, pedir, entrar, pasan } = escenario();
    await entrar();
    const { mensaje } = await deps.chat.decir({ nombre: "Dueño", sistema: "", oficio: "dueno" }, { sala: "alfa", texto: "hola" }, AHORA);
    pasan(13);
    expect((await pedir("/")).a).toBe("/entrar"); // vencida no abre nada
    const r = await pedir("/chat/decir", { sala: "alfa", texto: "Despliega", responde: String(mensaje), envio: "n1" });
    expect(r.estado).toBe(401);
    expect(r.texto).toContain("el mensaje NO se envió");
    expect(await mensajes(deps)).toHaveLength(1);
    await entrar();
    const vuelta = await pedir("/");
    expect(vuelta.a).toBe(`/chat?sala=alfa&traer=mensaje%3A${mensaje}#escribir`);
    const pagina = (await pedir(vuelta.a!.split("#")[0])).texto;
    expect(caja(pagina)).toBe("Despliega");
    expect((await pedir("/")).estado).toBe(200); // solo vuelve una vez
  });

  it("sin saber quién era, no guarda nada y le devuelve su texto", async () => {
    const { deps, galletas, pedir } = escenario();
    galletas.set("__Host-chatman", `0.0.${AHORA.getTime() - 1}.firma-inventada`);
    const r = await pedir("/chat/decir", { sala: "", texto: "Hola <b>" });
    expect(r.texto).toContain("NO se guardó");
    expect(r.texto).toContain("Hola &lt;b&gt;</textarea>");
    expect(await deps.borradores.leer(0, "chat", AHORA)).toBeNull();
  });

  it("si le cerraron las sesiones, la galleta vencida no sirve ni para guardar; una clave escrita no se repite", async () => {
    const { deps, pedir, entrar, pasan } = escenario();
    await entrar();
    await deps.usuarios.cerrarSesionesDeClave();
    pasan(13);
    await pedir("/chat/decir", { sala: "", texto: "hola", clave: "secreta" }).then((r) => expect(r.texto).not.toContain("secreta"));
    expect(await deps.borradores.leer(0, "chat", AHORA)).toBeNull();
  });

  it("al abrir una página sin sesión, después de entrar llega a esa página; una imagen suelta no cuenta", async () => {
    const { pedir, entrar } = escenario();
    await pedir("/memoria?q=foto");
    await pedir("/agentes/foto?id=1");
    await entrar();
    expect((await pedir("/")).a).toBe("/memoria?q=foto");
  });
});

describe("el mismo envío llega dos veces", () => {
  it("entra uno; otro texto en el mismo formulario es otro mensaje", async () => {
    const { deps, pedir, entrar } = escenario();
    await entrar();
    const envio = numero((await pedir("/chat")).texto);
    const r = await Promise.all([1, 2, 3].map(() => pedir("/chat/decir", { sala: "", texto: "una vez", envio })));
    expect(r.map((x) => x.estado)).toEqual([303, 303, 303]);
    expect(await mensajes(deps)).toHaveLength(1);
    await pedir("/chat/decir", { sala: "", texto: "otra cosa", envio });
    expect(await mensajes(deps)).toHaveLength(2);
  });

  it("si el primero fue rechazado, se puede volver a mandar", async () => {
    const { deps, pedir, entrar } = escenario();
    await entrar();
    const c = { sala: "", texto: "hola", responde: "999", envio: "n1" };
    expect((await pedir("/chat/decir", c)).estado).toBe(400);
    expect((await pedir("/chat/decir", c)).estado).toBe(400); // no dice «ya se envió»
    expect(await mensajes(deps)).toHaveLength(0);
  });
});

describe("Inicio dice quién espera", () => {
  it("salen arriba, y al contestar una la otra sigue", async () => {
    const { deps, pedir, entrar } = escenario();
    await entrar();
    expect((await pedir("/")).texto).not.toContain("tu respuesta</h2>");
    const ana = { nombre: "Ana", sistema: "alfa", oficio: "programa" as const };
    await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
    const uno = await deps.chat.decir(ana, { sala: "todos", texto: "@Dueño ¿lo apruebas?" }, AHORA);
    await deps.chat.decir(ana, { sala: "todos", texto: "@Dueño ¿y esto otro?" }, AHORA);
    const inicio = (await pedir("/")).texto;
    expect(inicio).toContain("2 preguntas esperan tu respuesta");
    expect(inicio).toContain(`href="/chat?traer=mensaje:${uno.mensaje}#escribir">Contestar`);
    await pedir("/chat/decir", { sala: "", texto: "Sí", responde: String(uno.mensaje), envio: "n1" });
    const despues = (await pedir("/")).texto;
    expect(despues).toContain("1 pregunta espera tu respuesta");
    expect(despues).toContain("¿y esto otro?");
  });
});

describe("el texto se lee", () => {
  const luz = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  it.each([["oscuro", /:root\{color-scheme:dark;([\s\S]*?)\}/], ["claro", /:root\[data-tema=claro\]\{([\s\S]*?)\}/]])("los colores del tema %s contrastan con el fondo", (_, patron) => {
    const tema = patron.exec(ESTILOS)![1];
    const color = (n: string) => new RegExp(`--${n}:(#[0-9a-f]{6})`).exec(tema)![1];
    const fondo = luz(color("fondo"));
    for (const n of ["tinta", "tenue", "apagado", "naranja", "agua"]) {
      const l = luz(color(n));
      expect((Math.max(l, fondo) + 0.05) / (Math.min(l, fondo) + 0.05), n).toBeGreaterThan(5.5);
    }
  });
});

describe("se entiende y se alcanza con el dedo", () => {
  it("una pestaña que se abrió vacía no borra lo escrito en otra; vaciarlo a propósito sí", async () => {
    const { deps, pedir, entrar } = escenario();
    await entrar();
    await pedir("/chat/ir", { a: "/", texto: "de la primera pestaña" });
    await pedir("/chat/ir", { a: "/", texto: "", traia: "" });
    expect((await deps.borradores.leer(0, "chat", AHORA))!.texto).toBe("de la primera pestaña");
    expect((await pedir("/chat")).texto).toContain('name="traia" value="1"');
    await pedir("/chat/ir", { a: "/", texto: "", traia: "1" });
    expect(await deps.borradores.leer(0, "chat", AHORA)).toBeNull();
  });

  it("Versiones no dice «0» de un repositorio que nunca leyó", async () => {
    const { deps, pedir, entrar } = escenario();
    await deps.registro.editar("alfa", { nombre: "Alfa", salud_url: "", repo: "https://github.com/cuenta/alfa" }, "Dueño", AHORA);
    await entrar();
    const pagina = (await pedir("/versiones")).texto;
    expect(pagina).toContain("Todavía no se ha leído su repositorio");
    expect(pagina).not.toContain("0 pull requests abiertos");
  });

  it("las áreas de toque no tocan el menú", () => {
    // Una regla para «li > a» sin límite le quitó al menú el icono encima del texto.
    for (const [, selector] of ESTILOS.matchAll(/(?:^|[,}\n])((?:li|ul)\s*>\s*a[^,{]*)/g)) throw new Error(`«${selector}» también alcanza al menú: ponle «main» delante`);
  });

  it("las palabras de quien programa están explicadas donde salen", async () => {
    const { deps, pedir, entrar } = escenario();
    await atender(enviarFicha(deps, "alfa", ficha("alfa", [modulo("mod_ejemplo", "1.0", { "a.py": "1" })])), deps);
    await entrar();
    // Inicio ya no la lleva: la persona dueña pidió quitarla de ahí (no la lee) y dejarle el espacio a los gráficos.
    for (const ruta of ["/versiones", "/matriz"]) expect((await pedir(ruta)).texto).toContain("Qué significa cada palabra");
    expect((await pedir("/")).texto).not.toContain("Qué significa cada palabra");
  });
});
