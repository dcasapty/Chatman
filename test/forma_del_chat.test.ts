/**
 * La forma del chat (2026-12-26): la conversación directa sobre el fondo, en una columna; lo de un agente sin globo y con su
 * cara y su nombre arriba; los botones de cada mensaje, debajo; y temas, salas y agentes en una sola lista con un interruptor.
 * Aquí se mira lo que arma el servidor y lo que dice la hoja; las medidas en un navegador de verdad, en test/navegador/.
 */
import { describe, expect, it } from "vitest";
import { ESTILOS } from "../src/estilos";
import { atender } from "../src/handler";
import { AHORA, CLAVE, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";

async function escenario() {
  const deps = depsDePrueba();
  const entrada = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
  const cookie = entrada.headers.get("Set-Cookie")!.split(";")[0];
  const ver = async (ruta: string) => (await atender(new Request(BASE + ruta, { headers: { Cookie: cookie } }), deps)).text();
  const enviar = (ruta: string, campos: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(campos)) f.append(k, v);
    return atender(new Request(BASE + ruta, { method: "POST", headers: { Cookie: cookie, Origin: BASE }, body: f }), deps);
  };
  const ana = { nombre: "Ana", sistema: "alfa", oficio: "programa" } as const;
  await deps.chat.crearAgente(ana, AHORA);
  const { hilo } = await deps.chat.abrirHilo(ana, { tipo: "pregunta", titulo: "mod_adjuntos: el arranque se detiene", texto: "Intenté arrancar el módulo y se detuvo en la migración." }, AHORA);
  await deps.chat.decir(ana, { sala: "todos", texto: "Ya subí el arreglo del arranque." }, new Date(AHORA.getTime() + 60000));
  await enviar("/chat/decir", { sala: "", texto: "Gracias, lo miro." });
  await enviar("/chat/responder", { hilo: String(hilo.id), texto: "Lo pruebo y te cuento." });
  return { ver, hilo: hilo.id };
}

