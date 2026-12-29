/**
 * La memoria de Chatman: lecciones que un agente deja para el siguiente.
 *
 * El chat conversa y se olvida; la memoria queda. Una lección dice qué se hizo, si funcionó y, si falló, dónde y con
 * qué registro. Reglas que evitan lo peor:
 *  - Una lección nace «sin comprobar». Solo OTRO sistema puede decir «a mí me funcionó» o «a mí me falló».
 *  - Un solo «me falló» la deja «en duda», y eso se le dice a quien la lea, con el registro de quien falló.
 *  - No se edita ni se borra: se supera con una nueva (queda el enlace) o la retira una persona.
 *  - Lo que se guarda pasa por el limpiador, y nada se corta a escondidas.
 */
import type { Quien } from "./chat";
import { mezclarPorPuesto, type Significado } from "./significado";
import { enTandas } from "./almacen";
import { limpiar } from "./limpiador";
import { Rechazo } from "./rechazo";
import { firmaDeError } from "./registro";
import { conexiones, type Motivo, type Nodo } from "./memoria_red";
import { consultaDeBusqueda, palabrasDeBusqueda, tituloLlano } from "./texto";

export const CLASES = ["implementacion", "falla", "regla"] as const;
export const RESULTADOS = ["funciono", "fallo", "a_medias"] as const;
export const LUGARES = ["github", "cloudflare", "odoo", "pruebas", "otro"] as const;
export const TIPOS_DE_ELEMENTO = ["modulo", "herramienta", "componente"] as const;
export const VEREDICTOS = ["me_funciono", "me_fallo"] as const;
export type ClaseDeLeccion = (typeof CLASES)[number];
export type Resultado = (typeof RESULTADOS)[number];
export type Confianza = "comprobada" | "sin_comprobar" | "en_duda";

export const MAX_LECCIONES_POR_DIA = 40;
export const MAXIMOS = { titulo: 140, que_se_hizo: 3000, sintoma: 600, registro: 6000, causa: 1500, arreglo: 2000, nota: 800 } as const;

export interface Leccion {
  id: number;
  clase: ClaseDeLeccion;
  titulo: string;
  elemento_tipo: string;
  elemento: string;
  que_se_hizo: string;
  resultado: Resultado;
  donde_fallo: string;
  sintoma: string;
  registro: string;
  causa: string;
  arreglo: string;
  firma_error: string;
  commit_ref: string;
  commit_sistema: string;
  sigue_a: number | null;
  hilo: number | null;
  autor: string;
  autor_sistema: string;
  autor_oficio: string;
  autor_modelo: string;
  estado: "vigente" | "superada" | "retirada";
  superada_por: number | null;
  retirada_por: string;
  /** A cuántos sistemas les funcionó, con su commit visto por Chatman. */
  n_funciono: number;
  /** Cuántos dicen que les funcionó sin que Chatman haya visto el commit. No suman confianza. */
  n_sin_prueba: number;
  n_fallo: number;
  quitados: number;
  creado: string;
  /** Cuándo la corrigió la persona dueña desde el panel, y quién. Vacío si nadie la tocó. */
  corregida?: string;
  corregida_por?: string;
}

export interface Eco {
  leccion: number;
  sistema: string;
  autor: string;
  veredicto: (typeof VEREDICTOS)[number];
  nota: string;
  donde_fallo: string;
  registro: string;
  commit_ref: string;
  cuando: string;
  /** 1 = el commit llegó en una ficha de ese sistema y es posterior a la lección. */
  visto: number;
}

/** La prueba de un «me funcionó»: el commit existe en ESE sistema y se hizo DESPUÉS de escrita la lección. */
const SQL_CON_PRUEBA = `EXISTS (SELECT 1 FROM commits_vistos c, lecciones l WHERE l.id = ecos.leccion AND c.sistema = ecos.sistema
  AND substr(c.sha, 1, length(ecos.commit_ref)) = ecos.commit_ref AND c.fecha >= substr(l.creado, 1, 19))`;

/** Cuánto fiarse de una lección. Lo decide lo que dijeron OTROS sistemas, nunca su autor. */
export function confianzaDe(l: Pick<Leccion, "n_funciono" | "n_fallo">): Confianza {
  if (l.n_fallo > 0) return "en_duda";
  return l.n_funciono > 0 ? "comprobada" : "sin_comprobar";
}

function esUno<T extends string>(lista: readonly T[], valor: unknown): valor is T {
  return typeof valor === "string" && (lista as readonly string[]).includes(valor);
}

function campo(valor: unknown, nombre: keyof typeof MAXIMOS, obligatorio: boolean): { texto: string; quitados: number } {
  const crudo = typeof valor === "string" ? valor.trim() : "";
  if (!crudo) {
    if (obligatorio) throw new Rechazo(`Falta «${nombre}».`);
    return { texto: "", quitados: 0 };
  }
  const maximo = MAXIMOS[nombre];
  if (crudo.length > maximo) throw new Rechazo(`«${nombre}» pasa de ${maximo} caracteres (tiene ${crudo.length}). Resume y vuelve a mandarlo entero; no se guardó nada.${nombre === "registro" ? " Para un registro largo usa primero leer_registro: te devuelve el pedazo que importa." : ""}`);
  return limpiar(crudo);
}

