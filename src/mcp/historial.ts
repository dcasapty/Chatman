/** El historial de los repositorios: qué se hizo, quién, qué archivos tocó, qué había en vivo y quién fue primero. */
import { esDeLaCasa, Rechazo } from "../chat";
import { fechaCorta, hastaDonde, limitesDelDia, MAX_ARCHIVOS } from "../historial";
import { CLASES_DE_CAMBIO, enlaceDe, ES_UNION, lector, SIN_LEER, type CambioDeRepo, type ClaseDeCambio } from "../repos";
import { entraA, quienLleva, repartir, type Rama } from "../ramas";
import { entero, hace, NOTA, sistemaValido, texto, type Args, type DepsMcp, type Herramienta } from "./base";

const CORTO = 12;
const LETRAS_POR_PARTE = 6000;
const MAX_ARCHIVOS_A_LA_VEZ = 400;
/** Las explicaciones se piden a GitHub en el momento: unas cuantas cada 15 minutos entre todos los agentes, y otras tantas para el panel. */
const RAMAS_POR_PAGINA = 100;
/** Lo que Chatman guarda de un repositorio (diez páginas de GitHub). */
const MAX_RAMAS = 1000;
const EXPLICACIONES = { con: 100, sin: 8, minutos: 15 };

export interface Explicacion {
  texto_del_repositorio?: string;
  parte?: string;
  hay_mas?: string;
  se_quitaron_datos?: number;
  no_se_pudo?: string;
}

const FECHAS = {
  desde: { type: "string", description: "Desde este día incluido, en hora de Panamá. Ejemplo: 2026-12-01." },
  hasta: { type: "string", description: "Hasta este día incluido, en hora de Panamá." },
  limite: { type: "integer", description: "Cuántos (1 a 100). Por defecto 30." },
  pagina: { type: "integer", description: "Si la respuesta dice hay_mas, pide la 2, la 3…" },
} as const;

function rango(a: Args): { desde?: string; hasta?: string; limite: number; salto: number; pagina: number } {
  const limite = entero(a, "limite", 30, 1, 100);
  const pagina = entero(a, "pagina", 1, 1, 1000);
  const [d, h] = [texto(a, "desde"), texto(a, "hasta")];
  const r = { desde: d ? limitesDelDia(d).desde : undefined, hasta: h ? limitesDelDia(h).hasta : undefined };
  if (r.desde && r.hasta && r.desde >= r.hasta) throw new Rechazo("«desde» va antes que «hasta».");
  return { ...r, limite, pagina, salto: (pagina - 1) * limite };
}

function paraAgente(c: CambioDeRepo, d: DepsMcp, compartidos: ReadonlyMap<string, string[]> = new Map()): Record<string, unknown> {
  const ahora = d.ahora();
  const repo = d.sistemas.find((s) => s.id === c.sistema)?.repo ?? "";
  const tambien = (compartidos.get(c.ref) ?? []).filter((s) => s !== c.sistema);
  return {
    sistema: c.sistema, que: c.clase, ref: c.clase === "commit" ? c.ref.slice(0, CORTO) : c.clase === "despliegue" ? c.commit_ref.slice(0, CORTO) : `#${c.ref} de GitHub`, ...(c.estado ? { estado: c.estado } : {}),
    texto_del_repositorio: c.clase === "despliegue" ? `despliegue en ${c.titulo}` : c.titulo, fecha: c.cuando, hace: hace(c.cuando, ahora), ...(c.autor ? { firmo: c.autor } : {}),
    ...(c.propuesta ? { salio_de: `propuesta #${c.propuesta} de GitHub` } : {}), ...(c.clase === "commit" && c.archivos >= 0 ? { archivos: c.archivos } : {}), ...(c.en_vivo ? { en_produccion_desde: c.en_vivo } : {}),
    ...(c.fuera ? { ojo: "Ya no está en la rama principal: alguien la reescribió." } : {}),
    ...(tambien.length ? { es_el_mismo_en: `${tambien.join(", ")} (vienen de la misma copia)` } : {}),
    ...(repo ? { enlace: enlaceDe(repo, c) } : {}),
  };
}

