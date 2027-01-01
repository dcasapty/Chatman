/**
 * Lo que un agente le pide decidir a la persona dueña: «a Chatman le falta tal cosa», «esta herramienta no le sirve a mi
 * cliente, pero tal otra sí», o un permiso. La persona contesta con un toque: sí, no, u otra cosa con sus palabras.
 *
 * Reglas que cumple el servidor, no la buena voluntad del agente:
 *  - Decide solo quien tiene rol de dueño, y un «sí» NO ejecuta nada: deja escrito el permiso, hasta dónde llega
 *    (`alcance`) y en qué negocio. Le vuelve a salir al agente en cada visita hasta que cuenta cómo quedó.
 *  - Pocas a la vez (por agente y en total): al dueño no se le llena de preguntas.
 *  - Un título repetido devuelve la que ya existe; un «no» cierra ese título por un tiempo; «otro» se vuelve a proponer ya cambiado.
 *    («Después» se dejó de ofrecer el 2026-12-31: lo que quedó así vuelve solo.)
 *  - Todo texto pasa por el limpiador, y la decisión la escribe Chatman, nunca un agente.
 */
import { esDeLaCasa, type Quien } from "./chat";
import { ID_DE_CHATMAN } from "./tipos";
import { limpiar } from "./limpiador";
import { Rechazo } from "./rechazo";
import { tituloLlano } from "./texto";

export const CLASES_DE_PROPUESTA = ["chatman", "no_me_sirve", "permiso"] as const;
export type ClaseDePropuesta = (typeof CLASES_DE_PROPUESTA)[number];
export const NOMBRE_DE_CLASE_DE_PROPUESTA: Record<ClaseDePropuesta, string> = {
  chatman: "Para mejorar Chatman", no_me_sirve: "No le sirve a su cliente", permiso: "Pide permiso",
};
/** Si lo que se aprueba se puede deshacer. Lo dice el agente; en el panel sale como dicho por él. */
export const VUELTAS = ["facil", "cuesta", "no"] as const;
export type Vuelta = (typeof VUELTAS)[number];
/** Hasta dónde llega el «sí». Cada uno incluye a los de antes: con uno solo alcanza para todo el camino. */
export const ALCANCES = ["hacer", "unir", "staging", "produccion"] as const;
/** Lo «ya dicho en sesión» no gasta los cupos de siempre, pero tampoco llena la pantalla: estas por agente, sin decidir. */
export const CUPO_DE_DICHAS = 3;
export type Alcance = (typeof ALCANCES)[number];
/** En palabras de quien aprueba. */
export const NOMBRE_DE_ALCANCE: Record<Alcance, string> = {
  hacer: "Que lo programe. No se une ni se publica todavía",
  unir: "Que lo programe y lo una al código principal. No se publica todavía",
  staging: "Que lo programe, lo una y lo ponga en la versión de prueba",
  produccion: "Que lo programe, lo una y lo publique en vivo",
};
const HASTA: Record<Alcance, string> = {
  hacer: "programarlo en tu rama. Unirlo o publicarlo pide otro sí",
  unir: "programarlo y UNIRLO a la rama principal, con las pruebas en verde. Publicarlo pide otro sí; si en ese repositorio unir ya publica solo, detente antes de unir y pídelo",
  staging: "programarlo, unirlo y publicarlo en STAGING, con las pruebas en verde. Producción pide otro sí",
  produccion: "programarlo, unirlo y PUBLICARLO EN PRODUCCIÓN, con las pruebas en verde",
};
export const SALIDAS = ["bien", "mal"] as const;
export type Salida = (typeof SALIDAS)[number];
/** «Otro» lleva siempre lo que escribió: ni sí ni no, su propia respuesta. */
export const RESPUESTAS = ["si", "no", "otro"] as const;
export type Respuesta = (typeof RESPUESTAS)[number];
export const MAX_ABIERTAS_POR_AGENTE = 3;
export const MAX_ABIERTAS_EN_TOTAL = 10;
export const DIAS_DE_UN_NO = 30;

