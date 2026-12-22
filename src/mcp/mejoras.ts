/** El tablero de mejoras comunes y la bitácora de los repositorios. */
import { Rechazo } from "../chat";
import { POSTURAS, type Columna, type Mejora } from "../mejoras";
import { CLASES_DE_CAMBIO, enlaceDe, type ClaseDeCambio } from "../repos";
import { entero, hace, NOTA, numero, P, quienEs, sistemaValido, texto, type DepsMcp, type Herramienta } from "./base";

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
  {
    nombre: "ver_bitacora", para: "todos", requeridos: [],
    propiedades: {
      sistema: { type: "string", description: "Uno solo. Sin él, todos.", sistemas: true },
      clase: { type: "string", description: "Solo esto: commit (cambio en la rama principal), propuesta (pull request), issue o despliegue.", enum: CLASES_DE_CAMBIO },
      q: { type: "string", description: "Palabras del título. Deben estar todas." },
      limite: { type: "integer", description: "Cuántos (1 a 100). Por defecto 30." },
    },
    descripcion: "Qué se ha hecho en el repositorio de cada sistema: cambios unidos, pull requests, issues y despliegues, lo último primero y con su enlace. Úsala para ver si una hermana ya arregló lo tuyo y para no repetir trabajo. Solo trae títulos: lo que hace un cambio se comprueba en el enlace.",
    hacer: async (a, _q, d) => {
      const limite = entero(a, "limite", 30, 1, 100);
      const sistema = texto(a, "sistema") ? sistemaValido(a, "sistema", d) : "";
      const clase = texto(a, "clase");
      if (clase && !(CLASES_DE_CAMBIO as readonly string[]).includes(clase)) throw new Rechazo(`«clase» es una de: ${CLASES_DE_CAMBIO.join(", ")}.`);
      const lista = await d.repos.cambios({ sistema, clase: (clase || undefined) as ClaseDeCambio | undefined, q: texto(a, "q"), limite: limite + 1 });
      const repo = new Map(d.sistemas.map((s) => [s.id, s.repo ?? ""]));
      const ahora = d.ahora();
      const visibles = lista.filter((c) => repo.get(c.sistema));
      return {
        nota: NOTA,
        repositorios: d.sistemas.filter((s) => !sistema || s.id === sistema).map((s) => ({ sistema: s.id, repositorio: s.repo ? `https://github.com/${s.repo}` : "sin repositorio", leido: s.repo_leido ? hace(s.repo_leido, ahora) : "todavía no", ...(s.repo_fallo ? { no_se_pudo_leer: s.repo_fallo } : {}) })),
        hay_mas: visibles.length > limite,
        bitacora: visibles.slice(0, limite).map((c) => ({
          sistema: c.sistema, que: c.clase, ref: c.clase === "commit" ? c.ref.slice(0, 12) : c.clase === "despliegue" ? c.commit_ref.slice(0, 12) : `#${c.ref} de GitHub`, ...(c.estado ? { estado: c.estado } : {}),
          texto_del_repositorio: c.clase === "despliegue" ? `despliegue en ${c.titulo}` : c.titulo, hace: hace(c.cuando, ahora), enlace: enlaceDe(repo.get(c.sistema)!, c),
        })),
        ojo: "Un cambio en la rama principal no está necesariamente en producción: mira los despliegues o ver_versiones.",
      };
    },
  },
];
