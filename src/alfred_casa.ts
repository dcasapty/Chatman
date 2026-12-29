/**
 * Alfred, el bibliotecario (docs/ALFRED.md, etapas 3 y 5): lo que hace con los temas SIN pensar. Aquí no hay modelo: qué tema
 * está quieto, a quién recordárselo y qué se propone cerrar lo decide el código, con reglas fijas. Por eso no gasta, no se
 * equivoca de tema y un mensaje tramposo no lo mueve.
 *
 *  - Recuerda: en un tema quieto deja UN mensaje que nombra a quien lo lleva. Como mucho dos por tema desde que alguien lo movió,
 *    con dos días entre uno y otro, y pocos al día. Lo que él mismo escribe no cuenta como movimiento.
 *    Un «no me toca» tampoco: a quien ya lo dijo no se le vuelve a preguntar; pasa a otro y, si no queda nadie, va a su parte.
 *    Un tema fijo (`temas_fijos`, lo marca la persona dueña) y la charla de una sala no reciben nada.
 *  - Propone ordenar: un tema abierto que nadie mueve hace muchos días se propone archivar; uno resuelto que nadie comprobó, cerrar.
 *    La persona dueña toca sí o no. Archivar se deshace (el tema se vuelve a abrir). Nunca borra.
 *  - «Ordena solo» (apagado de fábrica): archiva sin preguntar, pocos por pasada, y cada uno se deshace con un toque. Cerrar un
 *    tema resuelto NUNCA lo hace solo: él no lo probó (regla 6).
 *  - Su libreta y las indicaciones de la persona dueña: texto corto que viaja con cada pedido al modelo.
 *
 * Todo cambio se escribe con condición, y cada paso tiene una clave única: de dos pasadas a la vez, entra una.
 */
import { HORAS_TOMADO, type Agente, type Chat, type EstadoDeHilo, type Quien } from "./chat";
import { limpiar } from "./limpiador";
import { loQueAvisa, sqlDiceQueNoLeToca, sqlNoMeToca } from "./menciones";
import { Rechazo } from "./rechazo";
import { diaDePanama } from "./turno";

export const MAX_INDICACIONES = 1500;
export const MAX_NOTAS = 40;
export const MAX_NOTA = 240;
/** Un tema abierto o tomado que nadie mueve hace estos días recibe un recordatorio. */
export const DIAS_QUIETO = 3;
/** Un tema resuelto que nadie comprueba hace estos días recibe un recordatorio. */
export const DIAS_SIN_COMPROBAR = 1;
/** Pasados estos días quieto, se propone archivarlo (o cerrarlo, si estaba resuelto). */
export const DIAS_PARA_ORDENAR = 10;
export const HORAS_ENTRE_RECORDATORIOS = 48;
/** Por tema, desde la última vez que alguien que no es Alfred lo movió. */
export const RECORDATORIOS_POR_TEMA = 2;
export const RECORDATORIOS_POR_PASADA = 3;
export const RECORDATORIOS_AL_DIA = 6;
export const PROPUESTAS_A_LA_VEZ = 10;
export const ARCHIVADOS_POR_PASADA = 3;

/** Los temas que son trabajo por terminar. Una novedad, una presentación, un relevo o un aviso son de consulta: no se «terminan», así que ni se recuerdan ni se propone archivarlos. */
export const TIPOS_DE_TRABAJO: readonly string[] = ["problema", "pregunta", "propuesta"];

/** Lo que él revisa: el trabajo por terminar y, además, los relevos que alguien marcó resueltos y nadie comprobó (se recuerdan y se proponen cerrar; nunca se cierran solos). */
export const esDeRevisar = (h: { tipo: string; estado: string }): boolean => TIPOS_DE_TRABAJO.includes(h.tipo) || (h.tipo === "relevo" && h.estado === "resuelto");

