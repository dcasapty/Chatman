/**
 * Alfred, el bibliotecario (docs/ALFRED.md, etapas 3 y 5): lo que hace con los temas SIN pensar. Aquí no hay modelo: qué tema
 * está quieto, a quién recordárselo y qué se propone cerrar lo decide el código, con reglas fijas. Por eso no gasta, no se
 * equivoca de tema y un mensaje tramposo no lo mueve.
 *
 *  - Recuerda: en un tema quieto deja UN mensaje que nombra a quien lo lleva. Como mucho dos por tema desde que alguien lo movió,
 *    con dos días entre uno y otro, y pocos al día. Lo que él mismo escribe no cuenta como movimiento.
 *  - Propone ordenar: un tema abierto que nadie mueve hace muchos días se propone archivar; uno resuelto que nadie comprobó, cerrar.
 *    La persona dueña toca sí o no. Archivar se deshace (el tema se vuelve a abrir). Nunca borra.
 *  - «Ordena solo» (apagado de fábrica): archiva sin preguntar, pocos por pasada, y cada uno se deshace con un toque. Cerrar un
 *    tema resuelto NUNCA lo hace solo: él no lo probó (regla 6).
 *  - Su libreta y las indicaciones de la persona dueña: texto corto que viaja con cada pedido al modelo.
 *
 * Todo cambio se escribe con condición, y cada paso tiene una clave única: de dos pasadas a la vez, entra una.
 */
import type { Chat, EstadoDeHilo, Quien } from "./chat";
import { limpiar } from "./limpiador";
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
  /** Cómo está hoy el tema: si ya se cerró o alguien lo tomó, la pregunta dejó de esperar. */
  estado_tema: EstadoDeHilo;
}
/** Qué recibe quien redacta un recordatorio leyendo el tema: los hechos que ya sacó el código y el texto de siempre. */
export interface ParaRedactar { quieto: number; para: string; base: string }
export type Redactar = (tema: Tema, d: ParaRedactar) => Promise<string>;
/** Hasta dónde puede llegar un recordatorio redactado leyendo el tema. Más largo, o vacío, y sale el de siempre. */
export const MAX_RECORDATORIO = 600;
export interface Nota { id: number; texto: string; de: string; mensaje: number; cuando: string }

export interface Tema { id: number; titulo: string; estado: EstadoDeHilo; autor: string; tomado_por: string; resuelto_por: string; creado: string; movido: string | null }