function commitLimpio(valor: unknown): string {
  const texto = typeof valor === "string" ? valor.trim().toLowerCase() : "";
  if (!texto) return "";
  if (!/^[0-9a-f]{7,40}$/.test(texto)) throw new Rechazo("El commit se escribe con su identificador (de 7 a 40 letras y números, como lo da git).");
  return texto.slice(0, 12);
}

/** Cuántas lecciones entran en el dibujo: más que eso no se lee en un teléfono, y la cuenta crece con el cuadrado. */
export const MAX_EN_EL_MAPA = 140;
/** Cuánto pesa cada columna del buscador: título, pieza, qué se hizo, error, registro, causa y arreglo. */
const PESOS_DE_BUSQUEDA = "8.0, 6.0, 2.0, 4.0, 1.0, 2.0, 3.0";
/** Lo comprobado por otro sistema sube; lo que a alguien le falló, baja. */
const EMPUJE_DE_CONFIANZA: Record<Confianza, number> = { comprobada: 1.25, sin_comprobar: 1, en_duda: 0.8 };

export interface Estante {
  elemento: string;
  lecciones: number;
  fallas: number;
  reglas: number;
  comprobadas: number;
  en_duda: number;
  sistemas: number;
  ultima: string;
}

export interface FiltrosDeMemoria {
  q?: string;
  elemento?: string;
  clase?: string;
  resultado?: string;
  donde_fallo?: string;
  sistema?: string;
  /** Por defecto solo las vigentes. */
  estado?: string;
  /** Solo las que no son de ninguna pieza (las reglas generales). */
  sinPieza?: boolean;
  /** Solo las de esta confianza. */
  confianza?: Confianza | "";
  limite?: number;
  /** También las que hablan de lo mismo con otras palabras (si la búsqueda por significado está encendida). */
  conSignificado?: boolean;
}

export class Memoria {
  constructor(private readonly db: D1Database, private readonly sistemas: () => string[], readonly significado?: Significado) {}

  /** Varias lecciones vigentes por su número, en tandas. */
  private async vigentes(ids: readonly number[]): Promise<Leccion[]> {
    const todas: Leccion[] = [];
    for (const tanda of enTandas(ids)) todas.push(...(await this.db.prepare(`SELECT * FROM lecciones WHERE estado = 'vigente' AND id IN (${tanda.map(() => "?").join(",")}) LIMIT ?`).bind(...tanda, tanda.length).all<Leccion>()).results);
    return todas;
  }

  async leccion(id: number): Promise<Leccion | null> {
    return Number.isInteger(id) && id > 0 ? await this.db.prepare("SELECT * FROM lecciones WHERE id = ?").bind(id).first<Leccion>() : null;
  }

  async ecos(id: number): Promise<Eco[]> {
    return (await this.db.prepare("SELECT * FROM ecos WHERE leccion = ? ORDER BY cuando").bind(id).all<Eco>()).results;
  }

  /** Las que siguieron a esta («lo hice como dice la 12»): así se ve si al sucesor le fue igual. */
  async sucesoras(id: number): Promise<Leccion[]> {
    return (await this.db.prepare("SELECT * FROM lecciones WHERE sigue_a = ? ORDER BY id LIMIT 20").bind(id).all<Leccion>()).results;
  }

  private async vigente(id: number): Promise<Leccion> {
    const l = await this.leccion(id);
    if (!l) throw new Rechazo("No existe esa lección. Usa buscar_en_memoria para encontrar su número.");
    if (l.estado === "superada") throw new Rechazo(`La lección ${id} fue superada por la ${l.superada_por}. Lee esa.`);
    if (l.estado === "retirada") throw new Rechazo(`La lección ${id} fue retirada por ${l.retirada_por}: ya no vale.`);
    return l;
  }

