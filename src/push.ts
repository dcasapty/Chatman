/**
 * Las notificaciones propias (Web Push), sin librerías ni servicios de terceros. El aviso viaja CIFRADO para ese aparato: Apple o
 * Google lo entregan sin poder leerlo (RFC 8291 y 8188), y Chatman firma que es él (RFC 8292). La llave de firmar nace sola la
 * primera vez y se queda en la base; nadie tiene que crearla ni pegarla.
 */
import type { AvisoParaMandar, Avisador } from "./avisos";
import { Rechazo } from "./rechazo";

/** Solo a los repartidores de los navegadores: con cualquier otra dirección, Chatman haría visitas por encargo. */
const REPARTIDORES = [/(^|\.)push\.apple\.com$/, /^fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/];
export const MAX_APARATOS = 10;
const VIDA_S = 86400;
const PLAZO_MS = 8000;
/** Lo que pide respuesta suena enseguida aunque el teléfono ahorre batería. */
const APURADOS = new Set(["urgente", "mencion", "propuesta", "tarea", "prueba"]);

export interface Aparato {
  id: number;
  huella: string;
  persona: number;
  aparato: string;
  direccion: string;
  p256dh: string;
  secreto: string;
  creado: string;
}
type Datos = Uint8Array<ArrayBuffer>;

export const aBase64 = (b: Uint8Array): string => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const deBase64 = (t: string): Datos => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const letras = (t: string): Datos => new TextEncoder().encode(t) as Datos;
const juntar = (...partes: Uint8Array[]): Datos => {
  const todo = new Uint8Array(partes.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of partes) todo.set(p, (i += p.length) - p.length);
  return todo;
};

export async function huellaDeDireccion(direccion: string): Promise<string> {
  return aBase64(new Uint8Array(await crypto.subtle.digest("SHA-256", letras(direccion)))).slice(0, 22);
}

const CURVA = { name: "ECDH", namedCurve: "P-256" } as const;
async function derivar(sal: Datos, material: Datos, para: Datos, bytes: number): Promise<Datos> {
  const llave = await crypto.subtle.importKey("raw", material, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: sal, info: para }, llave, bytes * 8));
}

/** Cifra un texto para un aparato. `fijo` es solo para la prueba con el ejemplo de la norma: en vivo, llave y sal son nuevas cada vez. */
export async function cifrar(texto: string, p256dh: string, secreto: string, fijo?: { llaves: CryptoKeyPair; sal: Datos }): Promise<Datos> {
  const suya = deBase64(p256dh);
  const llaves = fijo?.llaves ?? ((await crypto.subtle.generateKey(CURVA, true, ["deriveBits"])) as CryptoKeyPair);
  const sal = fijo?.sal ?? crypto.getRandomValues(new Uint8Array(16));
  const mia = new Uint8Array((await crypto.subtle.exportKey("raw", llaves.publicKey)) as ArrayBuffer);
  const publica = await crypto.subtle.importKey("raw", suya, CURVA, false, []);
  const comun = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: publica } as unknown as SubtleCryptoDeriveKeyAlgorithm, llaves.privateKey, 256));
  const material = await derivar(deBase64(secreto), comun, juntar(letras("WebPush: info\0"), suya, mia), 32);
  const clave = await crypto.subtle.importKey("raw", await derivar(sal, material, letras("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["encrypt"]);
  const vez = await derivar(sal, material, letras("Content-Encoding: nonce\0"), 12);
  const cerrado = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: vez }, clave, juntar(letras(texto), new Uint8Array([2]))));
  return juntar(sal, new Uint8Array([0, 0, 16, 0, mia.length]), mia, cerrado);
}

/** Un aparato, para reconocerlo en la lista. Sale de lo que dice el navegador: es una pista, no una prueba. */
export function nombreDeAparato(agente: string): string {
  if (/iPhone/.test(agente)) return "iPhone";
  if (/iPad/.test(agente)) return "iPad";
  if (/Android/.test(agente)) return "Android";
  if (/Windows/.test(agente)) return "Computadora con Windows";
  if (/Macintosh/.test(agente)) return "Mac";
  return "Otro aparato";
}

export class Push {
  constructor(private readonly db: D1Database) {}

  /** La llave de firmar. Si dos visitas la crean a la vez, gana la primera y las dos leen esa. */
  private async llave(): Promise<{ privada: JsonWebKey; publica: string }> {
    const leer = async (): Promise<string | undefined> => (await this.db.prepare("SELECT valor FROM ajustes WHERE clave = 'push_llave'").first<{ valor: string }>())?.valor;
    let valor = await leer();
    if (!valor) {
      const nuevas = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
      const privada = await crypto.subtle.exportKey("jwk", nuevas.privateKey);
      const publica = aBase64(new Uint8Array((await crypto.subtle.exportKey("raw", nuevas.publicKey)) as ArrayBuffer));
      await this.db.prepare("INSERT OR IGNORE INTO ajustes (clave, valor) VALUES ('push_llave', ?)").bind(JSON.stringify({ privada, publica })).run();
      valor = await leer();
    }
    return JSON.parse(valor!) as { privada: JsonWebKey; publica: string };
  }

