/**
 * Las menciones (@alguien) y las referencias (#captura7) del chat.
 *   - Mencionar no es pintar un nombre: le llega a quien toca como pendiente, y se ve si lo leyó y si contestó.
 *   - El texto manda: lo que se elige con el dedo en el panel se escribe en el mensaje igual que si se tecleara.
 *   - Lo que no se reconoce se dice («no se avisó a nadie»), con lo más parecido. Nunca se adivina a quién iba.
 *   - Lo que va entre `comillas de código` no menciona a nadie.
 */
import { horaEnPunto } from "./base_rapida";
import { enTandas } from "./almacen";
import type { Agente, Quien } from "./chat";
import { Rechazo } from "./rechazo";

/**
 * Un mensaje (alias `m`) que escribió quien es dueño, o Chatman mismo. Todo lo que sale del panel lleva el oficio «dueno», también lo de una
 * supervisora: por eso se mira además que su nombre NO sea el de una persona del panel que no es dueña.
 */
export const SQL_LO_ESCRIBIO_EL_DUENO = "(m.autor_oficio = 'dueno' AND m.autor NOT IN (SELECT nombre FROM usuarios WHERE rol <> 'dueno' AND activo = 1))";

/** Cuántas menciones se traen de una vez. */
/** Una pregunta de hace más de esto ya no frena el cierre de un tema: quien tenía que contestar no va a volver por ella. */
export const DIAS_MENCION_VIVA = 7;
const MAX_FILAS = 1000;

export const MAX_MENCIONES = 10;
export const DIAS_DE_MENCION = 14;

export type ClaseDeMencion = "agente" | "sistema" | "persona" | "todos";

/** Alguien a quien se puede mencionar. Un sistema sale dos veces: por su nombre y por su identificador. */
export interface Mencionable {
  clase: ClaseDeMencion;
  quien: string;
  nombre: string;
  activo: boolean;
}
export interface Mencionado extends Mencionable {
  escrito: string;
}
export interface Reconocido {
  avisados: Mencionado[];
  /** Existen, pero ya no entran a Chatman. */
  sinAcceso: string[];
  /** Una arroba que no es de nadie, pero se parece a alguien. */
  dudas: Array<{ escrito: string; quiza: string[] }>;
}

export const CLASES_DE_REFERENCIA = ["tema", "mensaje", "captura", "leccion"] as const;
export type ClaseDeReferencia = (typeof CLASES_DE_REFERENCIA)[number];
export interface Referencia {
  clase: ClaseDeReferencia;
  id: number;
  /** Si se escribió solo «#12», sin decir qué es: puede ser otra cosa, así que si no existe no se avisa. */
  suelta: boolean;
  desde: number;
  hasta: number;
}
export interface Traido {
  clase: ClaseDeReferencia;
  id: number;
  titulo: string;
  detalle: string;
  ruta: string;
  /** El tema donde vive. */
  hilo: number;
  /** El tipo del archivo, si es una captura que se puede ver. */
  tipo: string;
}

export interface FilaDeMencion {
  id: number;
  hilo: number;
  mensaje: number;
  clase: ClaseDeMencion;
  quien: string;
  escrito: string;
  cuando: string;
  /** Cómo se llama hoy. */
  nombre: string;
  leido: boolean;
  contesto: boolean;
  sinAcceso: boolean;
}

export interface MencionPendiente {
  id: number;
  hilo: number;
  mensaje: number;
  clase: ClaseDeMencion;
  titulo: string;
  estado: string;
  autor: string;
  autor_sistema: string;
  autor_oficio: string;
  cuando: string;
  texto: string;
  leido: number;
  /** Es la respuesta a algo que este agente preguntó en ese tema, y no trae otra pregunta: basta con leerla. */
  es_respuesta?: number;
}

/** Una letra sin tilde ni mayúscula; los apóstrofos curvos valen como el recto. */
const llana = (c: string): string => c.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[’‘´`]/g, "'");
const llano = (s: string): string => [...s].map(llana).join("");

/** El mismo texto, del mismo largo, con el código tapado. */
function sinCodigo(texto: string): string {
  return texto.replace(/```[\s\S]*?```|`[^`\n]*`/g, (t) => " ".repeat(t.length));
}

