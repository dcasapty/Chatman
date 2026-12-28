/** El mapa, el camino de lo que se aprueba y las dos fichas de Comparar y Versiones. Datos inventados. */
import { describe, expect, it } from "vitest";
import type { Agente } from "../src/chat";
import { ESTILOS } from "../src/estilos";
import { atender } from "../src/handler";
import { dosMiradas, icono, marco, sinReflejo } from "../src/paginas";
import { armarMapa, loQueMira, MAX_A_LA_VISTA, paginaMapa, type DatosDelMapa } from "../src/paginas_mapa";
import { caminoDeAprobaciones, cuentasDePropuestas } from "../src/paginas_propuestas";
import type { Propuesta } from "../src/propuestas";
import type { Sistema } from "../src/tipos";
import { AHORA, CLAVE, depsDePrueba } from "./datos";

const negocio = (id: string, nombre = id[0].toUpperCase() + id.slice(1)): Sistema => ({ id, nombre, salud_url: "" });
const agente = (id: number, nombre: string, sistema: string, invitado: string[] = [], mas: Partial<Agente> = {}): Agente =>
  ({ id, nombre, sistema, oficio: "programa", pista: "", creado: "", vence: "", activo: true, ultimo_uso: "", foto: "", foto_tipo: "", ritmo: "", voz: "", invitado, ...mas });
const propuesta = (id: number, autor_sistema: string, estado: Propuesta["estado"], mas: Partial<Propuesta> = {}): Propuesta =>
  ({ id, clase: "permiso", titulo: `Propuesta ${id}`, titulo_llano: `propuesta ${id}`, pregunta: "¿Lo hago?", motivo: "Hace falta.", pieza: "", autor: "Ana", autor_sistema, estado, decidio: "", creado: "", decidido: "", vuelve: "", ...mas });
const datos = (d: Partial<DatosDelMapa>): DatosDelMapa => ({ sistemas: [], agentes: [], hoy: new Set(), alMomento: new Set(), propuestas: [], temas: new Map(), ...d });

const dibujo = (pagina: string, forma: "celular" | "ancho"): string => new RegExp(`<svg class="mapa-dibujo ${forma}(?: mirando)?"[\\s\\S]*?</svg>`).exec(sinReflejo(pagina))?.[0] ?? "";
const lineas = (svg: string, clase: "suya" | "invitado"): string[] =>
  [...svg.matchAll(new RegExp(`<path class="mapa-linea ${clase}(?: vivo)?" data-de="([^"]+)" data-a="([^"]+)"`, "g"))].map((m) => `${m[1]}>${m[2]}`).sort();
const FORMAS = ["celular", "ancho"] as const;

const BASE_DE_TRES = datos({
  sistemas: [negocio("alfa"), negocio("beta"), negocio("chatman")],
  agentes: [agente(1, "Ana", "alfa", ["chatman", "beta"]), agente(2, "Beto", "beta", ["chatman"]), agente(3, "Quien se fue", "alfa", ["beta"], { activo: false })],
  hoy: new Set([1]), alMomento: new Set([2]),
  propuestas: [propuesta(1, "alfa", "espera"), propuesta(2, "alfa", "espera"), propuesta(3, "beta", "si"), propuesta(4, "alfa", "si", { negocio: "chatman", salio: "mal" }), propuesta(5, "alfa", "si", { salio: "bien" }), propuesta(6, "beta", "no")],
  temas: new Map([["alfa", 3], ["chatman", 1]]),
});

