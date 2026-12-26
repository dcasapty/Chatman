import { horaEnPunto } from "../base_rapida";
/** Las herramientas de comparación: qué tiene cada sistema, en qué versión y cómo está su salud. */
import { Rechazo } from "../chat";
import { armarMatriz, porMolde, resumir, type Fila } from "../comparar";
import { armarVersiones } from "../versiones";
import { hace, sistemaValido, texto, tipoDeElemento, P, type DepsMcp, type Herramienta } from "./base";

/** Con menos visitas que estas, una media no dice nada: se marca. */
const POCAS_VISITAS = 10;

/** Lo medido, diciendo desde cuándo hay medidas y qué se vio tan pocas veces que no sirve para concluir. */
function conSuMedida({ primera, por_pantalla, por_lugar }: Awaited<ReturnType<DepsMcp["almacen"]["velocidad"]>>) {
  return { midiendo_desde: primera, por_pantalla: por_pantalla.map((p) => (p.veces < POCAS_VISITAS ? { ...p, pocas_visitas: true } : p)), por_lugar };
}

/** `de`: solo los del mismo molde que ese sistema. A una aplicación distinta no «le faltan» los módulos de Odoo. */
async function filas(tipo: string, d: DepsMcp, de = ""): Promise<{ ids: string[]; filas: Fila[] }> {
  const llegaron = new Set((await d.almacen.ultimasFichas()).map((f) => f.sistema));
  const conReporte = d.sistemas.filter((s) => llegaron.has(s.id));
  const ids = (de ? (porMolde(conReporte).find((g) => g.some((s) => s.id === de)) ?? []) : conReporte).map((s) => s.id);
  const [elementos, alias, noAplica] = await Promise.all([d.almacen.elementos(tipo as "modulo"), d.almacen.alias(tipo), d.almacen.noAplica(tipo)]);
  return { ids, filas: armarMatriz(ids, elementos, alias, noAplica) };
}

/** Una lista larga se corta con aviso: nunca en silencio. */
function hasta<T>(lista: T[], tope = 150): { lista: T[]; ojo?: string } {
  return lista.length > tope ? { lista: lista.slice(0, tope), ojo: `Son ${lista.length}; se muestran ${tope}. Afina con buscar_elemento.` } : { lista };
}