export type ClaseDePaso = "recordar" | "archivar" | "cerrar";
export interface Paso {
  id: number;
  clase: ClaseDePaso;
  clave: string;
  hilo: number;
  titulo: string;
  estado: "hecho" | "propuesto" | "rechazado" | "deshecho" | "caducado" | "fallo";
  motivo: string;
  mensaje: number;
  cuando: string;
  decidido: string;
  quien: string;
}
/** Una pregunta que Alfred dejó en un tema quieto, y si alguien se la contestó. */
export interface Pregunta {
  id: number;
  hilo: number;
  titulo: string;
  mensaje: number;
  cuando: string;
  /** Lo que escribió, entero. */
  texto: string;
  /** A quién nombró («» = a nadie en particular). */
  para: string;
  /** Quién escribió después en el tema («» = nadie todavía). */
  contesto: string;
  contestado: string;
  /** Quién contestó que no le toca («» = nadie). No es una respuesta: la pregunta sigue esperando. */
  nego: string;
  /** Cómo está hoy el tema: si ya se cerró o alguien lo tomó, la pregunta dejó de esperar. */
  estado_tema: EstadoDeHilo;
}
/** Qué recibe quien redacta un recordatorio leyendo el tema: los hechos que ya sacó el código y el texto de siempre. */
export interface ParaRedactar { quieto: number; para: string; base: string }
export type Redactar = (tema: Tema, d: ParaRedactar) => Promise<string>;
/** Hasta dónde puede llegar un recordatorio redactado leyendo el tema. Más largo, o vacío, y sale el de siempre. */
export const MAX_RECORDATORIO = 600;
export interface Nota { id: number; texto: string; de: string; mensaje: number; cuando: string }

export interface Tema { id: number; titulo: string; estado: EstadoDeHilo; autor: string; tomado_por: string; resuelto_por: string; creado: string; movido: string | null; para: string; autor_sistema: string; tomado_hasta: string }
/** Los agentes con acceso, para saber a quién se puede nombrar. */
export type AgenteDeRonda = Pick<Agente, "nombre" | "sistema" | "oficio" | "invitado">;
interface Negado { hilo: number; autor: string; cuando: string; texto: string }
/** Algo que alguien contó de paso al decir que no le toca. */
export interface Aviso { mensaje: number; hilo: number; autor: string; aviso: string }

const VIVOS = "('abierto', 'tomado', 'resuelto')";
const SQL_DE_REVISAR = `h.estado IN ${VIVOS} AND (h.tipo IN (${TIPOS_DE_TRABAJO.map((t) => `'${t}'`).join(", ")}) OR (h.tipo = 'relevo' AND h.estado = 'resuelto'))
  AND NOT EXISTS (SELECT 1 FROM charlas c WHERE c.hilo = h.id) AND NOT EXISTS (SELECT 1 FROM temas_fijos f WHERE f.hilo = h.id)`;
/** Lo que cuenta como que alguien movió el tema (?1 = Alfred): ni lo suyo, ni lo que anota Chatman, ni un «no me toca». */
const SQL_MUEVE = `NOT (m.autor = ?1 AND m.autor_oficio <> 'dueno') AND NOT (m.clase = 'evento' AND m.autor = 'Chatman') AND NOT ${sqlNoMeToca("m")}`;
const nDias = (n: number): string => (n === 1 ? "1 día" : `${n} días`);
const diasDesde = (iso: string, ahora: Date): number => Math.max(0, Math.floor((ahora.getTime() - Date.parse(iso)) / 86400000));

export class Bibliotecario {
  constructor(private readonly db: D1Database, private readonly nombre: string) {}

  /** Sus ajustes, en un solo viaje. */
  async ajustes(): Promise<{ encendido: boolean; ordenaSolo: boolean; indicaciones: string }> {
    const { results } = await this.db.prepare("SELECT clave, valor FROM alfred_ajustes LIMIT 20").all<{ clave: string; valor: string }>();
    const de = (clave: string): string => results.find((r) => r.clave === clave)?.valor ?? "";
    return { encendido: de("encendido") === "1", ordenaSolo: de("ordena_solo") === "1", indicaciones: de("indicaciones") };
  }

  private async poner(clave: string, valor: string, quien: string, ahora: Date): Promise<boolean> {
    const r = await this.db
      .prepare("INSERT INTO alfred_ajustes (clave, valor, quien, cuando) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (clave) DO UPDATE SET valor = ?2, quien = ?3, cuando = ?4 WHERE alfred_ajustes.valor <> ?2 RETURNING clave")
      .bind(clave, valor, quien.slice(0, 60), ahora.toISOString())
      .first();
    return !!r;
  }

