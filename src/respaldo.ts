/**
 * El respaldo de cada día: lo que NO vuelve solo (el chat, la memoria, los agentes, las personas) se copia de la base
 * a R2. Lo que cada sistema manda de nuevo con su ficha no se copia. La vuelta la hace `scripts/restaurar.mjs`.
 *
 * Reglas que evitan lo peor:
 *  - El índice se escribe al final: un respaldo a medias no tiene índice y no cuenta.
 *  - Nada viejo se borra si no hay al menos siete completos más nuevos, y el que más filas tiene no se borra nunca:
 *    si la base se vacía, los respaldos vacíos no se comen a los buenos.
 */
import { enTandas } from "./almacen";
import type { Deposito } from "./media";

/** En el orden en que se restauran: primero lo que otros nombran. */
export const TABLAS_CON_COPIA = [
  "usuarios", "sistemas", "eventos_sistema", "agentes", "eventos_agente", "ajustes", "hilos", "charlas", "temas_fijos", "mensajes", "lecturas", "adjuntos", "menciones",
  "lecciones", "ecos", "alias", "no_aplica", "despliegues", "avisos_apagados", "commits_vistos", "consultas", "cambios_de_pieza", "mejoras", "mejora_sistemas", "visitas", "propuestas", "propuesta_vistas", "rondas", "encargos", "empujes", "alfred_ajustes", "alfred_pasadas", "alfred_partes", "alfred_respuestas", "alfred_notas", "alfred_pasos",
] as const;
/** Lo que no se copia, y por qué. Una prueba exige que toda tabla esté en una de las dos listas. */
export const TABLAS_SIN_COPIA: Record<string, string> = {
  fichas: "vuelve con la próxima ficha", piezas: "vuelve con la próxima ficha", herramientas: "vuelve con la próxima ficha",
  cambios_de_repo: "se vuelve a leer de GitHub", archivos_de_cambio: "se vuelve a leer de GitHub", carga_de_repo: "se vuelve a leer de GitHub", ramas: "se vuelven a leer de GitHub", estables: "se vuelven a leer de GitHub", ramas_leidas: "se vuelve a leer de GitHub", incidentes: "vuelve con la próxima ficha", salud: "se lee cada hora", intentos: "caduca en minutos",
  entradas: "vuelve con la próxima visita de cada agente", subidas: "son enlaces que vencen en minutos",
  despertadores: "son llaves: se vuelven a pegar",
  voz_gasto: "es la cuenta del día, y quien da las letras lleva la suya",
  alfred_gasto: "es la cuenta del día, y quien cobra lleva la suya",
  borradores: "es lo que alguien está escribiendo", leido_por_persona: "se vuelve a marcar sola al leer el chat", visto_por_persona: "se vuelve a marcar sola al mirar cada lista", envios: "caduca en un día",
  avisos: "ya salieron", aparatos: "cada aparato se vuelve a encender desde Avisos", respaldos: "es la lista de esto mismo",
  lecciones_vector: "se vuelven a hacer solos, de a pocos por hora, con la IA de Cloudflare",
  marcas: "son sellos de un rato: se rehacen solos con la primera escritura",
  guiones: "son apuntes de la base rápida: cada pantalla los vuelve a escribir sola",
  medidas_de_velocidad: "son medidas de unos días: no hacen falta para volver a arrancar",
  oauth_clientes: "se vuelve a conectar", oauth_conexiones: "se vuelve a aprobar", oauth_codigos: "caduca en minutos", oauth_fichas: "caduca en una hora",
};
export const RESPALDO_VERSION = 1;
export const DIAS_DE_RESPALDO = 30;
const MINIMO_ANTES_DE_BORRAR = 7;
const FILAS_POR_ARCHIVO = 500;
const PLAZO_MS = 2 * 3600000;

export interface FilaDeRespaldo {
  dia: string;
  estado: "empezado" | "completo" | "fallo" | "borrado";
  cuando: string;
  filas: number;
  bytes: number;
  archivos: string;
  detalle: string;
}