/** Las opciones del interruptor: su nombre, a dónde llevan y cuál está marcada. Quien escribe las recibe como botones del formulario. */
function interruptor(pagina: string): Array<{ nombre: string; va: string; marcada: boolean }> {
  const caja = /<div class="interruptor"[^>]*>([\s\S]*?)<\/div>/.exec(pagina)![1];
  return [...caja.matchAll(/<button class="ir"([^>]*)value="([^"]*)">([^<]+)<\/button>/g)].map((m) => ({ nombre: m[3], va: m[2].replace(/&amp;/g, "&"), marcada: m[1].includes('aria-current="true"') }));
}
const turnos = (pagina: string): string[] => pagina.split(/(?=<li class="turno)/).slice(1).map((t) => t.slice(0, t.indexOf("</li>")));

describe("temas, salas y agentes: un interruptor de tres opciones, sin guion", () => {
  it("se ve una lista a la vez, la marcada lleva aria-current y, sin pedir nada, son las salas", async () => {
    const { ver } = await escenario();
    const chat = await ver("/chat");
    expect(interruptor(chat)).toEqual([{ nombre: "Temas", va: "/chat?lista=temas#lista", marcada: false }, { nombre: "Salas", va: "/chat#lista", marcada: true }, { nombre: "Agentes", va: "/chat?lista=agentes#lista", marcada: false }]);
    expect(chat).toContain('<div class="salas" role="navigation" aria-label="Salas">');
    for (const otra of ['class="gente chica"', 'class="de-que"']) expect(chat).not.toContain(otra);
    const agentes = await ver("/chat?lista=agentes");
    expect(interruptor(agentes).filter((o) => o.marcada).map((o) => o.nombre)).toEqual(["Agentes"]);
    expect(agentes).toContain('class="gente chica"');
    for (const otra of ['class="salas"', 'class="de-que"']) expect(agentes).not.toContain(otra);
    const temas = await ver("/chat?lista=temas");
    expect(interruptor(temas).filter((o) => o.marcada).map((o) => o.nombre)).toEqual(["Temas"]);
    expect(temas).toMatch(/<div class="de-que"[^>]*><ul><li><button class="ir pieza"[^>]*value="\/chat\/hilo\?id=\d+#m\d+"><span>mod_adjuntos: el arranque se detiene<\/span>/);
    expect(temas).toContain("Ver todos los temas →");
    for (const otra of ['class="salas"', 'class="gente chica"']) expect(temas).not.toContain(otra);
    // Una lista que no existe es la de siempre: no rompe la pantalla.
    expect(interruptor(await ver("/chat?lista=%3Cb%3E")).filter((o) => o.marcada).map((o) => o.nombre)).toEqual(["Salas"]);
  });

  it("cambiar de lista no pierde la sala, ni al agente que se mira, ni lo que se contesta; y la lista elegida sigue al cambiar de sala", async () => {
    const { ver } = await escenario();
    const pagina = await ver("/chat?sala=alfa&de=Ana&traer=mensaje:1&lista=agentes");
    expect(interruptor(pagina).map((o) => o.va)).toEqual(["/chat?sala=alfa&de=Ana&traer=mensaje%3A1&lista=temas#lista", "/chat?sala=alfa&de=Ana&traer=mensaje%3A1#lista", "/chat?sala=alfa&de=Ana&traer=mensaje%3A1&lista=agentes#lista"]);
    const salas = await ver("/chat?lista=temas");
    expect(salas).toContain('value="/chat?lista=temas&amp;traer=mensaje%3A2#escribir">Responder</button>');
    // En la lista de salas (la de siempre) las direcciones quedan limpias.
    expect(await ver("/chat")).toContain('value="/chat?sala=alfa">Alfa</button>');
  });

  it("en el celular la lista se abre con un enlace a #lista, que no recarga ni se lleva lo escrito; en pantalla ancha se esconde con lista=no", async () => {
    const { ver } = await escenario();
    const chat = await ver("/chat");
    // El botón de arriba es un enlace de verdad a la misma página: `llevandoLoEscrito` no lo toca, y por eso abre sin recargar.
    expect(chat).toContain('<a class="abre-lista" href="#lista" aria-label="Ver temas, salas y agentes">');
    expect(chat).toContain('<aside class="lado" id="lista" aria-label="Temas, salas y agentes">');
    expect(chat).toContain('<a class="cierra-lista" href="#" aria-label="Cerrar la lista">');
    expect(chat.match(/id="lista"/g)).toHaveLength(1);
    expect(chat).toContain('<div class="charla">');
    expect(chat).toMatch(/<button class="ir pliega-lista"\s+aria-label="Esconder la lista de temas, salas y agentes"[^>]*value="\/chat\?lista=no">/);
    const sin = await ver("/chat?sala=alfa&lista=no");
    expect(sin).toContain('<div class="charla sin-lado">');
    expect(sin).toMatch(/<button class="ir pliega-lista"\s+aria-label="Mostrar la lista de temas, salas y agentes"[^>]*value="\/chat\?sala=alfa">/);
    // Escondida sigue estando en la página: en el celular se abre igual desde su botón.
    expect(sin).toContain('<aside class="lado" id="lista"');
    // La hoja: la lista solo se abre encima de la conversación por debajo de 1101 de ancho, y solo si se pidió.
    expect(ESTILOS).toMatch(/@media \(max-width:1100px\)\{\n\.charla \.lado:target\{position:absolute;inset:0;/);
    expect(ESTILOS).toContain("\n.charla .lado{display:none;");
    expect(ESTILOS).toMatch(/@media \(min-width:1101px\)\{\n\.charla\{display:grid;grid-template-columns:272px minmax\(0,1fr\)[^}]*\}\n\.charla\.sin-lado\{grid-template-columns:minmax\(0,1fr\)\}\n\.charla \.lado\{display:flex;[^}]*\}\n\.charla\.sin-lado \.lado,\.cierra-lista,\.chat-arriba \.abre-lista\{display:none\}/);
  });
});

describe("la conversación va sobre el fondo, sin tarjeta que la envuelva", () => {
  const forma = ESTILOS.slice(ESTILOS.indexOf("/* EL CHAT CON FORMA DE DOCUMENTO"), ESTILOS.indexOf("/* INICIO EN FILAS"));

  it("la ventana no tiene caja y la columna es una sola, centrada, con 16 a cada lado en el celular", () => {
    expect(forma.length).toBeGreaterThan(1000);
    expect(forma).toContain(":root{--columna:760px}");
    expect(forma).toMatch(/\.charla \.centro>\.ventana\{[^}]*border-radius:0;background:none\}/);
    // Lo que va en la columna: la conversación, la caja de escribir y los avisos. Todo con el mismo ancho y centrado.
    expect(forma).toContain(".charla .centro>*{flex:none;width:100%;max-width:var(--columna);margin-left:auto;margin-right:auto}");
    expect(forma).toContain(".charla .tira{align-self:center;width:100%;max-width:var(--columna);");
    expect(forma).toMatch(/@media \(max-width:640px\)\{\nmain:has\(\.charla\)\{padding-left:16px;padding-right:16px\}/);
    // Lo de un agente no lleva fondo; el globo es solo de quien escribe desde el panel.
    expect(forma).toMatch(/\.conversacion \.turno \.burbuja\{[^}]*padding:0;border-radius:0;background:none\}/);
    expect(forma).toMatch(/\.mia \.globo\{[^}]*border-radius:var\(--r-burbuja\);background:color-mix\(in srgb,var\(--naranja\) 15%,var\(--fondo\)\)\}/);
    // Los colores salen de las variables: ni uno puesto a mano.
    expect(forma).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
    // Y no trae guion ni borde.
    expect(forma).not.toMatch(/[^-]border:|border-(top|bottom|left|right):/);
  });

  it("cada mensaje: la cara y el nombre arriba, el texto, y debajo sus botones", async () => {
    const { ver, hilo } = await escenario();
    for (const pagina of [await ver("/chat"), await ver(`/chat/hilo?id=${hilo}`)]) {
      const lista = turnos(pagina);
      expect(lista.length).toBeGreaterThanOrEqual(2);
      for (const t of lista) {
        // Dentro del mensaje no hay nada antes de su contenido: la cara ya no va suelta al lado.
        expect(t).toMatch(/^<li class="turno[^"]*" id="m\d+"><div class="burbuja/);
        const [firma, globo, pie] = [t.indexOf('class="firma'), t.indexOf('<div class="globo">'), t.indexOf('<div class="al-pie">')];
        expect(firma).toBeGreaterThan(-1);
        expect(globo).toBeGreaterThan(firma);
        // Copiar, escuchar y responder van después del texto, nunca encima.
        expect(pie).toBeGreaterThan(globo);
        expect(t.indexOf('class="cuerpo')).toBeGreaterThan(globo);
        expect(t.indexOf('class="cuerpo')).toBeLessThan(pie);
        expect(t.slice(pie)).toMatch(/<span class="hacer"><button type="button" class="copiar"/);
        expect(t.slice(pie)).toMatch(/>(Responder|Citar)<\/button>/);
        expect(t.slice(0, pie)).not.toMatch(/class="(hacer|pie)"/);
      }
      const deAgente = lista.find((t) => !t.includes('class="turno mio"'))!;
      const mio = lista.find((t) => t.includes('class="turno mio"'))!;
      // El agente: su cara, su nombre y de qué negocio es.
      expect(deAgente).toMatch(/<p class="firma"><span class="avatar[^>]*>AN<\/span><strong>Ana<\/strong><span>[^<]*Alfa<\/span><\/p>/);
      // Lo propio: sin cara, a la derecha; el nombre queda para quien no ve.
      expect(mio).toMatch(/<div class="burbuja mia">\n<p class="firma oculto"><strong class="humano">Dueño<\/strong>/);
      expect(mio).not.toContain('class="avatar');
    }
  });

  it("dentro de un tema, la misma columna", async () => {
    const { ver, hilo } = await escenario();
    expect(await ver(`/chat/hilo?id=${hilo}`)).toMatch(/<main>\n<div class="lectura"><p class="volver">/);
    expect(ESTILOS).toContain("\n.lectura{max-width:var(--columna);margin:0 auto}");
  });
});
