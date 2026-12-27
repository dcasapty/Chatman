/**
 * La base, con memoria. Cada ida a la base cuesta un viaje largo (en vivo, unos 80 ms), y una pantalla hacía varios
 * seguidos. Esta capa se pone delante de la base y hace tres cosas, sin que el resto del código cambie:
 *
 * 1. JUNTA las lecturas que salen a la vez en un solo viaje (un lote).
 * 2. RECUERDA lo ya leído. Cada tabla lleva un sello en la tabla `marcas`, que cambia con cada escritura. El primer
 *    viaje de cada visita trae los sellos frescos; una lectura recordada vale solo si los sellos de todas las tablas
 *    que nombra siguen iguales. Así una pantalla que hacía tres viajes hace uno, y nunca muestra algo viejo: el sello
 *    se lee de la base en cada visita, no se supone.
 * 3. SELLA cada escritura: en el mismo lote (todo o nada) cambia el sello de la tabla que tocó.
 * 4. SE ADELANTA: apunta qué lecturas pidió cada pantalla la última vez y, en la visita siguiente a esa misma
 *    pantalla, las manda todas en el primer viaje. Si algo cambió, llega fresco de una vez en lugar de un viaje tras
 *    otro. Adelantarse nunca cambia lo que se muestra: solo ahorra viajes (son lecturas, y su resultado se guarda con
 *    su sello como cualquier otra).
 * 5. ACOMPAÑA las escrituras: al lado de cada escritura sale otro lote que vuelve a leer lo que esa pantalla leyó la
 *    última vez de la tabla que cambia. Así lo que el código lee justo después de escribir ya está fresco, sin otra
 *    espera. Va en un lote aparte: la escritura sale tal cual y una sola vez, pase lo que pase con esas lecturas.
 *
 * 6. RESPONDE DE MEMORIA cuando se le pide (`visita(true)`, solo al MIRAR una pantalla del panel): sirve lo recordado
 *    sin esperar a la base, con los últimos sellos que este proceso conoce, y a la vez sale un viaje corto que trae los
 *    sellos frescos. `comprobar()` dice después si algo de lo servido ya había cambiado; quien responde lo usa para
 *    corregir la página que ya mandó (src/handler.ts). Lo viejo dura, como mucho, lo que tarda ese viaje.
 * 7. GUARDA una INSTANTÁNEA de cada pantalla en la base (`despues`): qué leyó y qué le contestaron, con sus sellos. En
 *    vivo casi cada visita de una persona cae en un proceso recién despierto, que no recuerda nada. Ese proceso trae la
 *    instantánea de la pantalla en su primer viaje, junto con los sellos: lo que siga con el mismo sello vale tal cual,
 *    y solo se vuelve a leer lo que cambió. Una pantalla recién despierta pasa de tres o más viajes seguidos a uno.
 *
 * No depende de Cloudflare: recibe una base con la forma de D1 y se prueba con `node:sqlite`.
 *
 * Reglas que la mantienen honesta:
 * - El sello de una lectura se toma en el MISMO lote que la lectura: no hay momento en que el dato y su sello no casen.
 * - Las tablas de una consulta son TODAS las palabras de su texto: sobra alguna, nunca falta una.
 * - Lo que no se entiende no se recuerda (una búsqueda de texto) o lo borra todo (una escritura sin tabla clara).
 * - Lo recordado caduca solo a los cinco minutos, por si alguien toca la base a mano, por fuera de esta capa.
 */

/** Lo que se recuerda vive aquí: una por proceso (en Cloudflare, una por aislado), compartida entre visitas. */
export interface Despensa {
  entradas: Map<string, Entrada>;
  bytes: number;
  /** Por pantalla (o herramienta): las lecturas que pidió la última vez. */
  guiones: Map<string, Paso[]>;
  /** Los últimos sellos que este proceso vio. Solo para responder de memoria: siempre se comprueban después. */
  sellos: Map<string, string> | null;
  /** Tras encontrar algo viejo, un rato sin responder de memoria: la página que se corrige sola llega exacta. */
  estrictoHasta: number;
  /** De qué pantallas ya se buscó la instantánea guardada en este proceso, y la firma de lo último guardado de cada una. */
  cargados: Set<string>;
  guardados: Map<string, string>;
}

interface Paso {
  sql: string;
  valores: unknown[];
}

/** Un paso guardado en la base: además de la lectura, lo que contestó y con qué sellos. */
interface PasoGuardado extends Paso {
  sellos?: Array<[string, string]>;
  filas?: unknown[];
}

interface Entrada {
  filas: unknown[];
  /** El sello que tenía cada palabra de la consulta cuando se leyó ("" si esa tabla aún no tiene sello). */
  sellos: Array<[string, string]>;
  cuando: number;
  peso: number;
}

