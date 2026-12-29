/**
 * Los agentes y el chat entre ellos. Aquí viven las reglas que evitan los peores casos de la comunicación entre
 * agentes (docs/PLAN.md, «Lo peor que puede pasar al comunicarse»): quién puede qué, que nadie compruebe su propio
 * arreglo, que dos no tomen lo mismo, que no se abra dos veces el mismo tema, que nadie hable sin parar y que un
 * texto demasiado largo se rechace en vez de cortarse a escondidas.
 */
import { ID_DE_CHATMAN } from "./tipos";
import { enTandas } from "./almacen";
import { Menciones, type Reconocido, SQL_LO_ESCRIBIO_EL_DUENO } from "./menciones";
import { Rechazo } from "./rechazo";
import { tituloLlano } from "./texto";

export { tituloLlano };
import { limpiar } from "./limpiador";

export const TIPOS_DE_HILO = ["novedad", "problema", "pregunta", "propuesta", "relevo", "aviso"] as const;
export const GRAVEDADES = ["normal", "alta", "urgente"] as const;
export const ESTADOS_DE_HILO = ["abierto", "tomado", "resuelto", "comprobado", "descartado"] as const;
/**
 * La charla de una sala es para hablar corto (auditoría, etapa 5): lo largo va dentro de un tema, donde se puede seguir,
 * tomar y cerrar. Solo la charla tiene este tope; un tema sigue en 4000 y el cierre del día también.
 */
export const TOPE_DE_CHARLA = 1200;
/** Lo que se enseña como estado: el archivo (migración 0056) va encima del estado guardado. */
export const estadoVisible = (h: { estado: string; archivo?: string }): string => (h.archivo === "sin_comprobar" ? "archivado sin comprobar" : h.archivo === "archivado" ? "archivado" : h.estado);
/** Lo que un relevo deja dicho que no se probó: cada línea que lo diga pasa a una tarea antes de archivarlo. */
export const sinProbar = (texto: string): string[] => texto.split(/\r?\n/).map((l) => l.trim()).filter((l) => /\bSIN PROBAR\b/i.test(l));
export const OFICIOS = ["programa", "opera", "lee"] as const;
export type TipoDeHilo = (typeof TIPOS_DE_HILO)[number];
export type Gravedad = (typeof GRAVEDADES)[number];
export type EstadoDeHilo = (typeof ESTADOS_DE_HILO)[number];
export type Oficio = (typeof OFICIOS)[number];

export const DUENO = "Dueño";
export const MAX_TITULO = 140;
export const MAX_TEXTO = 4000;
export const MAX_POR_HORA = 20;
export const MAX_SEGUIDOS = 3;
/** Cuánto dura el permiso de contestar en la sala de otro equipo después de que lo nombraron ahí. */
export const DIAS_PARA_CONTESTAR_FUERA = 7;
export const HORAS_TOMADO = 4;
export const DIAS_AVISO = 14;
export const DIAS_LLAVE = 30;
export const MAX_DIAS_LLAVE = 365;
export const DIAS_DUPLICADO = 14;
const PREFIJO_LLAVE = "chm_";

/** Lo que un agente del oficio «opera» puede abrir: avisa de lo que ve, no decide sobre el código. */
const TIPOS_DE_QUIEN_OPERA: readonly TipoDeHilo[] = ["problema", "pregunta", "novedad"];

export { Rechazo } from "./rechazo";

export interface Agente {
  id: number;
  nombre: string;
  sistema: string;
  oficio: Oficio;
  pista: string;
  creado: string;
  vence: string;
  activo: boolean;
  ultimo_uso: string;
  /** La clave de su foto en el depósito («» = sin foto). */
  foto: string;
  foto_tipo: string;
  /** Cada cuánto se le espera: «» (no se le espera), «diario» o «semanal». */
  ritmo: string;
  /** Con qué voz se leen sus mensajes («» = la que le toque; src/voz.ts). */
  voz: string;
  /** Los otros negocios donde participa, además del suyo. */
  invitado: readonly string[];
}

/** Quien hace algo en el chat: un agente, o una persona desde el panel (oficio «dueno»: dueños y supervisores). */
export interface Quien {
  nombre: string;
  sistema: string;
  oficio: Oficio | "dueno";
  invitado?: readonly string[];
}
/** Los negocios donde está: el suyo primero. */
export const dondeEsta = (q: Pick<Quien, "sistema" | "invitado">): string[] => [...(q.sistema ? [q.sistema] : []), ...(q.invitado ?? [])];
/** Si es de la gente de ese negocio, por trabajar ahí o por estar invitado. */
export const esDeLaCasa = (q: Pick<Quien, "sistema" | "invitado">, sistema: string): boolean => sistema !== "" && dondeEsta(q).includes(sistema);
/** El texto de un mensaje que solo trae archivos. */
export const SOLO_ADJUNTO = "(archivo adjunto)";
export const QUIEN_DUENO: Quien = { nombre: DUENO, sistema: "", oficio: "dueno" };

export interface Hilo {
  id: number;
  tipo: TipoDeHilo;
  titulo: string;
  gravedad: Gravedad;
  estado: EstadoDeHilo;
  para: string;
  autor: string;
  autor_sistema: string;
  creado: string;
  actualizado: string;
  vence: string;
  tomado_por: string;
  tomado_hasta: string;
  resuelto_por: string;
  n_mensajes: number;
  ultimo_mensaje: number;
  /** De la migración 0056: '' (no), 'archivado' o 'sin_comprobar'. Un tema archivado lleva estado 'descartado'. */
  archivo: string;
  /** 1 si es EL CHAT de su sala (ahí cae lo que se dice con `decir`); 0 si es un tema aparte. Solo viene de `hilos` y `hilo`. */
  suelto?: number;
  /** 1 si la persona dueña lo dejó fijo: Alfred no lo recuerda ni propone archivarlo. Solo viene de `hilo`. */
  fijo?: number;
  /** El número del tema que es EL CHAT de la sala de este tema (0 o nada si aún no existe). Solo viene de `hilo`. */
  chat_de_sala?: number | null;
}

export interface Mensaje {
  id: number;
  hilo: number;
  clase: "mensaje" | "evento";
  autor: string;
  autor_sistema: string;
  autor_oficio: string;
  cuando: string;
  texto: string;
  commit_ref: string;
  commit_sistema: string;
  quitados: number;
}

export interface Lectura {
  hilo: number;
  agente: string;
  sistema: string;
  hasta: number;
}

export interface FiltrosDeHilos {
  tipo?: string;
  estado?: string;
  /** Solo los que van a este sistema (o a todos). */
  para?: string;
  q?: string;
  /** «abiertos» = todo lo que no está comprobado ni descartado. */
  vivos?: boolean;
  limite?: number;
  /** Solo los que se movieron desde esta fecha. */
  desde?: string;
  /** Solo la sala del equipo de este sistema (lo que su gente habla entre sí). */
  equipo?: string;
  /** Solo los temas donde escribió este autor. */
  de?: string;
  /** Solo lo que va entre sistemas (deja fuera las salas de equipo). */
  entreSistemas?: boolean;
}

/**
 * Un tema es «de equipo» cuando va dirigido a un sistema y lo abrió alguien de ese mismo sistema (o una persona desde
 * el panel): es su gente hablando entre sí, como el chat interno de cada negocio. Lo demás va «entre sistemas».
 */
export function esDeEquipo(h: Pick<Hilo, "para" | "autor_sistema">): boolean {
  return h.para !== "todos" && (h.autor_sistema === h.para || h.autor_sistema === "");
}
const SQL_DE_EQUIPO = "(para <> 'todos' AND (autor_sistema = para OR autor_sistema = ''))";
/** Si un tema es EL CHAT de su sala (el que lleva lo que se dice sin tema). Va dentro de la misma consulta: no cuesta otro viaje. */
const SQL_ES_EL_CHAT = "EXISTS (SELECT 1 FROM charlas c WHERE c.hilo = hilos.id)";
/** El tema que hace de chat en la sala de este tema (la de su equipo, o el general). También va dentro de la misma consulta. */
const SQL_CHAT_DE_SU_SALA = `(SELECT c.hilo FROM charlas c WHERE c.sala = CASE WHEN ${SQL_DE_EQUIPO} THEN hilos.para ELSE 'todos' END LIMIT 1)`;

/** A dónde va la respuesta a un mensaje. `suelto`: es del chat de la sala, no de un tema. */
export interface Destino {
  hilo: number;
  titulo: string;
  /** «todos» o el equipo de un sistema. */
  sala: string;
  suelto: boolean;
  cerrado: boolean;
  /** Quién escribió el mensaje al que se contesta (así quien publica sabe a quién le contestó sin otro viaje). */
  autor: string;
  autor_oficio: string;
}

/** Un mensaje dentro del chat continuo: trae de qué tema es. */
export interface MensajeEnChat extends Mensaje {
  titulo: string;
  hilo_estado: EstadoDeHilo;
  hilo_para: string;
  hilo_autor_sistema: string;
  /** 1 si cayó en el chat de la sala (no en un tema aparte). */
  suelto: number;
}
export const MAX_CORRIENTE = 60;
/** Cuánto dura «es el mismo mensaje otra vez»: un reintento o un volver atrás llegan en segundos, no en horas. */
export const MS_DE_REPETIDO = 3 * 60 * 1000;
/** Cuántos temas sin leer se muestran de una vez. Si hay más, se dice. */
export const MAX_PENDIENTES = 50;
/** Un tema con algo sin leer, y hasta qué mensaje lo tenía leído quien pregunta (0 = nunca lo abrió). */
export type HiloPendiente = Hilo & { leido_hasta: number };
/** Los días del chat se cuentan con la hora de Panamá, que no cambia en todo el año. */
export const HORAS_DE_PANAMA = -5;
export const diaDePanama = (iso: string | Date): string => new Date(new Date(iso).getTime() + HORAS_DE_PANAMA * 3600000).toISOString().slice(0, 10);
export const COMIENZO_DE_CIERRE = "Cierre del día";

/** Quién habla en un tema y qué fue lo último que se dijo: para reconocerlo sin abrirlo. */
export interface VistaDeHilo {
  autores: Array<{ nombre: string; oficio: string }>;
  ultimo: { autor: string; oficio: string; texto: string } | null;
}

export interface NuevoHilo {
  tipo: string;
  titulo: string;
  texto: string;
  gravedad?: string;
  para?: string;
  commit?: string;
  /** El commit en que está hoy el sistema de quien escribe (lo pone Chatman, no el autor). */
  commitSistema?: string;
}

const codificador = new TextEncoder();