export interface Propuesta {
  id: number;
  clase: ClaseDePropuesta;
  titulo: string;
  titulo_llano: string;
  pregunta: string;
  motivo: string;
  pieza: string;
  autor: string;
  autor_sistema: string;
  /** «retirada»: el propio agente la quitó antes de que se decidiera (migración 0057). */
  estado: "espera" | Respuesta | "despues" | "retirada";
  decidio: string;
  creado: string;
  decidido: string;
  vuelve: string;
  /** Las tres llegaron en la migración 0021: una fila recordada de antes puede no traerlas. */
  efecto?: string;
  vuelta?: Vuelta | "";
  antes?: Respuesta | "despues" | "";
  /** De la migración 0037. Sin alcance: el agente no lo dijo, y vale solo lo que dice la pregunta. */
  alcance?: Alcance | "";
  negocio?: string;
  salio?: Salida | "";
  resultado?: string;
  /** Por qué la retiró el agente (estado «retirada»); y lo que la persona dueña propone en su lugar al contestar. Migración 0057. */
  retiro?: string;
  nota_dueno?: string;
  hecho?: string;
  /** La última vez que `mi_turno` se la entregó al agente, ya aprobada. */
  entregada?: string;
  /** De la migración 0054: qué sesión la está haciendo. La clave solo la tiene esa sesión; nunca se enseña en el panel. */
  tomada_por?: string;
  tomada_hasta?: string;
  tomada_clave?: string;
  /** De la migración 0055: 1 si el agente apuntó que la persona dueña ya le dio el sí en su sesión (sigue sin decidir). */
  dicho_en_sesion?: number;
  /** Con qué se hizo: el cambio (PR) y su commit. En Chatman, «bien» los exige. */
  cambio?: string;
  commit_ref?: string;
}

export const ES_COMMIT = /^[0-9a-f]{7,40}$/i;

/** Cuánto dura «la tomo yo» en una propuesta: lo mismo que en un tema. Pasado el plazo, otra sesión la puede tomar. */
export const HORAS_DE_UNA_TOMA = 4;
/** Alguien la tiene tomada y el plazo no venció. */
export const laTiene = (p: Pick<Propuesta, "tomada_por" | "tomada_hasta">, ahora: Date): boolean => !!p.tomada_por && (p.tomada_hasta ?? "") > ahora.toISOString();
export const minutosQueQuedan = (p: Pick<Propuesta, "tomada_hasta">, ahora: Date): number => Math.max(1, Math.round((Date.parse(p.tomada_hasta ?? "") - ahora.getTime()) / 60000));
/** Seis letras y números que se leen sin confundirse: no es un secreto de seguridad, es la seña de una sesión. */
export function claveDeToma(): string {
  const letras = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => letras[b % letras.length]).join("");
}

/** Ya tiene el sí y falta que alguien lo haga (o salió mal y hay que volver). */
export const enCamino = (p: Propuesta): boolean => p.estado === "si" && p.salio !== "bien";

function campo(crudo: unknown, que: string, minimo: number, maximo: number): string {
  const t = typeof crudo === "string" ? crudo.trim() : "";
  if (t.length < minimo) throw new Rechazo(minimo ? `Falta ${que}, o es muy corto. No se guardó nada.` : "");
  if (t.length > maximo) throw new Rechazo(`${que[0].toUpperCase()}${que.slice(1)} pasa de ${maximo} caracteres (tiene ${t.length}). Resúmelo: no se guardó nada.`);
  return limpiar(t).texto;
}

/** Cómo le queda escrita una decisión a quien la lee. La frase es de Chatman. */
/** Para pegar una frase del agente dentro de otra sin que queden dos puntos seguidos. */
export const sinPuntoFinal = (t: string): string => t.trim().replace(/[.。]+$/, "");