/** Hasta dónde llega `nombre` (ya llano) en `texto` desde `i`, o -1. */
function casa(texto: string, i: number, nombre: string): number {
  let hecho = "";
  let j = i;
  while (j < texto.length && hecho.length < nombre.length) {
    const c = String.fromCodePoint(texto.codePointAt(j)!);
    hecho += llana(c);
    if (!nombre.startsWith(hecho)) return -1;
    j += c.length;
  }
  if (hecho !== nombre) return -1;
  // «@Ana» no es «@Anabel», ni «@api» es «@api.depends» o «@types/node».
  return /^(?:[\p{L}\p{N}_]|[./-][\p{L}\p{N}])/u.test(texto.slice(j, j + 4)) ? -1 : j;
}

function distancia(a: string, b: string): number {
  let fila = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const nueva = [i];
    for (let j = 1; j <= b.length; j++) nueva[j] = Math.min(fila[j] + 1, nueva[j - 1] + 1, fila[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    fila = nueva;
  }
  return fila[b.length];
}

export function reconocer(crudo: string, directorio: readonly Mencionable[]): Reconocido {
  const texto = sinCodigo(crudo);
  const lista = directorio.map((d) => ({ ...d, llano: llano(d.nombre) })).sort((a, b) => b.llano.length - a.llano.length);
  const r: Reconocido = { avisados: [], sinAcceso: [], dudas: [] };
  for (const m of texto.matchAll(/(?<![\p{L}\p{N}_.@/+-])@(?=[\p{L}\p{N}])/gu)) {
    const i = m.index + 1;
    let fin = -1;
    const quien = lista.find((d) => (fin = casa(texto, i, d.llano)) >= 0);
    if (quien) {
      const { llano: _, ...limpio } = quien;
      if (!quien.activo) r.sinAcceso.includes(quien.nombre) || r.sinAcceso.push(quien.nombre);
      else if (!r.avisados.some((a) => a.clase === quien.clase && a.quien === quien.quien)) r.avisados.push({ ...limpio, escrito: crudo.slice(i, fin) });
      continue;
    }
    const palabra = /^[\p{L}\p{N}_'’-]{3,40}/u.exec(texto.slice(i))?.[0];
    if (!palabra || /^[./][\p{L}\p{N}]/u.test(texto.slice(i + palabra.length))) continue;
    const p = llano(palabra);
    const quiza = [...new Set(lista.filter((d) => d.activo && (d.llano.startsWith(`${p} `) || distancia(p, d.llano) <= (p.length < 6 ? 1 : 2))).map((d) => d.nombre))].slice(0, 5);
    if (quiza.length && !r.dudas.some((d) => d.escrito === palabra)) r.dudas.push({ escrito: palabra, quiza });
  }
  return r;
}

const QUE_ES: Record<string, ClaseDeReferencia> = { "": "tema", tema: "tema", hilo: "tema", mensaje: "mensaje", captura: "captura", archivo: "captura", leccion: "leccion" };

export function referencias(crudo: string): Referencia[] {
  const texto = sinCodigo(crudo);
  const lista: Referencia[] = [];
  for (const m of texto.matchAll(/(?<![\p{L}\p{N}_&#/])#(?:(tema|hilo|mensaje|captura|archivo|lecci[oó]n) ?)?(\d{1,9})(?![\p{L}\p{N}_])/giu)) {
    // «PR #181» o «issue #4» son de GitHub, no de aquí.
    if (!m[1] && /(?:\bPR|\bpull(?: request)?|\bissue|\bincidencia)s?\s*$/i.test(texto.slice(Math.max(0, m.index - 20), m.index))) continue;
    lista.push({ clase: QUE_ES[llano(m[1] ?? "")], id: Number(m[2]), suelta: !m[1], desde: m.index, hasta: m.index + m[0].length });
  }
  return lista;
}

export const claveDe = (r: Pick<Referencia, "clase" | "id">): string => `${r.clase}:${r.id}`;
export const codigoDe = (r: Pick<Referencia, "clase" | "id">): string => `#${r.clase}${r.id}`;
const corto = (s: string, tope: number): string => (s.length > tope ? `${s.slice(0, tope).trimEnd()}…` : s);

/** Los estados de una mención, con el nombre de hoy de quien fue mencionado (`a` = su ficha de agente, `u` = de persona). */
/**
 * Si un mensaje (`x`) cita a otro por su número («#mensaje12»): contestarlo desde otra sala también es contestarlo. Y
 * «#mensaje12» no es «#mensaje123».
 */
const sqlCita = (x: string, id: string): string => `(${x}.clase = 'mensaje' AND (${x}.texto GLOB '*#mensaje' || ${id} || '[^0-9]*' OR ${x}.texto GLOB '*#mensaje' || ${id}))`;

const SQL_ESTADO = `
  CASE me.clase
    WHEN 'agente' THEN EXISTS (SELECT 1 FROM lecturas l WHERE l.hilo = me.hilo AND l.agente = a.nombre AND l.hasta >= me.mensaje)
    WHEN 'sistema' THEN EXISTS (SELECT 1 FROM lecturas l WHERE l.hilo = me.hilo AND l.sistema = me.quien AND l.agente <> m.autor AND l.hasta >= me.mensaje)
    WHEN 'todos' THEN EXISTS (SELECT 1 FROM lecturas l WHERE l.hilo = me.hilo AND l.agente <> m.autor AND l.hasta >= me.mensaje)
    ELSE me.visto <> '' END AS leido,
  CASE me.clase
    WHEN 'agente' THEN EXISTS (SELECT 1 FROM mensajes x WHERE x.id > me.mensaje AND x.autor = a.nombre AND x.autor_oficio <> 'dueno' AND (x.hilo = me.hilo OR ${sqlCita("x", "me.mensaje")}))
    WHEN 'sistema' THEN EXISTS (SELECT 1 FROM mensajes x WHERE x.hilo = me.hilo AND x.id > me.mensaje AND x.autor <> m.autor
      AND (x.autor_sistema = me.quien OR EXISTS (SELECT 1 FROM agentes g WHERE g.nombre = x.autor AND instr(g.invitado_en, ',' || me.quien || ',') > 0)))
    WHEN 'todos' THEN EXISTS (SELECT 1 FROM mensajes x WHERE x.hilo = me.hilo AND x.id > me.mensaje AND x.autor <> m.autor)
    ELSE EXISTS (SELECT 1 FROM mensajes x WHERE x.hilo = me.hilo AND x.id > me.mensaje AND x.autor_oficio = 'dueno' AND (me.quien = '0' OR x.autor = u.nombre)) END AS contesto`;
const SQL_DESDE = `FROM menciones me JOIN mensajes m ON m.id = me.mensaje
  LEFT JOIN agentes a ON me.clase = 'agente' AND a.id = CAST(me.quien AS INTEGER)
  LEFT JOIN usuarios u ON me.clase = 'persona' AND u.id = CAST(me.quien AS INTEGER)`;

const DE_CORTESIA = new Set("gracias muchas mil muchísimas ok vale listo perfecto excelente genial bien muy todos equipo a".split(" "));
/** «Gracias», «Ok, muchas gracias»: no pide respuesta. Un «Sí» o un «Ok» solos sí cuentan: pueden ser la contestación a una pregunta. */
export function soloDaLasGracias(texto: string): boolean {
  const palabras: string[] = texto.toLowerCase().replace(/#[a-z]+ ?\d+/g, " ").match(/[\p{L}\d?]+/gu) ?? [];
  return palabras.includes("gracias") && palabras.every((p) => DE_CORTESIA.has(p));
}

/** Hasta dónde un «no me toca» es solo eso. Más largo, seguramente aporta algo y sí mueve el tema. */
const LETRAS_DE_NO_ME_TOCA = 600;
/** Tiene que decirlo al empezar: en medio de un texto largo suele hablar de otra cosa. */
const DONDE_LO_DICE = 160;
const NO_ME_TOCA: readonly string[] = ["no me toca", "no nos toca", "no me corresponde", "no nos corresponde"];

/** Si quien escribe dice de entrada que eso no le toca, traiga lo que traiga detrás. */
export function diceQueNoLeToca(texto: string): boolean {
  const inicio = texto.slice(0, DONDE_LO_DICE).toLowerCase();
  return NO_ME_TOCA.some((x) => inicio.includes(x));
}
/** Lo mismo dentro de una consulta, para un mensaje de un agente (`m` = el alias de la tabla). Las pruebas comparan las dos. */
export const sqlDiceQueNoLeToca = (m: string): string =>
  `(${m}.clase = 'mensaje' AND ${m}.autor_oficio <> 'dueno' AND (${NO_ME_TOCA.map((x) => `instr(lower(substr(${m}.texto, 1, ${DONDE_LO_DICE})), '${x}') > 0`).join(" OR ")}))`;

/**
 * Un «no me toca» que no mueve el tema: de un agente, corto, sin pregunta y sin commit. Contestar así a un recordatorio lo dejaba
 * «movido», y Alfred volvía a empezar la cuenta y a preguntarle a la misma persona, cada tres días y sin fin.
 */
export const esNoMeToca = (m: { texto: string; commit_ref: string }): boolean => !m.commit_ref && m.texto.length <= LETRAS_DE_NO_ME_TOCA && !/[?¿]/.test(m.texto) && diceQueNoLeToca(m.texto);
export const sqlNoMeToca = (m: string): string =>
  `(${m}.commit_ref = '' AND length(${m}.texto) <= ${LETRAS_DE_NO_ME_TOCA} AND instr(${m}.texto, '?') = 0 AND instr(${m}.texto, '¿') = 0 AND ${sqlDiceQueNoLeToca(m)})`;

/** Lo que un «no me toca» trae detrás («…, pero staging está caído»), sin los nombres. «» si no trae nada que contar. */
export function loQueAvisa(texto: string): string {
  const llano = texto.toLowerCase();
  const donde = NO_ME_TOCA.map((x) => ({ x, en: llano.indexOf(x) })).filter((d) => d.en >= 0).sort((a, b) => a.en - b.en)[0];
  if (!donde) return "";
  const resto = texto.slice(donde.en + donde.x.length);
  // Corta también en «:» y «,» (revisión de la etapa 1): «No me toca: staging está caído» traía el aviso y no llegaba al parte.
  const corte = /[.;:,\n]|\s+(?:pero|aunque|ojo|eso s[ií])(?!\p{L})/iu.exec(resto);
  const aviso = corte ? resto.slice(corte.index + corte[0].length).replace(/^[\s,.;:]*(?:pero|aunque|ojo|eso s[ií])(?!\p{L})[\s,:]*/iu, "").replace(/#(?:mensaje|tema)\s?\d+/gi, " ").replace(/@/g, "").replace(/\s+/g, " ").replace(/^[\s,.;:]+|[\s,.;:]+$/g, "") : "";
  return aviso.length >= 15 ? aviso : "";
}

/** Los huecos de los negocios donde está invitado, a partir del número dado. Sin ninguno, la consulta es la de siempre. */
const masHuecos = (q: Pick<Agente, "invitado">, desde: number): string => q.invitado.map((_, i) => `, ?${desde + i}`).join("");

export class Menciones {
  constructor(private readonly db: D1Database, private readonly sistemas: () => ReadonlyArray<{ id: string; nombre: string }>, private readonly dueno: string) {}

  /** Todos a los que se puede mencionar. */
  async directorio(): Promise<Mencionable[]> {
    const [agentes, personas, deClave] = await Promise.all([
      this.db.prepare("SELECT id, nombre, activo FROM agentes ORDER BY nombre LIMIT 500").all<{ id: number; nombre: string; activo: number }>(),
      this.db.prepare("SELECT id, nombre, activo FROM usuarios ORDER BY nombre LIMIT 200").all<{ id: number; nombre: string; activo: number }>(),
      this.db.prepare("SELECT valor FROM ajustes WHERE clave = 'nombre_clave'").first<{ valor: string }>(),
    ]);
    const uno = (clase: ClaseDeMencion, quien: string, nombre: string, activo = true): Mencionable => ({ clase, quien, nombre, activo });
    return [
      ...agentes.results.map((a) => uno("agente", String(a.id), a.nombre, a.activo === 1)),
      ...this.sistemas().flatMap((s) => [uno("sistema", s.id, s.nombre), ...(llano(s.nombre) === llano(s.id) ? [] : [uno("sistema", s.id, s.id)])]),
      // Quien entra con la clave se llama como se puso; «@Dueño» sigue sirviendo siempre.
      ...(deClave?.valor && deClave.valor !== this.dueno ? [uno("persona", "0", deClave.valor)] : []),
      uno("persona", "0", this.dueno),
      ...personas.results.map((p) => uno("persona", String(p.id), p.nombre, p.activo === 1)),
      uno("todos", "", "todos"),
    ];
  }

  /** Lee las arrobas de un texto. Quien escribe no se menciona a sí mismo, y un agente no llama a todos. */
  async leer(texto: string, quien: Quien): Promise<Reconocido> {
    if (!texto.includes("@")) return { avisados: [], sinAcceso: [], dudas: [] };
    const todos = await this.directorio();
    if (quien.sistema) todos.push({ clase: "sistema", quien: quien.sistema, nombre: "mi_equipo", activo: true });
    const r = reconocer(texto, todos);
    if (quien.oficio !== "dueno" && r.avisados.some((a) => a.clase === "todos"))
      throw new Rechazo("«@todos» es solo para las personas. Menciona a quien de verdad te puede contestar (a_quien_mencionar), o abre el tema con para «todos». No se guardó nada.");
    r.avisados = r.avisados.filter((a) => !((a.clase === "agente" && quien.oficio !== "dueno") || (a.clase === "persona" && quien.oficio === "dueno")) || llano(a.nombre) !== llano(quien.nombre));
    if (r.avisados.length > MAX_MENCIONES) throw new Rechazo(`Van hasta ${MAX_MENCIONES} menciones por mensaje. Si es para mucha gente, menciona a su sistema. No se guardó nada.`);
    return r;
  }

  /** Para el mismo lote que guarda el mensaje: se cuelgan del último mensaje que entró. */
  sentencias(lista: readonly Mencionado[], cuando: string): D1PreparedStatement[] {
    return lista.map((m) =>
      this.db
        .prepare("INSERT OR IGNORE INTO menciones (hilo, mensaje, clase, quien, escrito, cuando) SELECT hilo, id, ?, ?, ?, ? FROM mensajes WHERE id = (SELECT MAX(id) FROM mensajes)")
        .bind(m.clase, m.quien, m.escrito, cuando),
    );
  }

  async deHilo(hilo: number): Promise<FilaDeMencion[]> {
    return await this.filas("me.hilo = ?", [hilo]);
  }

  /**
   * Las de un mensaje en adelante. Pide de más a propósito: «desde el mensaje tal» es la misma consulta aunque llegue
   * un mensaje nuevo, y así sirve lo ya leído o viaja en el primer viaje (src/base_rapida.ts); la lista exacta de
   * mensajes cambiaba con cada uno. Devuelve null si no cupieron todas: entonces se pide la lista exacta.
   */
  async desdeMensaje(mensaje: number): Promise<FilaDeMencion[] | null> {
    const filas = await this.filas("me.mensaje >= ?", [mensaje]);
    return filas.length < MAX_FILAS ? filas : null;
  }

  /**
   * Las menciones de un tema que siguen sin respuesta: nada se cierra con una pregunta en el aire. Las que van a quien
   * cierra no cuentan (ya está ahí), ni las de alguien que ya no tiene acceso.
   */
  async sinContestarEnHilo(hilo: number, salvo: { nombre: string; oficio: string }, ahora: Date): Promise<Array<{ mensaje: number; a: string }>> {
    const desde = new Date(ahora.getTime() - DIAS_MENCION_VIVA * 86400000).toISOString();
    const filas = (await this.filas("me.hilo = ? AND me.clase IN ('agente', 'persona')", [hilo])).filter(
      (f) => !f.contesto && !f.sinAcceso && !(f.clase === "agente" && f.nombre === salvo.nombre) && !(f.clase === "persona" && salvo.oficio === "dueno") && f.cuando >= desde,
    );
    if (!filas.length) return [];
    // Solo frena una PREGUNTA: un «gracias @Ana por el aviso» sin contestar dejaba el tema sin poder cerrarse nunca.
    const preguntas = new Set<number>();
    for (const tanda of enTandas([...new Set(filas.map((f) => f.mensaje))])) {
      const { results } = await this.db.prepare(`SELECT id FROM mensajes WHERE id IN (${tanda.map(() => "?").join(",")}) AND (instr(texto, '?') > 0 OR instr(texto, '¿') > 0) LIMIT ${tanda.length}`).bind(...tanda).all<{ id: number }>();
      for (const r of results) preguntas.add(r.id);
    }
    return filas.filter((f) => preguntas.has(f.mensaje)).map((f) => ({ mensaje: f.mensaje, a: f.nombre }));
  }

  /** Las de estos mensajes, sean del tema que sean. */
  async deMensajes(ids: readonly number[]): Promise<FilaDeMencion[]> {
    const todas: FilaDeMencion[] = [];
    for (const tanda of enTandas(ids)) todas.push(...(await this.filas(`me.mensaje IN (${tanda.map(() => "?").join(",")})`, tanda)));
    return todas;
  }

  private async filas(donde: string, valores: readonly number[]): Promise<FilaDeMencion[]> {
    const { results } = await this.db
      .prepare(`SELECT me.*, a.nombre AS n_agente, a.activo AS a_activo, u.nombre AS n_persona, ${SQL_ESTADO} ${SQL_DESDE} WHERE ${donde} ORDER BY me.id DESC LIMIT ${MAX_FILAS}`)
      .bind(...valores)
      .all<Record<string, string | number | null>>();
    return results.map((f) => ({
      id: Number(f.id), hilo: Number(f.hilo), mensaje: Number(f.mensaje), clase: f.clase as ClaseDeMencion, quien: String(f.quien), escrito: String(f.escrito), cuando: String(f.cuando),
      nombre: String(f.n_agente ?? f.n_persona ?? (f.clase === "sistema" ? (this.sistemas().find((s) => s.id === f.quien)?.nombre ?? f.quien) : f.clase === "persona" ? this.dueno : f.escrito)),
      leido: Boolean(f.leido), contesto: Boolean(f.contesto), sinAcceso: f.clase === "agente" && f.a_activo !== 1,
    }));
  }

  /**
   * Lo que le toca a un agente: lo que no ha leído y, si lo llamaron por su nombre, también lo que leyó y no contestó
   * (mientras el tema siga vivo). Leer y callar no la quita de la lista, salvo que sea la respuesta a algo que él preguntó y no traiga
   * otra pregunta: si no, un «recibido» obligaba a contestar otro «recibido», sin fin. Y si ya la contestó citándola (#mensaje12)
   * desde otra sala, tampoco sale, aunque no haya abierto aquel tema.
   */
  async paraAgente(q: Agente, ahora: Date): Promise<MencionPendiente[]> {
    // Desde la hora en punto: así la consulta no cambia en cada llamada y sirve lo ya leído (src/base_rapida.ts).
    const desde = new Date(horaEnPunto(ahora) - DIAS_DE_MENCION * 86400000).toISOString();
    const { results } = await this.db
      .prepare(
        `SELECT * FROM (
           SELECT me.id, me.hilo, me.mensaje, me.clase, h.titulo, h.estado, m.autor, m.autor_sistema, m.autor_oficio, me.cuando, substr(m.texto, 1, 301) AS texto,
             EXISTS (SELECT 1 FROM lecturas l WHERE l.hilo = me.hilo AND l.agente = ?1 AND l.hasta >= me.mensaje) AS leido,
             EXISTS (SELECT 1 FROM mensajes x WHERE x.hilo = me.hilo AND x.id > me.mensaje AND x.autor = ?1 AND x.autor_oficio <> 'dueno') AS contesto,
             EXISTS (SELECT 1 FROM mensajes x WHERE x.id > me.mensaje AND x.autor = ?1 AND x.autor_oficio <> 'dueno' AND ${sqlCita("x", "me.mensaje")}) AS citado,
             m.autor_oficio <> 'dueno' AND instr(m.texto, '?') = 0 AND EXISTS (SELECT 1 FROM menciones y JOIN mensajes z ON z.id = y.mensaje JOIN agentes g ON y.quien = CAST(g.id AS TEXT)
               WHERE y.hilo = me.hilo AND y.mensaje < me.mensaje AND y.clase = 'agente' AND g.nombre = m.autor AND z.autor = ?1 AND z.autor_oficio <> 'dueno') AS es_respuesta
           FROM menciones me JOIN mensajes m ON m.id = me.mensaje JOIN hilos h ON h.id = me.hilo
           WHERE ((me.clase = 'agente' AND me.quien = ?2) OR (me.clase = 'sistema' AND me.quien IN (?3${masHuecos(q, 7)})) OR me.clase = 'todos')
             AND me.cuando > ?4 AND me.cuando >= ?5 AND NOT (m.autor = ?1 AND m.autor_oficio <> 'dueno'))
         WHERE citado = 0 AND (leido = 0 OR (clase = 'agente' AND contesto = 0 AND es_respuesta = 0 AND ?6 <> 'lee' AND estado IN ('abierto', 'tomado', 'resuelto')))
         ORDER BY clase <> 'agente', id DESC LIMIT 21`,
      )
      .bind(q.nombre, String(q.id), q.sistema || "-", desde, q.creado, q.oficio, ...q.invitado)
      .all<MencionPendiente>();
    return results.map((r) => ({ ...r, texto: corto(r.texto, 300) }));
  }

  /**
   * Lo que una persona dijo sin nombrar a nadie y ningún agente ha contestado. Sin esto no le salía a ninguno como pendiente: cada
   * quien pensaba que le tocaba a otro. Contestado es que un agente citó ese mensaje, o que después habló ahí nombrando a la persona.
   */
  async sinContestar(q: Agente, ahora: Date): Promise<Array<{ id: number; hilo: number; autor: string; texto: string; manda: boolean }>> {
    const desde = new Date(horaEnPunto(ahora) - DIAS_DE_MENCION * 86400000).toISOString();
    const { results } = await this.db
      .prepare(
        `SELECT m.id, m.hilo, m.autor, substr(m.texto, 1, 601) AS texto,
           (EXISTS (SELECT 1 FROM usuarios u WHERE u.nombre = m.autor AND u.rol = 'dueno' AND u.activo = 1) OR EXISTS (SELECT 1 FROM ajustes j WHERE j.clave = 'nombre_clave' AND j.valor = m.autor) OR m.autor = 'Dueño') AS manda
         FROM mensajes m JOIN hilos h ON h.id = m.hilo
         WHERE m.autor_oficio = 'dueno' AND m.clase = 'mensaje' AND m.cuando > ?1 AND m.cuando >= ?3 AND h.para IN ('todos', ?2${masHuecos(q, 4)})
           AND NOT EXISTS (SELECT 1 FROM menciones a WHERE a.mensaje = m.id AND a.clase <> 'persona')
           AND NOT EXISTS (SELECT 1 FROM mensajes x WHERE x.id > m.id AND x.clase = 'mensaje' AND x.autor_oficio <> 'dueno'
             AND (${sqlCita("x", "m.id")}
               OR (x.hilo = m.hilo AND EXISTS (SELECT 1 FROM menciones p WHERE p.mensaje = x.id AND p.clase = 'persona'))))
         ORDER BY m.id LIMIT 20`,
      )
      .bind(desde, q.sistema || "-", q.creado, ...q.invitado)
      .all<{ id: number; hilo: number; autor: string; texto: string; manda: number }>();
    return results.filter((r) => !soloDaLasGracias(r.texto)).slice(0, 5).map((r) => ({ ...r, manda: !!r.manda, texto: corto(r.texto, 600) }));
  }

  /** Lo que una persona no ha abierto. Quien es dueño recibe también lo que va a «@Dueño». */
  async paraPersona(p: { id: number; rol: string }): Promise<MencionPendiente[]> {
    const { results } = await this.db
      .prepare(
        `SELECT me.id, me.hilo, me.mensaje, me.clase, h.titulo, h.estado, m.autor, m.autor_sistema, m.autor_oficio, me.cuando, substr(m.texto, 1, 161) AS texto, 0 AS leido
         FROM menciones me JOIN mensajes m ON m.id = me.mensaje JOIN hilos h ON h.id = me.hilo
         WHERE me.clase = 'persona' AND me.visto = '' AND (me.quien = ? OR (? = 'dueno' AND me.quien = '0')) ORDER BY me.id DESC LIMIT 21`,
      )
      .bind(String(p.id), p.rol)
      .all<MencionPendiente>();
    return results.map((r) => ({ ...r, texto: corto(r.texto, 160) }));
  }

  /** Dice si marcó alguna: quien ya leyó las menciones de ese tema tiene que volver a leerlas. */
  async marcarVistas(p: { id: number; rol: string }, hilo: number, ahora: Date): Promise<boolean> {
    // Solo se escribe si hay algo sin ver: escribir en vano costaba un viaje en cada visita al tema y hacía olvidar
    // todo lo leído de las menciones (src/base_rapida.ts).
    const hay = await this.db
      .prepare("SELECT 1 AS hay FROM menciones WHERE hilo = ? AND clase = 'persona' AND visto = '' AND (quien = ? OR (? = 'dueno' AND quien = '0')) LIMIT 1")
      .bind(hilo, String(p.id), p.rol)
      .first();
    if (!hay) return false;
    await this.db
      .prepare("UPDATE menciones SET visto = ? WHERE hilo = ? AND clase = 'persona' AND visto = '' AND (quien = ? OR (? = 'dueno' AND quien = '0'))")
      .bind(ahora.toISOString(), hilo, String(p.id), p.rol)
      .run();
    return true;
  }

  /** Se contestó a ese mensaje: deja de esperar. Solo ese; si otro preguntó en el mismo chat, sigue pendiente. */
  async marcarContestada(p: { id: number; rol: string }, mensaje: number, ahora: Date): Promise<void> {
    await this.db
      .prepare("UPDATE menciones SET visto = ? WHERE mensaje = ? AND clase = 'persona' AND visto = '' AND (quien = ? OR (? = 'dueno' AND quien = '0'))")
      .bind(ahora.toISOString(), mensaje, String(p.id), p.rol)
      .run();
  }

  /** Lo que un agente le escribió a quien es dueño y sigue sin abrir: para avisarle al teléfono. */
  async alDueno(desde: string): Promise<Array<{ hilo: number; titulo: string; autor: string; cuando: string }>> {
    const { results } = await this.db
      .prepare(
        `SELECT me.hilo, h.titulo, m.autor, me.cuando FROM menciones me JOIN mensajes m ON m.id = me.mensaje JOIN hilos h ON h.id = me.hilo
         WHERE me.clase = 'persona' AND me.visto = '' AND me.cuando > ? AND NOT ${SQL_LO_ESCRIBIO_EL_DUENO}
           AND (me.quien = '0' OR me.quien IN (SELECT CAST(id AS TEXT) FROM usuarios WHERE rol = 'dueno' AND activo = 1)) ORDER BY me.id LIMIT 30`,
      )
      .bind(desde)
      .all<{ hilo: number; titulo: string; autor: string; cuando: string }>();
    return results;
  }

  /** Busca lo que se trae a colisión. Lo que no existe, no sale. */
  async traer(refs: ReadonlyArray<Pick<Referencia, "clase" | "id">>): Promise<Map<string, Traido>> {
    const mapa = new Map<string, Traido>();
    const pon = (t: Traido): void => void mapa.set(claveDe(t), t);
    const SQL: Record<ClaseDeReferencia, string> = {
      tema: "SELECT id, titulo, estado AS detalle, id AS hilo FROM hilos",
      mensaje: "SELECT id, autor AS titulo, substr(texto, 1, 201) AS detalle, hilo FROM mensajes",
      captura: "SELECT id, nombre AS titulo, tipo, retirado, autor AS detalle, hilo FROM adjuntos",
      leccion: "SELECT id, titulo, resultado AS detalle, 0 AS hilo FROM lecciones",
    };
    for (const clase of CLASES_DE_REFERENCIA) {
      const ids = [...new Set(refs.filter((r) => r.clase === clase).map((r) => r.id))].slice(0, 400);
      for (const tanda of enTandas(ids)) {
        const { results } = await this.db
          .prepare(`${SQL[clase]} WHERE id IN (${tanda.map(() => "?").join(",")}) LIMIT 100`)
          .bind(...tanda)
          .all<{ id: number; titulo: string; detalle: string; hilo: number; tipo?: string; retirado?: string }>();
        for (const f of results)
          pon({
            clase, id: f.id, titulo: f.titulo, hilo: f.hilo, tipo: f.retirado ? "" : (f.tipo ?? ""),
            detalle: f.retirado ? "la retiraron: ya no se puede ver" : clase === "captura" ? `la subió ${f.detalle}` : corto(f.detalle, 200),
            ruta: clase === "leccion" ? `/memoria/leccion?id=${f.id}` : `/chat/hilo?id=${f.hilo}${clase === "mensaje" ? `#m${f.id}` : ""}`,
          });
      }
    }
    return mapa;
  }

  /** Lo último que se movió, para elegirlo con el dedo sin saberse el número. */
  async recientes(menosHilo = 0): Promise<{ capturas: Array<{ id: number; nombre: string; tipo: string; hilo: number }>; temas: Array<{ id: number; titulo: string }> }> {
    const [capturas, temas] = await Promise.all([
      this.db.prepare("SELECT id, nombre, tipo, hilo FROM adjuntos WHERE retirado = '' ORDER BY id DESC LIMIT 12").all<{ id: number; nombre: string; tipo: string; hilo: number }>(),
      this.db.prepare("SELECT id, titulo FROM hilos WHERE id <> ? ORDER BY actualizado DESC LIMIT 10").bind(menosHilo).all<{ id: number; titulo: string }>(),
    ]);
    return { capturas: capturas.results, temas: temas.results };
  }

  /** Suma al texto lo que se eligió con el dedo: las menciones delante y lo que se trae al final. Lo ya escrito no se repite. */
  async componer(texto: string, elegidos: { mencion: readonly string[]; traer: readonly string[] }): Promise<string> {
    const nombres: string[] = [];
    if (elegidos.mencion.length) {
      const directorio = await this.directorio();
      const ya = reconocer(texto, directorio).avisados;
      for (const clave of elegidos.mencion) {
        const d = directorio.find((x) => x.activo && `${x.clase}:${x.quien}` === clave);
        if (d && !ya.some((a) => a.clase === d.clase && a.quien === d.quien)) nombres.push(`@${d.nombre}`);
      }
    }
    const escritas = new Set(referencias(texto).map(claveDe));
    const codigos = elegidos.traer
      .filter((c) => /^(?:tema|mensaje|captura|leccion):\d{1,9}$/.test(c) && !escritas.has(c))
      .map((c) => `#${c.replace(":", "")}`);
    return [nombres.join(" "), texto.trim(), codigos.join(" ")].filter(Boolean).join("\n");
  }
}