export const HERRAMIENTAS_DE_SISTEMAS: Herramienta[] = [
  {
    nombre: "listar_sistemas", para: "todos", propiedades: {}, requeridos: [],
    descripcion: "Los sistemas hermanos: en qué commit está cada uno, cuándo mandó su ficha, cuánto tiene y cómo está su salud en vivo. Aquí salen los identificadores que piden las demás herramientas.",
    hacer: async (_a, _q, d) => {
      const [fichas, salud] = await Promise.all([d.almacen.ultimasFichas(), d.almacen.salud()]);
      return {
        ahora: d.ahora().toISOString(),
        sistemas: d.sistemas.map((s) => {
          const f = fichas.find((x) => x.sistema === s.id);
          const sa = salud.find((x) => x.sistema === s.id);
          return {
            id: s.id, nombre: s.nombre,
            ficha: f ? { commit: f.commit_sha.slice(0, 12), rama: f.rama, llego: hace(f.recibida, d.ahora()), modulos: f.n_modulos, herramientas: f.n_herramientas, pruebas: f.n_pruebas } : "todavía no ha mandado su ficha",
            salud: sa ? { estado: sa.estado, version: sa.version, base_al_dia: sa.base_al_dia, revisada: hace(sa.cuando, d.ahora()) } : "sin lectura",
          };
        }),
      };
    },
  },
  {
    nombre: "ver_versiones", para: "todos", requeridos: [],
    propiedades: { sistema: { type: "string", description: "Uno solo. Sin esto, todos.", sistemas: true } },
    descripcion: "Por sistema: qué commit está EN VIVO, cuál es el último de su rama principal, si hay cambios sin desplegar y en qué módulos va atrás de sus hermanas. Úsala antes de dar por hecho que un arreglo «ya está en producción» y antes de avisar a otro sistema que algo ya salió. Para ver qué se hizo (cambios, pull requests, issues y despliegues) usa ver_bitacora.",
    hacer: async (a, _q, d) => {
      const uno = a.sistema === undefined || a.sistema === "" ? "" : sistemaValido(a, "sistema", d);
      const [fichas, historial, salud, despliegues, elementos, alias, noAplica] = await Promise.all([
        d.almacen.ultimasFichas(), d.almacen.historialDeFichas(), d.almacen.salud(), d.almacen.despliegues(),
        d.almacen.elementos("modulo"), d.almacen.alias("modulo"), d.almacen.noAplica("modulo"),
      ]);
      const ids = d.sistemas.filter((s) => fichas.some((f) => f.sistema === s.id)).map((s) => s.id);
      const versiones = armarVersiones({ sistemas: d.sistemas, fichas, historial, salud, despliegues, filas: armarMatriz(ids, elementos, alias, noAplica) }).filter((v) => !uno || v.sistema.id === uno);
      const FRASE: Record<string, string> = {
        al_dia: "lo último de la rama principal ya está en vivo",
        por_desplegar: "la rama principal tiene cambios que NO están en vivo",
        sin_vivo: "no se sabe qué hay en vivo (sin dirección de salud o no respondió con su versión)",
        sin_ficha: "todavía no ha mandado su ficha",
      };
      return {
        ahora: d.ahora().toISOString(),
        nota: "«En vivo» lo reporta cada sistema y Chatman lo lee una vez por hora: puede llevar hasta una hora de atraso. Si necesitas certeza, mira la salud del propio sistema.",
        sistemas: versiones.map((v) => {
          const atrasos = hasta(v.atrasos, 60);
          return {
            id: v.sistema.id, nombre: v.sistema.nombre, estado: v.estado, quiere_decir: FRASE[v.estado],
            en_vivo: v.vivo ? { commit: v.vivo, visto_por_primera_vez: v.vivoDesde ? hace(v.vivoDesde, d.ahora()) : "no se sabe", salud_leida: hace(v.saludLeida, d.ahora()), base_al_dia: v.baseAlDia, humo: v.humo } : "sin dato",
            rama_principal: v.principal ? { commit: v.principal.slice(0, 12), rama: v.rama, llego: hace(v.fichaLlego, d.ahora()) } : "sin ficha",
            ...(v.estado === "por_desplegar" ? { sin_desplegar: { cambios: v.fichasEnEspera, espera_desde: v.esperaDesde ? hace(v.esperaDesde, d.ahora()) : "no se sabe" } } : {}),
            modulos_atras: atrasos.lista.map((x) => ({ modulo: x.modulo, aqui: x.aqui, mayor: x.mayor, la_tiene: x.quienes })),
            ...(atrasos.ojo ? { ojo: `Son ${v.atrasos.length} módulos atrás; se muestran 60. Usa que_me_falta para la lista entera.` } : {}),
          };
        }),
        que_sigue: "Si algo figura «por_desplegar», no digas que ya está en producción: desplegar lo decide la persona dueña. Para el detalle de un módulo atrás, ver_elemento.",
      };
    },
  },
  {
    nombre: "que_me_falta", para: "todos", requeridos: [],
    propiedades: { tipo: P.tipo_elemento, sistema: { type: "string", description: "Por defecto, tu sistema.", sistemas: true } },
    descripcion: "Lo que las hermanas tienen y tu sistema no, lo que tienes atrasado y lo que tienes distinto. Que falte no significa que haya que traerlo: eso lo decide la persona dueña.",
    hacer: async (a, q, d) => {
      const tipo = tipoDeElemento(a);
      const sistema = sistemaValido(a, "sistema", d, q.sistema);
      const { ids, filas: todas } = await filas(tipo, d, sistema);
      if (!ids.includes(sistema)) throw new Rechazo(`El sistema «${sistema}» todavía no ha mandado su ficha: no hay con qué comparar. Sigue con tu trabajo.`);
      if (ids.length === 1 && d.sistemas.length > 1) return { sistema, tipo, tiene: todas.length, no_hay_con_quien: "Es el único hecho así: los demás son otra clase de aplicación, y sus piezas no le «faltan».", que_sigue: "Si quieres ver qué tiene otro, usa comparar_sistemas. Una idea suya que te sirva se propone con proponer_mejora." };
      const de = (estado: string) => todas.filter((f) => f.celdas[sistema].estado === estado).map((f) => f.clave);
      const falta = hasta(de("falta"));
      return {
        sistema, tipo, resumen: resumir(todas, sistema), ...(falta.ojo ? { ojo: falta.ojo } : {}),
        no_tiene: falta.lista, atrasado: hasta(de("atrasada")).lista, distinto: hasta(de("distinta")).lista, solo_aqui: hasta(de("unica")).lista,
        que_sigue: "Usa ver_elemento para el detalle de uno, y antes_de_empezar si vas a traerlo.",
      };
    },
  },
  {
    nombre: "comparar_sistemas", para: "todos", requeridos: ["a", "b"],
    propiedades: { a: { type: "string", description: "Un sistema.", sistemas: true }, b: { type: "string", description: "El otro.", sistemas: true }, y_tambien: { type: "string", description: "Para comparar más de dos a la vez: los demás identificadores, separados por comas." }, tipo: P.tipo_elemento },
    descripcion: "Dos sistemas lado a lado: qué tiene uno y no el otro, y qué tienen los dos pero distinto. Con «y_tambien», tres o más: quién tiene cada pieza y a quién le falta.",
    hacer: async (a, _q, d) => {
      const tipo = tipoDeElemento(a);
      const x = sistemaValido(a, "a", d);
      const y = sistemaValido(a, "b", d);
      if (x === y) throw new Rechazo("Elige dos sistemas distintos.");
      const mas = [...new Set(texto(a, "y_tambien", 300).split(",").map((s) => s.trim()).filter(Boolean))].filter((s) => s !== x && s !== y);
      const raro = mas.find((s) => !d.sistemas.some((z) => z.id === s));
      if (raro) throw new Rechazo(`«${raro}» no es un sistema. Los que hay: ${d.sistemas.map((s) => s.id).join(", ")}.`);
      if (mas.length) {
        const ids = [x, y, ...mas];
        const llegaron = new Set((await d.almacen.ultimasFichas()).map((f) => f.sistema));
        const con = ids.filter((s) => llegaron.has(s));
        const juntas = armarMatriz(con, await d.almacen.elementos(tipo), await d.almacen.alias(tipo), await d.almacen.noAplica(tipo));
        const quienes = (f: Fila, si: boolean) => con.filter((s) => ["falta", "no_aplica"].includes(f.celdas[s].estado) !== si);
        const distintas = hasta(juntas.filter((f) => f.diferencia).map((f) => ({ nombre: f.clave, la_tienen: quienes(f, true), no_la_tienen: quienes(f, false), en_que_estado: Object.fromEntries(quienes(f, true).map((s) => [s, f.celdas[s].version ? `${f.celdas[s].estado} (${f.celdas[s].version})` : f.celdas[s].estado])) })));
        return {
          tipo, comparados: con, ...(con.length < ids.length ? { sin_reporte: ids.filter((s) => !llegaron.has(s)) } : {}),
          ...(porMolde(d.sistemas.filter((s) => con.includes(s.id))).length > 1 ? { ojo_molde: "No están todos hechos de lo mismo: que a uno le falte una pieza del otro no quiere decir que la necesite." } : {}),
          cuantas_tiene: Object.fromEntries(con.map((s) => [s, juntas.filter((f) => quienes(f, true).includes(s)).length])), iguales_en_todos: juntas.filter((f) => !f.diferencia).length,
          no_iguales: distintas.lista, ...(distintas.ojo ? { ojo: distintas.ojo } : {}),
        };
      }
      const todas = armarMatriz([x, y], await d.almacen.elementos(tipo), await d.almacen.alias(tipo), await d.almacen.noAplica(tipo));
      const falta = (f: Fila, s: string) => f.celdas[s].estado === "falta" || f.celdas[s].estado === "no_aplica";
      return {
        tipo,
        [`solo_en_${x}`]: hasta(todas.filter((f) => falta(f, y)).map((f) => f.clave)).lista,
        [`solo_en_${y}`]: hasta(todas.filter((f) => falta(f, x)).map((f) => f.clave)).lista,
        en_los_dos_pero_distinto: hasta(todas.filter((f) => f.diferencia && !falta(f, x) && !falta(f, y)).map((f) => ({ nombre: f.clave, [x]: f.celdas[x].version || f.celdas[x].estado, [y]: f.celdas[y].version || f.celdas[y].estado }))).lista,
        iguales: todas.filter((f) => !f.diferencia).length,
      };
    },
  },
  {
    nombre: "buscar_elemento", para: "todos", requeridos: ["q"],
    propiedades: { q: { type: "string", description: "Parte del nombre." }, tipo: P.tipo_elemento },
    descripcion: "Busca un módulo, un componente o una herramienta por nombre y dice qué sistema lo tiene y en qué estado. Úsala para hallar el nombre exacto de una pieza.",
    hacer: async (a, _q, d) => {
      const tipo = tipoDeElemento(a);
      const q = texto(a, "q", 60).toLowerCase();
      if (q.length < 2) throw new Rechazo("Escribe al menos 2 letras.");
      const { filas: todas } = await filas(tipo, d);
      const todasLasHalladas = todas.filter((f) => f.clave.toLowerCase().includes(q));
      const halladas = todasLasHalladas.slice(0, 40);
      return {
        tipo, cuantos: halladas.length, hay_mas: todasLasHalladas.length > 40,
        ...(halladas.length ? {} : { que_sigue: "No hay nada con ese nombre en este tipo. Prueba con otro «tipo» (modulo, componente, herramienta) o con menos letras." }),
        elementos: halladas.map((f) => ({ nombre: f.clave, en: Object.fromEntries(Object.entries(f.celdas).map(([s, c]) => [s, c.version ? `${c.estado} (${c.version})` : c.estado])) })),
      };
    },
  },
  {
    nombre: "ver_elemento", para: "todos", requeridos: ["nombre"],
    propiedades: { nombre: { type: "string", description: "El nombre exacto (sale en buscar_elemento)." }, tipo: P.tipo_elemento },
    descripcion: "El detalle de un módulo, componente o herramienta en cada sistema: versión, cuántos archivos y pruebas, o su descripción y parámetros. La misma huella en dos sistemas = el mismo código.",
    hacer: async (a, _q, d) => {
      const tipo = tipoDeElemento(a);
      const nombre = texto(a, "nombre", 80);
      const { filas: todas } = await filas(tipo, d);
      const fila = todas.find((f) => f.clave === nombre);
      if (!fila) throw new Rechazo(`No hay ${tipo} con el nombre «${nombre}». Busca el nombre exacto con buscar_elemento.`);
      const nombres = [...new Set(Object.values(fila.celdas).map((c) => c.nombre).filter(Boolean))];
      const estados = Object.fromEntries(Object.entries(fila.celdas).map(([s, c]) => [s, c.estado]));
      if (tipo === "herramienta") {
        const hs = await d.almacen.herramientas(nombres);
        return { nombre, tipo, estados, en_cada_sistema: hs.map((x) => ({ sistema: x.sistema, nombre: x.nombre, descripcion: x.descripcion, nivel: x.nivel, modulo: x.modulo, parametros: x.parametros, huella: x.huella })) };
      }
      const ps = await d.almacen.piezas(tipo, nombres);
      return { nombre, tipo, estados, en_cada_sistema: ps.map((x) => ({ sistema: x.sistema, nombre: x.nombre, version: x.version, titulo: x.titulo, archivos: x.n_archivos, pruebas: x.n_pruebas, migraciones: x.n_migraciones, depende: x.depende, huella: x.huella })) };
    },
  },
  {
    nombre: "estado_de_salud", para: "todos", propiedades: {}, requeridos: [],
    descripcion: "La salud en vivo de cada sistema (la lee Chatman cada hora): si responde, su versión y si su base está al día. Mira «revisada»: puede tener hasta una hora. Trae también qué tan rápido respondió Chatman en las últimas seis horas.",
    hacer: async (_a, _q, d) => {
      // También la de Chatman mismo: qué tan rápido respondió en las últimas seis horas (lo mismo que ver_velocidad).
      const [salud, velocidad] = await Promise.all([d.almacen.salud(), d.almacen.velocidad(new Date(horaEnPunto(d.ahora()) - 6 * 3600000).toISOString())]);
      return {
        salud: salud.map((s) => ({ sistema: s.sistema, estado: s.estado, version: s.version, base_al_dia: s.base_al_dia, humo: s.humo, revisada: hace(s.cuando, d.ahora()) })),
        velocidad_de_chatman: { horas: 6, ...conSuMedida(velocidad), como_leerlo: "Milésimas de segundo en el servidor, por pantalla. «memoria»: sin esperar a la base. «recien_despierto»: el programa no recordaba nada." },
      };
    },
  },
  {
    nombre: "ver_velocidad", para: "todos", propiedades: { horas: { type: "integer", description: "Cuántas horas hacia atrás (1 a 168). Por defecto 24." } }, requeridos: [],
    descripcion: `Qué tan rápido responde Chatman, medido en el servidor: por pantalla, cuántas milésimas tardó, cuántos viajes hizo a la base y cuántas veces el programa venía recién despierto. Dice desde cuándo hay medidas («midiendo_desde») y marca con «pocas_visitas» lo que se vio menos de ${POCAS_VISITAS} veces. Úsala antes de decir que algo es lento o de intentar acelerarlo; no mide lo que tarda el teléfono en dibujar.`,
    hacer: async (a, _q, d) => {
      const horas = Math.min(168, Math.max(1, Math.trunc(Number(a.horas) || 24)));
      const medido = await d.almacen.velocidad(new Date(horaEnPunto(d.ahora()) - horas * 3600000).toISOString());
      return {
        horas,
        ...conSuMedida(medido),
        como_leerlo: "«memoria»: se respondió sin esperar a la base. «base»: se esperó a la base; cada viaje son unas 80 milésimas o más. «recien_despierto»: veces que el programa no recordaba nada (la visita más lenta). «midiendo_desde»: la primera medida de ese rato; si es más reciente que lo que pediste, antes no hay nada guardado. «pocas_visitas»: muy pocas para sacar conclusiones.",
        que_sigue: medido.por_pantalla.length ? "Si una pantalla sale casi siempre en «base» o recién despierta, dilo en la Sala Chatman con estos números." : "Todavía no hay medidas en ese rato.",
      };
    },
  },
];