/**
 * La hora en punto de `ahora`, en milisegundos. Para los plazos largos («los últimos 14 días»): contados desde la hora
 * en punto, la consulta es la misma durante una hora y sirve lo ya leído; contados desde el segundo exacto, era
 * distinta en cada visita.
 */
export const horaEnPunto = (ahora: Date): number => Math.floor(ahora.getTime() / 3600000) * 3600000;

export const nuevaDespensa = (): Despensa => ({ entradas: new Map(), bytes: 0, guiones: new Map(), sellos: null, estrictoHasta: 0, cargados: new Set(), guardados: new Map() });

export const MAX_EDAD_MS = 5 * 60 * 1000;
/** Cuánto se confía en los sellos traídos: un trabajo largo (la revisión de cada hora) los vuelve a pedir cada poco. */
export const MAX_CONFIANZA_MS = 1500;
const MAX_ENTRADAS = 3000;
const MAX_BYTES = 16 * 1024 * 1024;
const MAX_PESO_DE_UNA = 512 * 1024;
const MAX_GUIONES = 400;
/** Cuántas lecturas se apuntan por pantalla: lo que cabe en dos viajes simultáneos. */
export const MAX_PASOS = 70;
/** Cuántas lecturas pueden acompañar a una escritura. */
export const MAX_ACOMPANAN = 30;
/** Cuántas lecturas caben en un viaje. Las que sobran salen en otro, a la vez. */
export const MAX_POR_LOTE = 40;
/** El sello que invalida todo: lo cambia una escritura cuya tabla no se pudo leer del texto. */
const TODO = "*";

/** Lo que cambia sin que sea una novedad para quien mira: se vuelve a leer la próxima vez, pero no recarga la página. */
const SIN_NOVEDAD: ReadonlySet<string> = new Set(["entradas"]);
const LEER_MARCAS = "SELECT tabla, n FROM marcas LIMIT 1000";
const LEER_INSTANTANEAS = "SELECT clave, pasos FROM guiones WHERE clave IN (?, ?, ?, ?, ?, ?) LIMIT 6";
/** Una instantánea más grande que esto se guarda sin las respuestas (solo qué leer). */
const MAX_LETRAS_DE_INSTANTANEA = 300000;
const MAX_LETRAS_DE_CLAVE = 90;
const GUARDAR_GUION = "INSERT INTO guiones (clave, grupo, pasos) VALUES (?, ?, ?) ON CONFLICT (clave) DO UPDATE SET grupo = excluded.grupo, pasos = excluded.pasos";
/** Tras encontrar algo viejo, cuánto se deja de responder de memoria. */
const PAUSA_TRAS_LO_VIEJO_MS = 3000;
const SUBIR_MARCA = "INSERT INTO marcas (tabla, n) VALUES (?, ?) ON CONFLICT (tabla) DO UPDATE SET n = excluded.n";

interface Lectura {
  lee: true;
  /** Falso si no se debe recordar (búsquedas de texto: las alimenta un disparador, no una escritura con nombre). */
  recordable: boolean;
  palabras: string[];
}
interface Escritura {
  lee: false;
  /** La tabla que cambia, o TODO si no se supo. */
  tabla: string;
}

const analizadas = new Map<string, Lectura | Escritura>();