  async llavePublica(): Promise<string> {
    return (await this.llave()).publica;
  }

  async aparatos(): Promise<Aparato[]> {
    return (await this.db.prepare("SELECT * FROM aparatos ORDER BY id LIMIT ?").bind(MAX_APARATOS).all<Aparato>()).results;
  }

  /** Los que hoy pueden recibir: si a alguien se le quitó el acceso o el rol, sus aparatos callan en ese instante. */
  private async vigentes(): Promise<Aparato[]> {
    const { results } = await this.db
      .prepare("SELECT a.* FROM aparatos a LEFT JOIN usuarios u ON u.id = a.persona WHERE a.persona = 0 OR (u.activo = 1 AND u.rol = 'dueno') ORDER BY a.id LIMIT ?")
      .bind(MAX_APARATOS)
      .all<Aparato>();
    return results;
  }

  async encender(persona: number, d: { direccion: string; p256dh: string; secreto: string; aparato: string }, ahora: Date): Promise<void> {
    const mal = "Este navegador no dio una dirección que Chatman conozca. Prueba con Safari, Chrome, Edge o Firefox al día.";
    let sitio: URL;
    try {
      sitio = new URL(d.direccion);
      if (deBase64(d.p256dh).length !== 65 || deBase64(d.secreto).length !== 16) throw new Error();
    } catch {
      throw new Rechazo(mal);
    }
    if (sitio.protocol !== "https:" || sitio.port || d.direccion.length > 1000 || !REPARTIDORES.some((r) => r.test(sitio.hostname))) throw new Rechazo(mal);
    const huella = await huellaDeDireccion(d.direccion);
    const ya = await this.aparatos();
    if (ya.length >= MAX_APARATOS && !ya.some((a) => a.huella === huella)) throw new Rechazo(`Ya hay ${MAX_APARATOS} aparatos con notificaciones. Quita uno de la lista y vuelve a encender este.`);
    await this.db
      .prepare("INSERT INTO aparatos (huella, persona, aparato, direccion, p256dh, secreto, creado) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (huella) DO UPDATE SET persona = excluded.persona, p256dh = excluded.p256dh, secreto = excluded.secreto")
      .bind(huella, persona, d.aparato.slice(0, 40), d.direccion, d.p256dh, d.secreto, ahora.toISOString())
      .run();
  }

  async quitar(id: number): Promise<void> {
    await this.db.prepare("DELETE FROM aparatos WHERE id = ?").bind(id).run();
  }