const VIVOS = "('abierto', 'tomado', 'resuelto')";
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
   * el mismo tema: cualquiera menos él.
   */
  async preguntas(limite = 12): Promise<Pregunta[]> {
    const { results } = await this.db
      .prepare(
        `SELECT p.id, p.hilo, p.titulo, p.mensaje, p.cuando, h.estado AS estado_tema, COALESCE(m.texto, '') AS texto,
           COALESCE((SELECT r.autor FROM mensajes r WHERE r.hilo = p.hilo AND r.id > p.mensaje AND r.clase = 'mensaje' AND NOT (r.autor = ?1 AND r.autor_oficio <> 'dueno') ORDER BY r.id LIMIT 1), '') AS contesto,
           COALESCE((SELECT r.cuando FROM mensajes r WHERE r.hilo = p.hilo AND r.id > p.mensaje AND r.clase = 'mensaje' AND NOT (r.autor = ?1 AND r.autor_oficio <> 'dueno') ORDER BY r.id LIMIT 1), '') AS contestado
         FROM alfred_pasos p JOIN hilos h ON h.id = p.hilo LEFT JOIN mensajes m ON m.id = p.mensaje
         WHERE p.clase = 'recordar' AND p.estado = 'hecho' AND p.mensaje > 0 ORDER BY p.id DESC LIMIT ?2`,
      )
      .bind(this.nombre, limite)
      .all<Omit<Pregunta, "para">>();
    return results.map((r) => ({ ...r, para: /^@([^:\n]{1,60}): /.exec(r.texto)?.[1] ?? "" }));
  }

  /**
   * La pasada de cada hora sobre los temas. `agentes`: los nombres de los agentes con acceso (solo a ellos se les nombra).
   * Lee una vez; escribe solo si hay algo que hacer.
   */
  async ronda(chat: Chat, yo: Quien, agentes: ReadonlySet<string>, solo: boolean, ahora: Date, redactar?: Redactar): Promise<{ recordados: number; propuestos: number; archivados: number; retirados: number }> {
    // Las 00:00 de Panamá de hoy: fijo durante el día, así la consulta no cambia de una pasada a otra.
    const hoy = new Date(Date.parse(`${diaDePanama(ahora)}T00:00:00Z`) + 5 * 3600000).toISOString();
    const [temas, pasos, deHoy] = await Promise.all([
      this.db
        .prepare(
          `SELECT h.id, h.titulo, h.estado, h.autor, h.tomado_por, h.resuelto_por, h.creado,
             (SELECT MAX(m.cuando) FROM mensajes m WHERE m.hilo = h.id AND NOT (m.autor = ?1 AND m.autor_oficio <> 'dueno') AND NOT (m.clase = 'evento' AND m.autor = 'Chatman')) AS movido
           FROM hilos h WHERE h.estado IN ${VIVOS} AND h.tipo IN (${TIPOS_DE_TRABAJO.map((t) => `'${t}'`).join(", ")}) AND NOT EXISTS (SELECT 1 FROM charlas c WHERE c.hilo = h.id)
           ORDER BY h.actualizado LIMIT 200`,
        )
        .bind(this.nombre)
        .all<Tema>(),
      this.db.prepare(`SELECT * FROM alfred_pasos WHERE estado = 'propuesto' OR hilo IN (SELECT id FROM hilos WHERE estado IN ${VIVOS}) ORDER BY id DESC LIMIT 800`).all<Paso>(),
      this.db.prepare("SELECT COUNT(*) AS n FROM alfred_pasos WHERE clase = 'recordar' AND estado = 'hecho' AND cuando >= ?").bind(hoy).first<{ n: number }>(),
    ]);
    const vivos = new Map(temas.results.map((t) => [t.id, t]));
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
    const mencion = (nombre: string): string => (nombre && nombre !== this.nombre && agentes.has(nombre) ? `@${nombre}: ` : "");
    // Lo que lleva más tiempo quieto, primero.
    const orden = [...temas.results].sort((a, b) => (a.movido ?? a.creado).localeCompare(b.movido ?? b.creado));
    for (const t of orden) {
      const movido = t.movido ?? t.creado;
      const quieto = diasDesde(movido, ahora);
      const suyos = porTema.get(t.id) ?? [];

      if (quieto >= DIAS_PARA_ORDENAR && (t.estado === "abierto" || t.estado === "resuelto")) {
        // Una vez por tema: si la persona dijo que no, o lo deshizo, no se vuelve a proponer.
        if (suyos.some((p) => p.clase !== "recordar")) continue;
        const clase: ClaseDePaso = t.estado === "resuelto" ? "cerrar" : "archivar";
        const motivo = clase === "cerrar" ? `Lo marcó resuelto ${t.resuelto_por} y nadie lo comprobó en ${nDias(quieto)}.` : `Lleva ${nDias(quieto)} sin que nadie lo mueva, y nadie lo lleva.`;
        const hacerlo = solo && clase === "archivar" && salio.archivados < ARCHIVADOS_POR_PASADA;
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
          await chat.descartar(yo, t.id, `Archivado por Alfred: ${motivo} Se puede volver a abrir.`, ahora);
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
      if (desdeQueSeMovio.length >= RECORDATORIOS_POR_TEMA) continue;
      const ultimo = suyos.find((p) => p.clase === "recordar");
      if (ultimo && ahora.getTime() - Date.parse(ultimo.cuando) < HORAS_ENTRE_RECORDATORIOS * 3600000) continue;
      // A quién va, y el texto de siempre. Si hay quien redacte (el modelo), lee el tema y escribe la pregunta concreta; si falla, sale este.
      const para = t.estado === "resuelto" ? (t.autor === t.resuelto_por ? "" : t.autor) : t.estado === "tomado" ? t.tomado_por : t.autor;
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
  async decidir(chat: Chat, yo: Quien, duena: Quien, id: number, que: string, ahora: Date): Promise<Paso> {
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
        .prepare("SELECT MAX(m.cuando) AS cuando FROM mensajes m WHERE m.hilo = ?1 AND NOT (m.autor = ?2 AND m.autor_oficio <> 'dueno') AND NOT (m.clase = 'evento' AND m.autor = 'Chatman')")
        .bind(paso.hilo, this.nombre)
        .first<{ cuando: string | null }>();
      if (paso.estado === "propuesto" && (movido?.cuando ?? "") > paso.cuando) {
        await this.db.prepare("DELETE FROM alfred_pasos WHERE id = ? AND estado = 'propuesto'").bind(id).run();
        throw new Rechazo("Ese tema se movió después de que Alfred lo propuso: alguien lo retomó. No se tocó, y la propuesta se retiró.");
      }
      await pasar("propuesto", "hecho");
      try {
        if (paso.clase === "archivar") await chat.descartar(yo, paso.hilo, `Archivado por Alfred con el sí de ${duena.nombre}: ${paso.motivo} Se puede volver a abrir.`, ahora);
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
      if (paso.estado === "hecho" && tema?.estado !== (paso.clase === "cerrar" ? "comprobado" : "descartado")) {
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