export function fraseDeDecision(p: Propuesta): string {
  const dia = p.decidido.slice(0, 10);
  const nota = p.nota_dueno ? ` Lo que propone en su lugar, con sus palabras: «${p.nota_dueno}».` : "";
  if (p.estado === "retirada") return `RETIRADA · ${p.autor} la retiró el ${dia}${p.retiro ? `: ${sinPuntoFinal(p.retiro)}` : ""}. Ya no espera respuesta; si hace falta otra vez, se propone de nuevo.`;
  if (p.antes === "si" && (p.estado === "no" || p.estado === "despues"))
    return `${p.estado === "no" ? "NO" : "DESPUÉS"} · ${p.decidio} cambió de opinión el ${dia}: antes había dicho que sí.${nota} Si no empezaste, no lo hagas. Si ya empezaste, detente y cuenta en el chat hasta dónde llegaste; no deshagas nada por tu cuenta.`;
  if (p.estado === "otro") {
    const hecho = p.salio === "bien" ? ` YA ESTÁ HECHO: ${p.resultado}` : "";
    return `OTRO · ${p.decidio}, la persona dueña, contestó el ${dia} con sus palabras: «${p.nota_dueno}».${p.antes === "si" ? " Antes había dicho que sí: si ya empezaste, detente y mira si cuadra con esto." : ""}${hecho || ` Eso es lo que decide, no lo que decía la pregunta. Si ahí dice que sí con una condición, vale como un SÍ con esa condición: hazlo y cuéntalo con informar_resultado${p.negocio === ID_DE_CHATMAN ? " (para publicar Chatman hace falta un SÍ tocado: proponlo otra vez, ya con la condición)" : ""}. Si pide un cambio, cámbialo y proponlo de nuevo ya así. Si pregunta algo, contéstale en el chat. Si dice que esperes, espera. Si no te queda claro, pregúntale: no lo supongas.`}`;
  }
  if (p.estado === "si") {
    const vale = `SÍ · lo aprobó ${p.decidio}, la persona dueña, el ${dia}. Vale igual que si te lo escribiera en tu propia sesión: no se lo vuelvas a preguntar.`;
    const donde = p.negocio ? ` en «${p.negocio}»` : "";
    const hasta = p.alcance
      ? ` Autoriza${donde} lo que dice la pregunta, hasta ${HASTA[p.alcance]}. Si encuentras algo que la pregunta no decía, eso no está aprobado: pregunta.`
      : " Autoriza justo lo que dice la pregunta. Publicar en vivo el sistema de un negocio pide su «sí» aparte, salvo que la pregunta dijera exactamente eso.";
    const chatman = p.negocio === ID_DE_CHATMAN ? " En Chatman se une con la revisión de otro agente, y lo publica quien lo lleva." : "";
    if (p.salio === "bien") return `${vale} YA ESTÁ HECHO: ${p.resultado}`;
    // Lo que escribió junto al sí puede ser una condición: si no se le dice al agente, trabaja sin saberla.
    const conNota = p.nota_dueno ? ` Junto al sí escribió: «${p.nota_dueno}». Es parte de la decisión: cúmplelo y, si no cuadra con la pregunta, pregunta antes de hacerlo.` : "";
    return `${vale}${conNota}${hasta}${chatman}${p.salio === "mal" ? ` El último intento salió mal: ${p.resultado}` : ""} Al terminar, cuéntalo con informar_resultado.`;
  }
  if (p.estado === "no") return `NO · lo decidió ${p.decidio} el ${dia}.${nota} No lo hagas ni lo vuelvas a proponer con otras palabras${p.nota_dueno ? "; si propones algo, que sea lo que ella dice" : ""}.`;
  if (p.estado === "despues") return `DESPUÉS · ${p.decidio} lo dejó para más adelante el ${dia}.${nota} No lo hagas todavía; vuelve a salirle sola.`;
  if (p.dicho_en_sesion) return "SIN DECIDIR · apuntaste que la persona dueña ya te dio el sí en tu sesión; aquí sigue SIN DECIDIR hasta que lo toque. No lo hagas todavía.";
  return "SIN DECIDIR · todavía no hay respuesta. No lo hagas.";
}

export class Propuestas {
  constructor(private readonly db: D1Database) {}

  /** «Después» vuelve sola cuando se cumple su plazo. Lo corre la revisión de cada hora y todo lo que escribe. */
  async despertar(ahora: Date): Promise<void> {
    // Primero se mira si hay alguna cumplida (una lectura que casi siempre ya está recordada): escribir sin nada que
    // cambiar costaba un viaje a la base en cada visita y hacía olvidar todo lo leído de esta tabla.
    const proxima = await this.db.prepare("SELECT vuelve FROM propuestas WHERE estado = 'despues' AND vuelve <> '' ORDER BY vuelve LIMIT 1").first<{ vuelve: string }>();
    if (!proxima || proxima.vuelve > ahora.toISOString()) return;
    await this.db.prepare("UPDATE propuestas SET estado = 'espera', decidio = '', decidido = '', vuelve = '' WHERE estado = 'despues' AND vuelve <> '' AND vuelve <= ?").bind(ahora.toISOString()).run();
  }

  async una(id: number): Promise<Propuesta | null> {
    return Number.isInteger(id) && id > 0 ? await this.db.prepare("SELECT * FROM propuestas WHERE id = ?").bind(id).first<Propuesta>() : null;
  }

  /** Las que esperan respuesta, la más vieja primero (así el dueño ve una a la vez y en orden). */
  async enEspera(ahora: Date, limite = MAX_ABIERTAS_EN_TOTAL): Promise<Propuesta[]> {
    // Una sola consulta (Inicio la hace en cada visita): un «después» ya cumplido cuenta como en espera aunque la
    // revisión de cada hora todavía no lo haya despertado.
    // La hora se compara aquí y no en la consulta: con la hora dentro, la consulta era distinta en cada visita y nunca
    // servía lo ya leído (src/base_rapida.ts).
    const { results: todas } = await this.db.prepare("SELECT * FROM propuestas WHERE estado = 'espera' OR (estado = 'despues' AND vuelve <> '') ORDER BY id LIMIT 500").all<Propuesta>();
    const hasta = ahora.toISOString();
    const results = todas.filter((p) => p.estado === "espera" || p.vuelve <= hasta).slice(0, limite);
    return results.map((p) => (p.estado === "espera" ? p : { ...p, estado: "espera", decidio: "", decidido: "", vuelve: "" }));
  }