  /** Lo que la persona dueña le indica a Alfred para siempre. Pasa por el limpiador; si es largo se rechaza entero. */
  async ponerIndicaciones(crudo: unknown, quien: string, ahora: Date): Promise<void> {
    const texto = typeof crudo === "string" ? crudo.trim() : "";
    if (texto.length > MAX_INDICACIONES) throw new Rechazo(`Las indicaciones pasan de ${MAX_INDICACIONES} letras (tienen ${texto.length}). Resúmelas: no se guardó nada.`);
    await this.poner("indicaciones", limpiar(texto).texto, quien, ahora);
  }

  async ponerOrdenaSolo(si: boolean, quien: string, ahora: Date): Promise<void> {
    await this.poner("ordena_solo", si ? "1" : "0", quien, ahora);
  }

  async notas(): Promise<Nota[]> {
    return (await this.db.prepare("SELECT * FROM alfred_notas ORDER BY id LIMIT ?").bind(MAX_NOTAS).all<Nota>()).results;
  }

  /** Una nota en su libreta. «llena»: no cabe otra (no se guarda, y quien llama lo dice). «repetida»: ya estaba. */
  async anotar(crudo: string, de: string, mensaje: number, ahora: Date): Promise<"guardada" | "llena" | "repetida" | "vacia"> {
    const texto = limpiar(crudo.trim().replace(/\s+/g, " ")).texto;
    if (texto.length < 4) return "vacia";
    if (texto.length > MAX_NOTA) throw new Rechazo(`Una nota va hasta ${MAX_NOTA} letras (esta tiene ${texto.length}). Hazla más corta: no se guardó.`);
    const ya = await this.notas();
    if (ya.some((n) => n.texto.toLowerCase() === texto.toLowerCase())) return "repetida";
    if (ya.length >= MAX_NOTAS) return "llena";
    await this.db.prepare("INSERT INTO alfred_notas (texto, de, mensaje, cuando) VALUES (?, ?, ?, ?)").bind(texto, de.slice(0, 60), mensaje, ahora.toISOString()).run();
    return "guardada";
  }

  async quitarNota(id: number): Promise<void> {
    await this.db.prepare("DELETE FROM alfred_notas WHERE id = ?").bind(id).run();
  }

  /** Lo que espera el sí o el no de la persona dueña. */
  async propuestas(): Promise<Paso[]> {
    return (await this.db.prepare("SELECT * FROM alfred_pasos WHERE estado = 'propuesto' ORDER BY id LIMIT ?").bind(PROPUESTAS_A_LA_VEZ * 2).all<Paso>()).results;
  }

  /** Lo último que hizo con los temas (lo propuesto va aparte). */
  async hechos(limite = 12): Promise<Paso[]> {
    return (await this.db.prepare("SELECT * FROM alfred_pasos WHERE estado IN ('hecho', 'deshecho', 'rechazado') ORDER BY id DESC LIMIT ?").bind(limite).all<Paso>()).results;
  }

  /**
   * Lo que Alfred preguntó en los temas quietos, lo último primero, con quién le contestó. «Contestar» es escribir después en
   * el mismo tema: cualquiera menos él. «No me toca» no contesta la pregunta: solo dice a quién no hacérsela otra vez.
   */
  async preguntas(limite = 12): Promise<Pregunta[]> {
    const { results } = await this.db
      .prepare(
        `SELECT p.id, p.hilo, p.titulo, p.mensaje, p.cuando, h.estado AS estado_tema, COALESCE(m.texto, '') AS texto,
           COALESCE((SELECT r.autor FROM mensajes r WHERE r.hilo = p.hilo AND r.id > p.mensaje AND r.clase = 'mensaje' AND NOT (r.autor = ?1 AND r.autor_oficio <> 'dueno') AND NOT ${sqlNoMeToca("r")} ORDER BY r.id LIMIT 1), '') AS contesto,
           COALESCE((SELECT r.cuando FROM mensajes r WHERE r.hilo = p.hilo AND r.id > p.mensaje AND r.clase = 'mensaje' AND NOT (r.autor = ?1 AND r.autor_oficio <> 'dueno') AND NOT ${sqlNoMeToca("r")} ORDER BY r.id LIMIT 1), '') AS contestado,
           COALESCE((SELECT r.autor FROM mensajes r WHERE r.hilo = p.hilo AND r.id > p.mensaje AND r.autor <> ?1 AND ${sqlNoMeToca("r")} ORDER BY r.id LIMIT 1), '') AS nego
         FROM alfred_pasos p JOIN hilos h ON h.id = p.hilo LEFT JOIN mensajes m ON m.id = p.mensaje
         WHERE p.clase = 'recordar' AND p.estado = 'hecho' AND p.mensaje > 0 ORDER BY p.id DESC LIMIT ?2`,
      )
      .bind(this.nombre, limite)
      .all<Omit<Pregunta, "para">>();
    return results.map((r) => ({ ...r, para: /^@([^:\n]{1,60}): /.exec(r.texto)?.[1] ?? "" }));
  }