async function sha256(datos: Uint8Array): Promise<string> {
  const suma = await crypto.subtle.digest("SHA-256", datos as unknown as ArrayBuffer);
  return [...new Uint8Array(suma)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export class Respaldo {
  constructor(private readonly db: D1Database, private readonly deposito: Deposito | undefined) {}

  get disponible(): boolean {
    return !!this.deposito;
  }

  async ultimos(limite = 10): Promise<FilaDeRespaldo[]> {
    return (await this.db.prepare("SELECT * FROM respaldos WHERE estado <> 'borrado' ORDER BY dia DESC LIMIT ?").bind(limite).all<FilaDeRespaldo>()).results;
  }

  /** El de hoy, si falta. Dos pasadas a la vez no lo hacen dos veces; uno que quedó a medias se repite a las dos horas. */
  async hacer(ahora: Date): Promise<"hecho" | "ya_estaba" | "sin_deposito" | "fallo"> {
    if (!this.deposito) return "sin_deposito";
    const cuando = ahora.toISOString();
    const dia = cuando.slice(0, 10);
    const mio = await this.db
      .prepare(
        `INSERT INTO respaldos (dia, estado, cuando) VALUES (?1, 'empezado', ?2)
         ON CONFLICT (dia) DO UPDATE SET estado = 'empezado', cuando = ?2, detalle = ''
           WHERE respaldos.estado = 'fallo' OR (respaldos.estado = 'empezado' AND respaldos.cuando < ?3) RETURNING dia`,
      )
      .bind(dia, cuando, new Date(ahora.getTime() - PLAZO_MS).toISOString())
      .first();
    if (!mio) return "ya_estaba";
    try {
      const archivos: Array<{ archivo: string; tabla: string; filas: number; sha256: string }> = [];
      let filas = 0;
      let bytes = 0;
      const guardar = async (nombre: string, dato: unknown): Promise<string> => {
        const cuerpo = new TextEncoder().encode(JSON.stringify(dato));
        await this.deposito!.put(`respaldos/${dia}/${nombre}`, cuerpo, { httpMetadata: { contentType: "application/json" } });
        bytes += cuerpo.byteLength;
        return sha256(cuerpo);
      };
      for (const tabla of TABLAS_CON_COPIA) {
        let desde = 0;
        for (let parte = 1; ; parte++) {
          const { results } = await this.db.prepare(`SELECT rowid AS _fila, * FROM ${tabla} WHERE rowid > ? ORDER BY rowid LIMIT ?`).bind(desde, FILAS_POR_ARCHIVO).all<Record<string, unknown>>();
          if (!results.length) break;
          desde = Number(results[results.length - 1]._fila);
          const limpias = results.map(({ _fila, ...resto }) => resto);
          const archivo = `${tabla}-${String(parte).padStart(4, "0")}.json`;
          archivos.push({ archivo, tabla, filas: limpias.length, sha256: await guardar(archivo, limpias) });
          filas += limpias.length;
          if (results.length < FILAS_POR_ARCHIVO) break;
        }
      }
      const indice = { respaldo_version: RESPALDO_VERSION, dia, hecho: cuando, filas, archivos };
      const suma = await guardar("indice.json", indice);
      // Se vuelve a leer: que R2 diga «guardado» no basta.
      const leido = await this.deposito.get(`respaldos/${dia}/indice.json`);
      if (!leido || (await sha256(new Uint8Array(await leido.arrayBuffer()))) !== suma) throw new Error("el índice no se pudo leer de vuelta");

      const previo = await this.db.prepare("SELECT filas FROM respaldos WHERE estado = 'completo' AND dia < ? ORDER BY dia DESC LIMIT 1").bind(dia).first<{ filas: number }>();
      const encogio = !!previo && previo.filas >= 50 && filas < previo.filas / 2;
      await this.db
        .prepare("UPDATE respaldos SET estado = 'completo', filas = ?, bytes = ?, archivos = ?, detalle = ? WHERE dia = ?")
        .bind(filas, bytes, JSON.stringify([...archivos.map((a) => a.archivo), "indice.json"]), encogio ? `OJO: el anterior tenía ${previo!.filas} filas y este ${filas}. Mira si se perdió algo.` : "", dia)
        .run();
    } catch (error) {
      await this.db.prepare("UPDATE respaldos SET estado = 'fallo', detalle = ? WHERE dia = ?").bind((error instanceof Error ? error.message : "error").slice(0, 200), dia).run();
      return "fallo";
    }
    // Si borrar lo viejo falla, el de hoy ya está bien.
    await this.borrarViejos(ahora).catch((error) => console.error("chatman: no se borraron respaldos viejos", error instanceof Error ? error.message : error));
    return "hecho";
  }

  private async borrarViejos(ahora: Date): Promise<void> {
    const { results } = await this.db.prepare("SELECT * FROM respaldos WHERE estado = 'completo' ORDER BY dia DESC LIMIT 400").all<FilaDeRespaldo>();
    const corte = new Date(ahora.getTime() - DIAS_DE_RESPALDO * 86400000).toISOString().slice(0, 10);
    const mayor = Math.max(0, ...results.map((r) => r.filas));
    const delMayor = results.find((r) => r.filas === mayor)?.dia;
    for (const r of results.slice(MINIMO_ANTES_DE_BORRAR).filter((x) => x.dia < corte && x.dia !== delMayor).slice(0, 5)) {
      // El índice primero: si se corta a la mitad, ese respaldo ya no parece bueno.
      const nombres = (JSON.parse(r.archivos) as string[]).reverse();
      for (const tanda of enTandas(nombres, 20)) await Promise.all(tanda.map((n) => this.deposito!.delete(`respaldos/${r.dia}/${n}`)));
      await this.db.prepare("UPDATE respaldos SET estado = 'borrado', archivos = '[]' WHERE dia = ?").bind(r.dia).run();
    }
  }
}
