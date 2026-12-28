/** Las notificaciones propias: que el cifrado sea el de la norma, que solo salgan a donde deben y que no molesten. Datos inventados. */
import { RUTA_DEL_GUION } from "../src/guion_chat";
import { describe, expect, it } from "vitest";
import { avisoDeMensajes } from "../src/avisos";
import { atender, revisarAvisos, type Deps } from "../src/handler";
import { aBase64, cifrar, deBase64, huellaDeDireccion, porTodos } from "../src/push";
import { baseDePrueba } from "./d1";
import { AHORA, CLAVE, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";
const APPLE = "https://web.push.apple.com/abc-de-prueba";
const MIN = 60000;

interface Envio { a: string; cabeceras: Record<string, string>; cuerpo: Uint8Array }
/** Un aparato de mentira que sabe abrir lo que le mandan. */
async function aparato(direccion = APPLE) {
  const llaves = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
  const publica = new Uint8Array((await crypto.subtle.exportKey("raw", llaves.publicKey)) as ArrayBuffer);
  const secreto = crypto.getRandomValues(new Uint8Array(16));
  const abrir = async (c: Uint8Array): Promise<any> => {
    const sal = c.slice(0, 16), deel = c.slice(21, 21 + c[20]), cerrado = c.slice(21 + c[20]);
    const otra = await crypto.subtle.importKey("raw", deel, { name: "ECDH", namedCurve: "P-256" }, false, []);
    const comun = await crypto.subtle.deriveBits({ name: "ECDH", public: otra } as any, llaves.privateKey, 256);
    const hkdf = async (sal: any, material: any, info: any, n: number) => crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: sal, info } as any, await crypto.subtle.importKey("raw", material, "HKDF", false, ["deriveBits"]), n * 8);
    const t = (x: string) => new TextEncoder().encode(x);
    const material = await hkdf(secreto, comun, new Uint8Array([...t("WebPush: info\0"), ...publica, ...deel]), 32);
    const clave = await crypto.subtle.importKey("raw", await hkdf(sal, material, t("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["decrypt"]);
    const plano = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: await hkdf(sal, material, t("Content-Encoding: nonce\0"), 12) }, clave, cerrado as any));
    expect(plano.at(-1)).toBe(2);
    return JSON.parse(new TextDecoder().decode(plano.slice(0, -1)));
  };
  return { datos: { direccion, p256dh: aBase64(publica), secreto: aBase64(secreto) }, abrir };
}
function conRepartidor(estado: (a: string) => number = () => 201, cruda = baseDePrueba()): { deps: Deps; envios: Envio[]; cruda: D1Database } {
  const envios: Envio[] = [];
  const traer = (async (a: string, o: any) => {
    envios.push({ a: String(a), cabeceras: o.headers, cuerpo: o.body });
    return new Response(null, { status: estado(String(a)) });
  }) as unknown as typeof fetch;
  return { deps: depsDePrueba({ traer }, cruda), envios, cruda };
}
const en = (deps: Deps, ms: number): Deps => ({ ...deps, ahora: () => new Date(AHORA.getTime() + ms) });
async function agente(deps: Deps, nombre: string) {
  return (await deps.chat.crearAgente({ nombre, sistema: "alfa", oficio: "programa" }, deps.ahora())).llave;
}
const usar = async (deps: Deps, llave: string, name: string, args: object): Promise<any> => {
  const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
  return JSON.parse(((await r.json()) as any).result.content[0].text);
};
async function conClave(deps: Deps): Promise<string> {
  const r = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
  return r.headers.get("Set-Cookie")!.split(";")[0];
}
const enviar = (deps: Deps, cookie: string, ruta: string, datos: Record<string, string>, origen = BASE): Promise<Response> =>
  atender(new Request(`${BASE}${ruta}`, { method: "POST", headers: { Cookie: cookie, Origin: origen, "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)" }, body: new URLSearchParams(datos).toString() }), deps);