  /** Las últimas, para dibujar: no despierta las de «después» (eso lo hace cada hora), así cabe en un solo viaje con lo demás. */
  async recientes(limite = 60): Promise<Propuesta[]> {
    return (await this.db.prepare("SELECT * FROM propuestas ORDER BY id DESC LIMIT ?").bind(limite).all<Propuesta>()).results;
  }

  /** Las últimas, decididas o no, la más nueva primero. */
  async ultimas(ahora: Date, limite = 40): Promise<Propuesta[]> {
    await this.despertar(ahora);
    return (await this.db.prepare("SELECT * FROM propuestas ORDER BY id DESC LIMIT ?").bind(limite).all<Propuesta>()).results;
  }

  async proponer(quien: Quien, d: { clase: unknown; titulo: unknown; pregunta: unknown; motivo: unknown; pieza?: unknown; efecto: unknown; vuelta: unknown; alcance?: unknown; negocio?: unknown; yaMeLoDijo?: unknown }, ahora: Date): Promise<{ propuesta: Propuesta; nueva: boolean }> {
    if (quien.oficio === "dueno" || quien.oficio === "lee") throw new Rechazo("Proponerle algo a la persona dueña lo hace un agente que escribe.");
    if (!(CLASES_DE_PROPUESTA as readonly unknown[]).includes(d.clase)) throw new Rechazo(`La clase es una de: ${CLASES_DE_PROPUESTA.join(", ")}.`);
    const clase = d.clase as ClaseDePropuesta;
    const titulo = campo(d.titulo, "el título", 8, 100);
    const pregunta = campo(d.pregunta, "la pregunta", 12, 300);
    const motivo = campo(d.motivo, "el motivo", 20, 700);
    const efecto = campo(d.efecto, "qué pasa si dice que sí («si_dice_que_si»)", 12, 240);
    if (!(VUELTAS as readonly unknown[]).includes(d.vuelta)) throw new Rechazo(`Falta «se_puede_deshacer»: es uno de ${VUELTAS.join(", ")}. Si no lo sabes, averígualo antes de pedir permiso. No se guardó nada.`);
    const pieza = campo(d.pieza ?? "", "la pieza", 0, 80);
    if (clase === "no_me_sirve" && !pieza) throw new Rechazo("Di en «pieza» el nombre técnico de la herramienta o el módulo que no le sirve a tu cliente.");
    if (clase === "no_me_sirve" && !quien.sistema) throw new Rechazo("Tu llave no es de ningún sistema: no puedes hablar por un cliente.");
    const alcance = d.alcance === undefined || d.alcance === "" ? "" : d.alcance;
    if (alcance && !(ALCANCES as readonly unknown[]).includes(alcance)) throw new Rechazo(`El alcance es uno de: ${ALCANCES.join(", ")}. No se guardó nada.`);
    const negocio = typeof d.negocio === "string" && d.negocio ? d.negocio : clase === "chatman" ? ID_DE_CHATMAN : quien.sistema;
    // Nadie pide permiso para tocar un negocio donde no está. Lo de Chatman lo puede pedir cualquiera.
    if (negocio !== ID_DE_CHATMAN && negocio && !esDeLaCasa(quien, negocio)) throw new Rechazo(`No participas en «${negocio}». Cuéntaselo a su equipo en el chat, o pídelo para el tuyo.`);
    const dicho = d.yaMeLoDijo === true;
    if (dicho && negocio !== ID_DE_CHATMAN) throw new Rechazo("«ya_me_lo_dijo» es solo para cambios de Chatman: el sí de tu negocio se pide aquí de verdad. No se guardó nada.");
    const llano = tituloLlano(titulo);
    if (!llano) throw new Rechazo("El título necesita letras.");
    await this.despertar(ahora);
    const cuando = ahora.toISOString();
    const ya = await this.db.prepare("SELECT * FROM propuestas WHERE titulo_llano = ? ORDER BY id DESC LIMIT 1").bind(llano).first<Propuesta>();
    if (ya) {
      if (ya.estado === "espera" || ya.estado === "despues") return { propuesta: ya, nueva: false };
      if (ya.estado === "si" && ya.salio !== "bien") return { propuesta: ya, nueva: false };
      // Un sí ya cumplido se gastó: pedir lo mismo otra vez es otro permiso, no aquel. Un NO sí se respeta unos días.
      // Lo retirado y lo contestado con «otro» sí se vuelve a proponer: para eso se contestó así.
      if (ya.estado === "no" && ya.decidido > new Date(ahora.getTime() - DIAS_DE_UN_NO * 86400000).toISOString())
        throw new Rechazo(`Eso ya se propuso (#${ya.id}) y la respuesta fue NO el ${ya.decidido.slice(0, 10)}. No se vuelve a proponer hasta pasados ${DIAS_DE_UN_NO} días. Si algo cambió de verdad, cuéntalo en el chat.`);
    }
    const [mias, todas, dichas] = await Promise.all([
      // Lo que la persona ya dijo en una sesión no gasta cupo: solo espera su toque. Pero tiene el suyo, pequeño (revisión de la etapa 3).
      this.db.prepare("SELECT COUNT(*) AS n FROM propuestas WHERE autor = ? AND estado IN ('espera', 'despues') AND dicho_en_sesion = 0").bind(quien.nombre).first<{ n: number }>(),
      this.db.prepare("SELECT COUNT(*) AS n FROM propuestas WHERE estado = 'espera' AND dicho_en_sesion = 0").first<{ n: number }>(),
      this.db.prepare("SELECT COUNT(*) AS n FROM propuestas WHERE autor = ? AND estado IN ('espera', 'despues') AND dicho_en_sesion = 1").bind(quien.nombre).first<{ n: number }>(),
    ]);
    if (dicho && (dichas?.n ?? 0) >= CUPO_DE_DICHAS) throw new Rechazo(`Ya apuntaste ${CUPO_DE_DICHAS} síes «dichos en tu sesión» que la persona dueña no ha tocado. No se apunta otro hasta que toque alguno (ver_decisiones): si de verdad te los dio, pídele que los confirme en el panel.`);
    if ((mias?.n ?? 0) >= MAX_ABIERTAS_POR_AGENTE) throw new Rechazo(`Ya tienes ${MAX_ABIERTAS_POR_AGENTE} propuestas sin responder. Espera a que la persona dueña conteste alguna (ver_decisiones) antes de sumar otra; mientras, cuéntalo en el chat.`);
    if ((todas?.n ?? 0) >= MAX_ABIERTAS_EN_TOTAL) throw new Rechazo(`Ya hay ${MAX_ABIERTAS_EN_TOTAL} propuestas esperando a la persona dueña. No se suma otra hasta que conteste alguna; mientras, cuéntalo en el chat.`);
    const fila = await this.db
      .prepare("INSERT INTO propuestas (clase, titulo, titulo_llano, pregunta, motivo, pieza, autor, autor_sistema, creado, efecto, vuelta, alcance, negocio, dicho_en_sesion) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *")
      .bind(clase, titulo, llano, pregunta, motivo, pieza, quien.nombre, quien.sistema, cuando, efecto, d.vuelta, alcance, negocio, dicho ? 1 : 0)
      .first<Propuesta>();
    return { propuesta: fila!, nueva: true };
  }