async function hastaDondeLlega(d: DepsMcp, sistema = ""): Promise<Record<string, string>> {
  const de = d.sistemas.filter((s) => !sistema || s.id === sistema);
  const cobertura = await d.historial.cobertura(de.map((s) => s.id));
  return Object.fromEntries(
    de.map((s, i) => [s.id, !s.repo ? "Sin repositorio." : `${hastaDonde(cobertura[i], d.ahora())} Leído: ${s.repo_leido ? hace(s.repo_leido, d.ahora()) : "todavía no"}.${s.repo_fallo ? ` La última lectura falló: ${s.repo_fallo}.` : ""}`]),
  );
}

export async function nombresDe(pieza: string, d: DepsMcp): Promise<string[]> {
  return d.historial.nombresDePieza(pieza, new Map([...(await d.almacen.alias("componente")), ...(await d.almacen.alias("modulo"))]));
}

/** Los últimos cambios de una pieza en cualquier hermana, para quien está por tocarla. */
export async function ultimosDePieza(pieza: string, d: DepsMcp, limite: number): Promise<Array<Record<string, unknown>>> {
  const lista = await d.repos.cambios({ piezas: await nombresDe(pieza, d), limite: limite * 3 });
  const vistos = new Set<string>();
  const unicos = lista.filter((c) => d.sistemas.some((s) => s.id === c.sistema) && !vistos.has(c.ref) && vistos.add(c.ref)).slice(0, limite);
  const comunes = await d.historial.compartidos(unicos.map((c) => c.ref));
  return unicos.map((c) => paraAgente(c, d, comunes));
}