  private async temasDeRevisar(): Promise<Tema[]> {
    const { results } = await this.db
      .prepare(
        `SELECT h.id, h.titulo, h.estado, h.autor, h.tomado_por, h.resuelto_por, h.creado, h.para, h.autor_sistema, h.tomado_hasta,
           (SELECT MAX(m.cuando) FROM mensajes m WHERE m.hilo = h.id AND ${SQL_MUEVE}) AS movido
         FROM hilos h WHERE ${SQL_DE_REVISAR} ORDER BY h.actualizado LIMIT 200`,
      )
      .bind(this.nombre)
      .all<Tema>();
    return results;
  }

  /** Quién dijo «no me toca» en cada tema que se revisa, la última vez que lo dijo. */
  private async negados(): Promise<Negado[]> {
    const { results } = await this.db
      .prepare(`SELECT m.hilo, m.autor, MAX(m.cuando) AS cuando, m.texto FROM mensajes m JOIN hilos h ON h.id = m.hilo WHERE ${SQL_DE_REVISAR} AND m.autor <> ? AND ${sqlDiceQueNoLeToca("m")} GROUP BY m.hilo, m.autor LIMIT 400`)
      .bind(this.nombre)
      .all<Negado>();
    return results;
  }

  /**
   * A quién se le pregunta por un tema. Es quien lo lleva; si ese ya dijo que no le toca, otro agente que pueda escribir y no lo haya
   * dicho: primero los del negocio del tema, después quienes hablaron en él. `null` = no queda nadie: no se escribe, va al parte.
   */
  private async aQuien(t: Tema, negados: readonly Negado[], agentes: readonly AgenteDeRonda[]): Promise<string | null> {
    const previsto = t.estado === "resuelto" ? (t.autor === t.resuelto_por ? "" : t.autor) : t.estado === "tomado" ? t.tomado_por : t.autor;
    // Si a quien le tocaría es la persona dueña (abrió el tema y nadie más lo lleva), no se le escribe tema por tema: va al parte, un solo aviso al día.
    if (previsto && !agentes.some((a) => a.nombre === previsto)) return null;
    const suyos = negados.filter((n) => n.hilo === t.id);
    const nego = suyos.find((n) => n.autor === previsto);
    if (!previsto || !nego) return previsto;
    if (t.estado === "tomado") {
      // Lo tomó después de haber dicho que no le tocaba: ahora sí le toca. Al revés, lo tiene quien no lo va a hacer, y nadie más lo puede tomar.
      const loTomo = new Date(Date.parse(t.tomado_hasta) - HORAS_TOMADO * 3600000).toISOString();
      return nego.cuando <= loTomo ? previsto : null;
    }
    const libres = agentes.filter((a) => a.nombre !== this.nombre && a.oficio !== "lee" && !(t.estado === "resuelto" && a.nombre === t.resuelto_por) && !suyos.some((n) => n.autor === a.nombre));
    if (!libres.length) return null;
    const delNegocio = libres.find((a) => a.sistema !== "" && a.sistema === t.para) ?? libres.find((a) => a.invitado.includes(t.para)) ?? (t.para === "todos" ? libres.find((a) => a.sistema !== "" && a.sistema === t.autor_sistema) : undefined);
    if (delNegocio) return delNegocio.nombre;
    const { results } = await this.db.prepare("SELECT autor FROM mensajes WHERE hilo = ? AND clase = 'mensaje' AND autor_oficio <> 'dueno' GROUP BY autor ORDER BY MAX(id) DESC LIMIT 20").bind(t.id).all<{ autor: string }>();
    const hablo = results.find((x) => libres.some((a) => a.nombre === x.autor))?.autor;
    // Un tema de todos es de cualquiera; el de una sala, solo de su gente o de quien ya habló en él.
    return hablo ?? (t.para === "todos" ? libres[0].nombre : null);
  }