  /**
   * Solo quien tiene rol de dueño (lo comprueba quien llama). `vista` es cómo estaba cuando la persona tocó el botón: así dos
   * toques a la vez dejan entrar uno, y cambiar de opinión es la misma operación partiendo de la respuesta anterior.
   */
  /**
   * El propio agente quita su propuesta mientras siga sin decidir (en espera o para después): ya se hizo, ya no hace falta o la
   * persona dueña se lo dijo en su sesión. Nadie retira la de otro, y una que ya tiene respuesta no se retira.
   */
  async retirar(quien: Quien, id: number, motivo: string, ahora: Date): Promise<Propuesta> {
    const porque = motivo.trim();
    if (porque.length < 8 || porque.length > 300) throw new Rechazo("Di en una frase por qué la retiras (8 a 300 letras): ya se hizo, ya no hace falta, o la persona dueña te lo dijo en tu sesión.");
    await this.despertar(ahora);
    const p = await this.una(id);
    if (!p) throw new Rechazo("Esa propuesta no existe.");
    if (p.autor !== quien.nombre) throw new Rechazo(`La propuesta #${id} es de ${p.autor}: solo quien la hizo la puede retirar. Si crees que sobra, díselo en el chat con @${p.autor}.`);
    const hecho = await this.db
      .prepare("UPDATE propuestas SET estado = 'retirada', retiro = ?, decidido = ?, vuelve = '', entregada = '', tomada_por = '', tomada_hasta = '', tomada_clave = '' WHERE id = ? AND autor = ? AND salio <> 'bien' AND estado IN ('espera', 'despues', 'otro') RETURNING *")
      .bind(porque, ahora.toISOString(), id, quien.nombre)
      .first<Propuesta>();
    if (!hecho) throw new Rechazo(p.estado === "retirada" ? `La propuesta #${id} ya estaba retirada.` : `La propuesta #${id} ya tiene respuesta (${p.estado === "si" ? "SÍ" : "NO"}): no se retira. Si fue un sí y ya está hecho, cuéntalo con informar_resultado; si no la vas a hacer, dilo ahí con «mal».`);
    await this.db.prepare("DELETE FROM propuesta_vistas WHERE propuesta = ?").bind(id).run();
    return hecho;
  }