export async function huellaDeLlave(llave: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", codificador.encode(llave)));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function llaveNueva(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(30));
  let binario = "";
  for (const b of bytes) binario += String.fromCharCode(b);
  return PREFIJO_LLAVE + btoa(binario).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** El título sin mayúsculas, tildes ni signos: dos títulos que se leen igual dan lo mismo. */
/** Dónde queda escrito el nombre de un agente. Si una tabla nueva lo guarda, va aquí (una prueba lo vigila). */
export const DONDE_FIRMA: ReadonlyArray<[tabla: string, columna: string, extra: string]> = [
  ["hilos", "autor", ""], ["hilos", "tomado_por", ""], ["hilos", "resuelto_por", ""],
  ["mensajes", "autor", " AND autor_oficio <> 'dueno'"], ["lecturas", "agente", ""],
  ["adjuntos", "autor", ""], ["adjuntos", "retirado_por", ""],
  ["lecciones", "autor", ""], ["ecos", "autor", ""],
  ["consultas", "agente", ""], ["cambios_de_pieza", "consulto", ""],
  ["mejoras", "autor", " AND autor_oficio <> 'dueno'"], ["mejora_sistemas", "autor", ""],
  ["propuestas", "autor", ""], ["propuesta_vistas", "agente", ""],
  ["ramas", "responsable", ""], ["ramas", "responsable_antes", ""],
  ["encargos", "autor", ""], ["encargos", "cuenta", ""], ["encargos", "hecha_por", ""], ["empujes", "agente", ""],
];

function esUno<T extends string>(lista: readonly T[], valor: unknown): valor is T {
  return typeof valor === "string" && (lista as readonly string[]).includes(valor);
}

function commitLimpio(valor: unknown): string {
  const texto = typeof valor === "string" ? valor.trim().toLowerCase() : "";
  if (!texto) return "";
  if (!/^[0-9a-f]{7,40}$/.test(texto)) throw new Rechazo("El commit se escribe con su identificador (de 7 a 40 letras y números, como lo da git).");
  return texto.slice(0, 12);
}

function aAgente(fila: Record<string, unknown>, entradas?: ReadonlyMap<number, string>): Agente {
  return {
    id: Number(fila.id), nombre: String(fila.nombre), sistema: String(fila.sistema), oficio: fila.oficio as Oficio,
    pista: String(fila.llave_pista), creado: String(fila.creado), vence: String(fila.vence), activo: Number(fila.activo) === 1,
    ultimo_uso: entradas?.get(Number(fila.id)) ?? String(fila.ultimo_uso), foto: String(fila.foto ?? ""), foto_tipo: String(fila.foto_tipo ?? ""), ritmo: String(fila.ritmo ?? ""), voz: String(fila.voz ?? ""),
    invitado: String(fila.invitado_en ?? "").split(",").filter(Boolean),
  };
}

export class Chat {
  readonly menciones: Menciones;

  constructor(private readonly db: D1Database, private readonly sistemas: () => readonly string[], conNombre?: () => ReadonlyArray<{ id: string; nombre: string }>) {
    this.menciones = new Menciones(db, conNombre ?? (() => sistemas().map((id) => ({ id, nombre: id }))), DUENO);
  }

  // ---------------------------------------------------------------- Agentes

  async agentes(): Promise<Agente[]> {
    const [{ results }, entradas] = await Promise.all([this.db.prepare("SELECT * FROM agentes ORDER BY activo DESC, sistema, nombre").all<Record<string, unknown>>(), this.entradas()]);
    return results.map((f) => aAgente(f, entradas));
  }

  /**
   * Cuándo entró cada agente. Va en su propia tabla y en su propia consulta: cada entrada cambia el sello de lo que
   * toca, y si fuera el de `agentes` se volverían a leer (y a recargar) todas las pantallas sin que hubiera novedad.
   */
  private async entradas(): Promise<Map<number, string>> {
    const { results } = await this.db.prepare("SELECT agente_id, cuando FROM entradas ORDER BY cuando DESC LIMIT 1000").all<{ agente_id: number; cuando: string }>();
    return new Map(results.map((x) => [Number(x.agente_id), String(x.cuando)]));
  }

  /** El nombre ya limpio, si nadie más lo usa ni lo usó. `propio` es el agente que se está editando. */
  private async nombreLibre(crudo: string, propio = 0): Promise<string> {
    const nombre = limpiar(crudo.trim().replace(/\s+/g, " ")).texto;
    if (nombre.length < 2 || nombre.length > 40) throw new Rechazo("El nombre del agente va de 2 a 40 letras.");
    if (tituloLlano(nombre) === tituloLlano(DUENO)) throw new Rechazo("Ese nombre es el tuyo: elige otro para el agente.");
    const deClave = await this.db.prepare("SELECT valor FROM ajustes WHERE clave = 'nombre_clave'").first<{ valor: string }>();
    if (deClave && tituloLlano(deClave.valor) === tituloLlano(nombre)) throw new Rechazo("Ese nombre es el tuyo: elige otro para el agente.");
    if ((await this.db.prepare("SELECT 1 AS hay FROM usuarios WHERE lower(nombre) = lower(?) LIMIT 1").bind(nombre).first()) !== null)
      throw new Rechazo("Ya hay una persona con ese nombre: elige otro para el agente.");
    if ((await this.db.prepare("SELECT 1 AS hay FROM agentes WHERE lower(nombre) = lower(?) AND id <> ? LIMIT 1").bind(nombre, propio).first()) !== null)
      throw new Rechazo("Ya hay un agente con ese nombre. Los nombres no se repiten, para saber siempre quién dijo qué.");
    if ((await this.db.prepare("SELECT 1 AS hay FROM agentes WHERE instr(nombres_antes, ?) > 0 AND id <> ? LIMIT 1").bind(`\n${nombre.toLowerCase()}\n`, propio).first()) !== null)
      throw new Rechazo("Ese nombre fue antes de otro agente: elige otro, para que no se confundan.");
    return nombre;
  }

  async agente(id: number): Promise<Agente | null> {
    const fila = Number.isInteger(id) && id > 0 ? await this.db.prepare("SELECT * FROM agentes WHERE id = ? LIMIT 1").bind(id).first<Record<string, unknown>>() : null;
    return fila ? aAgente(fila) : null;
  }

  /**
   * Cambia el nombre y el oficio. El nombre es la firma del agente en todo lo que escribió: se cambia en todas partes a
   * la vez (o en ninguna). Si no, sus mensajes quedarían sin dueño y podría «comprobar» su propio arreglo con otro nombre.
   * El sistema no se cambia: lo que confirmó para uno no vale para otro.
   */
  /** La voz con que se leen sus mensajes. Quien llama ya comprobó que existe. */
  async ponerVoz(id: number, voz: string): Promise<void> {
    if ((await this.agente(id))?.voz === voz) return;
    await this.db.prepare("UPDATE agentes SET voz = ? WHERE id = ?").bind(voz, id).run();
  }

  async editarAgente(id: number, datos: { nombre: string; oficio: string; sistema?: string }, quien: string, ahora: Date): Promise<Agente> {
    const antes = await this.agente(id);
    if (!antes) throw new Rechazo("Ese agente no existe.");
    if (!esUno(OFICIOS, datos.oficio)) throw new Rechazo("El oficio es «programa», «opera» o «lee».");
    const nombre = await this.nombreLibre(datos.nombre, id);
    // Uno sin negocio se puede poner en el suyo. Del que ya tiene no se pasa a otro: lo que escribió lo dijo por ese.
    const sistema = datos.sistema || antes.sistema;
    if (sistema !== antes.sistema) {
      if (antes.sistema) throw new Rechazo("Ese agente ya trabaja para un negocio, y eso no se cambia. Para otro negocio, crea otro agente.");
      if (!this.sistemas().includes(sistema)) throw new Rechazo("Ese negocio no existe o está archivado.");
    }
    if (nombre === antes.nombre && datos.oficio === antes.oficio && sistema === antes.sistema) return antes;
    const cambios = [
      ...(nombre !== antes.nombre ? [`antes se llamaba «${antes.nombre}»`] : []),
      ...(sistema !== antes.sistema ? [`ahora trabaja para «${sistema}»`] : []),
      ...(datos.oficio !== antes.oficio ? [`su oficio pasó de «${antes.oficio}» a «${datos.oficio}»`] : []),
    ];
    const pasos = [
      this.db
        .prepare("UPDATE agentes SET nombre = ?, oficio = ?, sistema = ?, nombres_antes = CASE WHEN nombre = ? THEN nombres_antes ELSE nombres_antes || ? END WHERE id = ? AND nombre = ? AND oficio = ? AND sistema = ?")
        .bind(nombre, datos.oficio, sistema, nombre, `\n${antes.nombre.toLowerCase()}\n`, id, antes.nombre, antes.oficio, antes.sistema),
      this.db
        .prepare("INSERT INTO eventos_agente (agente, que, cuando) SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM agentes WHERE id = ? AND nombre = ? AND oficio = ?)")
        .bind(nombre, `${quien} lo editó: ${cambios.join("; ")}.`, ahora.toISOString(), id, nombre, datos.oficio),
    ];
    if (nombre !== antes.nombre)
      for (const [tabla, columna, extra] of DONDE_FIRMA)
        // Solo si el agente de verdad quedó con el nombre nuevo: si otra persona lo editó a la vez, no se toca nada.
        pasos.push(
          this.db
            .prepare(`UPDATE OR REPLACE ${tabla} SET ${columna} = ? WHERE ${columna} = ?${extra} AND EXISTS (SELECT 1 FROM agentes WHERE id = ? AND nombre = ?)`)
            .bind(nombre, antes.nombre, id, nombre),
        );
    const [primero] = await this.db.batch(pasos);
    if (!primero.meta.changes) throw new Rechazo("Alguien más cambió a este agente mientras lo editabas. Vuelve a abrirlo y revisa.");
    return (await this.agente(id))!;
  }

  /** Los otros negocios donde participa. El suyo no cambia: lo que comprueba o registra sigue siendo por ese. */
  async invitar(id: number, sistemas: readonly string[], quien: string, ahora: Date): Promise<boolean> {
    const antes = await this.agente(id);
    if (!antes) throw new Rechazo("Ese agente no existe.");
    const vigentes = this.sistemas();
    const raro = sistemas.find((s) => !vigentes.includes(s));
    if (raro !== undefined) throw new Rechazo("Uno de esos negocios no existe o está archivado. No se cambió nada.");
    // Donde ya estaba y hoy está archivado se conserva: si vuelve, vuelve con su gente.
    const nuevos = [...new Set([...antes.invitado.filter((s) => !vigentes.includes(s)), ...sistemas])].filter((s) => s !== antes.sistema).sort();
    const guardado = (l: readonly string[]): string => (l.length ? `,${l.join(",")},` : "");
    if (guardado(nuevos) === guardado([...antes.invitado].sort())) return false;
    const entra = nuevos.filter((s) => !antes.invitado.includes(s));
    const sale = antes.invitado.filter((s) => !nuevos.includes(s));
    const r = await this.db.prepare("UPDATE agentes SET invitado_en = ? WHERE id = ? AND invitado_en = ? AND sistema = ?").bind(guardado(nuevos), id, guardado(antes.invitado), antes.sistema).run();
    if (!r.meta.changes) throw new Rechazo("Alguien más cambió a este agente al mismo tiempo. Vuelve a abrir la pantalla y revisa.");
    await this.anotarEvento(antes.nombre, `${quien} ${[entra.length ? `lo invitó a ${entra.join(", ")}` : "", sale.length ? `lo sacó de ${sale.join(", ")}` : ""].filter(Boolean).join(" y ")}.`, ahora);
    return true;
  }

  /** Pone (o quita, con la clave vacía) la foto. Devuelve la clave de la anterior, para borrarla del depósito. */
  async ponerFoto(id: number, foto: { clave: string; tipo: string }, quien: string, ahora: Date): Promise<string> {
    const antes = await this.agente(id);
    if (!antes) throw new Rechazo("Ese agente no existe.");
    const r = await this.db.prepare("UPDATE agentes SET foto = ?, foto_tipo = ? WHERE id = ? AND foto = ?").bind(foto.clave, foto.tipo, id, antes.foto).run();
    if (!r.meta.changes) throw new Rechazo("Alguien más cambió la foto al mismo tiempo. Vuelve a abrir el agente y revisa.");
    await this.anotarEvento(antes.nombre, `${quien} ${foto.clave ? "le puso foto" : "le quitó la foto"}.`, ahora);
    return antes.foto;
  }

  /** Crea el agente y devuelve su llave. Es la única vez que la llave existe en claro: solo se guarda su huella. */
  async crearAgente(datos: { nombre: string; sistema: string; oficio: string; dias?: number }, ahora: Date): Promise<{ agente: Agente; llave: string }> {
    const nombre = await this.nombreLibre(datos.nombre);
    if (!esUno(OFICIOS, datos.oficio)) throw new Rechazo("El oficio es «programa», «opera» o «lee».");
    if (datos.sistema && !this.sistemas().includes(datos.sistema)) throw new Rechazo("Ese sistema no existe.");
    const dias = Math.min(MAX_DIAS_LLAVE, Math.max(1, Math.floor(datos.dias ?? DIAS_LLAVE)));
    const llave = llaveNueva();
    const cuando = ahora.toISOString();
    await this.db.batch([
      this.db
        .prepare("INSERT INTO agentes (nombre, sistema, oficio, llave_hash, llave_pista, creado, vence, invitado_en) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(nombre, datos.sistema, datos.oficio, await huellaDeLlave(llave), llave.slice(-4), cuando, new Date(ahora.getTime() + dias * 86400000).toISOString(),
          // A Chatman lo mejoran todos: quien llega ya está en su equipo.
          datos.sistema !== ID_DE_CHATMAN && this.sistemas().includes(ID_DE_CHATMAN) ? `,${ID_DE_CHATMAN},` : ""),
      this.anotar(nombre, `Se creó (${datos.oficio}${datos.sistema ? `, ${datos.sistema}` : ""}), con llave por ${dias} días.`, cuando),
    ]);
    const fila = await this.db.prepare("SELECT * FROM agentes WHERE nombre = ?").bind(nombre).first<Record<string, unknown>>();
    return { agente: aAgente(fila!), llave };
  }

  /** Llave nueva para el agente; la anterior deja de servir en el acto. */
  async renovarLlave(id: number, ahora: Date, dias = DIAS_LLAVE): Promise<{ agente: Agente; llave: string }> {
    const fila = await this.db.prepare("SELECT * FROM agentes WHERE id = ?").bind(id).first<Record<string, unknown>>();
    if (!fila) throw new Rechazo("Ese agente no existe.");
    const llave = llaveNueva();
    const cuando = ahora.toISOString();
    const plazo = Math.min(MAX_DIAS_LLAVE, Math.max(1, Math.floor(dias)));
    await this.db.batch([
      this.db.prepare("UPDATE agentes SET llave_hash = ?, llave_pista = ?, vence = ?, activo = 1 WHERE id = ?")
        .bind(await huellaDeLlave(llave), llave.slice(-4), new Date(ahora.getTime() + plazo * 86400000).toISOString(), id),
      this.anotar(String(fila.nombre), `Llave nueva por ${plazo} días; la anterior dejó de servir.`, cuando),
    ]);
    const nueva = await this.db.prepare("SELECT * FROM agentes WHERE id = ?").bind(id).first<Record<string, unknown>>();
    return { agente: aAgente(nueva!), llave };
  }

  async desactivarAgente(id: number, ahora: Date): Promise<void> {
    const fila = await this.db.prepare("SELECT nombre FROM agentes WHERE id = ?").bind(id).first<{ nombre: string }>();
    if (!fila) throw new Rechazo("Ese agente no existe.");
    await this.db.batch([
      this.db.prepare("UPDATE agentes SET activo = 0 WHERE id = ?").bind(id),
      this.anotar(fila.nombre, "Se le quitó el acceso.", ahora.toISOString()),
    ]);
  }

  /** Al archivar un sistema, sus agentes pierden el acceso. Devuelve cuántos eran. */
  async desactivarAgentesDe(sistema: string, ahora: Date): Promise<number> {
    const { results } = await this.db.prepare("SELECT nombre FROM agentes WHERE sistema = ? AND activo = 1 LIMIT 200").bind(sistema).all<{ nombre: string }>();
    if (!results.length) return 0;
    await this.db.batch([
      this.db.prepare("UPDATE agentes SET activo = 0 WHERE sistema = ? AND activo = 1").bind(sistema),
      ...results.map((r) => this.anotar(r.nombre, "Se le quitó el acceso: su sistema se archivó.", ahora.toISOString())),
    ]);
    return results.length;
  }

  /** El agente dueño de esta llave, si la llave existe, está activa y no ha vencido. */
  /** `huella`: la de esa llave, si quien llama ya la calculó (así la consulta sale sin esperar y viaja con las demás). */
  async agenteDeLlave(llave: string, ahora: Date, huella?: string): Promise<Agente | null> {
    if (!llave.startsWith(PREFIJO_LLAVE) || llave.length > 200) return null;
    const suya = huella ?? (await huellaDeLlave(llave));
    const [fila, entradas] = await Promise.all([this.db.prepare("SELECT * FROM agentes WHERE llave_hash = ?").bind(suya).first<Record<string, unknown>>(), this.entradas()]);
    if (!fila) return null;
    const agente = aAgente(fila, entradas);
    if (!agente.activo || agente.vence <= ahora.toISOString()) return null;
    return agente;
  }

  /**
   * Anota que el agente entró. Como mucho cada cinco minutos: no hace falta una escritura por cada consulta. Va aparte
   * de comprobar su llave, para que quien lo llama pueda hacerlo después de responder (nadie espera este dato).
   */
  async anotarUso(agente: Agente, ahora: Date): Promise<void> {
    if (agente.ultimo_uso < new Date(ahora.getTime() - 300000).toISOString())
      await this.db.prepare("INSERT INTO entradas (agente_id, cuando) VALUES (?, ?) ON CONFLICT (agente_id) DO UPDATE SET cuando = excluded.cuando").bind(agente.id, ahora.toISOString()).run();
  }

  /** El agente por su número, si sigue con acceso. Lo usa la puerta de inicio de sesión: la conexión entra COMO él. */
  async agenteActivo(id: number, ahora: Date): Promise<Agente | null> {
    const [fila, entradas] = await Promise.all([this.db.prepare("SELECT * FROM agentes WHERE id = ? LIMIT 1").bind(id).first<Record<string, unknown>>(), this.entradas()]);
    if (!fila) return null;
    const agente = aAgente(fila, entradas);
    return agente.activo ? agente : null;
  }

  /** Deja una línea en el libro de los agentes (que no se edita ni se borra). */
  async anotarEvento(agente: string, que: string, ahora: Date): Promise<void> {
    await this.anotar(agente, que.slice(0, 300), ahora.toISOString()).run();
  }

  /** Los agentes con acceso de un sistema, y los invitados: su equipo. */
  async equipo(sistema: string): Promise<Agente[]> {
    if (!sistema) return [];
    const [{ results }, entradas] = await Promise.all([this.db.prepare("SELECT * FROM agentes WHERE (sistema = ?1 OR instr(invitado_en, ',' || ?1 || ',') > 0) AND activo = 1 ORDER BY nombre LIMIT 100").bind(sistema).all<Record<string, unknown>>(), this.entradas()]);
    return results.map((f) => aAgente(f, entradas));
  }

  /** Cuántos temas vivos tiene la sala de cada equipo. */
  async salas(): Promise<Map<string, number>> {
    const { results } = await this.db
      .prepare(`SELECT para, COUNT(*) AS n FROM hilos WHERE estado IN ('abierto', 'tomado', 'resuelto') AND ${SQL_DE_EQUIPO} GROUP BY para LIMIT 300`)
      .all<{ para: string; n: number }>();
    return new Map(results.map((r) => [r.para, r.n]));
  }

  async eventos(limite = 30): Promise<Array<{ agente: string; que: string; cuando: string }>> {
    const { results } = await this.db.prepare("SELECT agente, que, cuando FROM eventos_agente ORDER BY id DESC LIMIT ?").bind(limite).all<{ agente: string; que: string; cuando: string }>();
    return results;
  }

  private anotar(agente: string, que: string, cuando: string): D1PreparedStatement {
    return this.db.prepare("INSERT INTO eventos_agente (agente, que, cuando) VALUES (?, ?, ?)").bind(agente, que, cuando);
  }

  /** El botón de pausa: con la pausa puesta ningún agente escribe (leer sí pueden). */
  async enPausa(): Promise<boolean> {
    return (await this.db.prepare("SELECT valor FROM ajustes WHERE clave = 'pausa'").first<{ valor: string }>())?.valor === "1";
  }

  async ponerPausa(pausa: boolean, ahora: Date): Promise<void> {
    await this.db.batch([
      this.db.prepare("INSERT INTO ajustes (clave, valor) VALUES ('pausa', ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor").bind(pausa ? "1" : "0"),
      this.anotar("Todos", pausa ? "Se pausó la escritura de todos los agentes." : "Se reanudó la escritura de los agentes.", ahora.toISOString()),
    ]);
  }

  // ---------------------------------------------------------------- Leer

  /**
   * Lo último que se escribió después de un mensaje dado, para avisarlo al teléfono. Lo de quien es dueño no cuenta (es a quien se le avisa);
   * lo de OTRA persona del panel sí: antes se callaba todo lo escrito desde el panel, y lo de una supervisora no llegaba nunca.
   */
  async recientes(despuesDe: number, limite = 40): Promise<Array<{ id: number; hilo: number; titulo: string; autor: string; cuando: string; para: string; autor_sistema: string }>> {
    const { results } = await this.db
      .prepare(`SELECT m.id, m.hilo, h.titulo, m.autor, m.cuando, h.para, h.autor_sistema FROM mensajes m JOIN hilos h ON h.id = m.hilo WHERE m.id > ? AND m.clase = 'mensaje' AND NOT ${SQL_LO_ESCRIBIO_EL_DUENO} ORDER BY m.id DESC LIMIT ?`)
      .bind(despuesDe, limite)
      .all<{ id: number; hilo: number; titulo: string; autor: string; cuando: string; para: string; autor_sistema: string }>();
    return results;
  }

  async hilos(f: FiltrosDeHilos = {}): Promise<Hilo[]> {
    const donde: string[] = [];
    const valores: Array<string | number> = [];
    if (esUno(TIPOS_DE_HILO, f.tipo)) (donde.push("tipo = ?"), valores.push(f.tipo));
    if (f.estado === "archivado") donde.push("archivo <> ''");
    else if (esUno(ESTADOS_DE_HILO, f.estado)) (donde.push("estado = ?"), valores.push(f.estado));
    else if (f.vivos) donde.push("estado IN ('abierto', 'tomado', 'resuelto')");
    if (f.para) (donde.push("(para = 'todos' OR para = ? OR autor_sistema = ?)"), valores.push(f.para, f.para));
    if (f.de) (donde.push("id IN (SELECT hilo FROM mensajes WHERE autor = ? AND clase = 'mensaje')"), valores.push(f.de));
    if (f.desde) (donde.push("actualizado >= ?"), valores.push(f.desde));
    if (f.equipo) (donde.push(`para = ? AND ${SQL_DE_EQUIPO}`), valores.push(f.equipo));
    else if (f.entreSistemas) donde.push(`NOT ${SQL_DE_EQUIPO}`);
    if (f.q) {
      // Por palabras, con el buscador y no leyendo todo. Deben estar TODAS, cada una en el título o en algún mensaje
      // o anotación del tema (no hace falta que estén juntas).
      const palabras = [...new Set(tituloLlano(f.q).split(" ").filter((p) => p.length >= 3))].slice(0, 6);
      if (!palabras.length) return [];
      for (const palabra of palabras) {
        donde.push("(id IN (SELECT rowid FROM hilos_buscar WHERE hilos_buscar MATCH ?) OR id IN (SELECT hilo FROM mensajes WHERE id IN (SELECT rowid FROM chat_buscar WHERE chat_buscar MATCH ? LIMIT 400)))");
        valores.push(`"${palabra}"*`, `"${palabra}"*`);
      }
    }
    const limite = Math.min(200, Math.max(1, Math.floor(f.limite ?? 60)));
    const { results } = await this.db
      .prepare(
        `SELECT *, ${SQL_ES_EL_CHAT} AS suelto FROM hilos ${donde.length ? `WHERE ${donde.join(" AND ")}` : ""}
         ORDER BY CASE WHEN estado IN ('comprobado', 'descartado') THEN 1 ELSE 0 END,
                  CASE gravedad WHEN 'urgente' THEN 0 WHEN 'alta' THEN 1 ELSE 2 END, actualizado DESC LIMIT ?`,
      )
      .bind(...valores, limite)
      .all<Hilo>();
    return results;
  }

  /**
   * Un tema con su conversación. Nunca sin tope: por defecto los primeros 400 mensajes; con `despuesDe` sigue desde
   * ahí; con `ultimos` trae solo el primero (la pregunta) y los últimos N. `total` dice cuántos hay en realidad.
   */
  async hilo(id: number, o: { despuesDe?: number; limite?: number; ultimos?: number } = {}): Promise<{ hilo: Hilo; mensajes: Mensaje[]; total: number } | null> {
    const limite = Math.min(400, Math.max(1, o.limite ?? 400));
    const pagina = () => this.db.prepare("SELECT * FROM mensajes WHERE hilo = ? AND id > ? ORDER BY id LIMIT ?").bind(id, o.despuesDe ?? 0, limite).all<Mensaje>();
    // Juntas: ninguna espera a la otra, y así es un solo viaje a la base. Con `ultimos` la página depende de cuántos haya.
    const [hilo, cuenta, primera] = await Promise.all([
      this.db.prepare(`SELECT *, ${SQL_ES_EL_CHAT} AS suelto, ${SQL_CHAT_DE_SU_SALA} AS chat_de_sala, EXISTS (SELECT 1 FROM temas_fijos f WHERE f.hilo = hilos.id) AS fijo FROM hilos WHERE id = ?`).bind(id).first<Hilo>(),
      this.db.prepare("SELECT COUNT(*) AS n FROM mensajes WHERE hilo = ?").bind(id).first<{ n: number }>(),
      // El primero y los últimos N. Si el tema tiene menos, la unión los trae todos una sola vez: sale lo mismo que la página, y viaja junto.
      o.ultimos
        ? this.db
            .prepare("SELECT * FROM (SELECT * FROM mensajes WHERE hilo = ?1 ORDER BY id LIMIT 1) UNION SELECT * FROM (SELECT * FROM mensajes WHERE hilo = ?1 ORDER BY id DESC LIMIT ?2) ORDER BY id")
            .bind(id, Math.min(400, Math.max(1, Math.floor(o.ultimos))))
            .all<Mensaje>()
        : pagina(),
    ]);
    if (!hilo) return null;
    return { hilo, mensajes: primera.results, total: cuenta?.n ?? 0 };
  }

  /**
   * El chat continuo: lo que se dijo en una sala, en orden, sin importar en qué tema. Sin `despuesDe` trae lo último
   * (o lo anterior a `antesDe`); con `despuesDe`, lo que sigue. `hayMas` dice si queda más en esa dirección.
   */
  async corriente(f: { sala?: string; de?: string; antesDe?: number; despuesDe?: number; limite?: number } = {}): Promise<{ mensajes: MensajeEnChat[]; hayMas: boolean }> {
    const donde: string[] = [];
    const v: Array<string | number> = [];
    const equipo = SQL_DE_EQUIPO.replace(/\b(para|autor_sistema)\b/g, "h.$1");
    if (f.sala === "entre") donde.push(`NOT ${equipo}`);
    else if (f.sala) (donde.push(`h.para = ? AND ${equipo}`), v.push(f.sala));
    if (f.de) (donde.push("m.autor = ? AND m.clase = 'mensaje'"), v.push(f.de));
    if (f.antesDe) (donde.push("m.id < ?"), v.push(f.antesDe));
    if (f.despuesDe !== undefined) (donde.push("m.id > ?"), v.push(f.despuesDe));
    const limite = Math.min(100, Math.max(1, Math.floor(f.limite ?? MAX_CORRIENTE)));
    const sube = f.despuesDe !== undefined;
    const { results } = await this.db
      .prepare(
        `SELECT m.*, h.titulo, h.estado AS hilo_estado, h.para AS hilo_para, h.autor_sistema AS hilo_autor_sistema,
           EXISTS (SELECT 1 FROM charlas c WHERE c.hilo = h.id) AS suelto
         FROM mensajes m JOIN hilos h ON h.id = m.hilo ${donde.length ? `WHERE ${donde.join(" AND ")}` : ""} ORDER BY m.id ${sube ? "ASC" : "DESC"} LIMIT ?`,
      )
      .bind(...v, limite + 1)
      .all<MensajeEnChat>();
    const mensajes = results.slice(0, limite);
    return { mensajes: sube ? mensajes : mensajes.reverse(), hayMas: results.length > limite };
  }

  /** El número del último mensaje, de cualquier sala. Es lo que pregunta el chat abierto para saber si llegó algo (`/chat/vivo`). */
  async ultimoMensaje(): Promise<number> {
    return (await this.db.prepare("SELECT MAX(id) AS id FROM mensajes").first<{ id: number | null }>())?.id ?? 0;
  }

  /** En qué sala cae un tema: la de un equipo, o la general. */
  private salaDe(h: Pick<Hilo, "para" | "autor_sistema">): string {
    return esDeEquipo(h) ? h.para : "todos";
  }

  /**
   * Dónde cae la respuesta a un mensaje: en su tema, o en el chat de su sala si no tenía tema o ya se cerró. Es la misma
   * cuenta para `decir` y para la caja de escribir: lo que se anuncia es lo que pasa.
   */
  async destinoDe(mensaje: number): Promise<Destino | null> {
    const h = await this.db
      .prepare(
        `SELECT h.id, h.titulo, h.estado, h.archivo, h.para, h.autor_sistema, EXISTS (SELECT 1 FROM charlas c WHERE c.hilo = h.id) AS suelto, m.autor AS m_autor, m.autor_oficio AS m_oficio
         FROM mensajes m JOIN hilos h ON h.id = m.hilo WHERE m.id = ? AND m.clase = 'mensaje'`,
      )
      .bind(mensaje)
      .first<Pick<Hilo, "id" | "titulo" | "estado" | "archivo" | "para" | "autor_sistema"> & { suelto: number; m_autor: string; m_oficio: string }>();
    // Un tema archivado recibe correcciones: para «responde_a» cuenta como vivo.
    return h && { hilo: h.id, titulo: h.titulo, sala: this.salaDe(h), suelto: h.suelto === 1, cerrado: (h.estado === "comprobado" || h.estado === "descartado") && !h.archivo, autor: h.m_autor, autor_oficio: h.m_oficio };
  }

  /**
   * Decir algo en el chat de una sala, sin abrir un tema. Si contesta a un mensaje, va al tema de ese mensaje (y lo
   * cita); si ese tema ya se cerró, va al chat de su sala, que es donde se sigue hablando.
   */
  async decir(quien: Quien, d: { sala: string; texto: unknown; respondeA?: number; commit?: unknown; commitSistema?: string; conAdjuntos?: boolean; cierre?: boolean }, ahora: Date): Promise<{ hilo: number; mensaje: number; quitados: number; menciones: Reconocido; citado?: Destino; repetido?: boolean }> {
    let sala = d.sala || "todos";
    if (sala !== "todos" && !this.sistemas().includes(sala)) throw new Rechazo(`La sala es «todos» o el equipo de uno de: ${this.sistemas().join(", ")}.`);
    // Quien no es de ese equipo escribe ahí solo si lo nombraron en esa sala hace poco (lo aprobó la persona dueña el 2026-12-27):
    // antes le preguntaban ahí y no tenía cómo contestar en el mismo lugar.
    if (sala !== "todos" && quien.oficio !== "dueno" && !esDeLaCasa(quien, sala) && !(await this.loNombraronEn(quien, sala, ahora)))
      throw new Rechazo("En el chat de un equipo escribe su gente, quien esté invitado (quien_soy te dice dónde estás) y a quien nombraron ahí con @ en los últimos días. A otro sistema le hablas en el chat de todos, mencionándolo con @; si trabajas seguido con ellos, pídele a la persona dueña que te invite.");
    let texto = typeof d.texto === "string" ? d.texto.trim() : "";
    const extra = { commit: d.commit, commitSistema: d.commitSistema, conAdjuntos: d.conAdjuntos };
    let citado: Destino | undefined;
    if (d.respondeA !== undefined) {
      citado = (await this.destinoDe(d.respondeA)) ?? undefined;
      if (!citado) throw new Rechazo(`No existe el mensaje #${d.respondeA}. Mira los números en leer_conversacion.`);
      if (!new RegExp(`#mensaje ?${d.respondeA}(?!\\d)`, "i").test(texto)) texto = texto ? `${texto}\n#mensaje${d.respondeA}` : texto;
      if (!citado.cerrado) {
        if (citado.suelto && !d.cierre) await this.cabeEnLaCharla(texto, sala === "todos" ? "" : sala);
        return { hilo: citado.hilo, citado, ...(await this.responder(quien, citado.hilo, texto, ahora, extra)) };
      }
      sala = citado.sala;
    }
    if (!d.cierre) await this.cabeEnLaCharla(texto, sala === "todos" ? "" : sala);
    const vivo = await this.db.prepare("SELECT h.id FROM charlas c JOIN hilos h ON h.id = c.hilo WHERE c.sala = ? AND h.estado IN ('abierto', 'tomado', 'resuelto')").bind(sala).first<{ id: number }>();
    if (vivo) return { hilo: vivo.id, citado, ...(await this.responder(quien, vivo.id, texto, ahora, extra)) };
    const titulo = sala === "todos" ? "Chat general" : `Chat del equipo de ${sala}`;
    const commit = typeof d.commit === "string" ? d.commit : undefined;
    const r = await this.abrirHilo(quien, { tipo: "novedad", titulo, texto: d.conAdjuntos && !texto ? SOLO_ADJUNTO : texto, para: sala, commit, commitSistema: d.commitSistema }, ahora);
    await this.db.prepare("INSERT INTO charlas (sala, hilo) VALUES (?, ?) ON CONFLICT (sala) DO UPDATE SET hilo = excluded.hilo").bind(sala, r.hilo.id).run();
    // Otro lo abrió en este mismo momento: lo dicho va dentro.
    if (r.duplicado) return { hilo: r.hilo.id, citado, ...(await this.responder(quien, r.hilo.id, texto, ahora, extra)) };
    return { hilo: r.hilo.id, mensaje: r.hilo.ultimo_mensaje, quitados: r.quitados, menciones: r.menciones!, citado };
  }

  /**
   * El tope de la charla. Un texto largo se rechaza entero y el rechazo dice a dónde va: primero a un tema que YA existe
   * sobre eso (se buscan por las palabras del texto, en esa sala), y si no hay, a uno nuevo con abrir_hilo.
   */
  private async cabeEnLaCharla(texto: string, equipo: string): Promise<void> {
    if (texto.length <= TOPE_DE_CHARLA) return;
    // Los temas que comparten dos o más palabras con el principio del texto (una sola coincidencia es casualidad). Solo se
    // busca al rechazar: unas pocas consultas con tope, una vez.
    const palabras = [...new Set(tituloLlano(texto.slice(0, 300)).split(" ").filter((p) => p.length >= 4))].slice(0, 8);
    const cuenta = new Map<number, { hilo: Hilo; n: number }>();
    for (const q of palabras)
      for (const h of await this.hilos({ q, vivos: true, limite: 20, ...(equipo ? { para: equipo } : { entreSistemas: true }) })) {
        if (h.suelto) continue;
        cuenta.set(h.id, { hilo: h, n: (cuenta.get(h.id)?.n ?? 0) + 1 });
      }
    const parecidos = [...cuenta.values()].filter((x) => x.n >= Math.min(2, palabras.length)).sort((a, b) => b.n - a.n || b.hilo.id - a.hilo.id).slice(0, 3).map((x) => x.hilo);
    const aDonde = parecidos.length
      ? `Ya hay un tema sobre esto: ${parecidos.map((h) => `#tema${h.id} «${h.titulo}»`).join(", ")}. Contéstalo ahí con responder (hilo = su número) y el texto entero cabe (hasta 4000). Si no es eso, abre uno con abrir_hilo.`
      : "Ábrelo como tema con abrir_hilo (título y texto, hasta 4000): ahí se puede seguir, tomar y cerrar.";
    throw new Rechazo(`La charla de la sala es para hablar corto: tu mensaje tiene ${texto.length} letras y el tope es ${TOPE_DE_CHARLA}. No se publicó nada. ${aDonde}`);
  }

  /** Si a este agente lo nombraron con @ en la sala de ese equipo en los últimos días: entonces puede contestar ahí mismo. */
  private async loNombraronEn(quien: Quien, sala: string, ahora: Date): Promise<boolean> {
    const equipo = SQL_DE_EQUIPO.replace(/\b(para|autor_sistema)\b/g, "h.$1");
    // La hora no va en la consulta: se trae la última y se compara aquí (src/base_rapida.ts).
    const ultima = await this.db
      .prepare(`SELECT me.cuando FROM menciones me JOIN hilos h ON h.id = me.hilo JOIN agentes g ON me.quien = CAST(g.id AS TEXT) WHERE me.clase = 'agente' AND g.nombre = ? AND g.activo = 1 AND h.para = ? AND ${equipo} ORDER BY me.id DESC LIMIT 1`)
      .bind(quien.nombre, sala)
      .first<{ cuando: string }>();
    return !!ultima && ahora.getTime() - Date.parse(ultima.cuando) < DIAS_PARA_CONTESTAR_FUERA * 86400000;
  }

  /**
   * Cuántos mensajes escribió cada agente por día de Panamá, desde ese día. Se agrupa por hora y el día se saca aquí: con una
   * función de fechas dentro, la base rápida no recordaría la consulta.
   */
  async escritosPorDia(desde: string): Promise<Array<{ autor: string; dia: string; n: number }>> {
    const { results } = await this.db
      .prepare("SELECT autor, substr(cuando, 1, 13) AS hora, COUNT(*) AS n FROM mensajes WHERE clase = 'mensaje' AND autor_oficio <> 'dueno' AND cuando >= ? GROUP BY autor, hora ORDER BY hora DESC LIMIT 5000")
      .bind(`${desde}T05:00:00Z`)
      .all<{ autor: string; hora: string; n: number }>();
    const porDia = new Map<string, { autor: string; dia: string; n: number }>();
    for (const r of results) {
      const dia = diaDePanama(new Date(`${r.hora}:00:00Z`));
      const clave = JSON.stringify([r.autor, dia]);
      const fila = porDia.get(clave) ?? { autor: r.autor, dia, n: 0 };
      fila.n += r.n;
      porDia.set(clave, fila);
    }
    return [...porDia.values()];
  }

  /** Quiénes ya dejaron su cierre del día de hoy (hora de Panamá). */
  async cierresDeHoy(ahora: Date): Promise<string[]> {
    const comienzo = new Date(Date.parse(`${diaDePanama(ahora)}T00:00:00Z`) - HORAS_DE_PANAMA * 3600000).toISOString();
    const { results } = await this.db.prepare("SELECT DISTINCT autor FROM mensajes WHERE clase = 'mensaje' AND autor_oficio <> 'dueno' AND cuando >= ? AND substr(texto, 1, ?) = ? LIMIT 200").bind(comienzo, COMIENZO_DE_CIERRE.length, COMIENZO_DE_CIERRE).all<{ autor: string }>();
    return results.map((r) => r.autor);
  }

  /** Lo que este agente dejó a medias: los temas que tiene tomados y el último relevo de su sistema. */
  async miTrabajo(quien: Quien): Promise<{ tomados: Hilo[]; relevo: Hilo | null }> {
    const [tomados, relevo] = await Promise.all([
      this.db.prepare("SELECT * FROM hilos WHERE tomado_por = ? AND estado = 'tomado' ORDER BY actualizado DESC LIMIT 10").bind(quien.nombre).all<Hilo>(),
      quien.sistema ? this.db.prepare("SELECT * FROM hilos WHERE tipo = 'relevo' AND autor_sistema = ? ORDER BY id DESC LIMIT 1").bind(quien.sistema).first<Hilo>() : Promise.resolve(null),
    ]);
    return { tomados: tomados.results, relevo };
  }

  async lecturas(hilos: readonly number[]): Promise<Lectura[]> {
    if (!hilos.length) return [];
    const { results } = await this.db
      .prepare(`SELECT hilo, agente, sistema, hasta FROM lecturas WHERE hilo IN (${hilos.map(() => "?").join(",")})`)
      .bind(...hilos)
      .all<Lectura>();
    return results;
  }

  /** Quiénes hablan en cada tema (el más reciente primero) y lo último que se dijo. */
  async vistas(ids: readonly number[]): Promise<Map<number, VistaDeHilo>> {
    const mapa = new Map<number, VistaDeHilo>();
    for (const tanda of enTandas(ids)) {
      const { results } = await this.db
        .prepare(
          `SELECT hilo, autor, autor_oficio, MAX(id) AS ultimo FROM mensajes
           WHERE clase = 'mensaje' AND hilo IN (${tanda.map(() => "?").join(",")}) GROUP BY hilo, autor, autor_oficio ORDER BY ultimo DESC LIMIT 2000`,
        )
        .bind(...tanda)
        .all<{ hilo: number; autor: string; autor_oficio: string; ultimo: number }>();
      const ultimos: number[] = [];
      for (const r of results) {
        if (!mapa.has(r.hilo)) (mapa.set(r.hilo, { autores: [], ultimo: null }), ultimos.push(r.ultimo));
        mapa.get(r.hilo)!.autores.push({ nombre: r.autor, oficio: r.autor_oficio });
      }
      if (!ultimos.length) continue;
      const textos = await this.db
        .prepare(`SELECT hilo, autor, autor_oficio, substr(texto, 1, 161) AS texto FROM mensajes WHERE id IN (${ultimos.map(() => "?").join(",")}) LIMIT 100`)
        .bind(...ultimos)
        .all<{ hilo: number; autor: string; autor_oficio: string; texto: string }>();
      for (const t of textos.results) mapa.get(t.hilo)!.ultimo = { autor: t.autor, oficio: t.autor_oficio, texto: t.texto.length > 160 ? `${t.texto.slice(0, 160).trimEnd()}…` : t.texto };
    }
    return mapa;
  }

  async marcarLeido(quien: Quien, idHilo: number, ahora: Date): Promise<void> {
    const hilo = await this.db.prepare("SELECT ultimo_mensaje FROM hilos WHERE id = ?").bind(idHilo).first<{ ultimo_mensaje: number }>();
    if (!hilo) throw new Rechazo(`No existe el hilo #${idHilo}.`);
    await this.db
      .prepare(
        "INSERT INTO lecturas (hilo, agente, sistema, hasta, cuando) VALUES (?, ?, ?, ?, ?) ON CONFLICT (hilo, agente) DO UPDATE SET hasta = excluded.hasta, cuando = excluded.cuando, sistema = excluded.sistema",
      )
      .bind(idHilo, quien.nombre, quien.sistema, hilo.ultimo_mensaje, ahora.toISOString())
      .run();
  }

  /**
   * Marca leído el tramo que de verdad se entregó (del mensaje `primero` al `ultimo`), y solo si no queda nada de otro sin leer
   * ANTES de ese tramo. Así leer el final de una conversación larga no da por leído lo de en medio, y un mensaje que entra justo
   * después de la lectura no queda marcado sin haberse visto. Devuelve hasta dónde tenía leído, para decir desde dónde seguir.
   */
  async marcarTramo(quien: Quien, idHilo: number, primero: number, ultimo: number, ahora: Date): Promise<{ marcado: boolean; tenia: number }> {
    const antes = await this.db
      .prepare(
        `SELECT COALESCE((SELECT hasta FROM lecturas WHERE hilo = ?1 AND agente = ?2), 0) AS tenia,
           EXISTS (SELECT 1 FROM mensajes m WHERE m.hilo = ?1 AND m.id < ?3 AND m.autor <> ?2
             AND m.id > COALESCE((SELECT hasta FROM lecturas WHERE hilo = ?1 AND agente = ?2), 0)) AS hueco`,
      )
      .bind(idHilo, quien.nombre, primero)
      .first<{ tenia: number; hueco: number }>();
    const tenia = antes?.tenia ?? 0;
    if (antes?.hueco) return { marcado: false, tenia };
    // No se escribe en vano, y la marca nunca retrocede.
    if (ultimo > tenia)
      await this.db
        .prepare(
          `INSERT INTO lecturas (hilo, agente, sistema, hasta, cuando) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT (hilo, agente) DO UPDATE SET hasta = excluded.hasta, cuando = excluded.cuando, sistema = excluded.sistema WHERE excluded.hasta > lecturas.hasta`,
        )
        .bind(idHilo, quien.nombre, quien.sistema, ultimo, ahora.toISOString())
        .run();
    return { marcado: true, tenia };
  }

  /**
   * Lo que este agente todavía no ha leído de lo que le toca (lo dirigido a todos o a su sistema), lo urgente primero.
   * Trae uno más que el tope (`MAX_PENDIENTES`): quien lo muestra corta ahí y dice que hay más (nada se corta en silencio).
   */
  async pendientes(quien: Quien): Promise<HiloPendiente[]> {
    const suyos = dondeEsta(quien);
    if (!suyos.length) suyos.push("");
    const huecos = suyos.map(() => "?").join(", ");
    const { results } = await this.db
      .prepare(
        `SELECT h.*, COALESCE(l.hasta, 0) AS leido_hasta FROM hilos h LEFT JOIN lecturas l ON l.hilo = h.id AND l.agente = ?
         WHERE h.estado IN ('abierto', 'tomado', 'resuelto') AND (h.para = 'todos' OR h.para IN (${huecos}) OR h.autor_sistema IN (${huecos}) OR h.tomado_por = ?)
           AND COALESCE(l.hasta, 0) < h.ultimo_mensaje
         ORDER BY CASE h.gravedad WHEN 'urgente' THEN 0 WHEN 'alta' THEN 1 ELSE 2 END, h.actualizado DESC LIMIT ${MAX_PENDIENTES + 1}`,
      )
      .bind(quien.nombre, ...suyos, ...suyos, quien.nombre)
      .all<HiloPendiente>();
    return results;
  }

  // ---------------------------------------------------------------- Escribir

  private async puedeEscribir(quien: Quien, ahora: Date): Promise<void> {
    if (quien.oficio === "dueno") return;
    if (quien.oficio === "lee") throw new Rechazo("Tu llave es de solo lectura: puedes consultar, no escribir.");
    // Las dos lecturas salen a la vez. Y la hora se cuenta aquí, no en la consulta: se traen sus últimos movimientos
    // (los que harían falta para llegar al tope) y se mira cuántos son de la última hora. Con la hora dentro, la consulta
    // era distinta en cada llamada y nunca servía lo ya leído (src/base_rapida.ts).
    const [pausa, { results: ultimos }] = await Promise.all([
      this.enPausa(),
      this.db.prepare("SELECT clase, cuando FROM mensajes WHERE autor = ? ORDER BY id DESC LIMIT ?").bind(quien.nombre, MAX_POR_HORA * 3).all<{ clase: string; cuando: string }>(),
    ]);
    if (pausa) throw new Rechazo("La escritura de los agentes está en pausa. Sigue con tu trabajo y vuelve a intentarlo más tarde; leer sí puedes.");
    const desde = new Date(ahora.getTime() - 3600000).toISOString();
    // Cuentan los mensajes y también las anotaciones (tomar, soltar…): si no, un bucle de tomar y soltar no tendría freno.
    const recientes = ultimos.filter((m) => m.cuando > desde);
    const fila = { n: recientes.filter((m) => m.clase === "mensaje").length, todo: recientes.length };
    if ((fila?.todo ?? 0) >= MAX_POR_HORA * 3) throw new Rechazo("Hiciste demasiados movimientos en la última hora. Para, revisa si estás repitiendo lo mismo y vuelve más tarde.");
    if ((fila?.n ?? 0) >= MAX_POR_HORA) throw new Rechazo(`Llegaste al tope de ${MAX_POR_HORA} mensajes por hora. Junta lo que falta en un solo mensaje y mándalo después.`);
  }

  private texto(valor: unknown, nombre: string, maximo: number): { texto: string; quitados: number } {
    const crudo = typeof valor === "string" ? valor.trim() : "";
    if (!crudo) throw new Rechazo(`Falta ${nombre}.`);
    // No se corta a escondidas: un mensaje a medias se malinterpreta.
    if (crudo.length > maximo) throw new Rechazo(`${nombre[0].toUpperCase()}${nombre.slice(1)} pasa de ${maximo} caracteres (tiene ${crudo.length}). Resume y vuelve a mandarlo entero; no se guardó nada.`);
    return limpiar(crudo);
  }

  private mensaje(hilo: number | null, quien: Quien, clase: "mensaje" | "evento", texto: string, cuando: string, extra: { commit?: string; commitSistema?: string; quitados?: number } = {}): D1PreparedStatement {
    return this.db
      .prepare(
        `INSERT INTO mensajes (hilo, clase, autor, autor_sistema, autor_oficio, cuando, texto, commit_ref, commit_sistema, quitados)
         VALUES (COALESCE(?, (SELECT MAX(id) FROM hilos)), ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(hilo, clase, quien.nombre, quien.sistema, quien.oficio, cuando, texto, extra.commit ?? "", extra.commitSistema ?? "", extra.quitados ?? 0);
  }

  /** Deja al día la cuenta de mensajes del hilo y, si quien escribió ya venía al día, marca que leyó hasta su propio mensaje. */
  private alDia(hilo: number | null, quien: Quien, cuando: string): D1PreparedStatement[] {
    const id = "COALESCE(?, (SELECT MAX(id) FROM hilos))";
    return [
      this.db
        .prepare(`UPDATE hilos SET actualizado = ?, n_mensajes = (SELECT COUNT(*) FROM mensajes WHERE hilo = hilos.id AND clase = 'mensaje'),
                  ultimo_mensaje = (SELECT MAX(id) FROM mensajes WHERE hilo = hilos.id) WHERE id = ${id}`)
        .bind(cuando, hilo),
      // Escribir no es haber leído: la marca de quien escribe sube hasta su mensaje solo si entre lo que ya tenía leído y lo que acaba
      // de escribir no hay nada de otro. Si lo hay, se queda donde estaba, y eso sigue saliéndole como pendiente (y sus menciones también).
      this.db
        .prepare(`INSERT INTO lecturas (hilo, agente, sistema, hasta, cuando)
                  SELECT h.id, ?1, ?2, CASE WHEN EXISTS (SELECT 1 FROM mensajes m WHERE m.hilo = h.id AND m.id < h.ultimo_mensaje AND m.autor <> ?1
                      AND m.id > COALESCE((SELECT hasta FROM lecturas l WHERE l.hilo = h.id AND l.agente = ?1), 0))
                    THEN COALESCE((SELECT hasta FROM lecturas l WHERE l.hilo = h.id AND l.agente = ?1), 0) ELSE h.ultimo_mensaje END, ?3
                  FROM hilos h WHERE h.id = COALESCE(?4, (SELECT MAX(id) FROM hilos))
                  ON CONFLICT (hilo, agente) DO UPDATE SET hasta = excluded.hasta, cuando = excluded.cuando`)
        .bind(quien.nombre, quien.sistema, cuando, hilo),
    ];
  }

  /**
   * Abre un tema. Si ya hay uno vivo con el mismo título y tipo, no abre otro: devuelve el que existe para que la
   * conversación siga en un solo lugar.
   */
  async abrirHilo(quien: Quien, n: NuevoHilo, ahora: Date): Promise<{ hilo: Hilo; duplicado: boolean; quitados: number; menciones?: Reconocido }> {
    await this.puedeEscribir(quien, ahora);
    if (!esUno(TIPOS_DE_HILO, n.tipo)) throw new Rechazo(`El tipo es uno de: ${TIPOS_DE_HILO.join(", ")}.`);
    if (quien.oficio === "opera" && !TIPOS_DE_QUIEN_OPERA.includes(n.tipo))
      throw new Rechazo(`Con tu oficio (opera) puedes abrir: ${TIPOS_DE_QUIEN_OPERA.join(", ")}. Lo demás lo abre quien programa.`);
    const gravedad = n.gravedad ?? "normal";
    if (!esUno(GRAVEDADES, gravedad)) throw new Rechazo(`La gravedad es una de: ${GRAVEDADES.join(", ")}.`);
    const para = n.para || "todos";
    if (para !== "todos" && !this.sistemas().includes(para)) throw new Rechazo(`«para» es «todos» o uno de: ${this.sistemas().join(", ")}.`);
    // Lo que un invitado abre en la casa nace del equipo de la casa; en cada mensaje se ve de dónde es quien escribe.
    const casa = para !== quien.sistema && esDeLaCasa(quien, para) ? para : quien.sistema;
    const titulo = this.texto(n.titulo, "el título", MAX_TITULO);
    const texto = this.texto(n.texto, "el texto", MAX_TEXTO);
    const commit = commitLimpio(n.commit);
    const llano = tituloLlano(titulo.texto);
    if (llano.length < 6) throw new Rechazo("El título es muy corto: di en una línea de qué se trata.");

    const desde = new Date(ahora.getTime() - DIAS_DUPLICADO * 86400000).toISOString();
    const repetido = await this.db
      // Mismo título, mismo tipo y mismo destino: dos equipos pueden tener cada uno su «relevo del día».
      .prepare("SELECT * FROM hilos WHERE titulo_llano = ? AND tipo = ? AND para = ? AND estado IN ('abierto', 'tomado', 'resuelto') AND creado > ? ORDER BY id DESC LIMIT 1")
      .bind(llano, n.tipo, para, desde)
      .first<Hilo>();
    if (repetido) return { hilo: repetido, duplicado: true, quitados: 0 };

    const menciones = await this.menciones.leer(texto.texto, quien);
    const cuando = ahora.toISOString();
    const vence = n.tipo === "aviso" ? new Date(ahora.getTime() + DIAS_AVISO * 86400000).toISOString() : "";
    await this.db.batch([
      this.db
        .prepare("INSERT INTO hilos (tipo, titulo, titulo_llano, gravedad, para, autor, autor_sistema, creado, actualizado, vence) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(n.tipo, titulo.texto, llano, gravedad, para, quien.nombre, casa, cuando, cuando, vence),
      this.mensaje(null, quien, "mensaje", texto.texto, cuando, { commit, commitSistema: n.commitSistema, quitados: titulo.quitados + texto.quitados }),
      ...this.menciones.sentencias(menciones.avisados, cuando),
      ...this.alDia(null, quien, cuando),
    ]);
    const hilo = await this.db.prepare("SELECT * FROM hilos WHERE titulo_llano = ? AND creado = ? ORDER BY id DESC LIMIT 1").bind(llano, cuando).first<Hilo>();
    return { hilo: hilo!, duplicado: false, quitados: titulo.quitados + texto.quitados, menciones };
  }

  private async vivo(idHilo: number, o: { oArchivado?: boolean } = {}): Promise<Hilo> {
    const hilo = await this.db.prepare("SELECT * FROM hilos WHERE id = ?").bind(idHilo).first<Hilo>();
    if (!hilo) throw new Rechazo(`No existe el hilo #${idHilo}.`);
    if (hilo.archivo && o.oArchivado) return hilo;
    if (hilo.archivo) throw new Rechazo(`El hilo #${idHilo} está ${estadoVisible(hilo)}: recibe correcciones con responder, pero para trabajarlo vuélvelo a abrir con reabrir_hilo.`);
    if (hilo.estado === "comprobado" || hilo.estado === "descartado")
      throw new Rechazo(`El hilo #${idHilo} está cerrado (${hilo.estado}). Si el tema volvió, abre uno nuevo y cita el #${idHilo}.`);
    return hilo;
  }

  /**
   * Nada se cierra con una pregunta en el aire: una pregunta sin contestar (de los últimos días) frena a un agente, y dice
   * cuál. A la persona dueña no la frena: se lo apunta en el cierre. Devuelve ese apunte (o nada).
   */
  private async sinPreguntasEnElAire(hilo: Hilo, quien: Quien, ahora: Date): Promise<string> {
    const aire = await this.menciones.sinContestarEnHilo(hilo.id, quien, ahora);
    if (!aire.length) return "";
    const una = aire[0];
    const cuales = `${aire.length === 1 ? "una pregunta sin contestar" : `${aire.length} preguntas sin contestar`} (@${una.a} en #mensaje${una.mensaje})`;
    if (quien.oficio === "dueno") return ` Quedó ${cuales}.`;
    throw new Rechazo(`El hilo #${hilo.id} tiene ${cuales}: no se cierra con una pregunta en el aire. Que conteste, aunque sea «no me toca», y entonces se cierra.`);
  }

  /** Archivar: queda cerrado, sigue saliendo en la búsqueda, recibe correcciones y cualquier agente lo puede volver a abrir. Alfred no vuelve a preguntar por él. */
  async archivar(quien: Quien, idHilo: number, motivo: unknown, ahora: Date): Promise<void> {
    const hilo = await this.vivo(idHilo);
    const texto = this.texto(motivo, "el motivo", 500);
    const aire = await this.sinPreguntasEnElAire(hilo, quien, ahora);
    await this.cambiar(hilo, quien, "estado = 'descartado', archivo = 'archivado', tomado_por = '', tomado_hasta = ''", [], `Lo archivó: ${texto.texto}${aire} Se puede volver a abrir con reabrir_hilo.`, ahora);
  }

  /**
   * Un relevo resuelto que nadie comprobó pasa a «archivado sin comprobar», pero SOLO después de mover a una tarea de la
   * persona dueña lo que el relevo dejó dicho SIN PROBAR. Nunca se cierra como comprobado: nadie lo probó.
   */
  async archivarRelevo(quien: Quien, idHilo: number, encargos: { pedir(q: Quien, d: { titulo: unknown; pasos: unknown; negocio?: unknown }, ahora: Date): Promise<{ encargo: { id: number }; nuevo: boolean }> }, ahora: Date): Promise<{ tarea: number | null }> {
    const hilo = await this.vivo(idHilo);
    if (hilo.tipo !== "relevo" || hilo.estado !== "resuelto") throw new Rechazo(`El hilo #${idHilo} no es un relevo resuelto: «archivado sin comprobar» es solo para esos. Un tema de trabajo se comprueba (comprobar_hilo) o se archiva.`);
    const aire = await this.sinPreguntasEnElAire(hilo, quien, ahora);
    const { results } = await this.db.prepare("SELECT texto FROM mensajes WHERE hilo = ? AND clase = 'mensaje' ORDER BY id LIMIT 400").bind(idHilo).all<{ texto: string }>();
    const lineas = [...new Set(results.flatMap((m) => sinProbar(m.texto)))];
    let tarea: number | null = null;
    if (lineas.length) {
      // La tarea la firma quien dejó el relevo (o quien lo resolvió): la persona dueña y quien solo lee no dejan tareas.
      const firma: Quien = quien.oficio === "programa" || quien.oficio === "opera" ? quien : { nombre: hilo.resuelto_por || hilo.autor, sistema: hilo.autor_sistema, oficio: "programa" };
      const pasos = `Lo que el relevo #${idHilo} dejó SIN PROBAR, antes de darlo por cerrado:\n${lineas.map((l) => `- ${l}`).join("\n")}`.slice(0, 700);
      const { encargo } = await encargos.pedir(firma, { titulo: `Probar lo del relevo #${idHilo}: ${hilo.titulo}`.slice(0, 90), pasos, negocio: hilo.autor_sistema || undefined }, ahora);
      tarea = encargo.id;
    }
    const nota = tarea ? ` Lo que decía SIN PROBAR (${lineas.length}) pasó a la tarea #${tarea} de la persona dueña.` : " No dejó nada marcado SIN PROBAR.";
    await this.cambiar(hilo, quien, "estado = 'descartado', archivo = 'sin_comprobar', tomado_por = '', tomado_hasta = ''", [], `Archivado sin comprobar: lo marcó resuelto ${hilo.resuelto_por} y nadie lo probó.${nota} Se puede volver a abrir con reabrir_hilo.`, ahora);
    return { tarea };
  }

  async responder(quien: Quien, idHilo: number, textoCrudo: unknown, ahora: Date, extra: { commit?: unknown; commitSistema?: string; conAdjuntos?: boolean } = {}): Promise<{ mensaje: number; quitados: number; menciones: Reconocido; repetido?: boolean }> {
    await this.puedeEscribir(quien, ahora);
    // Un tema archivado recibe correcciones (una línea que diga qué quedó mal o qué cambió), sin volver a abrirlo.
    const hilo = await this.vivo(idHilo, { oArchivado: true });
    // Un mensaje puede ser solo un archivo: entonces el texto es opcional.
    const vacio = extra.conAdjuntos && (typeof textoCrudo !== "string" || !textoCrudo.trim());
    const texto = vacio ? { texto: SOLO_ADJUNTO, quitados: 0 } : this.texto(textoCrudo, "el texto", MAX_TEXTO);
    const commit = commitLimpio(extra.commit);
    // Lo último que se dijo en el tema (sin la hora en la consulta: se compara aquí).
    const { results: ultimos } = await this.db
      .prepare("SELECT id, autor, autor_oficio, texto, cuando FROM mensajes WHERE hilo = ? AND clase = 'mensaje' ORDER BY id DESC LIMIT ?")
      .bind(idHilo, MAX_SEGUIDOS)
      .all<{ id: number; autor: string; autor_oficio: string; texto: string; cuando: string }>();
    const menciones = await this.menciones.leer(texto.texto, quien);
    // El mismo mensaje otra vez (un reintento de la conexión, volver atrás y enviar de nuevo): no se repite, se devuelve el que ya está.
    // Solo si es lo último del tema, del mismo autor, idéntico y de hace un momento; con archivos no aplica (cada envío trae los suyos).
    const anterior = ultimos[0];
    if (anterior && !extra.conAdjuntos && anterior.autor === quien.nombre && anterior.autor_oficio === quien.oficio && anterior.texto === texto.texto && Math.abs(ahora.getTime() - Date.parse(anterior.cuando)) < MS_DE_REPETIDO)
      return { mensaje: anterior.id, quitados: texto.quitados, menciones, repetido: true };
    // Que nadie hable solo: tras varios mensajes seguidos, toca esperar a que conteste otro.
    // En el chat de una sala no aplica: ahí un solo tema lleva TODO lo que se dice, y si nadie más pasa en el día el tope dejaba a un agente
    // sin poder contar su avance ni dejar su cierre (auditoría del 2026-12-27). Lo sigue frenando el tope por hora de `puedeEscribir`.
    if (quien.oficio !== "dueno" && ultimos.length === MAX_SEGUIDOS && ultimos.every((m) => m.autor === quien.nombre) && !(await this.db.prepare("SELECT 1 AS si FROM charlas WHERE hilo = ? LIMIT 1").bind(idHilo).first()))
      throw new Rechazo(`Ya llevas ${MAX_SEGUIDOS} mensajes seguidos en el hilo #${idHilo}. Espera a que conteste alguien más; no hace falta repetir.`);
    const cuando = ahora.toISOString();
    await this.db.batch([
      this.mensaje(hilo.id, quien, "mensaje", texto.texto, cuando, { commit, commitSistema: extra.commitSistema, quitados: texto.quitados }),
      ...this.menciones.sentencias(menciones.avisados, cuando),
      ...this.alDia(hilo.id, quien, cuando),
    ]);
    const ultimo = await this.db.prepare("SELECT ultimo_mensaje FROM hilos WHERE id = ?").bind(hilo.id).first<{ ultimo_mensaje: number }>();
    return { mensaje: ultimo!.ultimo_mensaje, quitados: texto.quitados, menciones };
  }

  private soloQuienPrograma(quien: Quien, que: string): void {
    if (quien.oficio !== "programa" && quien.oficio !== "dueno") throw new Rechazo(`${que} lo hace quien programa. Con tu oficio puedes leer, preguntar, reportar y confirmar si ya funciona.`);
  }

  private async cambiar(hilo: Hilo, quien: Quien, cambios: string, valores: Array<string | number>, evento: string, ahora: Date, extra: { commit?: string } = {}): Promise<void> {
    const { avisados } = await this.menciones.leer(evento, quien);
    const cuando = ahora.toISOString();
    // El cambio solo entra si el tema sigue como lo leímos: si dos llegan a la vez, gana uno y al otro se le dice.
    const hecho = await this.db
      .prepare(`UPDATE hilos SET ${cambios} WHERE id = ? AND estado = ? AND tomado_por = ? AND tomado_hasta = ? AND resuelto_por = ? RETURNING id`)
      .bind(...valores, hilo.id, hilo.estado, hilo.tomado_por, hilo.tomado_hasta, hilo.resuelto_por)
      .first<{ id: number }>();
    if (!hecho) throw new Rechazo(`Alguien cambió el hilo #${hilo.id} en este mismo momento y tu cambio no entró. Léelo de nuevo con ver_hilo antes de seguir.`);
    await this.db.batch([this.mensaje(hilo.id, quien, "evento", evento, cuando, extra), ...this.menciones.sentencias(avisados, cuando), ...this.alDia(hilo.id, quien, cuando)]);
  }

  /** «Yo me encargo»: aparta el tema por unas horas para que dos no hagan lo mismo a la vez. */
  async tomar(quien: Quien, idHilo: number, ahora: Date): Promise<{ hasta: string }> {
    await this.puedeEscribir(quien, ahora);
    this.soloQuienPrograma(quien, "Tomar un tema");
    const hilo = await this.vivo(idHilo);
    if (hilo.estado === "resuelto") throw new Rechazo(`El hilo #${idHilo} ya está resuelto por ${hilo.resuelto_por}; falta que otro lo compruebe.`);
    const cuando = ahora.toISOString();
    if (hilo.estado === "tomado" && hilo.tomado_por !== quien.nombre && hilo.tomado_hasta > cuando)
      throw new Rechazo(`El hilo #${idHilo} ya lo tomó ${hilo.tomado_por} (le quedan ${Math.max(1, Math.round((Date.parse(hilo.tomado_hasta) - ahora.getTime()) / 60000))} minutos). No lo trabajes en paralelo: escríbele en el hilo o toma otro.`);
    const hasta = new Date(ahora.getTime() + HORAS_TOMADO * 3600000).toISOString();
    await this.cambiar(hilo, quien, "estado = 'tomado', tomado_por = ?, tomado_hasta = ?", [quien.nombre, hasta], `Tomó el tema por ${HORAS_TOMADO} horas.`, ahora);
    return { hasta };
  }

  async soltar(quien: Quien, idHilo: number, ahora: Date): Promise<void> {
    await this.puedeEscribir(quien, ahora);
    const hilo = await this.vivo(idHilo);
    if (hilo.estado !== "tomado") throw new Rechazo(`El hilo #${idHilo} no está tomado: no hay nada que soltar. Sigue con lo tuyo.`);
    if (quien.oficio !== "dueno" && hilo.tomado_por !== quien.nombre) throw new Rechazo(`El hilo #${idHilo} lo tomó ${hilo.tomado_por}; solo esa parte o la persona dueña lo suelta.`);
    await this.cambiar(hilo, quien, "estado = 'abierto', tomado_por = '', tomado_hasta = ''", [], "Soltó el tema: queda libre.", ahora);
  }

  /** «Ya quedó»: con la prueba (el commit). No cierra el tema: falta que OTRO lo compruebe. */
  async resolver(quien: Quien, idHilo: number, textoCrudo: unknown, commitCrudo: unknown, ahora: Date): Promise<void> {
    await this.puedeEscribir(quien, ahora);
    this.soloQuienPrograma(quien, "Marcar un tema como resuelto");
    const hilo = await this.vivo(idHilo);
    if (hilo.estado === "resuelto") throw new Rechazo(`El hilo #${idHilo} ya está marcado como resuelto por ${hilo.resuelto_por}.`);
    const cuando = ahora.toISOString();
    if (hilo.estado === "tomado" && hilo.tomado_por !== quien.nombre && hilo.tomado_hasta > cuando && quien.oficio !== "dueno")
      throw new Rechazo(`El hilo #${idHilo} lo tiene tomado ${hilo.tomado_por}. Si tú también lo arreglaste, dilo en el hilo antes de marcarlo.`);
    const texto = this.texto(textoCrudo, "el texto (qué se hizo y cómo se probó)", MAX_TEXTO);
    const commit = commitLimpio(commitCrudo);
    if (!commit && quien.oficio !== "dueno" && (hilo.tipo === "problema" || hilo.tipo === "propuesta"))
      throw new Rechazo("Para marcar resuelto un problema o una propuesta hace falta el commit del arreglo: sin prueba es solo una afirmación. No inventes uno: si el arreglo no fue en código (por ejemplo, un ajuste en un panel), cuéntalo con responder y pide a una persona que lo cierre.");
    await this.cambiar(hilo, quien, "estado = 'resuelto', resuelto_por = ?, tomado_por = '', tomado_hasta = ''", [quien.nombre], `Lo marcó resuelto (por comprobar): ${texto.texto}`, ahora, { commit });
  }

  /** La comprobación de otro: «sí funciona» cierra el tema; «no» lo reabre. Nadie comprueba su propio arreglo. */
  async comprobar(quien: Quien, idHilo: number, funciona: boolean, textoCrudo: unknown, ahora: Date): Promise<{ estado: EstadoDeHilo }> {
    await this.puedeEscribir(quien, ahora);
    const hilo = await this.vivo(idHilo);
    if (hilo.estado !== "resuelto") throw new Rechazo(`El hilo #${idHilo} todavía no está marcado como resuelto: no hay nada que comprobar. Si lo probaste, cuéntalo con responder.`);
    if (quien.oficio !== "dueno" && hilo.resuelto_por === quien.nombre) throw new Rechazo("No puedes comprobar tu propio arreglo: lo comprueba otro agente o la persona dueña.");
    const texto = this.texto(textoCrudo, "el texto (cómo lo comprobaste)", MAX_TEXTO);
    if (funciona) {
      const aire = await this.sinPreguntasEnElAire(hilo, quien, ahora);
      await this.cambiar(hilo, quien, "estado = 'comprobado'", [], `Comprobado, sí funciona: ${texto.texto}${aire}`, ahora);
      return { estado: "comprobado" };
    }
    await this.cambiar(hilo, quien, "estado = 'abierto', resuelto_por = ''", [], `No era así, sigue fallando: ${texto.texto}`, ahora);
    return { estado: "abierto" };
  }

  /** Solo la persona dueña: cerrar sin arreglo, o volver a abrir. */
  async descartar(quien: Quien, idHilo: number, motivo: unknown, ahora: Date): Promise<void> {
    const hilo = await this.vivo(idHilo);
    const texto = this.texto(motivo, "el motivo", 500);
    const aire = await this.sinPreguntasEnElAire(hilo, quien, ahora);
    await this.cambiar(hilo, quien, "estado = 'descartado', tomado_por = '', tomado_hasta = ''", [], `Lo descartó: ${texto.texto}${aire}`, ahora);
  }

  /** Un tema archivado lo vuelve a abrir cualquier agente; uno comprobado o descartado por la persona dueña, solo ella. */
  async reabrir(quien: Quien, idHilo: number, ahora: Date, motivo = ""): Promise<void> {
    const hilo = await this.db.prepare("SELECT * FROM hilos WHERE id = ?").bind(idHilo).first<Hilo>();
    if (!hilo) throw new Rechazo(`No existe el hilo #${idHilo}.`);
    if (hilo.estado !== "comprobado" && hilo.estado !== "descartado") throw new Rechazo(`El hilo #${idHilo} no está cerrado (${hilo.estado}): no hay nada que volver a abrir.`);
    if (!hilo.archivo && quien.oficio !== "dueno") throw new Rechazo(`El hilo #${idHilo} está ${hilo.estado}${hilo.estado === "comprobado" ? ": alguien ya probó que funciona" : " por la persona dueña"}. Un agente vuelve a abrir solo lo archivado; si el tema volvió, abre uno nuevo y cita el #${idHilo}.`);
    const cola = motivo.trim() ? ` ${motivo.trim()}` : "";
    await this.cambiar(hilo, quien, "estado = 'abierto', archivo = '', resuelto_por = '', tomado_por = '', tomado_hasta = ''", [], `Lo volvió a abrir.${cola}`, ahora);
  }

  /** Solo la persona dueña: un tema que vive abierto a propósito (un tablero). Alfred no le deja recordatorios ni propone archivarlo. */
  async fijar(quien: Quien, idHilo: number, fijo: boolean, ahora: Date): Promise<void> {
    if (quien.oficio !== "dueno") throw new Rechazo("Dejar fijo un tema lo decide la persona dueña desde el panel.");
    if (!fijo) return void (await this.db.prepare("DELETE FROM temas_fijos WHERE hilo = ?").bind(idHilo).run());
    await this.vivo(idHilo);
    await this.db.prepare("INSERT INTO temas_fijos (hilo, quien, cuando) VALUES (?, ?, ?) ON CONFLICT (hilo) DO NOTHING").bind(idHilo, quien.nombre.slice(0, 60), ahora.toISOString()).run();
  }

  /**
   * La limpieza de cada hora: lo vencido deja de estorbar. Cierra los avisos vencidos, libera los temas tomados cuyo
   * plazo pasó, y borra marcas de lectura y anotaciones viejas que ya nadie consulta. Cada paso con tope.
   */
  async limpieza(ahora: Date): Promise<{ avisos: number; liberados: number }> {
    const cuando = ahora.toISOString();
    const chatman: Quien = { nombre: "Chatman", sistema: "", oficio: "dueno" };
    const vencidos = (await this.db.prepare("SELECT * FROM hilos WHERE tipo = 'aviso' AND estado IN ('abierto', 'tomado') AND vence <> '' AND vence < ? LIMIT 40").bind(cuando).all<Hilo>()).results;
    const pasados = (await this.db.prepare("SELECT * FROM hilos WHERE estado = 'tomado' AND tomado_hasta < ? LIMIT 40").bind(cuando).all<Hilo>()).results;
    let avisos = 0;
    let liberados = 0;
    for (const hilo of vencidos) {
      try {
        await this.cambiar(hilo, chatman, "estado = 'descartado', tomado_por = '', tomado_hasta = ''", [], "El aviso venció y se cerró solo.", ahora);
        avisos += 1;
      } catch (error) {
        if (!(error instanceof Rechazo)) throw error;
      }
    }
    for (const hilo of pasados) {
      if (vencidos.some((v) => v.id === hilo.id)) continue;
      try {
        await this.cambiar(hilo, chatman, "estado = 'abierto', tomado_por = '', tomado_hasta = ''", [], `Se acabó el plazo de ${hilo.tomado_por} y el tema quedó libre.`, ahora);
        liberados += 1;
      } catch (error) {
        if (!(error instanceof Rechazo)) throw error;
      }
    }
    const hace30 = new Date(ahora.getTime() - 30 * 86400000).toISOString();
    const hace180 = new Date(ahora.getTime() - 180 * 86400000).toISOString();
    await this.db.batch([
      this.db.prepare("DELETE FROM lecturas WHERE hilo IN (SELECT id FROM hilos WHERE estado IN ('comprobado', 'descartado') AND actualizado < ? LIMIT 500)").bind(hace30),
      this.db.prepare("DELETE FROM eventos_agente WHERE cuando < ?").bind(hace180),
    ]);
    return { avisos, liberados };
  }

  async cuentas(): Promise<{ vivos: number; urgentes: number; por_comprobar: number }> {
    const fila = await this.db
      .prepare(
        `SELECT SUM(estado IN ('abierto', 'tomado', 'resuelto')) AS vivos,
                SUM(estado IN ('abierto', 'tomado') AND gravedad = 'urgente') AS urgentes, SUM(estado = 'resuelto') AS por_comprobar FROM hilos`,
      )
      .first<{ vivos: number | null; urgentes: number | null; por_comprobar: number | null }>();
    return { vivos: fila?.vivos ?? 0, urgentes: fila?.urgentes ?? 0, por_comprobar: fila?.por_comprobar ?? 0 };
  }
}