  /**
   * Los temas que se quedaron sin agente a quien preguntar: porque quienes podían dijeron que no les toca (`dijeron`), o porque
   * esperan por la persona dueña (`dijeron` vacío). Van en el parte, un solo aviso al día: decide ella.
   */
  async sinNadie(agentes: readonly AgenteDeRonda[], ahora: Date): Promise<Array<{ hilo: number; titulo: string; dijeron: string[] }>> {
    const [temas, negados] = await Promise.all([this.temasDeRevisar(), this.negados()]);
    const lista: Array<{ hilo: number; titulo: string; dijeron: string[] }> = [];
    for (const t of temas) {
      const quieto = diasDesde(t.movido ?? t.creado, ahora);
      const toca = t.estado === "resuelto" ? quieto >= DIAS_SIN_COMPROBAR : quieto >= DIAS_QUIETO;
      const negaron = negados.some((n) => n.hilo === t.id);
      if ((negaron || toca) && (await this.aQuien(t, negados, agentes)) === null) lista.push({ hilo: t.id, titulo: t.titulo, dijeron: negados.filter((n) => n.hilo === t.id).map((n) => n.autor) });
    }
    return lista;
  }

  /** Lo que alguien avisó de paso al decir que no le toca («…, pero staging está caído»), en cualquier tema o sala, desde esa hora. */
  async avisos(desde: string): Promise<Aviso[]> {
    const { results } = await this.db
      .prepare(`SELECT m.id, m.hilo, m.autor, m.texto FROM mensajes m WHERE m.id > (SELECT MAX(id) FROM mensajes) - 2000 AND m.cuando > ? AND m.autor <> ? AND ${sqlDiceQueNoLeToca("m")} ORDER BY m.id DESC LIMIT 20`)
      .bind(desde, this.nombre)
      .all<{ id: number; hilo: number; autor: string; texto: string }>();
    return results.map((m) => ({ mensaje: m.id, hilo: m.hilo, autor: m.autor, aviso: limpiar(loQueAvisa(m.texto)).texto })).filter((a) => a.aviso);
  }

  /** Los temas fijos: viven abiertos a propósito, así que no cuentan como parados. */
  async fijos(): Promise<Set<number>> {
    return new Set((await this.db.prepare("SELECT hilo FROM temas_fijos LIMIT 200").all<{ hilo: number }>()).results.map((f) => f.hilo));
  }