  /** Quien manda a todos los aparatos, o nada si no hay ninguno. Con uno que reciba basta; solo falla si no llegó a ninguno. */
  async avisador(traer: typeof fetch, origen: string, ahora: Date): Promise<Avisador | undefined> {
    const aparatos = origen ? await this.vigentes() : [];
    if (!aparatos.length) return undefined;
    const { privada, publica } = await this.llave();
    const firma = await crypto.subtle.importKey("jwk", privada, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
    const permiso = async (direccion: string): Promise<string> => {
      const dicho = [{ typ: "JWT", alg: "ES256" }, { aud: new URL(direccion).origin, exp: Math.floor(ahora.getTime() / 1000) + 12 * 3600, sub: origen }].map((x) => aBase64(letras(JSON.stringify(x)))).join(".");
      return `vapid t=${dicho}.${aBase64(new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, firma, letras(dicho))))}, k=${publica}`;
    };
    return async (_texto, aviso) => {
      if (!aviso) return;
      const carga = JSON.stringify({ titulo: aviso.titulo, texto: aviso.texto, ruta: aviso.ruta || "/", clase: aviso.clase });
      const salidas = await Promise.all(aparatos.map((a) => this.uno(a, carga, aviso, traer, permiso)));
      if (!salidas.includes("llego")) throw new Error(salidas.every((s) => s === "ya_no") ? "ningún aparato sigue encendido" : "el repartidor no aceptó la notificación");
    };
  }

  private async uno(a: Aparato, carga: string, aviso: AvisoParaMandar, traer: typeof fetch, permiso: (d: string) => Promise<string>): Promise<"llego" | "ya_no" | "fallo"> {
    try {
      const respuesta = await traer(a.direccion, {
        method: "POST",
        headers: {
          Authorization: await permiso(a.direccion), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: String(VIDA_S),
          Urgency: APURADOS.has(aviso.clase) ? "high" : "normal",
          // Con el teléfono apagado, los avisos del chat no se apilan: queda el último.
          ...(aviso.clase === "mensaje" ? { Topic: "mensajes" } : {}),
        },
        body: await cifrar(carga, a.p256dh, a.secreto),
        redirect: "manual",
        signal: AbortSignal.timeout(PLAZO_MS),
      });
      if (respuesta.status === 404 || respuesta.status === 410) {
        await this.quitar(a.id); // la persona las apagó en el aparato
        return "ya_no";
      }
      if (!respuesta.ok) console.error("chatman: la notificación no salió", respuesta.status);
      return respuesta.ok ? "llego" : "fallo";
    } catch (error) {
      console.error("chatman: la notificación no salió", error instanceof Error ? error.name : "error");
      return "fallo";
    }
  }
}

/** Varios canales como uno solo: con que uno entregue, el aviso salió. */
export function porTodos(...canales: Array<Avisador | undefined>): Avisador | undefined {
  const hay = canales.filter((c): c is Avisador => !!c);
  if (!hay.length) return undefined;
  return async (texto, aviso) => {
    const salidas = await Promise.allSettled(hay.map((c) => c(texto, aviso)));
    const mala = salidas.find((s) => s.status === "rejected");
    if (mala && salidas.every((s) => s.status === "rejected")) throw (mala as PromiseRejectedResult).reason;
  };
}

/** Lo que corre en el aparato cuando llega un aviso, aunque Chatman esté cerrado. No guarda páginas ni se mete en las visitas. */
export const GUION_DEL_APARATO = `self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(d.titulo || "Chatman", {
    body: d.texto || "Hay algo nuevo.", icon: "/icono-512.png", badge: "/apple-touch-icon.png", lang: "es",
    tag: d.clase === "mensaje" ? "mensajes" : undefined, renotify: d.clase === "mensaje", data: { ruta: d.ruta || "/" },
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const u = new URL((e.notification.data || {}).ruta || "/", self.location.origin);
  const a = u.origin === self.location.origin ? u.href : self.location.origin + "/";
  e.waitUntil(self.clients.openWindow(a));
});
`;

/** El único guion del panel, y solo en la pantalla de Avisos: el permiso de notificaciones no se puede pedir de otra forma. */
export const GUION_DE_AVISOS = `(async () => {
  const caja = document.getElementById("push");
  if (!caja) return;
  const boton = caja.querySelector("button"), dice = caja.querySelector("[role=status]");
  const decir = (t) => { dice.textContent = t; };
  const iphone = /iPhone|iPad/.test(navigator.userAgent), instalada = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    decir(iphone && !instalada ? "En el iPhone se encienden desde la app guardada en tu pantalla de inicio: ábrela desde ahí y vuelve a Avisos." : "Este navegador no recibe notificaciones.");
    return;
  }
  const bytes = (t) => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  const texto = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/, "");
  const huella = async (d) => texto(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(d))).slice(0, 22);
  try {
    // Mirar la pantalla no registra nada en el aparato: eso pasa solo al tocar el botón.
    const puesto = await navigator.serviceWorker.getRegistration("/");
    const ya = puesto ? await puesto.pushManager.getSubscription() : null;
    if (ya && Notification.permission === "granted" && (caja.dataset.aparatos || "").split(" ").includes(await huella(ya.endpoint))) return decir("Este aparato ya las recibe.");
    if (Notification.permission === "denied") return decir("Este aparato tiene bloqueadas las notificaciones de Chatman. Permítelas en sus ajustes y recarga.");
    boton.hidden = false;
    decir("");
    boton.addEventListener("click", async () => {
      boton.disabled = true;
      try {
        if (await Notification.requestPermission() !== "granted") return decir("No se dio el permiso, así que no llegará nada a este aparato.");
        const registro = await navigator.serviceWorker.register("/aparato.js", { scope: "/" });
        await navigator.serviceWorker.ready;
        const vieja = await registro.pushManager.getSubscription();
        if (vieja) await vieja.unsubscribe();
        const s = await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(caja.dataset.llave) });
        const r = await fetch("/avisos/aparato", { method: "POST", body: new URLSearchParams({ direccion: s.endpoint, p256dh: texto(s.getKey("p256dh")), secreto: texto(s.getKey("auth")) }) });
        if (!r.ok || new URL(r.url).pathname !== "/avisos") throw new Error();
        location.replace("/avisos?encendido=1");
      } catch { decir("No se pudo encender. Recarga la página e inténtalo otra vez."); }
      finally { boton.disabled = false; }
    });
  } catch { decir("Este navegador no dejó encender las notificaciones."); }
})();
`;