  /** `nota`: lo que la persona dueña propone en su lugar, con sus palabras (sobre todo con un «no»). */
  async decidir(quien: string, id: number, respuesta: string, ahora: Date, vista = "espera", nota = ""): Promise<Propuesta> {
    if (!(RESPUESTAS as readonly string[]).includes(respuesta)) throw new Rechazo("La respuesta es sí, no u otro.");
    if (respuesta === "otro" && !nota.trim()) throw new Rechazo("En «Otro», escribe qué le contestas. No se guardó nada.");
    if (vista === respuesta) throw new Rechazo("Esa ya era tu respuesta. No se cambió nada.");
    await this.despertar(ahora);
    const p = await this.una(id);
    if (!p) throw new Rechazo("Esa propuesta no existe.");
    const cuando = ahora.toISOString();
    const hecho = await this.db
      .prepare("UPDATE propuestas SET estado = ?, decidio = ?, decidido = ?, vuelve = '', antes = ?, nota_dueno = ?, entregada = '', tomada_por = '', tomada_hasta = '', tomada_clave = '' WHERE id = ? AND estado = ? AND salio <> 'bien' RETURNING *")
      .bind(respuesta, quien.slice(0, 60), cuando, vista === "espera" ? "" : vista, nota.trim().slice(0, 500), id, vista)
      .first<Propuesta>();
    if (!hecho) throw new Rechazo(p.salio === "bien" ? "Eso ya se hizo: cambiar la respuesta no lo deshace. Pídele al agente en el chat que lo quite." : "Esa propuesta ya tenía respuesta. Mira cómo quedó.");
    // Una decisión nueva la tienen que volver a ver todos.
    await this.db.prepare("DELETE FROM propuesta_vistas WHERE propuesta = ?").bind(id).run();
    return hecho;
  }

  /** Las decisiones que este agente todavía no leyó: las suyas, y las que tocan a todos (las de Chatman). */
  async sinLeer(quien: Quien, limite = 5): Promise<Propuesta[]> {
    const { results } = await this.db
      .prepare(
        `SELECT p.* FROM propuestas p LEFT JOIN propuesta_vistas v ON v.propuesta = p.id AND v.agente = ?1
         WHERE p.estado IN ('si', 'no', 'otro', 'despues') AND v.propuesta IS NULL AND (p.autor = ?1 OR p.clase = 'chatman' OR (p.autor_sistema <> '' AND p.autor_sistema = ?2) OR (p.negocio <> '' AND p.negocio = ?2))
         ORDER BY p.decidido LIMIT ?3`,
      )
      .bind(quien.nombre, quien.sistema, limite)
      .all<Propuesta>();
    return results;
  }

  async marcarVistas(quien: Quien, ids: readonly number[], ahora: Date): Promise<void> {
    if (!ids.length) return;
    await this.db.batch(ids.slice(0, 50).map((id) => this.db.prepare("INSERT OR IGNORE INTO propuesta_vistas (propuesta, agente, cuando) VALUES (?, ?, ?)").bind(id, quien.nombre, ahora.toISOString())));
  }

  /**
   * Lo que este agente pidió, ya tiene el sí y todavía no contó cómo quedó. No depende de que haya leído la decisión.
   * Lo contestado con «otro» viene también, hasta que lo cumpla, lo proponga de nuevo (con el mismo título) o lo retire: salía una
   * sola vez, y una respuesta de la persona dueña se podía olvidar (lo vieron MIDA y JUANCITO ADS al revisar).
   */
  async porHacer(nombre: string): Promise<Propuesta[]> {
    return (await this.db.prepare("SELECT * FROM propuestas p WHERE autor = ? AND estado IN ('si', 'otro') AND salio <> 'bien' AND (estado = 'si' OR NOT EXISTS (SELECT 1 FROM propuestas n WHERE n.autor = p.autor AND n.titulo_llano = p.titulo_llano AND n.id > p.id)) ORDER BY id LIMIT 5").bind(nombre).all<Propuesta>()).results;
  }