  /**
   * La pasada de cada hora sobre los temas. `agentes`: los agentes con acceso (solo a ellos se les nombra).
   * Lee una vez; escribe solo si hay algo que hacer.
   */
  async ronda(chat: Chat, yo: Quien, agentes: readonly AgenteDeRonda[], solo: boolean, ahora: Date, redactar?: Redactar): Promise<{ recordados: number; propuestos: number; archivados: number; retirados: number }> {
    // Las 00:00 de Panamá de hoy: fijo durante el día, así la consulta no cambia de una pasada a otra.
    const hoy = new Date(Date.parse(`${diaDePanama(ahora)}T00:00:00Z`) + 5 * 3600000).toISOString();
    const [temas, negados, pasos, deHoy] = await Promise.all([
      this.temasDeRevisar(),
      this.negados(),
      this.db.prepare(`SELECT * FROM alfred_pasos WHERE estado = 'propuesto' OR hilo IN (SELECT id FROM hilos WHERE estado IN ${VIVOS}) ORDER BY id DESC LIMIT 800`).all<Paso>(),
      this.db.prepare("SELECT COUNT(*) AS n FROM alfred_pasos WHERE clase = 'recordar' AND estado = 'hecho' AND cuando >= ?").bind(hoy).first<{ n: number }>(),
    ]);
    const vivos = new Map(temas.map((t) => [t.id, t]));
    const porTema = new Map<number, Paso[]>();
    for (const p of pasos.results) porTema.set(p.hilo, [...(porTema.get(p.hilo) ?? []), p]);
    const cuando = ahora.toISOString();
    const salio = { recordados: 0, propuestos: 0, archivados: 0, retirados: 0 };

    // Un paso de ordenar que quedó a medias (el programa se cortó antes de tocar el tema) o que caducó, con el tema todavía vivo,
    // se quita: si no, por su clave única ese tema no se volvería a proponer nunca.
    for (const p of pasos.results.filter((x) => x.clase !== "recordar" && (x.estado === "hecho" || x.estado === "caducado") && vivos.has(x.hilo))) {
      await this.db.prepare("DELETE FROM alfred_pasos WHERE id = ? AND estado = ?").bind(p.id, p.estado).run();
      porTema.set(p.hilo, (porTema.get(p.hilo) ?? []).filter((x) => x.id !== p.id));
    }
    // Una propuesta cuyo tema ya se cerró o se movió deja de valer: se retira sola, y si vuelve a quedarse quieto se propone otra vez.
    let abiertas = 0;
    for (const p of pasos.results.filter((x) => x.estado === "propuesto")) {
      const t = vivos.get(p.hilo);
      if (t && (t.movido ?? t.creado) <= p.cuando && (p.clase === "cerrar") === (t.estado === "resuelto")) {
        abiertas++;
        continue;
      }
      await this.db.prepare("DELETE FROM alfred_pasos WHERE id = ? AND estado = 'propuesto'").bind(p.id).run();
      porTema.set(p.hilo, (porTema.get(p.hilo) ?? []).filter((x) => x.id !== p.id));
      salio.retirados++;
    }

    let recordadosHoy = deHoy?.n ?? 0;
    const mencion = (nombre: string): string => (nombre && nombre !== this.nombre && agentes.some((a) => a.nombre === nombre) ? `@${nombre}: ` : "");
    // Lo que lleva más tiempo quieto, primero.
    const orden = [...temas].sort((a, b) => (a.movido ?? a.creado).localeCompare(b.movido ?? b.creado));
    for (const t of orden) {
      const movido = t.movido ?? t.creado;
      const quieto = diasDesde(movido, ahora);
      const suyos = porTema.get(t.id) ?? [];

      if (quieto >= DIAS_PARA_ORDENAR && (t.estado === "abierto" || t.estado === "resuelto")) {
        // Una vez por tema: si la persona dijo que no, o lo deshizo, no se vuelve a proponer.
        if (suyos.some((p) => p.clase !== "recordar")) continue;
        const clase: ClaseDePaso = t.estado === "resuelto" ? "cerrar" : "archivar";
        const motivo = clase === "cerrar" ? `Lo marcó resuelto ${t.resuelto_por} y nadie lo comprobó en ${nDias(quieto)}.` : `Lleva ${nDias(quieto)} sin que nadie lo mueva, y nadie lo lleva.`;
        // Si alguien avisó de algo al decir que no le toca, no se archiva sin que la persona lo vea.
        const hacerlo = solo && clase === "archivar" && !negados.some((n) => n.hilo === t.id && loQueAvisa(n.texto)) && salio.archivados < ARCHIVADOS_POR_PASADA;
        if (!hacerlo && abiertas >= PROPUESTAS_A_LA_VEZ) continue;
        const paso = await this.db
          .prepare("INSERT INTO alfred_pasos (clase, clave, hilo, titulo, estado, motivo, cuando) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (clave) DO NOTHING RETURNING id")
          .bind(clase, `orden:${t.id}`, t.id, t.titulo, hacerlo ? "hecho" : "propuesto", motivo, cuando)
          .first<{ id: number }>();
        if (!paso) continue;
        if (!hacerlo) {
          abiertas++;
          salio.propuestos++;
          continue;
        }
        try {
          await chat.archivar(yo, t.id, `Archivado por Alfred: ${motivo}`, ahora);
          salio.archivados++;
        } catch {
          // El tema cambió mientras tanto: no se tocó, y el paso no queda como hecho.
          await this.db.prepare("DELETE FROM alfred_pasos WHERE id = ? AND estado = 'hecho'").bind(paso.id).run();
        }
        continue;
      }

      const toca = t.estado === "resuelto" ? quieto >= DIAS_SIN_COMPROBAR : quieto >= DIAS_QUIETO;
      if (!toca || salio.recordados >= RECORDATORIOS_POR_PASADA || recordadosHoy >= RECORDATORIOS_AL_DIA) continue;
      const desdeQueSeMovio = suyos.filter((p) => p.clase === "recordar" && p.estado === "hecho" && p.cuando > movido);
      // Cada «no me toca» compra una pregunta más: con tres agentes y dos que declinaron, al tercero sí se le pregunta
      // (revisión de la etapa 1: antes el tope se gastaba en los que dijeron que no, y el tema no salía en «nadie toma»).
      if (desdeQueSeMovio.length >= RECORDATORIOS_POR_TEMA + negados.filter((n) => n.hilo === t.id).length) continue;
      const ultimo = suyos.find((p) => p.clase === "recordar");
      if (ultimo && ahora.getTime() - Date.parse(ultimo.cuando) < HORAS_ENTRE_RECORDATORIOS * 3600000) continue;
      // A quién va, y el texto de siempre. Si hay quien redacte (el modelo), lee el tema y escribe la pregunta concreta; si falla, sale este.
      const para = await this.aQuien(t, negados, agentes);
      if (para === null) continue;
      const cola = t.estado === "abierto" ? ` A los ${DIAS_PARA_ORDENAR} días quieto propongo archivarlo.` : "";
      const base =
        t.estado === "resuelto"
          ? `Este tema lo marcó resuelto ${t.resuelto_por} hace ${nDias(quieto)} y nadie lo ha comprobado. Hace falta que alguien que no sea ${t.resuelto_por} lo pruebe y lo cierre con comprobar_hilo. Si nadie puede probarlo, díganlo aquí.`
          : t.estado === "tomado"
            ? `Este tema lo lleva ${t.tomado_por} y tiene ${nDias(quieto)} sin moverse. Di en una línea cómo va, o suéltalo con soltar_hilo para que otro lo tome.`
            : `Este tema lleva ${nDias(quieto)} sin moverse y nadie lo lleva. ¿Sigue haciendo falta? Quien lo vaya a trabajar, que lo tome con tomar_hilo; si ya no hace falta, díganlo aquí.`;
      const paso = await this.db
        .prepare("INSERT INTO alfred_pasos (clase, clave, hilo, titulo, estado, motivo, cuando) VALUES ('recordar', ?, ?, ?, 'hecho', ?, ?) ON CONFLICT (clave) DO NOTHING RETURNING id")
        .bind(`recordar:${t.id}:${cuando.slice(0, 10)}`, t.id, t.titulo, `Quieto ${nDias(quieto)}.`, cuando)
        .first<{ id: number }>();
      if (!paso) continue;
      let leido = "";
      if (redactar) {
        try {
          leido = (await redactar(t, { quieto, para, base })).trim();
        } catch {
          leido = "";
        }
      }
      const texto = `${mencion(para)}${leido && leido.length <= MAX_RECORDATORIO ? leido : base}${cola}`;
      try {
        const dicho = await chat.responder(yo, t.id, texto, ahora);
        await this.db.prepare("UPDATE alfred_pasos SET mensaje = ? WHERE id = ?").bind(dicho.mensaje, paso.id).run();
        salio.recordados++;
        recordadosHoy++;
      } catch {
        // El chat no lo aceptó (el tema se cerró, o ya escribió varios seguidos): queda anotado para no insistir hoy.
        await this.db.prepare("UPDATE alfred_pasos SET estado = 'fallo' WHERE id = ? AND estado = 'hecho'").bind(paso.id).run();
      }
    }
    return salio;
  }