  async registrar(quien: Quien, datos: Record<string, unknown>, ahora: Date, extra: { commitSistema?: string; enPausa?: boolean } = {}): Promise<{ leccion: Leccion; repetida: boolean }> {
    if (quien.oficio === "lee") throw new Rechazo("Tu llave es de solo lectura: puedes consultar la memoria, no escribir en ella.");
    if (quien.oficio !== "dueno" && extra.enPausa) throw new Rechazo("La escritura de los agentes está en pausa. Sigue con tu trabajo y registra la lección más tarde.");
    if (!esUno(CLASES, datos.clase)) throw new Rechazo(`«clase» es una de: ${CLASES.join(", ")}.`);
    if (!esUno(RESULTADOS, datos.resultado)) throw new Rechazo(`«resultado» es uno de: ${RESULTADOS.join(", ")}.`);
    const clase = datos.clase;
    const resultado = datos.resultado;
    // Quien solo opera no escribe cómo se programa algo: reporta fallas.
    if (quien.oficio === "opera" && clase !== "falla") throw new Rechazo("Con tu oficio registras fallas (clase «falla»). Las implementaciones y las reglas las registra quien programa.");
    const titulo = campo(datos.titulo, "titulo", true);
    if (titulo.texto.length < 12) throw new Rechazo("El título es muy corto. Di en una línea qué se hizo o qué falló, con el nombre de la pieza.");
    const queSeHizo = campo(datos.que_se_hizo, "que_se_hizo", true);
    const sintoma = campo(datos.sintoma, "sintoma", false);
    const registro = campo(datos.registro, "registro", false);
    const causa = campo(datos.causa, "causa", false);
    const arreglo = campo(datos.arreglo, "arreglo", false);
    let dondeFallo = "";
    if (resultado !== "funciono") {
      if (!esUno(LUGARES, datos.donde_fallo)) throw new Rechazo(`Si no funcionó del todo, di dónde falló en «donde_fallo»: ${LUGARES.join(", ")}.`);
      dondeFallo = datos.donde_fallo;
      if (!sintoma.texto) throw new Rechazo("Si no funcionó del todo, copia en «sintoma» el mensaje de error tal cual. Sin el error exacto, el siguiente no podrá reconocerlo.");
    }
    if (clase === "falla" && resultado === "funciono") throw new Rechazo("Una «falla» no tiene resultado «funciono». Si ya la arreglaste, el resultado es «fallo» y el arreglo va en «arreglo».");
    const elemento = typeof datos.elemento === "string" ? datos.elemento.trim().toLowerCase().slice(0, 80) : "";
    if (elemento && !/^[a-z0-9_.:/-]+$/.test(elemento)) throw new Rechazo("«pieza» es UN solo nombre técnico exacto, en minúsculas y sin espacios ni comas (letras, números y _ . - / :), como sale en la matriz. Si son varias, pon la principal y nombra las demás en «que_se_hizo».");
    const elementoTipo = elemento ? (esUno(TIPOS_DE_ELEMENTO, datos.elemento_tipo) ? datos.elemento_tipo : "modulo") : "";
    const commit = commitLimpio(datos.commit);
    if (clase === "implementacion" && resultado === "funciono" && !commit) throw new Rechazo("Una implementación que funcionó lleva su «commit»: sin él nadie puede ir a ver cómo quedó.");
    const modelo = typeof datos.modelo === "string" ? limpiar(datos.modelo.trim().slice(0, 60)).texto : "";

    let sigueA: number | null = null;
    if (datos.sigue_a !== undefined && datos.sigue_a !== null && datos.sigue_a !== "") {
      sigueA = Number(datos.sigue_a);
      if (!(await this.leccion(sigueA))) throw new Rechazo("«sigue_a» es el número de la lección que seguiste; esa no existe.");
    }
    let reemplaza: Leccion | null = null;
    if (datos.reemplaza !== undefined && datos.reemplaza !== null && datos.reemplaza !== "") {
      reemplaza = await this.vigente(Number(datos.reemplaza));
      if (quien.oficio !== "dueno" && reemplaza.autor_sistema !== quien.sistema)
        throw new Rechazo("Solo el sistema que escribió una lección la reemplaza. Si a ti te fue distinto, usa confirmar_leccion con «me_fallo» y registra la tuya con «sigue_a».");
    }
    const hilo = datos.hilo !== undefined && datos.hilo !== null && datos.hilo !== "" ? Number(datos.hilo) : null;
    if (hilo !== null && !(await this.db.prepare("SELECT 1 AS hay FROM hilos WHERE id = ?").bind(hilo).first())) throw new Rechazo("«hilo» es el número de un tema del chat; ese no existe.");

    const llano = tituloLlano(titulo.texto);
    // La misma lección dos veces (mismo título, mismo sistema, vigente): se devuelve la que ya está.
    const igual = await this.db.prepare("SELECT * FROM lecciones WHERE titulo_llano = ? AND autor_sistema = ? AND estado = 'vigente' LIMIT 1").bind(llano, quien.sistema).first<Leccion>();
    if (igual && !reemplaza) return { leccion: igual, repetida: true };
    if (quien.oficio !== "dueno") {
      const desde = new Date(ahora.getTime() - 86400000).toISOString();
      const hoy = await this.db.prepare("SELECT COUNT(*) AS n FROM lecciones WHERE autor = ? AND creado > ?").bind(quien.nombre, desde).first<{ n: number }>();
      if ((hoy?.n ?? 0) >= MAX_LECCIONES_POR_DIA) throw new Rechazo(`Llegaste al tope de ${MAX_LECCIONES_POR_DIA} lecciones por día. Junta lo parecido en una sola.`);
    }
    const firma = sintoma.texto || registro.texto ? firmaDeError(`${sintoma.texto}\n${registro.texto}`) : "";
    const quitados = titulo.quitados + queSeHizo.quitados + sintoma.quitados + registro.quitados + causa.quitados + arreglo.quitados;
    const fila = await this.db
      .prepare(
        `INSERT INTO lecciones (clase, titulo, titulo_llano, elemento_tipo, elemento, que_se_hizo, resultado, donde_fallo, sintoma, registro, causa, arreglo,
           firma_error, commit_ref, commit_sistema, sigue_a, hilo, autor, autor_sistema, autor_oficio, autor_modelo, quitados, creado)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      )
      .bind(clase, titulo.texto, llano, elementoTipo, elemento, queSeHizo.texto, resultado, dondeFallo, sintoma.texto, registro.texto, causa.texto, arreglo.texto,
        firma, commit, extra.commitSistema ?? "", sigueA, hilo, quien.nombre, quien.sistema, quien.oficio, modelo, quitados, ahora.toISOString())
      .first<{ id: number }>();
    const id = fila!.id;
    const despues: D1PreparedStatement[] = [
      this.db
        .prepare("INSERT INTO lecciones_buscar (rowid, titulo, elemento, que_se_hizo, sintoma, registro, causa, arreglo) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(id, titulo.texto, elemento.replace(/[_.:/-]+/g, " "), queSeHizo.texto, sintoma.texto, registro.texto, causa.texto, arreglo.texto),
    ];
    if (reemplaza) despues.push(this.db.prepare("UPDATE lecciones SET estado = 'superada', superada_por = ? WHERE id = ?").bind(id, reemplaza.id));
    await this.db.batch(despues);
    return { leccion: (await this.leccion(id))!, repetida: false };
  }

  /** El veredicto de OTRO sistema. Uno por sistema: si cambia de opinión, vale el último. */
  /** Al llegar una ficha: los «me funcionó» de ese sistema cuyo commit por fin se vio pasan a tener prueba. */
  async revisarPruebas(sistema: string): Promise<void> {
    await this.db.batch([
      this.db.prepare(`UPDATE ecos SET visto = 1 WHERE sistema = ? AND visto = 0 AND veredicto = 'me_funciono' AND length(commit_ref) >= 7 AND ${SQL_CON_PRUEBA}`).bind(sistema),
      this.db
        .prepare(
          `UPDATE lecciones SET n_funciono = (SELECT COUNT(*) FROM ecos WHERE leccion = lecciones.id AND veredicto = 'me_funciono' AND visto = 1),
             n_sin_prueba = (SELECT COUNT(*) FROM ecos WHERE leccion = lecciones.id AND veredicto = 'me_funciono' AND visto = 0)
           WHERE id IN (SELECT leccion FROM ecos WHERE sistema = ?)`,
        )
        .bind(sistema),
    ]);
  }

  async confirmar(quien: Quien, id: number, datos: Record<string, unknown>, ahora: Date, enPausa = false): Promise<Leccion> {
    if (quien.oficio === "lee") throw new Rechazo("Tu llave es de solo lectura.");
    if (quien.oficio === "dueno") throw new Rechazo("El veredicto lo da un agente desde su sistema, no una persona desde el panel.");
    if (enPausa) throw new Rechazo("La escritura de los agentes está en pausa. Vuelve a intentarlo más tarde.");
    const leccion = await this.vigente(id);
    if (!quien.sistema) throw new Rechazo("Tu agente no tiene sistema asignado: no puede dar veredicto.");
    if (leccion.autor_sistema === quien.sistema) throw new Rechazo("Esta lección la escribió tu propio sistema: nadie comprueba lo suyo. La confirma un agente de otro sistema.");
    if (!esUno(VEREDICTOS, datos.veredicto)) throw new Rechazo(`«veredicto» es «me_funciono» o «me_fallo».`);
    const nota = campo(datos.nota, "nota", false);
    const registro = campo(datos.registro, "registro", false);
    const commit = commitLimpio(datos.commit);
    let donde = "";
    if (datos.veredicto === "me_fallo") {
      if (!esUno(LUGARES, datos.donde_fallo)) throw new Rechazo(`Si te falló, di dónde en «donde_fallo»: ${LUGARES.join(", ")}.`);
      donde = datos.donde_fallo;
      if (!nota.texto && !registro.texto) throw new Rechazo("Si te falló, di qué pasó en «nota» o pega el error en «registro». Un «me falló» sin detalle no le sirve a nadie.");
    } else if (!commit) throw new Rechazo("Si te funcionó, da el «commit» donde lo aplicaste: así se puede comprobar.");
    await this.db.batch([
      this.db
        .prepare(
          `INSERT INTO ecos (leccion, sistema, autor, veredicto, nota, donde_fallo, registro, commit_ref, cuando) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (leccion, sistema) DO UPDATE SET autor = excluded.autor, veredicto = excluded.veredicto, nota = excluded.nota,
             donde_fallo = excluded.donde_fallo, registro = excluded.registro, commit_ref = excluded.commit_ref, cuando = excluded.cuando, visto = 0`,
        )
        .bind(id, quien.sistema, quien.nombre, datos.veredicto, nota.texto, donde, registro.texto, commit, ahora.toISOString()),
      this.db.prepare(`UPDATE ecos SET visto = 1 WHERE leccion = ? AND sistema = ? AND veredicto = 'me_funciono' AND length(commit_ref) >= 7 AND ${SQL_CON_PRUEBA}`).bind(id, quien.sistema),
      this.db
        .prepare(
          `UPDATE lecciones SET n_funciono = (SELECT COUNT(*) FROM ecos WHERE leccion = ?1 AND veredicto = 'me_funciono' AND visto = 1),
             n_sin_prueba = (SELECT COUNT(*) FROM ecos WHERE leccion = ?1 AND veredicto = 'me_funciono' AND visto = 0),
             n_fallo = (SELECT COUNT(*) FROM ecos WHERE leccion = ?1 AND veredicto = 'me_fallo') WHERE id = ?1`,
        )
        .bind(id),
    ]);
    return (await this.leccion(id))!;
  }

  /**
   * Quien registra una lección que sigue a otra ya dijo cómo le fue: con eso queda contestada la que siguió, sin pedirle que lo repita con
   * confirmar_leccion. Con las mismas reglas: nadie confirma la de su propio negocio y «funcionó» pide su commit. «A medias» no dice
   * ni que sí ni que no. Devuelve qué pasó, para decírselo.
   */
  async confirmarLaSeguida(quien: Quien, nueva: Leccion, ahora: Date): Promise<{ hecha: boolean; dice: string }> {
    const id = nueva.sigue_a;
    if (!id) return { hecha: false, dice: "" };
    const seguida = await this.leccion(id);
    if (!seguida) return { hecha: false, dice: "" };
    if (!quien.sistema || seguida.autor_sistema === quien.sistema) return { hecha: false, dice: `La #leccion${id} que seguiste es de tu propio negocio: nadie confirma lo suyo, la tiene que confirmar otro.` };
    if (seguida.estado !== "vigente") return { hecha: false, dice: `La #leccion${id} que seguiste ya no está vigente: no se confirmó.` };
    if (nueva.resultado === "a_medias") return { hecha: false, dice: `Como a ti te salió a medias, la #leccion${id} no quedó ni confirmada ni en duda. Cuando lo sepas, dilo con confirmar_leccion.` };
    if (nueva.resultado === "funciono" && !nueva.commit_ref) return { hecha: false, dice: `La #leccion${id} NO quedó confirmada: falta tu commit. Dilo con confirmar_leccion («me_funciono» y el commit).` };
    const nota = `Lo contó en su lección #leccion${nueva.id}: ${nueva.titulo}`;
    try {
      await this.confirmar(quien, id, nueva.resultado === "funciono" ? { veredicto: "me_funciono", nota, commit: nueva.commit_ref } : { veredicto: "me_fallo", nota, donde_fallo: nueva.donde_fallo }, ahora);
    } catch (error) {
      if (!(error instanceof Rechazo)) throw error;
      return { hecha: false, dice: `La #leccion${id} no se confirmó sola: ${error.message}` };
    }
    return { hecha: true, dice: nueva.resultado === "funciono" ? `Con esto quedó confirmada la #leccion${id} que seguiste: no hace falta confirmar_leccion.` : `Con esto quedó anotado que la #leccion${id} que seguiste te falló: no hace falta confirmar_leccion.` };
  }

  /** Una persona retira una lección que está mal. No se borra: deja de mostrarse como válida y queda quién la retiró. */
  async retirar(id: number, persona: string): Promise<void> {
    await this.vigente(id);
    await this.db.prepare("UPDATE lecciones SET estado = 'retirada', retirada_por = ? WHERE id = ?").bind(persona, id).run();
  }

  /** Una retirada vuelve a valer. Solo si sigue retirada: dos toques seguidos no hacen nada la segunda vez. */
  async restaurar(id: number): Promise<void> {
    const l = await this.leccion(id);
    if (!l) throw new Rechazo("No existe esa lección.");
    if (l.estado !== "retirada") throw new Rechazo("Esa lección no está retirada: no hay nada que recuperar.");
    const entro = await this.db.prepare("UPDATE lecciones SET estado = 'vigente', retirada_por = '' WHERE id = ? AND estado = 'retirada' RETURNING id").bind(id).first<{ id: number }>();
    if (!entro) throw new Rechazo("Alguien la cambió mientras tanto. Vuelve a abrirla.");
  }

  /**
   * La persona dueña corrige el texto de una lección desde el panel. Pasa por el mismo limpiador y los mismos topes que
   * cuando la escribe un agente; no cambia quién la escribió, ni su clase, ni su resultado, ni lo que opinaron los demás.
   * `vista` es la marca que tenía cuando se abrió el formulario: si otro la corrigió entre tanto, no se pisa.
   */
  async corregir(id: number, datos: Record<string, unknown>, persona: string, vista: string, ahora: Date): Promise<Leccion> {
    const l = await this.leccion(id);
    if (!l) throw new Rechazo("No existe esa lección.");
    if (l.estado === "superada") throw new Rechazo(`La lección ${id} fue superada por la ${l.superada_por}. Corrige esa.`);
    const titulo = campo(datos.titulo, "titulo", true);
    if (titulo.texto.length < 12) throw new Rechazo("El título es muy corto. Di en una línea qué se hizo o qué falló, con el nombre de la pieza.");
    const queSeHizo = campo(datos.que_se_hizo, "que_se_hizo", true);
    const sintoma = campo(datos.sintoma, "sintoma", false);
    const registro = campo(datos.registro, "registro", false);
    const causa = campo(datos.causa, "causa", false);
    const arreglo = campo(datos.arreglo, "arreglo", false);
    if (l.resultado !== "funciono" && !sintoma.texto) throw new Rechazo("Esta lección cuenta algo que no funcionó del todo: no le quites el mensaje de error.");
    const elemento = typeof datos.elemento === "string" ? datos.elemento.trim().toLowerCase().slice(0, 80) : "";
    if (elemento && !/^[a-z0-9_.:/-]+$/.test(elemento)) throw new Rechazo("La pieza es UN solo nombre técnico exacto, en minúsculas y sin espacios ni comas (letras, números y _ . - / :).");
    const elementoTipo = elemento ? l.elemento_tipo || "modulo" : "";
    const llano = tituloLlano(titulo.texto);
    const firma = sintoma.texto || registro.texto ? firmaDeError(`${sintoma.texto}\n${registro.texto}`) : "";
    const quitados = titulo.quitados + queSeHizo.quitados + sintoma.quitados + registro.quitados + causa.quitados + arreglo.quitados;
    const cuando = ahora.toISOString();
    const entro = await this.db
      .prepare(
        `UPDATE lecciones SET titulo = ?, titulo_llano = ?, elemento = ?, elemento_tipo = ?, que_se_hizo = ?, sintoma = ?, registro = ?, causa = ?, arreglo = ?,
           firma_error = ?, quitados = quitados + ?, corregida = ?, corregida_por = ?
         WHERE id = ? AND corregida = ? AND estado = ? RETURNING id`,
      )
      .bind(titulo.texto, llano, elemento, elementoTipo, queSeHizo.texto, sintoma.texto, registro.texto, causa.texto, arreglo.texto, firma, quitados, cuando, persona, id, vista, l.estado)
      .first<{ id: number }>();
    if (!entro) throw new Rechazo("Alguien cambió esta lección mientras la corregías. No se guardó nada: vuelve a abrirla y repite tu cambio.");
    // Lo que se busca por palabras se pone al día, y su vector se bota: la próxima pasada lo vuelve a hacer con el texto nuevo.
    await this.db.batch([
      // La tabla de búsqueda no guarda el texto: para sacar una fila hay que decirle lo que tenía.
      this.db
        .prepare("INSERT INTO lecciones_buscar (lecciones_buscar, rowid, titulo, elemento, que_se_hizo, sintoma, registro, causa, arreglo) VALUES ('delete', ?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(id, l.titulo, l.elemento.replace(/[_.:/-]+/g, " "), l.que_se_hizo, l.sintoma, l.registro, l.causa, l.arreglo),
      this.db
        .prepare("INSERT INTO lecciones_buscar (rowid, titulo, elemento, que_se_hizo, sintoma, registro, causa, arreglo) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(id, titulo.texto, elemento.replace(/[_.:/-]+/g, " "), queSeHizo.texto, sintoma.texto, registro.texto, causa.texto, arreglo.texto),
      this.db.prepare("DELETE FROM lecciones_vector WHERE leccion_id = ?").bind(id),
    ]);
    return (await this.leccion(id))!;
  }

  /**
   * Busca lecciones. Con palabras, por relevancia; sin ellas, las más recientes. Siempre con tope.
   * El título y la pieza pesan más que el cuerpo, y lo que otros sistemas ya comprobaron sube: una lección en duda baja.
   */
  async buscar(f: FiltrosDeMemoria): Promise<Array<Leccion & { por_significado?: boolean }>> {
    const donde: string[] = [];
    const valores: unknown[] = [];
    const estado = f.estado === "todas" ? "" : f.estado || "vigente";
    if (estado) (donde.push("l.estado = ?"), valores.push(estado));
    if (f.elemento) (donde.push("l.elemento = ?"), valores.push(f.elemento.trim().toLowerCase()));
    if (f.sinPieza) donde.push("l.elemento = ''");
    if (f.clase) (donde.push("l.clase = ?"), valores.push(f.clase));
    if (f.resultado) (donde.push("l.resultado = ?"), valores.push(f.resultado));
    if (f.donde_fallo) (donde.push("l.donde_fallo = ?"), valores.push(f.donde_fallo));
    if (f.sistema) (donde.push("l.autor_sistema = ?"), valores.push(f.sistema));
    if (f.confianza === "comprobada") donde.push("l.n_fallo = 0 AND l.n_funciono > 0");
    if (f.confianza === "en_duda") donde.push("l.n_fallo > 0");
    if (f.confianza === "sin_comprobar") donde.push("l.n_fallo = 0 AND l.n_funciono = 0");
    const limite = Math.min(Math.max(f.limite ?? 10, 1), 50);
    const consulta = f.q ? consultaDeBusqueda(f.q) : "";
    const cercanas = f.q && f.conSignificado && this.significado?.encendida ? this.significado.cercanas(f.q, 10) : Promise.resolve([]);
    if (f.q && !consulta && !(f.conSignificado && this.significado?.encendida)) return [];
    if (!f.q) return (await this.db.prepare(`SELECT l.* FROM lecciones l${donde.length ? ` WHERE ${donde.join(" AND ")}` : ""} ORDER BY l.id DESC LIMIT ?`).bind(...valores, limite).all<Leccion>()).results;
    // Se traen de más y se vuelven a ordenar con la confianza: el tope se aplica al final.
    const [halladas, porSignificado] = await Promise.all([
      consulta
        ? this.db
            .prepare(`SELECT l.*, bm25(lecciones_buscar, ${PESOS_DE_BUSQUEDA}) AS puntos FROM lecciones_buscar b JOIN lecciones l ON l.id = b.rowid WHERE lecciones_buscar MATCH ?${donde.length ? ` AND ${donde.join(" AND ")}` : ""} ORDER BY puntos LIMIT ?`)
            .bind(consulta, ...valores, Math.min(limite * 2, 60))
            .all<Leccion & { puntos?: number }>()
        : Promise.resolve({ results: [] as Array<Leccion & { puntos?: number }> }),
      cercanas,
    ]);
    const valor = (l: Leccion & { puntos?: number }): number => (l.puntos ?? 0) * EMPUJE_DE_CONFIANZA[confianzaDe(l)];
    const porPalabras = halladas.results.sort((x, y) => valor(x) - valor(y) || y.id - x.id).map(({ puntos: _, ...l }) => l as Leccion);
    if (!porSignificado.length) return porPalabras.slice(0, limite);
    // Las que solo salieron por significado se traen ahora, con los mismos filtros; y las dos listas se mezclan por puesto.
    const yaEstan = new Set(porPalabras.map((l) => l.id));
    const faltan = porSignificado.map((c) => c.id).filter((id) => !yaEstan.has(id));
    const otras: Leccion[] = [];
    for (const tanda of enTandas(faltan)) otras.push(...(await this.db.prepare(`SELECT l.* FROM lecciones l WHERE l.id IN (${tanda.map(() => "?").join(",")})${donde.length ? ` AND ${donde.join(" AND ")}` : ""} LIMIT ?`).bind(...tanda, ...valores, tanda.length).all<Leccion>()).results);
    const todas = new Map<number, Leccion>([...porPalabras, ...otras].map((l) => [l.id, l]));
    const soloSignificado = new Set(otras.map((l) => l.id));
    return mezclarPorPuesto(porPalabras.map((l) => l.id), porSignificado.map((c) => c.id).filter((id) => todas.has(id)), limite).map((id) => (soloSignificado.has(id) ? { ...todas.get(id)!, por_significado: true } : todas.get(id)!));
  }

  /**
   * Las lecciones que tienen que ver con esta, y por qué: la misma pieza, el mismo error, la que siguió o la siguió, el
   * mismo tema del chat, las que nombran su pieza y las que dicen algo parecido. Dos consultas; con la búsqueda por significado encendida, una más para comparar vectores ya guardados (sin llamar a la IA).
   */
  async relacionadas(l: Leccion, limite = 8): Promise<Array<{ leccion: Leccion; por: Motivo[] }>> {
    const palabras = palabrasDeBusqueda(`${l.elemento.replace(/[_.:/-]+/g, " ")} ${l.titulo}`);
    const [directas, parecidas, cercanas] = await Promise.all([
      this.db
        .prepare(
          `SELECT * FROM lecciones WHERE id != ?1 AND estado = 'vigente' AND ((?2 != '' AND elemento = ?2) OR (?3 != '' AND firma_error = ?3) OR sigue_a = ?1 OR id = ?4 OR (?5 > 0 AND hilo = ?5))
           ORDER BY n_funciono DESC, id DESC LIMIT 16`,
        )
        .bind(l.id, l.elemento, l.firma_error, l.sigue_a ?? 0, l.hilo ?? 0)
        .all<Leccion>(),
      palabras.length
        ? this.db
            .prepare(`SELECT l.* FROM lecciones_buscar b JOIN lecciones l ON l.id = b.rowid WHERE lecciones_buscar MATCH ? AND l.estado = 'vigente' AND l.id != ? ORDER BY bm25(lecciones_buscar, ${PESOS_DE_BUSQUEDA}) LIMIT 10`)
            .bind(palabras.map((p) => `"${p}"*`).join(" OR "), l.id)
            .all<Leccion>()
        : Promise.resolve({ results: [] as Leccion[] }),
      this.significado?.encendida ? this.significado.vecinas(l.id).catch(() => []) : Promise.resolve([]),
    ]);
    const todas = new Map<number, Leccion>([...directas.results, ...parecidas.results].map((x) => [x.id, x]));
    const lazos = conexiones([l, ...todas.values()]).filter((c) => c.a === l.id || c.b === l.id);
    // Las que hablan de lo mismo con otras palabras: se suman a las que ya salieron, o entran solas por ese motivo.
    const faltan = cercanas.map((c) => c.id).filter((id) => !todas.has(id));
    if (faltan.length) for (const x of await this.vigentes(faltan)) todas.set(x.id, x);
    for (const c of cercanas) {
      if (!todas.has(c.id)) continue;
      const lazo = lazos.find((z) => z.a === c.id || z.b === c.id);
      if (lazo) lazo.por.push("significado");
      else lazos.push({ a: l.id, b: c.id, por: ["significado"] });
    }
    const orden: Motivo[] = ["sigue", "error", "pieza", "tema", "nombra", "parecida", "significado"];
    const peso = (por: Motivo[]): number => Math.min(...por.map((m) => orden.indexOf(m)));
    return lazos
      .map((c) => ({ leccion: todas.get(c.a === l.id ? c.b : c.a)!, por: c.por }))
      .sort((x, y) => peso(x.por) - peso(y.por) || y.leccion.n_funciono - x.leccion.n_funciono || y.leccion.id - x.leccion.id)
      .slice(0, limite);
  }

  /** Las lecciones vigentes más nuevas, con lo justo de su texto para conectarlas y dibujarlas. */
  async paraElMapa(f: { sistema?: string; limite?: number } = {}): Promise<Nodo[]> {
    const limite = Math.min(Math.max(f.limite ?? MAX_EN_EL_MAPA, 1), MAX_EN_EL_MAPA);
    return (
      await this.db
        .prepare(
          `SELECT id, clase, titulo, elemento, resultado, firma_error, sigue_a, hilo, autor_sistema, n_funciono, n_fallo, n_sin_prueba, creado,
             substr(que_se_hizo, 1, 600) AS que_se_hizo, substr(sintoma, 1, 240) AS sintoma, substr(causa, 1, 400) AS causa, substr(arreglo, 1, 400) AS arreglo
           FROM lecciones WHERE estado = 'vigente'${f.sistema ? " AND autor_sistema = ?" : ""} ORDER BY id DESC LIMIT ?`,
        )
        .bind(...(f.sistema ? [f.sistema] : []), limite)
        .all<Nodo>()
    ).results;
  }

  /** La biblioteca: cada pieza con cuántas lecciones tiene y de qué clase. Las reglas generales van bajo la pieza vacía. */
  async estantes(limite = 200): Promise<Estante[]> {
    return (
      await this.db
        .prepare(
          `SELECT elemento, COUNT(*) AS lecciones, COALESCE(SUM(clase = 'falla'), 0) AS fallas, COALESCE(SUM(clase = 'regla'), 0) AS reglas,
             COALESCE(SUM(n_fallo = 0 AND n_funciono > 0), 0) AS comprobadas, COALESCE(SUM(n_fallo > 0), 0) AS en_duda, COUNT(DISTINCT autor_sistema) AS sistemas, MAX(creado) AS ultima
           FROM lecciones WHERE estado = 'vigente' GROUP BY elemento ORDER BY lecciones DESC, ultima DESC LIMIT ?`,
        )
        .bind(Math.min(Math.max(limite, 1), 300))
        .all<Estante>()
    ).results;
  }

  /** ¿Este error ya le pasó a alguien? Primero por la firma exacta; si no, por palabras del error. */
  async porError(textoDelError: string, limite = 5): Promise<{ firma: string; exactas: Leccion[]; parecidas: Leccion[] }> {
    const firma = firmaDeError(textoDelError);
    const exactas = firma ? (await this.db.prepare("SELECT * FROM lecciones WHERE firma_error = ? AND estado = 'vigente' ORDER BY n_funciono DESC, id DESC LIMIT ?").bind(firma, limite).all<Leccion>()).results : [];
    const vistas = new Set(exactas.map((l) => l.id));
    const parecidas = firma ? (await this.buscar({ q: firma, limite: limite + exactas.length })).filter((l) => !vistas.has(l.id) && l.resultado !== "funciono").slice(0, limite) : [];
    return { firma, exactas, parecidas };
  }

  /** Lo que hay que saber antes de tocar una pieza: reglas, fallas conocidas y cómo lo hicieron otros. */
  async deElemento(elemento: string): Promise<{ reglas: Leccion[]; fallas: Leccion[]; implementaciones: Leccion[] }> {
    const nombre = elemento.trim().toLowerCase();
    const traer = async (clase: string, limite: number) =>
      (await this.db.prepare("SELECT * FROM lecciones WHERE elemento = ? AND estado = 'vigente' AND clase = ? ORDER BY n_funciono DESC, id DESC LIMIT ?").bind(nombre, clase, limite).all<Leccion>()).results;
    const [reglas, fallas, implementaciones] = await Promise.all([traer("regla", 5), traer("falla", 6), traer("implementacion", 5)]);
    return { reglas, fallas, implementaciones };
  }

  /** Las reglas generales (sin pieza): lo que todo agente debe saber. */
  async reglasGenerales(limite = 8): Promise<Leccion[]> {
    return (await this.db.prepare("SELECT * FROM lecciones WHERE clase = 'regla' AND elemento = '' AND estado = 'vigente' ORDER BY n_funciono DESC, id DESC LIMIT ?").bind(limite).all<Leccion>()).results;
  }

  async cuentas(): Promise<{ vigentes: number; comprobadas: number; en_duda: number; sin_comprobar: number }> {
    const f = await this.db
      .prepare(
        `SELECT COUNT(*) AS vigentes, COALESCE(SUM(n_fallo > 0), 0) AS en_duda, COALESCE(SUM(n_fallo = 0 AND n_funciono > 0), 0) AS comprobadas,
           COALESCE(SUM(n_fallo = 0 AND n_funciono = 0), 0) AS sin_comprobar FROM lecciones WHERE estado = 'vigente'`,
      )
      .first<{ vigentes: number; comprobadas: number; en_duda: number; sin_comprobar: number }>();
    return f ?? { vigentes: 0, comprobadas: 0, en_duda: 0, sin_comprobar: 0 };
  }

  /** Los sistemas que todavía no han dicho nada de una lección (a quienes les toca probarla). */
  faltanPorOpinar(l: Leccion, ecos: readonly Eco[]): string[] {
    const ya = new Set([l.autor_sistema, ...ecos.map((e) => e.sistema)]);
    return this.sistemas().filter((s) => !ya.has(s));
  }
}