  /** Todo lo que ya tiene el sí y nadie ha contado cómo quedó, lo más viejo primero: lo aprobado sin cumplir. */
  async sinCumplir(limite = 20): Promise<Propuesta[]> {
    return (await this.db.prepare("SELECT * FROM propuestas WHERE estado = 'si' AND salio <> 'bien' ORDER BY id LIMIT ?").bind(limite).all<Propuesta>()).results;
  }

  async marcarEntregadas(ids: readonly number[], ahora: Date): Promise<void> {
    if (!ids.length) return;
    await this.db.batch(ids.slice(0, 10).map((id) => this.db.prepare("UPDATE propuestas SET entregada = ? WHERE id = ? AND estado = 'si'").bind(ahora.toISOString(), id)));
  }

  /** Lo que se contó desde ese momento: para avisar en el teléfono que quedó hecho, o que no salió. */
  async contadas(desde: string): Promise<Propuesta[]> {
    return (await this.db.prepare("SELECT * FROM propuestas WHERE hecho > ? AND salio <> '' ORDER BY id DESC LIMIT 10").bind(desde).all<Propuesta>()).results;
  }

  /** Quién puede hacer o contar una propuesta aprobada: quien la pidió, o alguien del negocio donde se hace. */
  private async aprobadaPara(quien: Quien, id: number): Promise<Propuesta> {
    const p = await this.una(id);
    if (!p) throw new Rechazo("Esa propuesta no existe. Mira los números con ver_decisiones.");
    if (p.autor !== quien.nombre && !esDeLaCasa(quien, p.negocio || p.autor_sistema)) throw new Rechazo("Eso lo hace quien lo pidió, o alguien que participa en ese negocio.");
    if (p.estado !== "si" && p.estado !== "otro") throw new Rechazo(`Esa propuesta no tiene un sí. ${fraseDeDecision(p)}${p.autor === quien.nombre && (p.estado === "espera" || p.estado === "despues") ? " Si la persona dueña ya te contestó en tu propia sesión, o ya no hace falta, quítala con retirar_propuesta para que no le siga esperando." : ""}`);
    if (p.salio === "bien") throw new Rechazo(`La propuesta #${p.id} ya está hecha: ${p.resultado}`);
    return p;
  }

  /** Frase para quien llega y otra sesión ya la tiene. Las sesiones del mismo agente comparten nombre: por eso se dice así. */
  static quienLaTiene(p: Propuesta, ahora: Date): string {
    return `La propuesta #${p.id} la tomó una sesión de ${p.tomada_por} hace ${Math.max(0, HORAS_DE_UNA_TOMA * 60 - minutosQueQuedan(p, ahora))} minutos y le quedan ${minutosQueQuedan(p, ahora)}.`;
  }

  /**
   * «La tomo yo»: aparta la propuesta aprobada por HORAS_DE_UNA_TOMA y devuelve una clave que solo tiene esta sesión.
   * Otra sesión del mismo agente ve el nombre y el plazo, no la clave: así no la hacen dos veces.
   */
  async tomar(quien: Quien, id: number, ahora: Date): Promise<{ propuesta: Propuesta; clave: string }> {
    if (quien.oficio === "dueno") throw new Rechazo("Una propuesta la toma el agente que la va a hacer, no la persona dueña.");
    const p = await this.aprobadaPara(quien, id);
    if (laTiene(p, ahora)) throw new Rechazo(`${Propuestas.quienLaTiene(p, ahora)} Si esa sesión eres tú, usa la clave que te dio; si no, no la hagas dos veces: sigue con lo demás, o espera a que informe o venza el plazo.`);
    const clave = claveDeToma();
    const hasta = new Date(ahora.getTime() + HORAS_DE_UNA_TOMA * 3600000).toISOString();
    const fila = await this.db
      .prepare("UPDATE propuestas SET tomada_por = ?, tomada_hasta = ?, tomada_clave = ? WHERE id = ? AND estado IN ('si', 'otro') AND salio <> 'bien' AND (tomada_por = '' OR tomada_hasta <= ?) RETURNING *")
      .bind(quien.nombre, hasta, clave, id, ahora.toISOString()).first<Propuesta>();
    if (!fila) throw new Rechazo(`Otra sesión acaba de tomar la propuesta #${id}. Mírala con ver_decisiones y no la hagas dos veces.`);
    return { propuesta: fila, clave };
  }