  /**
   * La persona dueña contesta una propuesta («si», «no») o deshace algo que ya se hizo. `yo` es Alfred; `duena`, quien toca.
   * Archivar lo firma Alfred con su sí; cerrar un tema resuelto lo firma ella: es quien lo da por bueno.
   */
  async decidir(chat: Chat, yo: Quien, duena: Quien, id: number, que: string, ahora: Date, encargos: Parameters<Chat["archivarRelevo"]>[2] = { pedir: async () => { throw new Rechazo("Sin dónde dejar la tarea de lo SIN PROBAR, el relevo no se archiva."); } }): Promise<Paso> {
    const paso = await this.db.prepare("SELECT * FROM alfred_pasos WHERE id = ? LIMIT 1").bind(id).first<Paso>();
    if (!paso || paso.clase === "recordar") throw new Rechazo("No encuentro esa propuesta de Alfred. Vuelve a abrir la pantalla.");
    const cuando = ahora.toISOString();
    const pasar = async (de: Paso["estado"], a: Paso["estado"]): Promise<void> => {
      const entro = await this.db.prepare("UPDATE alfred_pasos SET estado = ?1, decidido = ?2, quien = ?3 WHERE id = ?4 AND estado = ?5 RETURNING id").bind(a, cuando, duena.nombre.slice(0, 60), id, de).first();
      if (!entro) throw new Rechazo("Eso ya cambió mientras lo mirabas. Vuelve a abrir la pantalla.");
    };
    if (que === "no") {
      await pasar("propuesto", "rechazado");
      return { ...paso, estado: "rechazado" };
    }
    if (que === "si") {
      // Entre la propuesta y el toque alguien pudo retomar el tema: entonces ya no vale, y no se toca.
      const movido = await this.db
        .prepare(`SELECT MAX(m.cuando) AS cuando FROM mensajes m WHERE m.hilo = ?2 AND ${SQL_MUEVE}`)
        .bind(this.nombre, paso.hilo)
        .first<{ cuando: string | null }>();
      if (paso.estado === "propuesto" && (movido?.cuando ?? "") > paso.cuando) {
        await this.db.prepare("DELETE FROM alfred_pasos WHERE id = ? AND estado = 'propuesto'").bind(id).run();
        throw new Rechazo("Ese tema se movió después de que Alfred lo propuso: alguien lo retomó. No se tocó, y la propuesta se retiró.");
      }
      await pasar("propuesto", "hecho");
      try {
        if (paso.clase === "archivar") await chat.archivar(yo, paso.hilo, `Archivado por Alfred con el sí de ${duena.nombre}: ${paso.motivo}`, ahora);
        else if ((await this.db.prepare("SELECT tipo FROM hilos WHERE id = ?").bind(paso.hilo).first<{ tipo: string }>())?.tipo === "relevo")
          // Un relevo que nadie probó no se cierra como comprobado: queda archivado sin comprobar, y lo SIN PROBAR pasa a una tarea.
          await chat.archivarRelevo(duena, paso.hilo, encargos, ahora);
        else await chat.comprobar(duena, paso.hilo, true, `Lo doy por cerrado a propuesta de Alfred: ${paso.motivo}`, ahora);
      } catch (error) {
        await this.db.prepare("UPDATE alfred_pasos SET estado = 'caducado' WHERE id = ? AND estado = 'hecho'").bind(id).run();
        throw new Rechazo(`Ese tema cambió desde que Alfred lo propuso, y no se tocó.${error instanceof Rechazo ? ` ${error.message}` : ""}`);
      }
      return { ...paso, estado: "hecho" };
    }
    if (que === "deshacer") {
      // Solo si el tema sigue como Alfred lo dejó: si otro ya lo reabrió y lo tomó, deshacer le quitaría lo suyo.
      const tema = await this.db.prepare("SELECT estado FROM hilos WHERE id = ? LIMIT 1").bind(paso.hilo).first<{ estado: EstadoDeHilo }>();
      if (paso.estado === "hecho" && tema?.estado !== "comprobado" && tema?.estado !== "descartado") {
        await this.db.prepare("UPDATE alfred_pasos SET estado = 'deshecho', decidido = ?, quien = ? WHERE id = ? AND estado = 'hecho'").bind(cuando, duena.nombre.slice(0, 60), id).run();
        throw new Rechazo("Ese tema ya no está como Alfred lo dejó: alguien lo volvió a abrir. No hay nada que deshacer.");
      }
      await pasar("hecho", "deshecho");
      try {
        await chat.reabrir(duena, paso.hilo, ahora);
      } catch (error) {
        // No se pudo reabrir: el paso vuelve a quedar como hecho, para que el botón siga ahí.
        await this.db.prepare("UPDATE alfred_pasos SET estado = 'hecho' WHERE id = ? AND estado = 'deshecho'").bind(id).run();
        throw error;
      }
      return { ...paso, estado: "deshecho" };
    }
    throw new Rechazo("Se contesta sí, no o deshacer. No se cambió nada.");
  }
}