describe("el cifrado", () => {
  it("da, letra por letra, el resultado del ejemplo de la norma (RFC 8291, apéndice A)", async () => {
    const publica = "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";
    const b = deBase64(publica);
    const jwk = { kty: "EC", crv: "P-256", x: aBase64(b.slice(1, 33)), y: aBase64(b.slice(33)) };
    const curva = { name: "ECDH", namedCurve: "P-256" };
    const llaves = {
      publicKey: await crypto.subtle.importKey("jwk", jwk, curva, true, []),
      privateKey: await crypto.subtle.importKey("jwk", { ...jwk, d: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw" }, curva, false, ["deriveBits"]),
    } as CryptoKeyPair;
    const sale = await cifrar("When I grow up, I want to be a watermelon", "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", "BTBZMqHH6r4Tts7J_aSIgg", { llaves, sal: deBase64("DGv6ra1nlYgDCS1FRnbzlw") });
    expect(aBase64(sale)).toBe("DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
  });
});

describe("encender un aparato", () => {
  it("desde Avisos queda encendido, y el de prueba llega cifrado y firmado por Chatman", async () => {
    const { deps, envios } = conRepartidor();
    const mio = await aparato();
    const cookie = await conClave(deps);
    expect((await enviar(deps, cookie, "/avisos/aparato", mio.datos)).status).toBe(303);
    expect(await deps.push.aparatos()).toMatchObject([{ aparato: "iPhone", huella: await huellaDeDireccion(APPLE) }]);
    expect((await enviar(deps, cookie, "/avisos/probar", {})).status).toBe(200);
    expect(envios).toHaveLength(1);
    expect(await mio.abrir(envios[0].cuerpo)).toMatchObject({ titulo: "Chatman", ruta: "/avisos" });
    const [, dicho, k] = /^vapid t=([^,]+), k=(.+)$/.exec(envios[0].cabeceras.Authorization)!;
    const [cabeza, cuerpo, firma] = dicho.split(".");
    const llave = await crypto.subtle.importKey("raw", deBase64(k), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, llave, deBase64(firma), new TextEncoder().encode(`${cabeza}.${cuerpo}`))).toBe(true);
    expect(JSON.parse(new TextDecoder().decode(deBase64(cuerpo)))).toEqual({ aud: "https://web.push.apple.com", exp: AHORA.getTime() / 1000 + 43200, sub: BASE });
    expect(k).toBe(await deps.push.llavePublica());
    // Encender dos veces el mismo no lo duplica; quitarlo lo calla.
    await enviar(deps, cookie, "/avisos/aparato", mio.datos);
    const [uno, ...mas] = await deps.push.aparatos();
    expect(mas).toHaveLength(0);
    await enviar(deps, cookie, "/avisos/quitar", { id: String(uno.id) });
    expect(await deps.push.aparatos()).toHaveLength(0);
  });

  it("solo a los repartidores de los navegadores, y solo desde el propio panel", async () => {
    const { deps } = conRepartidor();
    const cookie = await conClave(deps);
    const { datos } = await aparato();
    for (const direccion of ["https://malo.example/x", "http://web.push.apple.com/x", "https://web.push.apple.com.malo.example/x", "https://web.push.apple.com:8443/x", "https://127.0.0.1/x", "nada"])
      expect((await enviar(deps, cookie, "/avisos/aparato", { ...datos, direccion })).status, direccion).toBe(400);
    expect((await enviar(deps, cookie, "/avisos/aparato", { ...datos, p256dh: "corta" })).status).toBe(400);
    expect((await enviar(deps, cookie, "/avisos/aparato", datos, "https://otro.example")).status).toBe(403);
    expect(await deps.push.aparatos()).toHaveLength(0);
  });

  it("al quitarle el acceso o el rol a alguien, su aparato calla en ese instante", async () => {
    const { deps } = conRepartidor();
    const persona = await deps.usuarios.invitar({ correo: "ana@example.com", nombre: "Ana", rol: "dueno" }, AHORA);
    await deps.usuarios.invitar({ correo: "beto@example.com", nombre: "Beto", rol: "dueno" }, AHORA);
    await deps.push.encender(persona.id, { ...(await aparato()).datos, aparato: "iPhone" }, AHORA);
    expect(await deps.push.avisador(deps.traer, BASE, AHORA)).toBeDefined();
    await deps.usuarios.cambiar(persona.id, { rol: "supervisor" });
    expect(await deps.push.avisador(deps.traer, BASE, AHORA)).toBeUndefined();
  });

  it("si el aparato las apagó por su cuenta, sale de la lista y los demás reciben igual", async () => {
    const { deps, envios } = conRepartidor((a) => (a.includes("viejo") ? 410 : 201));
    await deps.push.encender(0, { ...(await aparato(`${APPLE}-viejo`)).datos, aparato: "iPhone" }, AHORA);
    await deps.push.encender(0, { ...(await aparato("https://fcm.googleapis.com/fcm/send/x")).datos, aparato: "Android" }, AHORA);
    await (await deps.push.avisador(deps.traer, BASE, AHORA))!("x", { clase: "prueba", titulo: "t", texto: "x", ruta: "/" });
    expect(envios).toHaveLength(2);
    expect((await deps.push.aparatos()).map((a) => a.aparato)).toEqual(["Android"]);
  });
});

describe("los mensajes del chat", () => {
  it("el primero avisa al momento, los seguidos se juntan, y nunca va lo que dijeron", async () => {
    const { deps, envios } = conRepartidor();
    const mio = await aparato();
    await deps.push.encender(0, { ...mio.datos, aparato: "iPhone" }, AHORA);
    const [ana, beto] = [await agente(deps, "Ana de Alfa"), await agente(deps, "Beto de Alfa")];
    const { hilo } = await usar(deps, ana, "abrir_hilo", { tipo: "pregunta", gravedad: "normal", titulo: "mod_base: duda sobre la versión nueva", texto: "Texto secreto del agente que no debe salir en el teléfono." });
    expect(envios).toHaveLength(1);
    const primero = await mio.abrir(envios[0].cuerpo);
    expect(primero).toEqual({ titulo: "Mensajes nuevos", texto: "Ana de Alfa escribió en «mod_base: duda sobre la versión nueva»", ruta: `/chat/hilo?id=${hilo}`, clase: "mensaje" });
    expect(envios[0].cabeceras.Topic).toBe("mensajes");
    // Dos más en los minutos siguientes: silencio. Pasado el rato, uno solo por los dos.
    await usar(en(deps, 2 * MIN), beto, "responder", { hilo, texto: "Primera respuesta de prueba, con su detalle." });
    await usar(en(deps, 3 * MIN), ana, "responder", { hilo, texto: "Segunda respuesta de prueba, con su detalle." });
    expect(envios).toHaveLength(1);
    await revisarAvisos(en(deps, 11 * MIN), BASE, true);
    expect(envios).toHaveLength(2);
    expect((await mio.abrir(envios[1].cuerpo)).texto).toMatch(/^(Ana de Alfa y Beto de Alfa|Beto de Alfa y Ana de Alfa) escribieron 2 mensajes en «mod_base/);
    // Y sin nada nuevo no suena más.
    await revisarAvisos(en(deps, 40 * MIN), BASE, true);
    expect(envios).toHaveLength(2);
  });

  it("lo que ya sale como urgente no suena dos veces, y lo que escribe la persona dueña no le avisa a ella", async () => {
    const { deps, envios } = conRepartidor();
    const mio = await aparato();
    await deps.push.encender(0, { ...mio.datos, aparato: "iPhone" }, AHORA);
    const ana = await agente(deps, "Ana de Alfa");
    await usar(deps, ana, "abrir_hilo", { tipo: "problema", gravedad: "urgente", titulo: "mod_base: el arranque falla", texto: "Falla al actualizar; pasos y registro para quien lo tome." });
    expect(envios).toHaveLength(1);
    expect((await mio.abrir(envios[0].cuerpo)).clase).toBe("urgente");
    expect(envios[0].cabeceras.Urgency).toBe("high");
    expect(await deps.chat.recientes(0)).toHaveLength(1);
  });

  it("apagada la clase, no sale; y el resumen nombra a pocos", async () => {
    const { deps, envios } = conRepartidor();
    await deps.push.encender(0, { ...(await aparato()).datos, aparato: "iPhone" }, AHORA);
    await deps.avisos.encender("mensaje", false, "Ana", AHORA);
    await usar(deps, await agente(deps, "Ana de Alfa"), "abrir_hilo", { tipo: "pregunta", gravedad: "normal", titulo: "mod_base: otra duda distinta", texto: "Una pregunta corriente, con el detalle que hace falta." });
    expect(envios).toHaveLength(0);
    const m = (id: number, hilo: number, autor: string) => ({ id, hilo, titulo: `tema ${hilo}`, autor });
    expect(avisoDeMensajes([])).toBeNull();
    expect(avisoDeMensajes([m(4, 1, "D"), m(3, 2, "C"), m(2, 1, "B"), m(1, 1, "A")])).toEqual({ clave: "mensaje:4", clase: "mensaje", texto: "D, C y 2 más escribieron 4 mensajes en 2 temas", ruta: "/chat" });
  });
});

it("con dos canales basta con que uno entregue; si fallan los dos, se dice", async () => {
  const bien = async (): Promise<void> => {}, mal = async (): Promise<void> => { throw new Error("no salió"); };
  expect(porTodos(undefined, undefined)).toBeUndefined();
  await expect(porTodos(mal, bien)!("x")).resolves.toBeUndefined();
  await expect(porTodos(mal, mal)!("x")).rejects.toThrow("no salió");
});

it("los guiones van solo en Avisos, en el chat y donde hay algo nuevo que dar por visto: ninguna otra pantalla lleva ni permite uno", async () => {
  const deps = depsDePrueba();
  const cookie = await conClave(deps);
  for (const ruta of ["/", "/memoria?vista=lista", "/memoria?vista=piezas", "/mejoras", "/ajustes", "/agentes", "/versiones"]) {
    const r = await atender(new Request(`${BASE}${ruta}`, { headers: { Cookie: cookie } }), deps);
    expect(r.headers.get("Content-Security-Policy"), ruta).not.toContain("script-src");
    expect(await r.text(), ruta).not.toContain("<script");
  }
  // Temas es del chat: quien puede escribir un tema nuevo lleva el guion del chat (la arroba, 2026-12-26), y solo ese.
  const temas = await atender(new Request(`${BASE}/temas`, { headers: { Cookie: cookie } }), deps);
  expect(temas.headers.get("Content-Security-Policy")).toContain("script-src 'self'");
  expect((await temas.text()).match(/<script[^>]*>/g)).toEqual([`<script src="${RUTA_DEL_GUION}" defer>`]);
  const r = await atender(new Request(`${BASE}/avisos`, { headers: { Cookie: cookie } }), deps);
  expect(r.headers.get("Content-Security-Policy")).toContain("script-src 'self'; connect-src 'self'; worker-src 'self'");
  const pagina = await r.text();
  expect(pagina.match(/<script[^>]*>/g)).toEqual(['<script src="/avisos.js" defer>']);
  expect(pagina).not.toContain("privada");
  // Mirar la pantalla no toca el aparato: el registro va después del permiso, dentro del toque. Con el registro al abrirla, el
  // motor de Safari de las pruebas se quedaba esperando.
  const { GUION_DE_AVISOS: g } = await import("../src/push");
  expect(g.match(/serviceWorker\.register\(/g)).toHaveLength(1);
  expect(g.indexOf("addEventListener(\"click\"")).toBeLessThan(g.indexOf("requestPermission()"));
  expect(g.indexOf("requestPermission()")).toBeLessThan(g.indexOf("serviceWorker.register("));
  // En el iPhone la barra lleva una copia de la página: aquí no, o el guion correría dos veces.
  const enIphone = await (await atender(new Request(`${BASE}/avisos`, { headers: { Cookie: cookie, "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)" } }), deps)).text();
  expect(enIphone.match(/<script/g)).toHaveLength(1);
  expect(enIphone).not.toContain('class="reflejo"');
  for (const guion of ["/avisos.js", "/aparato.js"]) {
    const g = await atender(new Request(`${BASE}${guion}`), deps);
    expect(g.headers.get("Content-Type")).toContain("text/javascript");
    const texto = await g.text();
    expect(texto).not.toMatch(/https?:\/\//);
    expect(() => new Function(texto)).not.toThrow();
  }
});