export const HERRAMIENTAS_DE_HISTORIAL: Herramienta[] = [
  {
    nombre: "ver_bitacora", para: "todos", requeridos: [],
    propiedades: {
      sistema: { type: "string", description: "Uno solo. Sin él, todos.", sistemas: true },
      clase: { type: "string", description: "Solo esto: commit (cambio en la rama principal), propuesta (pull request), issue o despliegue.", enum: CLASES_DE_CAMBIO },
      q: { type: "string", description: "Palabras del título. Deben estar todas." },
      ...FECHAS,
    },
    descripcion: "Qué se ha hecho en el repositorio de cada sistema, desde el primer cambio: cambios unidos, pull requests, issues y despliegues, lo último primero, con quién firmó y su enlace. Úsala para saber qué pasó entre dos fechas o para buscar por el título. Para una pieza o un archivo, historial_de_pieza; para el detalle de un cambio, ver_cambio.",
    hacer: async (a, _q, d) => {
      const r = rango(a);
      const sistema = texto(a, "sistema") ? sistemaValido(a, "sistema", d) : "";
      const clase = texto(a, "clase");
      if (clase && !(CLASES_DE_CAMBIO as readonly string[]).includes(clase)) throw new Rechazo(`«clase» es una de: ${CLASES_DE_CAMBIO.join(", ")}.`);
      const lista = await d.repos.cambios({ sistema, clase: (clase || undefined) as ClaseDeCambio | undefined, q: texto(a, "q"), desde: r.desde, hasta: r.hasta, limite: r.limite + 1, salto: r.salto });
      const visibles = lista.slice(0, r.limite).filter((c) => d.sistemas.some((s) => s.id === c.sistema && s.repo));
      return {
        nota: NOTA, hasta_donde_llega: await hastaDondeLlega(d, sistema), hay_mas: lista.length > r.limite, ...(lista.length > r.limite ? { siguiente_pagina: r.pagina + 1 } : {}),
        bitacora: visibles.map((c) => paraAgente(c, d)),
        ojo: "Un cambio en la rama principal no está necesariamente en producción: mira en_produccion_desde, los despliegues o ver_versiones. «firmo» es la cuenta de GitHub, y varios agentes usan la misma.",
      };
    },
  },
  {
    nombre: "historial_de_pieza", para: "todos", requeridos: [],
    propiedades: {
      pieza: { type: "string", description: "El módulo o componente, con su nombre técnico. Ejemplo: mod_adjuntos. Sigue los nombres que tuvo antes y los que tiene en otra hermana." },
      archivo: { type: "string", description: "En vez de la pieza, un archivo con su ruta completa. Ejemplo: addons/mod_adjuntos/models/adjunto.py." },
      sistema: { type: "string", description: "Uno solo. Sin él, todos.", sistemas: true },
      ...FECHAS,
    },
    descripcion: "QUIÉN TOCÓ ESTO Y CUÁNDO: todos los cambios de un módulo, componente o archivo en los sistemas hermanos, lo último primero, con cuándo salió a producción cada uno. Úsala antes de cambiar una pieza que no conoces y cuando algo dejó de funcionar («¿qué cambió aquí esta semana?»). El porqué de un cambio está en ver_cambio.",
    hacer: async (a, _q, d) => {
      const r = rango(a);
      const sistema = texto(a, "sistema") ? sistemaValido(a, "sistema", d) : "";
      const pieza = texto(a, "pieza", 80).toLowerCase();
      const archivo = texto(a, "archivo", 300).replace(/^\.?\//, "");
      if (!pieza === !archivo) throw new Rechazo("Di una de las dos: «pieza» (un módulo o componente) o «archivo» (su ruta completa).");
      const nombres = pieza ? await nombresDe(pieza, d) : await d.historial.rutasDeArchivo(archivo);
      const lista = await d.repos.cambios({ sistema, ...(pieza ? { piezas: nombres } : { rutas: nombres }), desde: r.desde, hasta: r.hasta, limite: r.limite + 1, salto: r.salto });
      const visibles = lista.slice(0, r.limite).filter((c) => d.sistemas.some((s) => s.id === c.sistema));
      const [comunes, conocida] = await Promise.all([d.historial.compartidos(visibles.map((c) => c.ref)), pieza && !lista.length ? d.almacen.existePieza(pieza) : null]);
      return {
        nota: NOTA, hasta_donde_llega: await hastaDondeLlega(d, sistema),
        ...(nombres.length > 1 ? { tambien_se_llamo: nombres.slice(1) } : {}),
        ...(!lista.length ? { que_significa: `No se vio ningún cambio. Mira hasta_donde_llega antes de decir que nadie lo tocó.${conocida?.parecidas.length ? ` ¿Quisiste decir ${conocida.parecidas.join(", ")}?` : ""}` } : {}),
        hay_mas: lista.length > r.limite, ...(lista.length > r.limite ? { siguiente_pagina: r.pagina + 1 } : {}),
        cambios: visibles.map((c) => paraAgente(c, d, comunes)),
        ojo: "Las uniones de ramas no salen: lo suyo está en los cambios que juntaron.",
      };
    },
  },
  {
    nombre: "ver_cambio", para: "todos", requeridos: ["sistema", "commit"],
    propiedades: {
      sistema: { type: "string", description: "De cuál repositorio.", sistemas: true },
      commit: { type: "string", description: "7 a 40 letras y números, como sale en ver_bitacora o historial_de_pieza." },
      parte: { type: "integer", description: "Si la explicación es larga viene en partes: pide la 2, la 3…" },
    },
    descripcion: "Un cambio completo: su explicación (el porqué), qué archivos tocó agrupados por pieza, de qué propuesta salió y desde cuándo está en producción. No trae el código: eso se ve en su enlace.",
    hacer: async (a, _q, d) => {
      const sistema = sistemaValido(a, "sistema", d);
      const c = await d.historial.unCambio(sistema, texto(a, "commit"));
      const [archivos, comunes, propuesta] = await Promise.all([d.historial.archivos(sistema, c.ref, MAX_ARCHIVOS_A_LA_VEZ + 1), d.historial.compartidos([c.ref]), d.historial.propuestaDe(c)]);
      const porPieza = new Map<string, string[]>();
      for (const f of archivos.slice(0, MAX_ARCHIVOS_A_LA_VEZ)) porPieza.set(f.pieza, [...(porPieza.get(f.pieza) ?? []), `${f.ruta} (${f.que}${f.antes ? `, antes ${f.antes}` : ""})`]);
      const parte = entero(a, "parte", 1, 1, 100);
      return {
        nota: NOTA, ...paraAgente(c, d, comunes),
        ...(propuesta ? { propuesta: paraAgente(propuesta, d) } : {}),
        explicacion: await explicacion(sistema, c.ref, parte, d),
        archivos_por_pieza: Object.fromEntries(porPieza),
        ...(c.archivos === ES_UNION ? { sobre_los_archivos: "Es una unión de ramas: lo suyo está en los cambios que juntó." } : c.archivos === SIN_LEER ? { sobre_los_archivos: "Todavía no se ha leído qué archivos tocó. Míralo en el enlace." } : {}),
        ...(archivos.length > MAX_ARCHIVOS_A_LA_VEZ ? { hay_mas_archivos: `Tocó ${c.archivos}; aquí van ${MAX_ARCHIVOS_A_LA_VEZ}. El resto, en el enlace.` } : {}),
        ...(c.archivos >= MAX_ARCHIVOS ? { lista_incompleta: `GitHub enseña hasta ${MAX_ARCHIVOS} archivos por cambio: puede haber más.` } : {}),
      };
    },
  },
  {
    nombre: "ver_ramas", para: "todos", requeridos: [],
    propiedades: {
      sistema: { type: "string", description: "De cuál. Sin él, el tuyo.", sistemas: true },
      ver: { type: "string", description: "sin_unir (por defecto): las que tienen trabajo que no está en la principal. todas: también las ya unidas, las descartadas y las copias guardadas.", enum: ["sin_unir", "todas"] },
      responsable: { type: "string", description: "Solo las que lleva este agente (su nombre exacto). «nadie» = las que no tienen responsable." },
      pagina: { type: "integer", description: "Si la respuesta dice hay_mas, pide la 2, la 3…" },
    },
    descripcion: "LAS RAMAS DE UN REPOSITORIO: cuáles esperan unirse, cuáles tienen trabajo suelto, cuáles se quedaron quietas, cuáles ya entraron a la principal, QUIÉN LLEVA cada una (el agente responsable) y a qué versiones estables se puede volver. Úsala antes de abrir una rama (puede que alguien ya esté en eso) y antes de borrar una. Si una es tuya y no lo dice, decláralo con llevar_rama. Para lo que hay en vivo hoy, ver_versiones.",
    hacer: async (a, q, d) => {
      const sistema = texto(a, "sistema") || !q.sistema ? sistemaValido(a, "sistema", d) : q.sistema;
      const ver = texto(a, "ver") || "sin_unir";
      if (ver !== "sin_unir" && ver !== "todas") throw new Rechazo("«ver» es una de: sin_unir, todas.");
      const s = d.sistemas.find((x) => x.id === sistema);
      if (!s?.repo) throw new Rechazo("Ese sistema no tiene repositorio puesto. Lo pone la persona dueña en Ajustes › Negocios.");
      const [[leido], salidas, agentes] = await Promise.all([d.ramas.de([sistema]), d.ramas.salidas(sistema), d.chat.agentes()]);
      if (!leido.leido) return { nota: NOTA, sistema, ojo: "Todavía no se han leído sus ramas: se leen solas cada hora. Vuelve a preguntar después." };
      const ahora = d.ahora();
      const entra = entraA(agentes, ahora);
      const de = texto(a, "responsable");
      const pagina = entero(a, "pagina", 1, 1, 100);
      const r = { ...leido, ramas: de ? leido.ramas.filter((x) => (de.toLowerCase() === "nadie" ? !x.responsable : x.responsable.toLowerCase() === de.toLowerCase())) : leido.ramas };
      const g = repartir(r.ramas, ahora);
      const cortadas: string[] = [];
      /** Nada se corta en silencio: de cada lista va una página, y se dice cuáles siguen. */
      const parte = <T>(clave: string, lista: readonly T[]): T[] => {
        if (lista.length > pagina * RAMAS_POR_PAGINA) cortadas.push(`${clave} (${lista.length})`);
        return lista.slice((pagina - 1) * RAMAS_POR_PAGINA, pagina * RAMAS_POR_PAGINA);
      };
      const lleva = (x: Rama): Record<string, unknown> => {
        const q = quienLleva(x, entra);
        return q.clase === "nadie" || q.clase === "robot" ? { sin_responsable: q.frase } : { responsable: q.nombre, responsable_como: q.clase === "dicho" ? "lo declaró con llevar_rama" : q.clase === "chat" ? "se dedujo del chat: nadie lo ha confirmado" : "ya no entra a Chatman: hay que darle otro responsable", ...(x.responsable_antes && q.clase === "dicho" ? { relevo_a: x.responsable_antes } : {}) };
      };
      const una = (x: Rama): Record<string, unknown> => ({
        rama: x.nombre, ...lleva(x), texto_del_repositorio: x.titulo, ultimo_cambio: x.cuando, hace: x.cuando ? hace(x.cuando, ahora) : "sin fecha", commit: x.sha.slice(0, CORTO), ...(x.autor ? { firmo: x.autor } : {}),
        ...(x.propuesta ? { propuesta: `#${x.propuesta} de GitHub${x.dentro ? " (de otra rama que la lleva dentro)" : ""}` } : {}), ...(x.borrador ? { en_borrador: true } : {}), ...(x.pruebas ? { pruebas: x.pruebas } : {}), ...(x.falla ? { pruebas_que_fallan: x.falla } : {}),
        ...(x.choca ? { choca_con_la_principal: true } : {}), ...(x.archivos >= 0 ? { archivos_distintos: x.archivos >= 300 ? "300 o más" : x.archivos, solo_documentos: !!x.notas } : {}),
      });
      const listas = {
        esperan_unirse: parte("esperan_unirse", [...g.esperan, ...g.robot]).map(una), con_trabajo_sin_unir: parte("con_trabajo_sin_unir", g.sinUnir).map(una), quietas: parte("quietas", g.quietas).map(una),
        ...(g.porMirar.length ? { falta_mirar: `${g.porMirar.length} ramas todavía no se han mirado: ${g.porMirar.map((x) => x.nombre).slice(0, 20).join(", ")}${g.porMirar.length > 20 ? "…" : ""}` } : {}),
        ...(ver === "todas" ? { ya_unidas: parte("ya_unidas", g.unidas).map((x) => ({ rama: x.nombre, ...lleva(x), ...(x.propuesta ? { entro_con: `#${x.propuesta} de GitHub` } : {}) })), cerradas_sin_unir: parte("cerradas_sin_unir", g.cerradas).map(una), copias_guardadas: parte("copias_guardadas", g.guardadas).map(una) } : { ya_unidas: g.unidas.length, cerradas_sin_unir: g.cerradas.length, copias_guardadas: g.guardadas.length }),
      };
      const total = leido.ramas.length;
      const unidas = leido.ramas.filter((x) => x.estado === "unida").length;
      return {
        nota: NOTA, sistema, principal: r.principal, leido: hace(r.leido, ahora),
        en_resumen: `${total} ramas además de la principal; ${unidas} ya se unieron (${total ? Math.round((unidas / total) * 100) : 0} %).${total >= MAX_RAMAS ? ` Chatman guarda hasta ${MAX_RAMAS} por repositorio: puede haber más en GitHub.` : ""}`,
        ...(de ? { solo_las_de: de } : {}),
        ...listas,
        ...(cortadas.length ? { hay_mas: `Van ${RAMAS_POR_PAGINA} por lista (página ${pagina}). Siguen en la página ${pagina + 1}: ${cortadas.join(", ")}.` } : {}),
        estables: r.estables.filter((e) => e.propia).map((e) => ({ nombre: e.nombre, fecha: e.fecha, commit: e.commit_ref, texto_del_repositorio: e.que_trae })),
        ...(r.estables.some((e) => !e.propia) ? { estables_ajenas: `${r.estables.filter((e) => !e.propia).map((e) => e.nombre).join(", ")}: su código no está en este repositorio (vinieron en la copia de la que nació). No sirven para volver aquí.` } : {}),
        en_produccion: salidas.map((x) => ({ commit: x.commit.slice(0, CORTO), texto_del_repositorio: x.titulo || "(no está en la rama principal)", desde: x.desde, ...(x.hasta ? { hasta: x.hasta } : { es_la_de_ahora: true }) })),
        ojo: "Chatman solo mira: no une ni borra. Borrar una rama o volver a una versión anterior lo decide la persona dueña; volver puede perder datos que la versión vieja no conoce.",
      };
    },
  },
  {
    nombre: "llevar_rama", para: "programa", requeridos: ["rama"],
    propiedades: {
      rama: { type: "string", description: "El nombre de la rama tal cual está en GitHub. Ejemplo: tarea/arreglo-del-arranque." },
      sistema: { type: "string", description: "De cuál repositorio. Sin él, el tuyo. Solo uno donde trabajas o estás invitado.", sistemas: true },
      soltar: { type: "boolean", description: "true = ya no la llevas (la terminaste, la dejaste o se la pasas a otro)." },
    },
    descripcion:
      "«ESTA RAMA LA LLEVO YO»: deja dicho que eres quien trabaja en una rama, para que la persona dueña vea un responsable en cada una y otro agente no la toque ni la borre sin preguntarte. Úsala al abrir una rama o al seguir la de otro (si otro la tenía, quedas tú y se anota a quién relevaste). Con soltar: true la dejas. NO la uses para una rama que solo miraste, ni para la principal, ni en un repositorio donde no trabajas. No une, no borra y no cambia nada en GitHub.",
    hacer: async (a, q, d) => {
      const sistema = sistemaValido(a, "sistema", d, q.sistema);
      if (!esDeLaCasa(q, sistema)) throw new Rechazo("Solo puedes llevar ramas de un negocio donde trabajas o estás invitado (quien_soy te dice cuáles). Si la rama es de otro, avísale a su agente en el chat.");
      if (!d.sistemas.find((x) => x.id === sistema)?.repo) throw new Rechazo("Ese sistema no tiene repositorio puesto. Lo pone la persona dueña en Ajustes › Negocios.");
      if (a.soltar !== undefined && typeof a.soltar !== "boolean") throw new Rechazo("«soltar» es true o false.");
      const r = await d.ramas.llevar(q, sistema, texto(a, "rama", 300), a.soltar === true, d.ahora());
      if (a.soltar === true) return { soltada: true, sistema, rama: r.rama.nombre, que_sigue: "Quedó sin responsable. Si la tomará otro agente, dile en el chat que la declare con llevar_rama. Si ya no sirve, dilo en el chat: borrarla lo decide la persona dueña." };
      return {
        la_llevas: true, sistema, rama: r.rama.nombre,
        ...(r.yaEra ? { ya_era_tuya: true } : {}),
        ...(r.relevo ? { relevaste_a: r.relevo, ojo: `La tenía declarada ${r.relevo}: quedó anotado que la relevaste. Avísale en el chat para que no trabajen los dos en lo mismo.` } : {}),
        ...(r.nueva ? { ojo: "Chatman todavía no ha visto esa rama en GitHub (lee cada hora). Quedó apuntada a tu nombre; si en la próxima lectura no existe con ese nombre exacto, se quita sola." } : {}),
        ...(r.rama.estado === "unida" ? { ojo: "Esa rama ya se unió a la principal. Si no le vas a agregar nada, suéltala con soltar: true." } : {}),
        que_sigue: "Trabaja en ella. Al terminar: cuando se una a la principal, Chatman lo verá solo. Si la dejas sin terminar: llevar_rama con soltar: true, y cuenta en el chat hasta dónde llegaste.",
      };
    },
  },
  {
    nombre: "que_habia_en_vivo", para: "todos", requeridos: ["sistema", "dia"],
    propiedades: { sistema: { type: "string", description: "De cuál sistema.", sistemas: true }, dia: { type: "string", description: "El día, en hora de Panamá. Ejemplo: 2026-12-20." } },
    descripcion: "QUÉ VERSIÓN ESTABA EN VIVO UN DÍA: la que había al empezar el día y las que salieron ese día. Úsala cuando algo falló en una fecha y hay que saber con qué código corría. Para lo de hoy, ver_versiones.",
    hacer: async (a, _q, d) => {
      const sistema = sistemaValido(a, "sistema", d);
      const r = await d.historial.enVivoElDia(sistema, texto(a, "dia"), d.ahora());
      const salida = (x: CambioDeRepo) => ({ commit: x.commit_ref.slice(0, CORTO), texto_del_repositorio: r.titulos.get(x.commit_ref) ?? "(no está en la rama principal)", desde: x.cuando });
      return {
        nota: NOTA, sistema, dia: r.dia, hasta_donde_llega: await hastaDondeLlega(d, sistema),
        al_empezar_el_dia: r.alEmpezar ? salida(r.alEmpezar) : "GitHub no tiene un despliegue a producción anterior a ese día.",
        salieron_ese_dia: r.salieron.map(salida),
        ...(r.sinDato ? { ojo: `Hay ${r.sinDato} despliegues después del último bueno de los que no se sabe cómo acabaron: pudo haber algo más nuevo en vivo.` } : {}),
        ...(r.visto ? { lo_que_decia_el_sistema: { version: r.visto.version.slice(0, CORTO), visto_por_chatman_desde: r.visto.visto } } : {}),
        limites: "Sale de los despliegues que GitHub anotó. No dice si salió el sistema entero o solo su asistente, ni ve lo que se desplegó a mano. Si «lo_que_decia_el_sistema» es distinto, vale más esa.",
      };
    },
  },
  {
    nombre: "quien_lo_hizo_primero", para: "todos", requeridos: [],
    propiedades: {
      que: { type: "string", description: "El arreglo, con sus palabras propias. Ejemplo: «chofer ve entregas al cambiar ruta»." },
      pieza: { type: "string", description: "El módulo o componente, si lo sabes: acierta mucho más." },
    },
    descripcion: "QUIÉN YA RESOLVIÓ ESTO Y A QUIÉN LE FALTA: busca en todos los sistemas el cambio más viejo que se parece a lo que describes. Úsala antes de programar un arreglo, para copiarlo en vez de inventarlo. Son candidatos por su título: comprueba con ver_cambio.",
    hacer: async (a, _q, d) => {
      const pieza = texto(a, "pieza", 80).toLowerCase();
      const conRepo = d.sistemas.filter((s) => s.repo);
      const lista = await d.historial.primero(conRepo.map((s) => s.id), { que: texto(a, "que"), piezas: pieza ? await nombresDe(pieza, d) : [] });
      const comunes = await d.historial.compartidos(lista.flatMap((x) => x.cambios.map((c) => c.ref)));
      const con = lista.filter((x) => x.cambios.length).sort((x, y) => x.cambios[0].cuando.localeCompare(y.cambios[0].cuando));
      return {
        nota: NOTA, hasta_donde_llega: await hastaDondeLlega(d),
        que_significa: con.length
          ? `El candidato más viejo es de ${con[0].sistema} (${fechaCorta(con[0].cambios[0].cuando, d.ahora())}). Por comprobar: se eligió por las palabras de su título${pieza ? " y la pieza" : ""}. Ábrelo con ver_cambio.`
          : "No se vio nada parecido en ningún sistema. Prueba con otras palabras o con la pieza.",
        candidatos: con.map((x) => ({ sistema: x.sistema, cambios: x.cambios.map((c) => paraAgente(c, d, comunes)) })),
        no_se_vio_en: lista.filter((x) => !x.cambios.length).map((x) => x.sistema),
        ojo: "«No se vio» no es «le falta»: solo se miran los títulos, y una entrega grande junta muchos arreglos bajo uno solo. Prueba también con la pieza. Pregúntaselo en el chat o compruébalo en su repositorio.",
      };
    },
  },
];

/** El porqué de un cambio, pedido a GitHub con tope. Lo usan el conector y el panel. */
export async function explicacion(sistema: string, sha: string, parte: number, d: Pick<DepsMcp, "sistemas" | "almacen" | "historial" | "traer" | "llaveGithub" | "ahora">, cupo = "explicaciones"): Promise<Explicacion> {
  const repo = d.sistemas.find((s) => s.id === sistema)?.repo;
  if (!repo) return { no_se_pudo: "Este sistema no tiene repositorio." };
  const ahora = d.ahora();
  const desde = new Date(ahora.getTime() - EXPLICACIONES.minutos * 60000).toISOString();
  if ((await d.almacen.intentosDesde(cupo, desde)) >= (d.llaveGithub ? EXPLICACIONES.con : EXPLICACIONES.sin)) return { no_se_pudo: `Se han pedido muchas en poco rato y GitHub tiene un tope. Espera ${EXPLICACIONES.minutos} minutos o ábrela en el enlace.` };
  await d.almacen.anotarIntento(cupo, ahora.toISOString(), desde);
  try {
    const { texto: t, quitados } = await d.historial.explicacion(lector(repo, d.traer, d.llaveGithub), sha);
    const partes = Math.max(1, Math.ceil(t.length / LETRAS_POR_PARTE));
    if (parte > partes) throw new Rechazo(`La explicación tiene ${partes} ${partes === 1 ? "parte" : "partes"}.`);
    return { texto_del_repositorio: t.slice((parte - 1) * LETRAS_POR_PARTE, parte * LETRAS_POR_PARTE), ...(partes > 1 ? { parte: `${parte} de ${partes}`, ...(parte < partes ? { hay_mas: `pide parte ${parte + 1}` } : {}) } : {}), ...(quitados ? { se_quitaron_datos: quitados } : {}) };
  } catch (error) {
    if (error instanceof Rechazo) throw error;
    return { no_se_pudo: `${error instanceof Error && error.name === "Error" ? error.message : "GitHub no respondió"}. Ábrela en el enlace.` };
  }
}