async function escenario() {
  const deps = depsDePrueba();
  const db = (deps as any).registro.db;
  await db.prepare("INSERT INTO sistemas (id, nombre, salud_url, creado, repo, molde, repaso) VALUES ('chatman', 'Chatman', '', '2026-01-01', 'cuenta/chatman', 'otro', 5)").run();
  await deps.registro.cargar(AHORA);
  deps.sistemas = deps.registro.activos;
  const ana = await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
  const beto = await deps.chat.crearAgente({ nombre: "Beto", sistema: "beta", oficio: "programa" }, AHORA);
  const base = "https://chatman.example";
  const cookie = (await atender(new Request(`${base}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps)).headers.get("Set-Cookie")!.split(";")[0];
  const ver = async (ruta: string): Promise<string> => {
    const r = await atender(new Request(`${base}${ruta}`, { headers: { Cookie: cookie } }), deps);
    expect(r.status, ruta).toBe(200);
    return sinReflejo(await r.text());
  };
  return { deps, db, ana, beto, ver };
}

const PIDE = { clase: "permiso", titulo: "Arreglar el arranque del módulo de prueba", pregunta: "¿Arreglo el arranque del módulo de prueba?", motivo: "Tarda el doble desde el último cambio que se subió.", efecto: "Lo arreglo hoy y arranca más rápido.", vuelta: "facil" } as const;

describe("el mapa", () => {
  it("dibuja cada negocio (Chatman primero) y cada agente activo, con sus enlaces", () => {
    const pagina = paginaMapa(BASE_DE_TRES);
    for (const forma of FORMAS) {
      const svg = dibujo(pagina, forma);
      expect([...svg.matchAll(/data-negocio="([^"]+)"/g)].map((m) => m[1])).toEqual(["chatman", "alfa", "beta"]);
      // Tocar uno lo enciende ahí mismo; no saca de la pantalla.
      expect(svg).toContain('<a class="mapa-negocio casa" href="/mapa?mira=chatman#mapa"');
      expect(svg).toContain('<a class="mapa-negocio" href="/mapa?mira=alfa#mapa"');
      expect([...svg.matchAll(/href="\/mapa\?mira=agente-(\d+)#mapa"/g)].map((m) => m[1]).sort()).toEqual(["1", "2"]);
      expect(svg).not.toContain("Quien se fue");
    }
  });

  it("línea llena al negocio propio y punteada a cada negocio donde está invitado, ni una más", () => {
    const pagina = paginaMapa(BASE_DE_TRES);
    for (const forma of FORMAS) {
      const svg = dibujo(pagina, forma);
      expect(lineas(svg, "suya")).toEqual(["agente-1>alfa", "agente-2>beta"]);
      // Sin mirar nada no hay punteadas: con todos invitados a todo eran una madeja.
      expect(lineas(svg, "invitado")).toEqual([]);
      // Mirando un negocio salen las de ese negocio, de un solo tronco por lado; mirando un agente, las suyas.
      const deChatman = dibujo(paginaMapa({ ...BASE_DE_TRES, mira: "chatman" }), forma);
      expect(lineas(deChatman, "invitado")).toEqual(["agente-1>chatman", "agente-2>chatman"]);
      expect([...new Set([...deChatman.matchAll(/class="mapa-linea invitado tronco vivo" data-a="([^"]+)"/g)].map((m) => m[1]))]).toEqual(["chatman"]);
      expect(lineas(dibujo(paginaMapa({ ...BASE_DE_TRES, mira: "agente-1" }), forma), "invitado")).toEqual(["agente-1>beta", "agente-1>chatman"]);
    }
    // Llena o punteada lo decide la hoja, con sus variables.
    expect(ESTILOS).toMatch(/\.mapa-linea\{fill:none;stroke:var\(--dibujo\)/);
    expect(ESTILOS).toMatch(/\.mapa-linea\.invitado\{stroke:var\(--apagado\);[^}]*stroke-dasharray:/);
  });

  it("en cada negocio, cuántas esperan el sí, cuántas van en camino y cuántos temas tiene su sala", () => {
    const m = armarMapa(BASE_DE_TRES);
    expect(m.negocios.map((g) => [g.s.id, g.esperan, g.camino, g.temas])).toEqual([["chatman", 0, 1, 1], ["alfa", 2, 0, 3], ["beta", 0, 1, 0]]);
    const svg = dibujo(paginaMapa(BASE_DE_TRES), "celular");
    const alfa = /data-negocio="alfa">[\s\S]*?<\/a>/.exec(svg)![0];
    expect(alfa).toContain("<title>2 esperan tu sí</title>");
    expect(alfa).toContain("<title>0 en camino</title>");
    expect(alfa).toContain("<title>3 temas abiertos</title>");
    expect(alfa).toMatch(/class="mapa-cuenta esperan"[^>]*><title>2 esperan tu sí<\/title><circle cx="[\d.]+" cy="[\d.]+" r="5"\/><text[^>]*>2<\/text>/);
    expect(/data-negocio="beta">[\s\S]*?<\/a>/.exec(svg)![0]).toContain('class="mapa-cuenta esperan cero"');
  });

  it("marca a quien vino hoy y a quien se despierta al momento, y solo a ellos", () => {
    const svg = dibujo(paginaMapa(BASE_DE_TRES), "celular");
    const de = (id: number): string => new RegExp(`data-agente="${id}">[\\s\\S]*?</a>`).exec(svg)![0];
    expect(de(1)).toContain('class="mapa-hoy"');
    expect(de(1)).not.toContain('class="mapa-rayo"');
    expect(de(2)).toContain('class="mapa-rayo"');
    expect(de(2)).not.toContain('class="mapa-hoy"');
    // La leyenda solo explica las marcas que salen.
    const pagina = sinReflejo(paginaMapa({ ...BASE_DE_TRES, mira: "chatman" }));
    expect(sinReflejo(paginaMapa(BASE_DE_TRES))).not.toContain("</svg>Invitado</li>");
    for (const texto of ["Esperan tu sí", "En camino", "Temas abiertos", "Su negocio", "Invitado", "Vino hoy", "Se le despierta al momento"]) expect(pagina).toContain(`</svg>${texto}</li>`);
    const sinMarcas = sinReflejo(paginaMapa({ ...BASE_DE_TRES, hoy: new Set(), alMomento: new Set() }));
    expect(sinMarcas).not.toContain("</svg>Vino hoy</li>");
    expect(sinMarcas).not.toContain("</svg>Se le despierta al momento</li>");
  });

  it("es una imagen con título y descripción, y debajo va lo mismo en una lista con los enlaces", () => {
    const pagina = sinReflejo(paginaMapa(BASE_DE_TRES));
    for (const forma of FORMAS) {
      const svg = dibujo(pagina, forma);
      expect(svg).toMatch(new RegExp(`^<svg class="mapa-dibujo ${forma}" viewBox="0 0 \\d+ [\\d.]+" role="img" aria-labelledby="mapa-titulo-${forma} mapa-titulo-${forma}-desc"`));
      expect(svg).toContain(`<title id="mapa-titulo-${forma}">Mapa de tus negocios y sus agentes</title>`);
      expect(svg).toContain(`<desc id="mapa-titulo-${forma}-desc">3 negocios y 2 agentes.`);
      // Dentro de una imagen no se recorre con el teclado: los enlaces de teclado son los de la lista.
      expect(svg.match(/<a /g)!.length).toBe(svg.match(/<a [^>]*tabindex="-1"/g)!.length);
    }
    const lista = /<details class="leyenda mapa-lista">[\s\S]*?<\/details>/.exec(pagina)![0];
    expect(lista).toContain('<a href="/recorrido?negocio=alfa">Alfa</a>: 2 esperan tu sí · 0 en camino · 3 temas abiertos');
    expect(lista).toContain('<a href="/recorrido?negocio=chatman">Chatman</a>: 0 esperan tu sí · 1 en camino · 1 tema abierto');
    expect(lista).toContain('<li><a href="/agentes#agente-1">Ana</a> · vino hoy</li>');
    expect(lista).toContain('<li><a href="/agentes#agente-2">Beto</a> · se le despierta al momento</li>');
    // En Beta: Beto es de ahí y Ana está invitada.
    expect(/negocio=beta[\s\S]*?<\/ul>/.exec(lista)![0]).toContain('<li><a href="/agentes#agente-1">Ana</a> · invitado · vino hoy</li>');
    expect(lista).not.toContain("tabindex");
  });

  it("sin nada todavía, lo dice y lleva a donde se agrega", () => {
    const pagina = sinReflejo(paginaMapa(datos({})));
    expect(pagina).not.toContain("<svg class=\"mapa-dibujo");
    expect(pagina).toContain("Todavía no hay negocios ni agentes.");
    expect(pagina).toContain('href="/sistemas"');
  });

  it("un solo negocio y ningún agente: sale el negocio, sin líneas, y la lista dice «Sin agentes»", () => {
    const pagina = sinReflejo(paginaMapa(datos({ sistemas: [negocio("alfa")] })));
    for (const forma of FORMAS) {
      const svg = dibujo(pagina, forma);
      expect(svg.match(/data-negocio=/g)).toHaveLength(1);
      expect(svg).not.toContain("mapa-linea");
      expect(svg).not.toContain("mapa-agente");
      expect(svg).toContain("1 negocio y 0 agentes.");
    }
    expect(pagina).toContain("<ul><li>Sin agentes</li></ul>");
    expect(pagina).toContain("Todavía no hay agentes.");
    expect(pagina).not.toContain("</svg>Su negocio</li>");
  });

  it("un agente sin negocio sale aparte, sin línea llena; y uno cuyo negocio se archivó, igual", () => {
    const d = datos({ sistemas: [negocio("alfa"), negocio("beta")], agentes: [agente(1, "Ana", "alfa"), agente(2, "Suelto", "", ["beta"]), agente(3, "Del archivado", "gamma")] });
    const pagina = sinReflejo(paginaMapa(d));
    for (const forma of FORMAS) {
      const svg = dibujo(pagina, forma);
      expect(lineas(svg, "suya")).toEqual(["agente-1>alfa"]);
      expect(lineas(dibujo(sinReflejo(paginaMapa({ ...d, mira: "agente-2" })), forma), "invitado")).toEqual(["agente-2>beta"]);
      expect(svg).toContain(">Sin negocio</text>");
      expect(svg.match(/data-agente=/g)).toHaveLength(3);
    }
    expect(pagina).toMatch(/<li>Sin negocio<ul><li><a href="\/agentes#agente-3">Del archivado<\/a><\/li><li><a href="\/agentes#agente-2">Suelto<\/a><\/li><\/ul><\/li>/);
  });

  it("un nombre larguísimo se corta con «…» en el dibujo y va entero en la lista; lo que trae «<» se escapa", () => {
    const largo = "Agente con un nombre larguísimo que no cabe en ningún dibujo de este mundo";
    const d = datos({ sistemas: [negocio("alfa", "Negocio <b>de nombre interminable</b> y más y más"), negocio("beta")], agentes: [agente(1, largo, "alfa"), agente(2, "<script>alert(1)</script>", "beta")] });
    const pagina = sinReflejo(paginaMapa(d));
    expect(pagina).not.toContain("<script>");
    expect(pagina).not.toContain("<b>de nombre");
    for (const forma of FORMAS) {
      const svg = dibujo(pagina, forma);
      expect(svg).not.toContain(largo);
      const nombre = /data-agente="1">[\s\S]*?<text class="mapa-quien"[^>]*>([^<]*)<\/text>/.exec(svg)![1];
      expect(nombre.endsWith("…")).toBe(true);
      expect([...nombre].length).toBeLessThanOrEqual(forma === "celular" ? 17 : 28);
      expect(/data-negocio="alfa">[\s\S]*?<text class="mapa-nombre"[^>]*>([^<]*)<\/text>/.exec(svg)![1]).toMatch(/^Negocio &lt;b.*…$/);
      expect(svg).toContain("&lt;script&gt;");
    }
    const lista = /<details class="leyenda mapa-lista">[\s\S]*?<\/details>/.exec(pagina)![0];
    expect(lista).toContain(`>${largo}</a>`);
    expect(lista).toContain(">Negocio &lt;b&gt;de nombre interminable&lt;/b&gt; y más y más</a>");
    expect(lista).toContain(">&lt;script&gt;alert(1)&lt;/script&gt;</a>");
  });

  it("con foto, la cara lleva su foto recortada en círculo (y debajo siguen las iniciales)", () => {
    const svg = dibujo(paginaMapa(datos({ sistemas: [negocio("alfa")], agentes: [agente(7, "Ana", "alfa", [], { foto: "fotos/agente-7-abcdef123456" })] })), "celular");
    expect(svg).toMatch(/<text class="mapa-inicial"[^>]*>AN<\/text><image class="mapa-foto" href="\/agentes\/foto\?id=7&amp;v=ef123456" x="182" y="[\d.]+" width="36" height="36"/);
    expect(ESTILOS).toContain(".mapa-foto{clip-path:circle(50%)}");
  });

  it("12 negocios y 30 agentes: nada se monta, lo que sobra se junta en un «+N» y la lista los trae a todos", () => {
    const sistemas = [negocio("chatman"), ...Array.from({ length: 11 }, (_, i) => negocio(`negocio${i}`, `Negocio número ${i}`))];
    // Diez en el primero (se juntan), siete en el segundo, y el resto repartido; tres negocios quedan sin nadie.
    const casa = (i: number): string => (i < 10 ? "negocio0" : i < 17 ? "negocio1" : `negocio${2 + (i % 6)}`);
    const agentes = Array.from({ length: 30 }, (_, i) => agente(i + 1, `Agente de prueba número ${i + 1}`, casa(i), ["chatman", ...(i % 5 === 0 ? ["negocio9"] : [])]));
    const pagina = sinReflejo(paginaMapa(datos({ sistemas, agentes, hoy: new Set([3, 12]), alMomento: new Set([3]) })));
    for (const forma of FORMAS) {
      const svg = dibujo(pagina, forma);
      const [, ancho, alto] = /viewBox="0 0 (\d+) ([\d.]+)"/.exec(svg)!.map(Number);
      expect(ancho).toBe(forma === "celular" ? 358 : 1000);
      expect(svg.match(/data-negocio=/g)).toHaveLength(12);
      // Los negocios: uno debajo de otro, sin tocarse y dentro del dibujo.
      const cajas = [...svg.matchAll(/<a class="mapa-negocio[^>]*><rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)].map((m) => m.slice(1).map(Number));
      const ys = cajas.map((c) => c[1]).sort((a, b) => a - b);
      ys.forEach((y, i) => i && expect(y - ys[i - 1], `${forma}: dos negocios encimados`).toBeGreaterThanOrEqual(cajas[0][3] + 8));
      for (const [x, y, w, alt] of cajas) expect(x >= 0 && x + w <= ancho && y >= 0 && y + alt <= alto, `${forma}: un negocio se sale`).toBe(true);
      // Las caras de un mismo lado: a 52 o más una de otra (44 para el dedo y aire), y dentro del dibujo.
      const caras = [...svg.matchAll(/<circle class="mapa-cara" cx="([\d.]+)" cy="([\d.]+)" r="(\d+)"/g)].map((m) => m.slice(1).map(Number));
      for (const x of new Set(caras.map((c) => c[0]))) {
        const columna = caras.filter((c) => c[0] === x).map((c) => c[1]).sort((a, b) => a - b);
        columna.forEach((y, i) => i && expect(y - columna[i - 1], `${forma}: dos caras encimadas`).toBeGreaterThanOrEqual(52));
      }
      for (const [x, y, r] of caras) expect(x - r >= 0 && x + r <= ancho && y - r >= 0 && y + r <= alto, `${forma}: una cara se sale`).toBe(true);
      // Lo que se toca mide 44 o más de alto.
      for (const m of svg.matchAll(/<rect class="mapa-toque"[^>]* height="(\d+)"/g)) expect(Number(m[1])).toBeGreaterThanOrEqual(44);
      // Ningún negocio enseña más de los que caben: los demás van en su «+N», que conserva sus líneas.
      expect(svg.match(/data-agente=/g)!.length).toBe(30 - 5 - 2);
      expect(svg).toContain('data-resto="negocio0"');
      expect(svg).toMatch(/data-resto="negocio0">[\s\S]*?>\+5<\/text>[\s\S]*?>5 más<\/text>/);
      expect(svg).toMatch(/data-resto="negocio1">[\s\S]*?>\+2<\/text>/);
      expect(lineas(svg, "suya")).toContain("resto-negocio0>negocio0");
      const mirando = (que: string): string => dibujo(sinReflejo(paginaMapa(datos({ sistemas, agentes, hoy: new Set([3, 12]), alMomento: new Set([3]), mira: que }))), forma);
      expect(lineas(mirando("chatman"), "invitado")).toContain("resto-negocio0>chatman");
      expect(lineas(mirando("negocio9"), "invitado")).toContain("resto-negocio0>negocio9");
      // Quien vino hoy va primero: no queda escondido en el «+N».
      expect(svg).toContain('data-agente="3"');
    }
    const lista = /<details class="leyenda mapa-lista">[\s\S]*?<\/details>/.exec(pagina)![0];
    for (let i = 1; i <= 30; i++) expect(lista).toContain(`<a href="/agentes#agente-${i}">Agente de prueba número ${i}</a>`);
    // Tres negocios no tienen a nadie propio; a uno de ellos lo visitan invitados, así que no dice «Sin agentes».
    expect(lista.match(/<li>Sin agentes<\/li>/g)).toHaveLength(2);
    expect(MAX_A_LA_VISTA).toBeGreaterThanOrEqual(4);
  });

  it("si las propuestas llegaron al tope de la consulta, se dice: nada se corta en silencio", () => {
    const d = datos({ sistemas: [negocio("alfa")], propuestas: [propuesta(1, "alfa", "espera")] });
    expect(sinReflejo(paginaMapa({ ...d, hayMasPropuestas: true }))).toContain("hay más antiguas");
    expect(sinReflejo(paginaMapa(d))).not.toContain("hay más antiguas");
  });

  it("en el celular va el dibujo alto y en pantalla ancha el ancho: nunca los dos, y ninguno obliga a deslizar de lado", () => {
    expect(ESTILOS).toContain(".mapa-dibujo{display:block;width:100%;height:auto;max-width:520px");
    expect(ESTILOS).toContain(".mapa-dibujo.ancho{display:none;max-width:none}");
    expect(ESTILOS).toContain("@media (min-width:900px){.mapa-dibujo.celular{display:none}.mapa-dibujo.ancho{display:block}}");
    // Lo del mapa no escribe colores: salen de las variables (así valen para el tema claro y el oscuro).
    const suyo = ESTILOS.slice(ESTILOS.indexOf("/* EL MAPA Y LOS DIBUJOS QUE EXPLICAN"));
    expect(suyo.length).toBeGreaterThan(500);
    expect(suyo).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
    expect(suyo).not.toMatch(/(^|[},\n])nav[ {:]/);
  });

  it("nada del dibujo va transformado ni con número propio: la copia de la barra del iPhone lo repite tal cual", () => {
    const pagina = paginaMapa({ ...BASE_DE_TRES, agentes: [...BASE_DE_TRES.agentes, agente(9, "Con foto", "beta", [], { foto: "fotos/agente-9-abcdef123456" })] });
    for (const forma of FORMAS) expect(dibujo(pagina, forma)).not.toMatch(/ transform=|<clipPath|<defs|<use /);
    // La copia quita los «id»: el dibujo no puede depender de ninguno para verse.
    expect(pagina.slice(pagina.indexOf('class="reflejo-marco"'))).not.toMatch(/url\(#/);
  });

  it("no lleva JavaScript ni nada de fuera, ni un color escrito a mano", () => {
    const pagina = sinReflejo(paginaMapa(BASE_DE_TRES));
    const cuerpo = pagina.slice(pagina.indexOf("<main>"));
    expect(cuerpo).not.toMatch(/<script|onclick=|javascript:|https?:\/\//);
    expect(cuerpo).not.toMatch(/(fill|stroke|style)="[^"]*(#[0-9a-f]{3,8}|rgb)/i);
  });
});

describe("el camino de lo que se aprueba", () => {
  it("cuenta cada paso; lo que salió mal sigue en camino y se nota", () => {
    expect(cuentasDePropuestas(BASE_DE_TRES.propuestas)).toEqual({ esperan: 2, camino: 2, terminadas: 2, mal: 1 });
  });

  it("tres pasos con su número, cada uno enlace a su lista, y una flecha entre ellos", () => {
    const tira = caminoDeAprobaciones({ esperan: 2, camino: 1, terminadas: 7, mal: 0 }, "camino");
    expect([...tira.matchAll(/<a class="camino-paso ([a-z-]+)[^"]*" href="([^"]+)"( aria-current="true")?><b>(\d+)<\/b><span>([^<]+)<\/span>/g)].map((m) => m.slice(1))).toEqual([
      ["esperan", "/propuestas", undefined, "2", "Esperan tu sí"], ["en-camino", "/propuestas?ver=camino", ' aria-current="true"', "1", "En camino"], ["terminadas", "/propuestas?ver=decididas", undefined, "7", "Terminadas"],
    ]);
    expect(tira.match(/class="camino-flecha"/g)).toHaveLength(2);
    expect(tira).not.toContain("camino-ojo");
    expect(tira).toContain('role="navigation" aria-label="El camino de lo que apruebas"');
  });

  it("si algo no ha salido, el paso de en camino lleva un punto ámbar y lo dice", () => {
    expect(caminoDeAprobaciones({ esperan: 0, camino: 2, terminadas: 0, mal: 1 })).toContain('<small class="camino-ojo"><i class="punto ambar" aria-hidden="true"></i>1 no ha salido</small>');
    expect(caminoDeAprobaciones({ esperan: 0, camino: 3, terminadas: 0, mal: 2 })).toContain("2 no han salido");
    // Fuera de «Por aprobar» ningún paso va marcado.
    expect(caminoDeAprobaciones({ esperan: 1, camino: 0, terminadas: 0, mal: 0 }, "ninguno", true)).not.toContain("aria-current");
    expect(caminoDeAprobaciones({ esperan: 1, camino: 0, terminadas: 0, mal: 0 }, "ninguno", true)).toContain('class="camino chico"');
  });
});

describe("Versiones y Comparar, una sola entrada", () => {
  it("dos pestañas iguales en las dos pantallas, con su dibujo; la de esta pantalla marcada y debajo qué responde", () => {
    const enComparar = dosMiradas("comparar");
    expect(enComparar).toMatch(/<a class="mirada" href="\/matriz" aria-current="page"><svg class="icono"[\s\S]*?<\/svg><span>Comparar negocios<\/span><\/a>/);
    expect(enComparar).toMatch(/<a class="mirada" href="\/versiones"><svg class="icono"[\s\S]*?<\/svg><span>En vivo<\/span><\/a>/);
    const enVersiones = dosMiradas("versiones");
    expect(enVersiones).toContain('<a class="mirada" href="/versiones" aria-current="page">');
    expect(enVersiones).toContain('<a class="mirada" href="/matriz">');
    // Las pestañas van en el mismo orden en las dos pantallas, y solo una va marcada.
    for (const p of [enComparar, enVersiones]) {
      expect([...p.matchAll(/href="([^"]+)"/g)].map((m) => m[1])).toEqual(["/versiones", "/matriz"]);
      expect(p.match(/aria-current="page"/g)).toHaveLength(1);
      expect(/<p class="mirada-responde">([^<]+)<\/p>/.exec(p)![1].split(/\s+/).length).toBeLessThanOrEqual(12);
    }
  });
});

describe("en el panel", () => {

  it("/mapa junta lo de verdad: visitas de hoy, despertador, propuestas y temas de cada sala", async () => {
    const { deps, db, ana, beto, ver } = await escenario();
    await deps.turnos.anotar(ana.agente, AHORA);
    await db.prepare("INSERT INTO despertadores (agente_id, tarea, llave, pista, creado) VALUES (?, 'trig_inventada0001', 'x.y', 'abcd', ?)").bind(beto.agente.id, AHORA.toISOString()).run();
    const quien = { nombre: "Ana", sistema: "alfa", oficio: "programa" as const, invitado: ["chatman"] };
    await deps.propuestas.proponer(quien, PIDE, AHORA);
    await deps.propuestas.proponer(quien, { ...PIDE, titulo: "Otra cosa distinta del módulo de prueba", pregunta: "¿Hago la otra cosa del módulo de prueba?" }, AHORA);
    await deps.propuestas.decidir("Dueño", 2, "si", AHORA);
    await deps.propuestas.informar(quien, 2, { salio: "mal", resultado: "Las pruebas del arranque no pasan todavía." }, AHORA);
    await deps.chat.abrirHilo(quien, { tipo: "pregunta", titulo: "Cómo se sube un adjunto grande con mod_adjuntos", texto: "Probé con mod_adjuntos, esperaba que subiera entero y se corta a la mitad.", para: "alfa" }, AHORA);
    const pagina = await ver("/mapa");
    expect(pagina).toContain("<title>Mapa · Chatman</title>");
    expect(pagina).toContain('<p class="volver"><a href="/">← Inicio</a></p>');
    const svg = dibujo(pagina, "celular");
    expect([...svg.matchAll(/data-negocio="([^"]+)"/g)].map((m) => m[1])).toEqual(["chatman", "alfa", "beta", "zeta"]);
    expect(lineas(svg, "suya")).toEqual([`agente-${ana.agente.id}>alfa`, `agente-${beto.agente.id}>beta`]);
    expect(lineas(svg, "invitado")).toEqual([]);
    expect(lineas(dibujo(await ver("/mapa?mira=chatman"), "celular"), "invitado")).toEqual([`agente-${ana.agente.id}>chatman`, `agente-${beto.agente.id}>chatman`]);
    expect(new RegExp(`data-agente="${ana.agente.id}">[\\s\\S]*?</a>`).exec(svg)![0]).toContain('class="mapa-hoy"');
    expect(new RegExp(`data-agente="${beto.agente.id}">[\\s\\S]*?</a>`).exec(svg)![0]).toContain('class="mapa-rayo"');
    const alfa = /data-negocio="alfa">[\s\S]*?<\/a>/.exec(svg)![0];
    expect(alfa).toContain("<title>1 esperan tu sí</title>");
    expect(alfa).toContain("<title>1 en camino</title>");
    expect(alfa).toContain("<title>1 temas abiertos</title>");
    // Arriba, el camino en chico, con lo que no ha salido.
    expect(pagina).toMatch(/<div class="camino chico"[^>]*><a class="camino-paso esperan" href="\/propuestas"><b>1<\/b>/);
    expect(pagina).toContain("1 no ha salido");
    expect(pagina).toContain('<a href="/recorrido?negocio=alfa">Alfa</a>: 1 espera tu sí · 1 en camino · 1 tema abierto');
  });

  it("«Por aprobar» lleva el camino arriba, con el paso en el que se está marcado", async () => {
    const { deps, ver } = await escenario();
    const quien = { nombre: "Ana", sistema: "alfa", oficio: "programa" as const, invitado: ["chatman"] };
    await deps.propuestas.proponer(quien, PIDE, AHORA);
    await deps.propuestas.proponer(quien, { ...PIDE, titulo: "Otra cosa distinta del módulo de prueba", pregunta: "¿Hago la otra cosa del módulo de prueba?" }, AHORA);
    await deps.propuestas.decidir("Dueño", 2, "si", AHORA);
    const marcado = (pagina: string): string[] => [...pagina.matchAll(/<a class="camino-paso [^"]*" href="([^"]+)" aria-current="true"><b>(\d+)<\/b>/g)].map((m) => `${m[1]} ${m[2]}`);
    expect(marcado(await ver("/propuestas"))).toEqual(["/propuestas 1"]);
    expect(marcado(await ver("/propuestas?ver=camino"))).toEqual(["/propuestas?ver=camino 1"]);
    expect(marcado(await ver("/propuestas?ver=decididas"))).toEqual(["/propuestas?ver=decididas 0"]);
    expect(await ver("/propuestas")).not.toContain("camino-ojo");
    await deps.propuestas.informar(quien, 2, { salio: "mal", resultado: "Las pruebas del arranque no pasan todavía." }, AHORA);
    expect(await ver("/propuestas")).toContain('<i class="punto ambar" aria-hidden="true"></i>1 no ha salido');
    await deps.propuestas.informar(quien, 2, { salio: "bien", resultado: "Quedó arreglado y las pruebas pasan." }, AHORA);
    const hechas = await ver("/propuestas?ver=decididas");
    expect(marcado(hechas)).toEqual(["/propuestas?ver=decididas 1"]);
    expect(hechas).not.toContain("camino-ojo");
  });

  it("Comparar vive dentro de Versiones: las dos pantallas abren con las mismas pestañas y marcan «Versiones» en el menú", async () => {
    const { ver } = await escenario();
    for (const [ruta, otra] of [["/versiones", "/matriz"], ["/matriz", "/versiones"]]) {
      const pagina = sinReflejo(await ver(ruta));
      expect(pagina, ruta).toMatch(/<div class="dos-miradas"[\s\S]*?<\/div>\n<p class="mirada-responde">[^<]+<\/p>\n<(h1|section)/);
      expect(pagina, ruta).toContain(`<a class="mirada" href="${otra}">`);
      const barra = /<nav aria-label="Principal">[\s\S]*?<\/nav>/.exec(pagina)![0];
      expect(barra, ruta).toContain('<a href="/versiones" aria-current="page">');
      expect(barra, ruta).not.toContain("/matriz");
    }
  });

  it("Inicio lleva al mapa, lo primero de «Ver más»; y la barra lleva siete entradas, sin el mapa y sin Comparar (va dentro de Versiones)", async () => {
    const { ver } = await escenario();
    const inicio = await ver("/");
    // El mapa ya no se busca: está dibujado en Inicio, antes de lo que hay que leer.
    expect(inicio).toContain('<div class="mapa" id="mapa">');
    expect(inicio.indexOf('<div class="mapa" id="mapa">')).toBeLessThan(inicio.indexOf('aria-label="Tus negocios"'));
    expect(inicio).toContain('href="/?mira=alfa#mapa"');
    const barra = /<nav aria-label="Principal">[\s\S]*?<\/nav>/.exec(inicio)![0];
    expect([...barra.matchAll(/<li[^>]*><a href="([^"]+)"/g)].map((m) => m[1])).toEqual(["/", "/chat", "/memoria", "/agentes", "/mejoras", "/versiones", "/ajustes"]);
    expect(barra).not.toContain("/mapa");
    expect(barra).not.toContain("Comparar");
  });

  it("la memoria se dibuja como un cerebro: mismo trazo que los demás, ya no un libro", () => {
    const dibujito = icono("memoria");
    expect(dibujito).toContain('viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7"');
    // El libro eran dos hojas rectas con sus renglones.
    expect(dibujito).not.toContain("M8 8h1.5");
    expect(dibujito).not.toContain("H12v15");
    // Dos mitades iguales, una el espejo de la otra, a los lados de la línea del medio.
    expect(dibujito).toContain("M12 5.4c-.5-1.3");
    expect(dibujito).toContain("M12 5.4c.5-1.3");
    expect(dibujito).not.toMatch(/fill="(?!none)/);
  });
});

describe("mirar uno en el mapa", () => {
  it("lo que se mira y lo que toca queda encendido; lo demás no; y tocarlo otra vez lo quita", () => {
    for (const forma of FORMAS) {
      const svg = dibujo(paginaMapa({ ...BASE_DE_TRES, mira: "beta", en: "/" }), forma);
      expect(svg).toContain(`<svg class="mapa-dibujo ${forma} mirando"`);
      expect(svg).toContain('<a class="mapa-negocio vivo mirado" href="/#mapa"');
      expect(svg).toContain('<a class="mapa-negocio" href="/?mira=alfa#mapa"');
      // Ana (invitada) y Beto (suyo) quedan encendidos; la línea llena de Ana a su propio negocio, no.
      expect(svg).toContain('<a class="mapa-agente vivo" href="/?mira=agente-1#mapa"');
      expect(svg).toContain('<a class="mapa-agente vivo" href="/?mira=agente-2#mapa"');
      expect(svg).toContain('<path class="mapa-linea suya vivo" data-de="agente-2" data-a="beta"');
      expect(svg).toContain('<path class="mapa-linea suya" data-de="agente-1" data-a="alfa"');
      const deAna = dibujo(paginaMapa({ ...BASE_DE_TRES, mira: "agente-1" }), forma);
      expect(deAna).toContain('<a class="mapa-agente vivo mirado" href="/mapa#mapa"');
      expect(deAna).toContain('<a class="mapa-agente" href="/mapa?mira=agente-2#mapa"');
      expect(deAna.match(/class="mapa-negocio[^"]* vivo/g)).toHaveLength(3);
    }
    expect(ESTILOS).toMatch(/\.mapa-dibujo\.mirando :is\(\.mapa-negocio,\.mapa-agente,\.mapa-linea\):not\(\.vivo\)\{opacity:/);
  });

  it("solo se mira lo que existe: un negocio, o un agente activo", () => {
    const { sistemas, agentes } = BASE_DE_TRES;
    expect(loQueMira("alfa", sistemas, agentes)).toBe("alfa");
    expect(loQueMira("agente-1", sistemas, agentes)).toBe("agente-1");
    for (const malo of ["", null, "inventado", "agente-3", "agente-99", 'alfa"><b>']) expect(loQueMira(malo, sistemas, agentes)).toBe("");
  });

  it("debajo del dibujo sale su estado: lo que lleva cada agente ahí, con su paso; y sin mirar nada no cuesta un viaje más", async () => {
    const { deps, db, ana, ver } = await escenario();
    await db.prepare("INSERT INTO ramas (sistema, nombre, sha, estado, responsable, responsable_por, titulo, cuando, pruebas) VALUES ('alfa', 'tarea/menu', ?, 'espera', 'Ana', 'dicho', 'El menú abre rápido', ?, 'mal')").bind("b".repeat(40), AHORA.toISOString()).run();
    expect(await ver("/mapa")).toContain("Toca un negocio o un agente");
    const deAlfa = /<section class="mapa-estado"[\s\S]*?<\/section>/.exec(await ver("/mapa?mira=alfa"))![0];
    expect(deAlfa).toContain("<h2>Alfa</h2>");
    expect(deAlfa).toContain("El menú abre rápido");
    expect(deAlfa).toContain('aria-label="Paso 2 de 3: Espera unirse. Sus pruebas fallan"');
    expect(deAlfa).toContain('href="/recorrido?negocio=alfa">Ver su recorrido completo</a>');
    expect(deAlfa).toContain('href="/mapa#mapa">Quitar</a>');
    const deAna = /<section class="mapa-estado"[\s\S]*?<\/section>/.exec(await ver(`/?mira=agente-${ana.agente.id}`))![0];
    expect(deAna).toContain("<h2>Ana</h2>");
    expect(deAna).toContain("El menú abre rápido");
    expect(deAna).toContain('href="/#mapa">Quitar</a>');
    expect(await ver("/mapa?mira=inventado")).not.toContain('class="mapa-estado"');
    void deps;
  });
});

describe("Inicio va en orden: de lo que pide algo de ti a lo que solo se mira", () => {
  it("cuatro zonas numeradas, en ese orden, y lo de aprobar antes que el mapa y que los negocios", async () => {
    const { deps, ver } = await escenario();
    await deps.propuestas.proponer({ nombre: "Ana", sistema: "alfa", oficio: "programa" as const, invitado: [] }, PIDE, AHORA);
    const inicio = await ver("/");
    expect([...inicio.matchAll(/<h2 class="zona"><b>(\d)<\/b><span>([^<]+)<\/span>/g)].map((m) => `${m[1]} ${m[2]}`)).toEqual(["1 Para decidir", "2 Tu equipo, ahora", "3 Tus negocios", "4 Tu gente"]);
    const en = (texto: string): number => inicio.indexOf(texto);
    expect(en('<div class="camino')).toBeGreaterThan(en("Para decidir"));
    expect(en('<div class="mapa" id="mapa">')).toBeGreaterThan(en("¿Arreglo el arranque"));
    expect(en('aria-label="Tus negocios"')).toBeGreaterThan(en('<div class="mapa" id="mapa">'));
    // El camino de las aprobaciones sale una sola vez: arriba, con lo que hay que decidir.
    expect(inicio.match(/<div class="camino/g)).toHaveLength(1);
  });

  it("cada zona es una fila de paneles que llena el ancho; un panel vacío no se dibuja y lo frenado va junto al mapa", async () => {
    const { ver } = await escenario();
    const inicio = sinReflejo(await ver("/"));
    // Ya no hay una columna principal y otra «al lado» de largo distinto.
    expect(inicio).not.toMatch(/class="(lo-principal|al-lado)"/);
    const paneles = [...inicio.matchAll(/<div class="panel p-([a-z]+)">/g)].map((m) => m[1]);
    expect(paneles.filter((p) => !["frenos", "ramas", "ultimo"].includes(p))).toEqual(["decidir", "nuevo", "mapa", "negocios", "movimiento", "equipo"]);
    expect(inicio).not.toMatch(/<div class="panel p-[a-z]+">\s*<\/div>/);
    expect(inicio).not.toContain('<div class="fila-de-paneles"></div>');
    // Todo panel va dentro de una fila, y toda fila viene después de su zona.
    expect(inicio.match(/<div class="fila-de-paneles">/g)!.length).toBeGreaterThanOrEqual(4);
    expect(inicio).toMatch(/<h2 class="zona"><b>2<\/b>[\s\S]*?<\/h2>\n<div class="fila-de-paneles">/);
  });

  it("arriba solo llama lo que pide algo; si nada espera, lo dice en una línea", async () => {
    const { deps, ver } = await escenario();
    const tranquilo = /<div class="pulso llano"[\s\S]*?<\/div>/.exec(await ver("/"))![0];
    expect(tranquilo).toContain("Nada espera por ti ahora.");
    expect(tranquilo).not.toContain('class="llama"');
    expect(tranquilo).toContain("agentes vinieron hoy");
    await deps.propuestas.proponer({ nombre: "Ana", sistema: "alfa", oficio: "programa" as const, invitado: [] }, PIDE, AHORA);
    const pide = /<div class="pulso llano"[\s\S]*?<\/div>/.exec(await ver("/"))![0];
    expect(pide).toContain('<a class="llama" href="/propuestas"><strong>1</strong> por aprobar</a>');
    expect(pide).not.toContain("Nada espera");
  });
});