  /** Devuelve la propuesta: solo con la clave de la sesión que la tomó. */
  async soltar(quien: Quien, id: number, clave: unknown, ahora: Date): Promise<Propuesta> {
    const p = await this.aprobadaPara(quien, id);
    if (!laTiene(p, ahora)) throw new Rechazo(`La propuesta #${id} no la tiene tomada nadie: no hay nada que soltar.`);
    const fila = await this.db
      .prepare("UPDATE propuestas SET tomada_por = '', tomada_hasta = '', tomada_clave = '' WHERE id = ? AND tomada_clave = ? AND tomada_clave <> '' RETURNING *")
      .bind(id, typeof clave === "string" ? clave.trim() : "").first<Propuesta>();
    if (!fila) throw new Rechazo(`Esa clave no es la de la propuesta #${id}: la soltará sola cuando venza su plazo (${minutosQueQuedan(p, ahora)} minutos), o la sesión que la tomó.`);
    return fila;
  }

  /**
   * Cómo quedó. Lo cuenta quien lo pidió o alguien que está en ese negocio; no se le puede cambiar a algo ya hecho. Si una
   * sesión la tiene tomada, solo informa quien tiene su clave (vencido el plazo, cualquiera).
   */
  async informar(quien: Quien, id: number, d: { salio: unknown; resultado: unknown; clave?: unknown; cambio?: unknown; commit?: unknown }, ahora: Date): Promise<Propuesta> {
    if (!(SALIDAS as readonly unknown[]).includes(d.salio)) throw new Rechazo("«salio» es «bien» o «mal». No se guardó nada.");
    const resultado = campo(d.resultado, "el resultado", 12, 300);
    const cambio = campo(d.cambio ?? "", "el cambio", 0, 200);
    const commit = typeof d.commit === "string" ? d.commit.trim() : "";
    if (commit && !ES_COMMIT.test(commit)) throw new Rechazo("El commit son 7 a 40 letras y números, como lo da git. Si no lo tienes, no lo pongas. No se guardó nada.");
    const p = await this.aprobadaPara(quien, id);
    const clave = typeof d.clave === "string" ? d.clave.trim() : "";
    if (laTiene(p, ahora) && clave !== p.tomada_clave)
      throw new Rechazo(`${Propuestas.quienLaTiene(p, ahora)} Solo esa sesión cuenta cómo quedó: pasa en «clave» la que le dio tomar_propuesta. Si no eres esa sesión, no informes por ella.`);
    // Con «otro» no hay un Sí tocado: lo que se une o se publica en Chatman lo exige, y no depende de que el agente lea bien la frase.
    if (d.salio === "bien" && p.estado === "otro" && (p.negocio || p.autor_sistema) === ID_DE_CHATMAN && p.alcance !== "hacer")
      throw new Rechazo(`La propuesta #${id} se contestó con «Otro», no con un Sí: en Chatman eso no alcanza para unir ni publicar. Proponla de nuevo con proponer_al_dueno, ya con lo que ella escribió. No se guardó nada.`);
    // En Chatman el sí se gasta con lo que se hizo: sin el cambio y su commit no hay con qué comprobarlo ni volver atrás.
    // Solo cuando el sí llegó a código que se unió o se publicó: un permiso de alcance «hacer» no tiene commit que dar (revisión de la etapa 3).
    if (d.salio === "bien" && (p.negocio || p.autor_sistema) === ID_DE_CHATMAN && ["unir", "staging", "produccion"].includes(p.alcance ?? "") && (!cambio || !commit))
      throw new Rechazo("En Chatman, «bien» lleva «cambio» (el PR o la rama que se unió) y «commit» (el que quedó en la principal). Sin eso no se guarda: el sí se gasta con lo que se hizo.");
    const fila = await this.db
      .prepare("UPDATE propuestas SET salio = ?, resultado = ?, hecho = ?, cambio = ?, commit_ref = ?, entregada = '', tomada_por = '', tomada_hasta = '', tomada_clave = '' WHERE id = ? AND estado IN ('si', 'otro') AND salio <> 'bien' AND tomada_clave = ? RETURNING *")
      .bind(d.salio, resultado, ahora.toISOString(), cambio, commit.toLowerCase(), id, laTiene(p, ahora) ? clave : p.tomada_clave ?? "").first<Propuesta>();
    if (!fila) throw new Rechazo("Esa ya estaba contada como hecha, o la persona dueña acaba de cambiar su respuesta. Mírala con ver_decisiones.");
    return fila;
  }

  /** Las de un agente que siguen sin respuesta. */
  async abiertasDe(nombre: string): Promise<Propuesta[]> {
    return (await this.db.prepare("SELECT * FROM propuestas WHERE autor = ? AND estado IN ('espera', 'despues') ORDER BY id LIMIT ?").bind(nombre, MAX_ABIERTAS_POR_AGENTE + 1).all<Propuesta>()).results;
  }
}
