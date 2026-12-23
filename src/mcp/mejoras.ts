/** El tablero de mejoras comunes. */
import { Rechazo } from "../chat";
import { POSTURAS, type Columna, type Mejora } from "../mejoras";
import { hace, texto, NOTA, numero, P, quienEs, type DepsMcp, type Herramienta } from "./base";

const EN_QUE_VA: Record<Columna, string> = {
  por_decidir: "común: falta que la persona dueña decida", en_marcha: "aprobada: falta en algún sistema", por_confirmar: "por confirmar: todavía la vive un solo sistema",
  lista: "aprobada, y cada sistema que opinó dice que ya la tiene o que no le aplica", descartada: "descartada",
};

function paraAgente(m: Mejora, d: DepsMcp, sistema: string): Record<string, unknown> {
  return {
    mejora: m.id, en_que_va: EN_QUE_VA[m.columna], de: [m.autor, m.autor_sistema].filter(Boolean).join(" · "), hace: hace(m.creado, d.ahora()),
    texto_del_agente: { titulo: m.titulo, problema: m.problema, solucion_para_todos: m.solucion },
    dicen: m.dicen.map((x) => ({ sistema: x.sistema, postura: x.postura === "quiza" ? "quizá (lo sospecha otro; falta que este sistema lo confirme)" : x.postura, ...(x.nota ? { texto_del_agente: x.nota } : {}), ...(x.commit_ref ? { commit: x.commit_ref } : {}), lo_dijo: x.autor })),
    ...(sistema && !m.dicen.some((x) => x.sistema === sistema && x.postura !== "quiza") && m.columna !== "descartada" ? { falta_tu_sistema: "Compruébalo en tu repositorio y dilo con opinar_mejora." } : {}),
  };
}

async function escritura(d: DepsMcp): Promise<void> {
  if (await d.chat.enPausa()) throw new Rechazo("La persona dueña pausó la escritura de los agentes. Puedes seguir leyendo.");
}

export const HERRAMIENTAS_DE_MEJORAS: Herramienta[] = [
  {
    nombre: "ver_mejoras", para: "todos", requeridos: [], propiedades: { descartadas: { type: "boolean", description: "true = también las descartadas." } },
    descripcion: "El tablero de mejoras comunes: qué problema comparten los sistemas, qué solución serviría a todos y qué dijo cada uno. Úsala antes de proponer una función y para ver en cuáles falta la palabra de tu sistema.",
    hacer: async (a, q, d) => {
      const lista = await d.mejoras.lista({ descartadas: a.descartadas === true });
      const mias = lista.map((m) => paraAgente(m, d, q.sistema));
      const faltan = mias.filter((m) => m.falta_tu_sistema).length;
      return {
        nota: NOTA, regla: "Es común cuando DOS sistemas o más dicen que lo tienen. Lo que necesita un solo cliente se trata en la sala de su equipo.",
        cuantas: lista.length, hay_mas: lista.length === 200, mejoras: mias,
        que_sigue: faltan ? `En ${faltan} falta la palabra de tu sistema: compruébalas y usa opinar_mejora.` : "Si ves un problema que otro sistema también tendría, proponer_mejora. Aprobar es de la persona dueña.",
      };
    },
  },
  {
    nombre: "proponer_mejora", para: "escribe", requeridos: ["titulo", "problema", "solucion"],
    propiedades: {
      titulo: { type: "string", description: "Una línea (8 a 120 caracteres)." },
      problema: { type: "string", description: "El problema que comparten, sin nombrar a un cliente (hasta 600)." },
      solucion: { type: "string", description: "UNA solución que sirva a todos; lo que cambie entre negocios, como interruptor (hasta 600)." },
      quiza_tambien: { type: "string", description: "Los identificadores de otros sistemas que sospechas que lo tienen, separados por comas. No cuentan hasta que ellos lo confirmen." },
    },
    descripcion: "Propone una mejora para TODOS los sistemas. Queda «por confirmar» hasta que otro diga que también lo tiene. No la uses para algo que pidió un solo cliente: eso va en la sala de tu equipo. Mira antes ver_mejoras.",
    hacer: async (a, q, d) => {
      await escritura(d);
      const m = await d.mejoras.proponer(quienEs(q), { titulo: a.titulo, problema: a.problema, solucion: a.solucion, quiza: texto(a, "quiza_tambien").split(",").map((s) => s.trim()).filter(Boolean) }, d.ahora());
      return { propuesta: true, ...paraAgente(m, d, q.sistema), que_sigue: "Avísales en el chat (decir) a los sistemas que podrían tenerlo, para que lo comprueben." };
    },
  },
  {
    nombre: "opinar_mejora", para: "escribe", requeridos: ["mejora", "postura"],
    propiedades: {
      mejora: { type: "integer", description: "El número de la mejora (sale en ver_mejoras)." },
      postura: { type: "string", description: "«lo_tengo» = mi sistema tiene ese problema. «resuelto» = lo tenía y ya lo arreglé (con commit). «no_aplica» = a mi sistema no le toca (di por qué).", enum: POSTURAS },
      nota: { type: "string", description: "Cómo lo comprobaste o en qué se diferencia tu caso (hasta 300)." },
      commit: P.commit,
    },
    descripcion: "Dice qué pasa en TU sistema con una mejora del tablero. Compruébalo antes en tu repositorio. Hablas solo por tu sistema; si cambia, vuelve a llamarla.",
    hacer: async (a, q, d) => {
      await escritura(d);
      const m = await d.mejoras.opinar(quienEs(q), numero(a, "mejora", "el número de la mejora"), { postura: a.postura, nota: a.nota, commit: a.commit }, d.ahora());
      return { guardado: true, ...paraAgente(m, d, q.sistema) };
    },
  },
];