/** Qué hace una sentencia, mirando solo su texto. Ante la duda, lo más prudente. */
export function analizar(sql: string): Lectura | Escritura {
  const ya = analizadas.get(sql);
  if (ya) return ya;
  const texto = sql.toLowerCase();
  const escribe = /\b(insert|update|delete|replace|create|drop|alter)\b/.test(texto);
  let hecho: Lectura | Escritura;
  if (/^\s*select\b/.test(texto) || (/^\s*with\b/.test(texto) && !escribe)) {
    const palabras = [...new Set(texto.match(/[a-z_][a-z0-9_]*/g) ?? [])];
    // No se recuerda lo que no depende solo de las tablas que nombra: las búsquedas de texto (las alimenta un disparador)
    // y todo lo que mira el reloj o el azar de la propia base.
    const recordable = !/_buscar\b|\bmatch\b|\bsqlite_|\bpragma\b|\brandom|\bdatetime\s*\(|\bdate\s*\(|\btime\s*\(|\bstrftime\b|\bjulianday\b|\bunixepoch\b|'now'|\bcurrent_|\bchanges\s*\(|\blast_insert_rowid\b/.test(texto);
    hecho = { lee: true, recordable, palabras };
  } else {
    const destino = /^\s*(?:insert(?:\s+or\s+[a-z]+)?\s+into|replace\s+into|update(?:\s+or\s+[a-z]+)?|delete\s+from)\s+([a-z_][a-z0-9_]*)/.exec(texto);
    hecho = { lee: false, tabla: destino ? destino[1] : TODO };
  }
  if (analizadas.size > 4000) analizadas.clear();
  analizadas.set(sql, hecho);
  return hecho;
}

type Valor = unknown;
interface ResultadoD1 {
  results?: unknown[];
  success: boolean;
  meta: Record<string, unknown>;
}
/** Lo mínimo que se usa de D1. */
interface SentenciaCruda {
  bind(...valores: Valor[]): SentenciaCruda;
  all(): Promise<ResultadoD1>;
}
interface BaseCruda {
  prepare(sql: string): SentenciaCruda;
  batch(sentencias: SentenciaCruda[]): Promise<ResultadoD1[]>;
}

/** Para diagnosticar: cada viaje a la base, con qué llevaba y por qué no bastó lo recordado. */
export type Espia = (viaje: Array<{ sql: string; motivo: string }>) => void;

interface EnCola {
  motivo: string;
  clave: string;
  sentencia: Sentencia;
  analisis: Lectura;
  listo: (filas: unknown[]) => void;
  fallo: (error: unknown) => void;
}

const copia = <T>(dato: T): T => structuredClone(dato);
const sencillo = (v: unknown): boolean => v === null || typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v));

class Sentencia {
  constructor(private readonly capa: Capa, readonly sql: string, readonly valores: Valor[] = []) {}

  bind(...valores: Valor[]): Sentencia {
    return new Sentencia(this.capa, this.sql, valores);
  }

  cruda(): SentenciaCruda {
    const s = this.capa.db.prepare(this.sql);
    return this.valores.length ? s.bind(...this.valores) : s;
  }

  async all<T = Record<string, unknown>>(): Promise<{ results: T[]; success: true; meta: Record<string, unknown> }> {
    const a = analizar(this.sql);
    if (a.lee) return { results: (await this.capa.leer(this, a)) as T[], success: true, meta: { changes: 0 } };
    const [r] = await this.capa.escribir([this]);
    return { results: (r.results ?? []) as T[], success: true, meta: r.meta };
  }

  async first<T = Record<string, unknown>>(columna?: string): Promise<T | null> {
    const { results } = await this.all<Record<string, unknown>>();
    const fila = results[0];
    if (fila === undefined) return null;
    return (columna === undefined ? fila : (fila[columna] ?? null)) as T | null;
  }

  async run(): Promise<ResultadoD1> {
    const a = analizar(this.sql);
    if (a.lee) return { results: await this.capa.leer(this, a), success: true, meta: { changes: 0 } };
    return (await this.capa.escribir([this]))[0];
  }

  async raw<T = unknown[]>(): Promise<T[]> {
    return (await this.all()).results.map((fila) => Object.values(fila as object)) as T[];
  }
}

class Capa {
  /** Los sellos que esta visita sabe frescos. `null`: todavía no preguntó. */
  private sellos: Map<string, string> | null = null;
  private selladoEn = 0;
  private validando: Promise<void> | null = null;
  private cola: EnCola[] = [];
  private programada = false;
  /**
   * Las lecturas de esta visita que ya salieron hacia la base y aún no vuelven. Quien pida la misma mientras tanto espera a
   * esa en vez de mandar otra igual: lo adelantado y lo que el código pide un instante después salían en dos viajes.
   */
  private enVuelo = new Map<string, Promise<void>>();
  /** Para no retroceder: el orden en que salieron los lotes y en que terminaron las escrituras propias. */
  private salidas = 0;
  private aplicada = 0;
  private orden = 0;
  private propias = new Map<string, { sello: string; orden: number }>();
  private sueltas = 0;
  /** Las lecturas de esta visita, para adelantarlas en la próxima a la misma pantalla. */
  private guion: Paso[] | null = null;
  private apuntadas = new Set<string>();
  /** Lo que esta misma pantalla leyó la vez anterior: lo que puede acompañar a una escritura. */
  private previo: Paso[] = [];
  /** Respondiendo de memoria: los sellos de lo que se sirvió sin comprobar, y el viaje que los comprueba. */
  private fiada = false;
  private servidas: Array<Array<[string, string]>> = [];
  private verificacion: Promise<boolean> | null = null;
  escribio = false;
  deMemoria = false;
  /** La pantalla de esta visita, y el viaje que trae su instantánea (mientras dura, las lecturas esperan). */
  private clave = "";
  private hidratando: Promise<void> | null = null;
  /** Ya se respondió: lo que viaje desde aquí no frena a nadie (para quien cuenta los viajes). */
  private yaRespondio = false;

  private avisar(viaje: Array<{ sql: string; motivo: string }>): void {
    this.espia?.(this.yaRespondio ? viaje.map((v) => ({ sql: v.sql, motivo: "después de responder" })) : viaje);
  }

  constructor(readonly db: BaseCruda, private readonly despensa: Despensa, private readonly reloj: () => number, private readonly espia?: Espia) {}

  /**
   * Empieza otra visita: lo recordado se vuelve a comprobar contra los sellos de la base.
   * Con `fiarse`, se responde de memoria (con los últimos sellos vistos) mientras un viaje los comprueba: ver `comprobar`.
   */
  visita(fiarse = false): void {
    this.sellos = null;
    this.validando = null;
    this.propias.clear();
    this.guion = null;
    this.apuntadas.clear();
    this.previo = [];
    this.fiada = false;
    this.servidas = [];
    this.verificacion = null;
    this.escribio = false;
    this.deMemoria = false;
    this.yaRespondio = false;
    this.clave = "";
    this.hidratando = null;
    this.enVuelo.clear();
    const d = this.despensa;
    if (fiarse && d.sellos && this.reloj() >= d.estrictoHasta) {
      this.sellos = new Map(d.sellos);
      this.selladoEn = this.reloj();
      this.fiada = true;
      this.deMemoria = true;
      this.verificacion = this.verificar();
    }
  }

  /** El viaje que comprueba lo servido de memoria. Devuelve si algo de eso ya había cambiado. */
  private async verificar(): Promise<boolean> {
    const salida = ++this.salidas;
    const ordenAlSalir = this.orden;
    this.avisar([{ sql: LEER_MARCAS, motivo: "comprobación" }]);
    const frescos = new Map<string, string>();
    try {
      const r = await this.db.batch([this.db.prepare(LEER_MARCAS)]);
      for (const f of (r[0].results ?? []) as Array<{ tabla: string; n: string }>) frescos.set(String(f.tabla), String(f.n));
    } catch {
      // Sin poder comprobar no se da nada más por bueno: lo que siga se lee de la base.
      this.sellos = null;
      this.fiada = false;
      return false;
    }
    const viejo = this.servidas.some((sellos) => sellos.some(([palabra, sello]) => !SIN_NOVEDAD.has(palabra) && (frescos.get(palabra) ?? "") !== sello));
    this.aplicar(frescos, salida, ordenAlSalir);
    if (viejo) this.despensa.estrictoHasta = this.reloj() + PAUSA_TRAS_LO_VIEJO_MS;
    return viejo;
  }

  /** Si se respondió de memoria: ¿algo de lo servido ya había cambiado? (Espera al viaje que lo comprueba.) */
  comprobar(): Promise<boolean> {
    return this.verificacion ?? Promise.resolve(false);
  }

  /**
   * Para después de responder. Trae (una vez por proceso y persona) los guiones guardados, deja en memoria lo que piden
   * las pantallas `claves` (solo viaja lo que falte o haya cambiado) y guarda los guiones de esas pantallas si cambiaron.
   */
  async despues(grupo: string, claves: string[]): Promise<void> {
    this.yaRespondio = true;
    await this.verificacion?.catch(() => false);
    await this.hidratando?.catch(() => undefined);
    const d = this.despensa;
    // Las otras pantallas del menú que este proceso aún no conoce: se traen sus instantáneas, de una vez.
    const sinConocer = claves.filter((c) => !d.cargados.has(c) && !d.guiones.get(c)?.length);
    if (sinConocer.length) await this.traer(sinConocer);
    // Y lo que les falte o haya cambiado se lee ahora: el siguiente toque ya no espera.
    const lecturas: Promise<unknown>[] = [];
    const vistas = new Set<string>();
    for (const clave of claves) {
      for (const paso of d.guiones.get(clave) ?? []) {
        const a = analizar(paso.sql);
        const k = `${paso.sql}\u0000${JSON.stringify(paso.valores)}`;
        if (!a.lee || !a.recordable || vistas.has(k)) continue;
        vistas.add(k);
        lecturas.push(this.leer(new Sentencia(this, paso.sql, paso.valores), a, true).catch(() => undefined));
      }
    }
    await Promise.all(lecturas);
    // La instantánea de la pantalla de esta visita y de las del menú, si cambió algo desde la última guardada.
    const cambios: Sentencia[] = [];
    for (const clave of new Set([this.clave, ...claves])) {
      const guion = d.guiones.get(clave);
      if (!clave.startsWith("GET ") || clave.length > MAX_LETRAS_DE_CLAVE || !guion?.length) continue;
      const pasos: PasoGuardado[] = guion.map((paso) => {
        const e = d.entradas.get(`${paso.sql}\u0000${JSON.stringify(paso.valores)}`);
        return e && !this.porQueNo(e) ? { sql: paso.sql, valores: paso.valores, sellos: e.sellos, filas: e.filas } : { sql: paso.sql, valores: paso.valores };
      });
      const firma = JSON.stringify(pasos.map((x) => [x.sql, x.valores, x.sellos ?? null]));
      if (d.guardados.get(clave) === firma) continue;
      let texto = JSON.stringify(pasos);
      if (texto.length > MAX_LETRAS_DE_INSTANTANEA) texto = JSON.stringify(guion);
      if (texto.length > MAX_LETRAS_DE_INSTANTANEA) continue;
      d.guardados.set(clave, firma);
      cambios.push(new Sentencia(this, GUARDAR_GUION, [clave, grupo, texto]));
    }
    // De a una: una instantánea grande no hace fallar a las demás.
    for (const cambio of cambios) await this.escribir([cambio]).catch(() => undefined);
  }

  /**
   * Dice qué pantalla (o herramienta) es esta visita. Se mandan ya, juntas, las lecturas que esa misma pantalla pidió
   * la última vez, y se empieza a apuntar las de ahora. Hay que llamarla antes de la primera lectura.
   */
  repetir(clave: string): void {
    const d = this.despensa;
    const previo = d.guiones.get(clave);
    d.guiones.delete(clave);
    this.guion = [];
    this.apuntadas.clear();
    this.previo = previo ?? [];
    d.guiones.set(clave, this.guion);
    this.clave = clave;
    for (const k of d.guiones.keys()) {
      if (d.guiones.size <= MAX_GUIONES) break;
      d.guiones.delete(k);
    }
    // Este proceso no conoce la pantalla: antes de leer nada, se trae su instantánea (un viaje, con los sellos).
    if (!previo?.length && clave.startsWith("GET ") && clave.length <= MAX_LETRAS_DE_CLAVE && !d.cargados.has(clave)) {
      const tarea = this.traer([clave]).then((pasos) => {
        if (this.hidratando === tarea) this.hidratando = null;
        this.previo = pasos.get(clave) ?? [];
        for (const paso of this.previo) {
          const a = analizar(paso.sql);
          if (a.lee && a.recordable) void this.leer(new Sentencia(this, paso.sql, paso.valores), a, true).catch(() => undefined);
        }
      });
      this.hidratando = tarea;
      return;
    }
    for (const paso of previo ?? []) {
      const a = analizar(paso.sql);
      if (a.lee && a.recordable) void this.leer(new Sentencia(this, paso.sql, paso.valores), a, true).catch(() => undefined);
    }
  }

  /** "" si lo recordado sirve; si no, por qué no. */
  private porQueNo(e: Entrada): string {
    const sellos = this.sellos;
    if (!sellos) return "sin sellos";
    if (this.reloj() - e.cuando >= MAX_EDAD_MS) return "caducó";
    for (const [palabra, sello] of e.sellos) if ((sellos.get(palabra) ?? "") !== sello) return `cambió ${palabra}`;
    return "";
  }

  /**
   * Trae de la base las instantáneas de unas pantallas (hasta seis) junto con los sellos, y deja en memoria lo que siga
   * valiendo. Devuelve qué leía cada pantalla. No falla: sin instantánea, la pantalla lee como siempre.
   */
  private async traer(claves: string[]): Promise<Map<string, Paso[]>> {
    const d = this.despensa;
    const pasosDe = new Map<string, Paso[]>();
    const pedir = claves.filter((c) => c.length <= MAX_LETRAS_DE_CLAVE).slice(0, 6);
    for (const c of pedir) d.cargados.add(c);
    if (!pedir.length) return pasosDe;
    const salida = ++this.salidas;
    const ordenAlSalir = this.orden;
    this.avisar([{ sql: LEER_INSTANTANEAS, motivo: "instantánea" }]);
    try {
      const r = await this.db.batch([this.db.prepare(LEER_MARCAS), this.db.prepare(LEER_INSTANTANEAS).bind(...pedir, ...Array<string>(6 - pedir.length).fill(""))]);
      const frescos = new Map<string, string>();
      for (const f of (r[0].results ?? []) as Array<{ tabla: string; n: string }>) frescos.set(String(f.tabla), String(f.n));
      const ahora = this.reloj();
      for (const f of (r[1].results ?? []) as Array<{ clave: string; pasos: string }>) {
        let guardados: PasoGuardado[];
        try {
          guardados = JSON.parse(f.pasos) as PasoGuardado[];
        } catch {
          continue;
        }
        if (!Array.isArray(guardados)) continue;
        const pasos: Paso[] = [];
        for (const g of guardados.slice(0, MAX_PASOS)) {
          if (typeof g?.sql !== "string" || !Array.isArray(g.valores) || !g.valores.every(sencillo)) continue;
          const a = analizar(g.sql);
          // Solo lecturas que se pueden recordar: lo guardado nunca hace escribir nada.
          if (!a.lee || !a.recordable) continue;
          pasos.push({ sql: g.sql, valores: g.valores });
          if (!Array.isArray(g.filas) || !Array.isArray(g.sellos)) continue;
          // Vale solo si cada palabra de la consulta de HOY tiene, guardado, el mismo sello que acaba de llegar.
          const guardadosPorPalabra = new Map<string, string>();
          for (const x of g.sellos) if (Array.isArray(x) && typeof x[0] === "string" && typeof x[1] === "string") guardadosPorPalabra.set(x[0], x[1]);
          const iguales = [TODO, ...a.palabras].every((p) => guardadosPorPalabra.has(p) && guardadosPorPalabra.get(p) === (frescos.get(p) ?? ""));
          if (iguales) this.guardar(`${g.sql}\u0000${JSON.stringify(g.valores)}`, g.filas, a.palabras, frescos, ahora);
        }
        pasosDe.set(f.clave, pasos);
        if (!d.guiones.get(f.clave)?.length && f.clave !== this.clave) d.guiones.set(f.clave, pasos);
      }
      this.aplicar(frescos, salida, ordenAlSalir);
    } catch {
      // Sin instantánea se sigue igual: la pantalla lee de la base.
    }
    return pasosDe;
  }

  leer(sentencia: Sentencia, analisis: Lectura, adelantada = false): Promise<unknown[]> {
    // Mientras llega la instantánea de esta pantalla, las lecturas esperan: casi todas saldrán de ella sin viajar.
    if (this.hidratando && !adelantada) return this.hidratando.then(() => this.leer(sentencia, analisis, adelantada));
    // Solo se recuerda (y se junta con otra igual) lo que se puede nombrar sin dudas: textos, números, sí/no y vacío.
    if (!sentencia.valores.every(sencillo)) analisis = { ...analisis, recordable: false };
    const clave = analisis.recordable ? `${sentencia.sql}\u0000${JSON.stringify(sentencia.valores)}` : `\u0001${++this.sueltas}`;
    if (this.sellos && this.reloj() - this.selladoEn > MAX_CONFIANZA_MS) this.sellos = null;
    if (!adelantada && this.guion && analisis.recordable && this.guion.length < MAX_PASOS && !this.apuntadas.has(clave)) {
      this.apuntadas.add(clave);
      this.guion.push({ sql: sentencia.sql, valores: sentencia.valores });
    }
    let motivo = analisis.recordable ? "nueva" : "no se recuerda";
    if (analisis.recordable) {
      const e = this.despensa.entradas.get(clave);
      if (e) {
        if (this.sellos) {
          motivo = this.porQueNo(e);
          if (!motivo) {
            // Se vuelve a poner al final: lo que más se usa es lo último que se tira.
            this.despensa.entradas.delete(clave);
            this.despensa.entradas.set(clave, e);
            if (this.fiada) this.servidas.push(e.sellos);
            return Promise.resolve(copia(e.filas));
          }
        } else if (this.validando) {
          // Ya hay un viaje en camino que trae los sellos: se espera, y lo recordado puede servir sin otro viaje.
          return this.validando.then(() => this.leer(sentencia, analisis, true));
        } else motivo = "primer viaje";
      }
      // La misma lectura ya va camino a la base (y trae su sello fresco): se espera a esa, no se manda otra igual. Al volver,
      // lo recordado sirve; si no quedó guardada (pesaba mucho, o falló), esta sale por su cuenta como siempre.
      const yaSalio = this.enVuelo.get(clave);
      if (yaSalio) return yaSalio.then(() => this.leer(sentencia, analisis, true));
    }
    return new Promise((listo, fallo) => {
      this.cola.push({ motivo, clave, sentencia, analisis, listo, fallo });
      this.programar();
    });
  }

  private programar(): void {
    if (this.programada) return;
    this.programada = true;
    // Unas vueltas del procesador: así entran en el mismo viaje todas las lecturas que el código pidió «a la vez».
    void (async () => {
      for (let i = 0; i < 3; i++) await null;
      this.programada = false;
      const tanda = this.cola.splice(0, MAX_POR_LOTE);
      if (this.cola.length) this.programar();
      this.anotarEnVuelo(tanda);
      // Pase lo que pase dentro, nadie se queda esperando.
      const viaje = this.viajar(tanda).catch((error) => {
        for (const t of tanda) t.fallo(error);
      });
      if (!this.sellos && !this.validando) {
        const aviso = viaje.then(() => {
          if (this.validando === aviso) this.validando = null;
        });
        this.validando = aviso;
      }
      await viaje;
    })();
  }

  /** Apunta lo que sale en este viaje, hasta que vuelva. Solo lo que se puede nombrar sin dudas (lo recordable). */
  private anotarEnVuelo(tanda: EnCola[]): void {
    for (const t of tanda) {
      if (!t.analisis.recordable || this.enVuelo.has(t.clave)) continue;
      const clave = t.clave;
      const { listo, fallo } = t;
      const vuelta = new Promise<void>((volvio) => {
        t.listo = (filas) => (listo(filas), volvio());
        t.fallo = (error) => (fallo(error), volvio());
      }).then(() => void (this.enVuelo.get(clave) === vuelta && this.enVuelo.delete(clave)));
      this.enVuelo.set(clave, vuelta);
    }
  }

  private async viajar(tanda: EnCola[]): Promise<void> {
    const grupos = new Map<string, EnCola[]>();
    for (const t of tanda) {
      const g = grupos.get(t.clave);
      if (g) g.push(t);
      else grupos.set(t.clave, [t]);
    }
    const unicas = [...grupos.values()];
    const salida = ++this.salidas;
    const ordenAlSalir = this.orden;
    this.avisar(unicas.map((g) => ({ sql: g[0].sentencia.sql, motivo: g[0].motivo })));
    let resultados: ResultadoD1[];
    try {
      resultados = await this.db.batch([this.db.prepare(LEER_MARCAS), ...unicas.map((g) => g[0].sentencia.cruda())]);
    } catch {
      // Un lote es todo o nada: si una consulta estaba mal, cada una se repite sola y solo falla la suya.
      await Promise.all(
        unicas.map(async (g) => {
          try {
            const filas = (await g[0].sentencia.cruda().all()).results ?? [];
            g.forEach((t, i) => t.listo(i ? copia(filas) : filas));
          } catch (error) {
            for (const t of g) t.fallo(error);
          }
        }),
      );
      return;
    }
    const frescos = new Map<string, string>();
    for (const f of (resultados[0].results ?? []) as Array<{ tabla: string; n: string }>) frescos.set(String(f.tabla), String(f.n));
    const ahora = this.reloj();
    unicas.forEach((g, i) => {
      const filas = resultados[i + 1].results ?? [];
      if (g[0].analisis.recordable) this.guardar(g[0].clave, filas, g[0].analisis.palabras, frescos, ahora);
      g.forEach((t, k) => t.listo(k ? copia(filas) : filas));
    });
    this.aplicar(frescos, salida, ordenAlSalir);
  }

  /** Los sellos recién traídos pasan a ser los de esta visita, salvo que ya haya otros más nuevos. */
  private aplicar(frescos: Map<string, string>, salida: number, ordenAlSalir: number): void {
    if (salida <= this.aplicada) return;
    this.aplicada = salida;
    // Lo que esta misma visita escribió DESPUÉS de salir ese viaje manda sobre lo que el viaje trajo.
    for (const [tabla, p] of this.propias) if (p.orden > ordenAlSalir) frescos.set(tabla, p.sello);
    this.sellos = frescos;
    this.selladoEn = this.reloj();
    // Desde aquí la visita ya tiene sellos traídos de la base: lo que lea es exacto.
    this.fiada = false;
    this.despensa.sellos = new Map(frescos);
  }

  private guardar(clave: string, filas: unknown[], palabras: string[], frescos: Map<string, string>, ahora: number): void {
    let peso: number;
    try {
      peso = JSON.stringify(filas).length + clave.length;
    } catch {
      return;
    }
    const d = this.despensa;
    const vieja = d.entradas.get(clave);
    if (vieja) {
      d.bytes -= vieja.peso;
      d.entradas.delete(clave);
    }
    if (peso > MAX_PESO_DE_UNA) return;
    const sellos: Array<[string, string]> = [[TODO, frescos.get(TODO) ?? ""]];
    for (const p of palabras) sellos.push([p, frescos.get(p) ?? ""]);
    d.entradas.set(clave, { filas: copia(filas), sellos, cuando: ahora, peso });
    d.bytes += peso;
    for (const [k, e] of d.entradas) {
      if (d.entradas.size <= MAX_ENTRADAS && d.bytes <= MAX_BYTES) break;
      d.entradas.delete(k);
      d.bytes -= e.peso;
    }
  }

  /**
   * Escribe (una sentencia o un lote) y, en el mismo lote, cambia el sello de cada tabla tocada.
   *
   * A su lado, en OTRO lote que sale justo detrás, vuelve a leer lo que esta pantalla leyó la última vez de esas tablas:
   * lo que el código pida justo después ya estará fresco, sin otra espera. Va aparte a propósito: la escritura sale tal
   * cual, una sola vez, y nada de lo que le pase a esas lecturas la puede tumbar ni repetir. Si la base las atendiera
   * antes que a la escritura, traerían el sello viejo y simplemente no servirían.
   */
  async escribir(sentencias: Sentencia[]): Promise<ResultadoD1[]> {
    const tablas = new Set<string>();
    for (const s of sentencias) {
      const a = analizar(s.sql);
      if (!a.lee) tablas.add(a.tabla);
    }
    const crudas = sentencias.map((s) => s.cruda());
    // Lo que salió antes de esta escritura no la vio: quien lea después manda su propia lectura.
    if (tablas.size) this.enVuelo.clear();
    if (tablas.size) this.escribio = true;
    this.avisar(sentencias.map((s) => ({ sql: s.sql, motivo: tablas.size ? "escritura" : "lote de lecturas" })));
    if (!tablas.size) return this.db.batch(crudas);
    const sello = crypto.randomUUID();
    const escritura = this.db.batch([...crudas, ...[...tablas].map((t) => this.db.prepare(SUBIR_MARCA).bind(t, sello))]);
    const compania = tablas.has(TODO) ? [] : this.compania(tablas);
    let acompanada: Promise<void> | null = null;
    if (compania.length) {
      const salida = ++this.salidas;
      const ordenAlSalir = this.orden;
      this.avisar(compania.map((c) => ({ sql: c.sentencia.sql, motivo: "compañía" })));
      acompanada = this.db
        .batch([this.db.prepare(LEER_MARCAS), ...compania.map((c) => c.sentencia.cruda())])
        .then((r) => {
          const frescos = new Map<string, string>();
          for (const f of (r[0].results ?? []) as Array<{ tabla: string; n: string }>) frescos.set(String(f.tabla), String(f.n));
          const ahora = this.reloj();
          compania.forEach((c, k) => this.guardar(c.clave, r[k + 1].results ?? [], c.palabras, frescos, ahora));
          this.aplicar(frescos, salida, ordenAlSalir);
        })
        .catch(() => undefined);
    }
    const todos = await escritura;
    const orden = ++this.orden;
    for (const t of tablas) {
      this.propias.set(t, { sello, orden });
      this.sellos?.set(t, sello);
      this.despensa.sellos?.set(t, sello);
    }
    if (acompanada) await acompanada;
    return todos.slice(0, sentencias.length);
  }

  /** Las lecturas de la vez anterior que nombran alguna de las tablas que se van a escribir. */
  private compania(tablas: Set<string>): Array<{ clave: string; sentencia: Sentencia; palabras: string[] }> {
    const lista: Array<{ clave: string; sentencia: Sentencia; palabras: string[] }> = [];
    const vistas = new Set<string>();
    for (const paso of this.previo) {
      if (lista.length >= MAX_ACOMPANAN) break;
      const a = analizar(paso.sql);
      if (!a.lee || !a.recordable || !a.palabras.some((p) => tablas.has(p))) continue;
      const clave = `${paso.sql}\u0000${JSON.stringify(paso.valores)}`;
      if (vistas.has(clave)) continue;
      vistas.add(clave);
      lista.push({ clave, sentencia: new Sentencia(this, paso.sql, paso.valores), palabras: a.palabras });
    }
    return lista;
  }
}

export type BaseRapida = D1Database & {
  visita(fiarse?: boolean): void;
  repetir(clave: string): void;
  comprobar(): Promise<boolean>;
  despues(grupo: string, claves: string[]): Promise<void>;
  /** ¿Esta visita escribió algo? ¿Se respondió de memoria? */
  escribio(): boolean;
  deMemoria(): boolean;
};

/** Envuelve una base con forma de D1. `despensa` es la memoria compartida; `reloj`, para las pruebas. */
export function baseRapida(db: D1Database, despensa: Despensa, reloj: () => number = Date.now, espia?: Espia): BaseRapida {
  const capa = new Capa(db as unknown as BaseCruda, despensa, reloj, espia);
  const envuelta = {
    prepare: (sql: string) => new Sentencia(capa, sql),
    batch: (sentencias: Sentencia[]) => capa.escribir(sentencias),
    exec: async (sql: string) => {
      const r = await (db as unknown as { exec(sql: string): Promise<unknown> }).exec(sql);
      // No se sabe qué tocó: se cambia el sello general.
      await capa.db.batch([capa.db.prepare(SUBIR_MARCA).bind(TODO, crypto.randomUUID())]);
      capa.visita();
      return r;
    },
    visita: (fiarse?: boolean) => capa.visita(fiarse),
    repetir: (clave: string) => capa.repetir(clave),
    comprobar: () => capa.comprobar(),
    despues: (grupo: string, claves: string[]) => capa.despues(grupo, claves),
    escribio: () => capa.escribio,
    deMemoria: () => capa.deMemoria,
  };
  return envuelta as unknown as BaseRapida;
}
