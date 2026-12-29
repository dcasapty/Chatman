/** Las pantallas del panel (lo que se lee). Cada función junta los datos y arma su página. */
import { claveDe, referencias, type ClaseDeReferencia } from "./menciones";
import { claseDe } from "./media";
import { paginaAjustes, type Persona } from "./paginas_ajustes";
import { paginaLeccion, paginaEditarLeccion, paginaMemoria, paraQueSirve, type Vista } from "./paginas_memoria";
import { confianzaDe } from "./memoria";
import { paginaAgentes, paginaEditarAgente, paginaParticipan, paginaChat, paginaHilo, paginaImagen } from "./paginas_chat";
import { paginaSistemas } from "./paginas_sistemas";
import { paginaOrdenar, seSugiere } from "./paginas_ordenar";
import { paginaIncidente, paginaIncidentes } from "./paginas_incidentes";
import { paginaAvisos } from "./paginas_avisos";
import { MAX_SIN_PREGUNTAR, paginaControl } from "./paginas_control";
import { LISTAS_DEL_CHAT, paginaConversacion } from "./paginas_conversacion";
import { paginaMejoras } from "./paginas_mejoras";
import { paginaPropuestas } from "./paginas_propuestas";
import type { Propuesta } from "./propuestas";
import { armarAsistencia } from "./turno";
import { CLASES_DE_CAMBIO, type ClaseDeCambio } from "./repos";
import { limitesDelDia, type Candidato, type DiaEnVivo } from "./historial";
import { explicacion } from "./mcp/historial";
import { paginaCambio, paginaHistorial, POR_PAGINA } from "./paginas_historial";
import { Rechazo } from "./rechazo";
import { paginaVersiones } from "./paginas_versiones";
import { paginaEstadoDeRamas, paginaRamas } from "./paginas_ramas";
import { conResumen, estadoParaSesion, porQueNoResumio } from "./estado_ramas";
import { RUTA_DE_COPIAR } from "./guion_copiar";
import { RUTA_DE_MEMORIA } from "./guion_memoria";
import { conexiones, fragmentoDe, NOMBRE_DE_MOTIVO, resumenDe } from "./memoria_red";
import { entraA } from "./ramas";
import { enCamino } from "./propuestas";
import { armarVersiones, lineaDeTiempo } from "./versiones";
import type { SistemaGuardado } from "./sistemas";
import { diasDelTablero, diasDeLaSemana } from "./tablero";
import { paginaVoces } from "./paginas_voz";
import { esVoz, fraseDeMuestra, loQueSeDice, servirAudio } from "./voz";
import type { Agente, MensajeEnChat } from "./chat";
import { conVisto } from "./guion_visto";
import { leidoEn } from "./leido";
import { armarMatriz, compararArchivos, ESTADOS, porMolde, resumir, sugerirAlias, type Estado, type Fila, type Resumen } from "./comparar";
import { paginaDiferencias, paginaFaltanFichas, paginaHerramienta, paginaInicio, paginaMatriz, paginaMatrizEntera, paginaNoEncontrada, paginaPieza, sinReflejo, seccionDecidir, TIPOS, type Cambian, type GrupoComparado, type Tipo } from "./paginas";
import { conCuales, desdeCuando, escogerNegocios, ladoALado } from "./lado_a_lado";
import { ID_DE_CHATMAN, type Sistema } from "./tipos";
import { paginaRondas } from "./paginas_rondas";
import { estadoDelMapa, paginaRecorrido } from "./paginas_recorrido";
import { paginaEncargos } from "./paginas_encargos";
import { ultimoPorCosa } from "./empujes";
import { paginaDespertar } from "./paginas_despertar";
import { paginaAlfred } from "./paginas_alfred";
import { loQueMira, paginaMapa } from "./paginas_mapa";
import type { RamasDe } from "./ramas";
import { CON_GUION, type Deps, html, esTipo, redirigir } from "./http";
import { armarResumen, textoDelResumen } from "./resumen_dia";
import { paginaResumen } from "./paginas_resumen";

export async function matrizDe(tipo: Tipo, deps: Deps, sistemas: readonly string[]): Promise<Fila[]> {
  const [elementos, alias, noAplica] = await Promise.all([
    deps.almacen.elementos(tipo), deps.almacen.alias(tipo), deps.almacen.noAplica(tipo),
  ]);
  return armarMatriz(sistemas, elementos, alias, noAplica);
}

/** En cuántos archivos cambia cada módulo o componente. Una herramienta no tiene archivos propios. */
const cambianEn = async (tipo: Tipo, deps: Deps, sistemas: readonly string[]): Promise<Cambian> => (tipo === "herramienta" ? new Map() : deps.almacen.archivosDistintos(tipo, sistemas));

/**
 * Los sistemas que ya mandaron su ficha. Solo esos se comparan: a uno que todavía no ha mandado nada no «le falta
 * todo», simplemente no se sabe (y en el Inicio se dice así).
 */
export async function conFicha(deps: Deps): Promise<Sistema[]> {
  const llegaron = new Set((await deps.almacen.ultimasFichas()).map((f) => f.sistema));
  return deps.sistemas.filter((s) => llegaron.has(s.id));
}

export async function inicio(deps: Deps, yo: Persona, url?: URL): Promise<Response> {
  const ahora = deps.ahora();
  const [sinLeer, novedades, fichas, chat, esperan, agentes, salud, propuestas, visitas, contestada, movimiento, ultimos, escritos, despertadores, todas, temas, ramas, encargos] = await Promise.all([deps.leido.sinLeer(yo.id, yo.nombre), deps.leido.novedades(yo.id), deps.almacen.ultimasFichas(), deps.chat.cuentas(), deps.chat.menciones.paraPersona(yo), deps.chat.agentes(), deps.almacen.salud(), deps.propuestas.enEspera(ahora), deps.turnos.leer(ahora), laContestada(deps, url), deps.repos.porDia(diasDelTablero(ahora)[0]), deps.repos.cambios({ clase: "commit", limite: 7 }), deps.chat.escritosPorDia(diasDelTablero(ahora)[0]), deps.despertadores.todos(), deps.propuestas.recientes(PROPUESTAS_DEL_MAPA), deps.chat.salas(), deps.ramas.de(deps.registro.activos.map((s) => s.id)), deps.encargos.pendientes(20)]);
  const mira = loQueMira(url?.searchParams.get("mira"), deps.sistemas, agentes);
  const mapa = { sistemas: deps.sistemas, agentes, hoy: new Set(visitas.deHoy.map((v) => v.agente_id)), alMomento: new Set(despertadores.map((x) => x.agente_id)), propuestas: todas, hayMasPropuestas: todas.length >= PROPUESTAS_DEL_MAPA, temas, mira, en: "/", panel: await panelDelMapa(deps, mira, "/", agentes, todas, ramas, ahora) };
  const asistencia = armarAsistencia(agentes, visitas);
  const ids = deps.sistemas.filter((s) => fichas.some((f) => f.sistema === s.id)).map((s) => s.id);
  const grupos = porMolde(deps.sistemas.filter((x) => ids.includes(x.id)));
  const resumenes = {} as Record<Tipo, Record<string, Resumen>>;
  await Promise.all(TIPOS.map(async ([tipo]) => {
    const matrices = await Promise.all(grupos.map((g) => matrizDe(tipo, deps, g.map((x) => x.id))));
    resumenes[tipo] = Object.fromEntries(grupos.flatMap((g, i) => g.map((x) => [x.id, resumir(matrices[i], x.id)])));
  }));
  const aparte = new Set(grupos.length > 1 ? grupos.filter((g) => g.length === 1).map((g) => g[0].id) : []);
  return html(paginaInicio({ encargos, mapa, ramas: { sistemas: deps.registro.activos, todas: ramas }, alMomento: despertadores.some((x) => agentes.find((a) => a.id === x.agente_id)?.nombre === contestada?.autor), aparte, sinLeer, novedades, sistemas: deps.sistemas, fichas, salud, resumenes, ahora, chat, esperan, agentes, escribe: puedeEscribir(yo), propuestas, asistencia, contestada, movimiento, ultimos, semana: { vinieron: visitas.semana, escritos }, esDueno: yo.rol === "dueno" }));
}

/** Las piezas de un tipo, por molde: cada grupo se compara solo consigo mismo. */
async function gruposDe(tipo: Tipo, deps: Deps, grupos: ReadonlyArray<readonly Sistema[]>): Promise<GrupoComparado[]> {
  return Promise.all(grupos.map(async (sistemas) => {
    const ids = sistemas.map((s) => s.id);
    const [filas, cambian] = await Promise.all([matrizDe(tipo, deps, ids), cambianEn(tipo, deps, ids)]);
    return { sistemas, filas, cambian };
  }));
}

export async function matriz(url: URL, deps: Deps): Promise<Response> {
  const p = url.searchParams;
  const tipo: Tipo = esTipo(p.get("tipo")) ? (p.get("tipo") as Tipo) : "modulo";
  const estado = p.get("estado") ?? "";
  const pedidos = new Set(p.getAll("con"));
  const comparables = deps.sistemas.filter((s) => s.id !== ID_DE_CHATMAN);
  const elegidos = comparables.filter((s) => pedidos.has(s.id));
  const vistos = elegidos.length ? elegidos : comparables;
  const ahora = deps.ahora();
  const [fichas, movimiento, ramas] = await Promise.all([deps.almacen.ultimasFichas(), deps.repos.porDia(desdeCuando(ahora)), deps.ramas.de(vistos.map((s) => s.id))]);
  if (!deps.sistemas.some((s) => fichas.some((f) => f.sistema === s.id))) return html(paginaFaltanFichas("/matriz"));
  const conReporte = vistos.filter((s) => fichas.some((f) => f.sistema === s.id));
  const sistema = conReporte.some((s) => s.id === p.get("sistema")) ? p.get("sistema")! : "";
  // Si se pregunta por uno, los de otro molde no pintan nada.
  const grupos = porMolde(conReporte).filter((g) => !sistema || g.some((s) => s.id === sistema));
  if (![...p.keys()].some((k) => k !== "con")) {
    const porTipo = await Promise.all(TIPOS.map(([t]) => gruposDe(t, deps, grupos)));
    return html(paginaMatrizEntera({
      escoger: escogerNegocios(comparables, elegidos), con: conCuales(elegidos), sinReporte: vistos.filter((s) => !conReporte.includes(s)),
      arriba: ladoALado({ sistemas: vistos, fichas, movimiento, ramas }),
      grupos: grupos.map((sistemas, g) => ({ sistemas, porTipo: Object.fromEntries(TIPOS.map(([t], i) => [t, porTipo[i][g]])) as Record<Tipo, GrupoComparado> })),
    }));
  }
  return html(
    paginaMatriz(await gruposDe(tipo, deps, grupos), {
      tipo,
      ver: p.get("ver") === "diferencias" ? "diferencias" : "todo",
      sistema,
      estado: (ESTADOS as readonly string[]).includes(estado) ? (estado as Estado) : "",
      q: (p.get("q") ?? "").slice(0, 80),
      categoria: (p.get("categoria") ?? "").slice(0, 40),
    }, elegidos, escogerNegocios(comparables, elegidos, `&amp;tipo=${tipo}`)),
  );
}

export async function verIncidentes(url: URL, deps: Deps, yo: Persona): Promise<Response> {
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 120);
  const pedido = url.searchParams.get("sistema") ?? "";
  const sistema = deps.sistemas.some((s) => s.id === pedido) ? pedido : "";
  const solo = url.searchParams.get("solo") === "1";
  const produccion = !solo && url.searchParams.get("produccion") === "1";
  const visto = (await deps.leido.vistos(yo.id)).get("incidentes");
  const [lista, cuentas] = await Promise.all([deps.incidentes.buscar({ q, sistema, soloDeUno: solo, produccion, limite: 81, nuevosDesde: visto }), deps.incidentes.cuentas()]);
  return conVisto(paginaIncidentes({ visto, sistemas: deps.sistemas, lista: lista.slice(0, 80), hayMas: lista.length > 80, cuentas, q, sistema, solo, produccion, todos: url.searchParams.get("todos") === "1", ahora: deps.ahora() }));
}

export async function verAvisos(deps: Deps, yo: Persona, extra: { aviso?: string; error?: string } = {}): Promise<Response> {
  const esDueno = yo.rol === "dueno";
  const [apagadas, ultimos, aparatos, llave] = await Promise.all([deps.avisos.apagadas(), deps.avisos.ultimos(), deps.push.aparatos(), esDueno ? deps.push.llavePublica() : Promise.resolve("")]);
  return html(paginaAvisos({ telegram: !!deps.avisador, aparatos, llave, apagadas, ultimos, esDueno: yo.rol === "dueno", ahora: deps.ahora(), ...extra }), extra.error ? 400 : 200, CON_GUION);
}

const DIAS_DE_CONTROL = 30;

export async function verControl(deps: Deps): Promise<Response> {
  const ahora = deps.ahora();
  const activos = new Set(deps.sistemas.map((s) => s.id));
  const [uso, porAgente, sinPreguntar, agentes, respaldos, llegaron] = await Promise.all([
    deps.uso.porSistema(DIAS_DE_CONTROL, ahora), deps.uso.porAgente(DIAS_DE_CONTROL, ahora), deps.uso.sinPreguntar({ dias: DIAS_DE_CONTROL, limite: MAX_SIN_PREGUNTAR * 5 }, ahora),
    deps.chat.agentes(), deps.respaldo.ultimos(), conFicha(deps),
  ]);
  return html(
    paginaControl({
      sistemas: deps.sistemas, conFicha: new Set(llegaron.map((s) => s.id)), dias: DIAS_DE_CONTROL, uso, porAgente, sinPreguntar: sinPreguntar.filter((c) => activos.has(c.sistema)),
      agentes: agentes.filter((a) => !a.sistema || activos.has(a.sistema)), respaldos, hayDeposito: deps.respaldo.disponible, ahora,
    }),
  );
}

const MAX_BITACORA = 60;

export async function verVersiones(url: URL, deps: Deps, yo: Persona, extra: { error?: string } = {}): Promise<Response> {
  const p = url.searchParams;
  const sistema = deps.sistemas.some((s) => s.id === p.get("sistema")) ? p.get("sistema")! : "";
  const clase = (CLASES_DE_CAMBIO as readonly string[]).includes(p.get("clase") ?? "") ? (p.get("clase") as ClaseDeCambio) : "";
  const repos = deps.registro.activos;
  // Por sistema se mira lo suyo aparte: así uno con mucho movimiento no tapa a los demás.
  const [vistos, ramas, bitacora, ...porRepo] = await Promise.all([
    deps.leido.vistos(yo.id),
    deps.ramas.de(repos.map((s) => s.id)),
    deps.repos.cambios({ sistema, clase: clase || undefined, limite: MAX_BITACORA + 1 }),
    ...repos.map(async (s) => {
      const aProduccion = (await deps.repos.cambios({ sistema: s.id, clase: "despliegue", limite: 200 })).filter((c) => /^prod/i.test(c.titulo));
      // El último que ya terminó: uno en curso todavía no dice nada, y uno que falló antes de otro que salió bien ya no importa.
      const ultimo = aProduccion.find((c) => c.estado === "bien" || c.estado === "fallo");
      return {
        sistema: s,
        commit: (await deps.repos.cambios({ sistema: s.id, clase: "commit", limite: 1 }))[0],
        despliegue: aProduccion.find((c) => c.estado === "bien"),
        fallo: ultimo?.estado === "fallo" ? ultimo : undefined,
        propuestas: (await deps.repos.cambios({ sistema: s.id, clase: "propuesta", estados: ["abierta", "borrador"], limite: 200 })).length,
        issues: (await deps.repos.cambios({ sistema: s.id, clase: "issue", estados: ["abierto"], limite: 200 })).length,
      };
    }),
  ]);
  const [fichas, historial, salud, despliegues, elementos, alias, noAplica] = await Promise.all([
    deps.almacen.ultimasFichas(), deps.almacen.historialDeFichas(), deps.almacen.salud(), deps.almacen.despliegues(),
    deps.almacen.elementos("modulo"), deps.almacen.alias("modulo"), deps.almacen.noAplica("modulo"),
  ]);
  const conFichaIds = deps.sistemas.filter((s) => fichas.some((f) => f.sistema === s.id)).map((s) => s.id);
  const filas = armarMatriz(conFichaIds, elementos, alias, noAplica);
  // Solo lo de los sistemas vigentes: uno archivado no sale en la línea de tiempo.
  const vigente = (x: { sistema: string }): boolean => deps.sistemas.some((s) => s.id === x.sistema);
  const tiempo = lineaDeTiempo(historial.filter(vigente), despliegues.filter(vigente));
  return conVisto(paginaVersiones({ visto: vistos.get("versiones"), ramas, repos: porRepo, bitacora: bitacora.slice(0, MAX_BITACORA), hayMasBitacora: bitacora.length > MAX_BITACORA, sistema, clase, esDueno: yo.rol === "dueno", error: extra.error, versiones: armarVersiones({ sistemas: deps.sistemas, fichas, historial, salud, despliegues, filas }), sucesos: tiempo.sucesos, hayMas: tiempo.hay_mas, sistemas: deps.sistemas, ahora: deps.ahora() }), extra.error ? 400 : 200);
}

/** Las ramas de un negocio y a qué versión puede volver. */
export async function verRamas(url: URL, deps: Deps, yo?: Persona, extra: { error?: string } = {}): Promise<Response> {
  const sistemas = deps.registro.activos.filter((s) => s.repo);
  const elegido = sistemas.find((s) => s.id === url.searchParams.get("sistema")) ?? sistemas[0];
  const [todas, salidas, agentes] = await Promise.all([deps.ramas.de(sistemas.map((s) => s.id)), elegido ? deps.ramas.salidas(elegido.id) : Promise.resolve([]), deps.chat.agentes()]);
  return html(paginaRamas({ sistemas, elegido, todas, salidas, agentes, de: url.searchParams.get("de") ?? "", esDueno: yo?.rol === "dueno", error: extra.error, ahora: deps.ahora() }), extra.error ? 400 : 200);
}

/** El estado de un repositorio, escrito para pegárselo a una sesión nueva. Lleva el guion que lo copia. */
export async function verEstadoDeRamas(url: URL, deps: Deps, yo?: Persona, extra: { error?: string; resumir?: boolean } = {}): Promise<Response> {
  const sistemas = deps.registro.activos.filter((s) => s.repo);
  const elegido = sistemas.find((s) => s.id === url.searchParams.get("sistema")) ?? sistemas[0];
  if (!elegido) return verRamas(url, deps, yo);
  const ahora = deps.ahora();
  const [[ramas], salidas, agentes, propuestas, temas] = await Promise.all([deps.ramas.de([elegido.id]), deps.ramas.salidas(elegido.id, 1), deps.chat.agentes(), deps.propuestas.recientes(PROPUESTAS_DEL_MAPA), deps.chat.hilos({ para: elegido.id, vivos: true, limite: 100 })]);
  const suyas = propuestas.filter((p) => (p.negocio || p.autor_sistema) === elegido.id && (p.estado === "espera" || enCamino(p))).reverse();
  const texto = estadoParaSesion({ sistema: elegido, ramas, salidas, propuestas: suyas, temas: temas.filter((t) => t.para === elegido.id || t.autor_sistema === elegido.id), entra: entraA(agentes, ahora), ahora });
  // Solo cuando la persona dueña lo pide: es una llamada al modelo, y gasta de su tope del día.
  const resumen = extra.resumir ? await deps.alfred.resumir(texto, ahora) : null;
  const error = extra.error ?? (resumen && "fallo" in resumen ? porQueNoResumio(resumen.fallo) : undefined);
  const pagina = paginaEstadoDeRamas({ sistemas, elegido, texto: resumen && "texto" in resumen ? conResumen(texto, resumen.texto) : texto, conResumen: !!resumen && "texto" in resumen, hayLlave: deps.alfred.hayLlave, leido: ramas.leido, esDueno: yo?.rol === "dueno", error, ahora });
  return html(pagina.replace("</body>", `<script src="${RUTA_DE_COPIAR}" defer></script>\n</body>`), extra.error ? 400 : 200, CON_GUION);
}

export async function verHistorial(url: URL, deps: Deps): Promise<Response> {
  const dato = (n: string, largo = 80): string => (url.searchParams.get(n) ?? "").trim().slice(0, largo);
  const id = (n: string): string => (deps.sistemas.some((s) => s.id === dato(n)) ? dato(n) : "");
  const f = { q: dato("q"), pieza: dato("pieza").toLowerCase(), sistema: id("sistema"), desde: dato("desde", 10), hasta: dato("hasta", 10), pagina: Math.min(1000, Math.max(1, Math.floor(Number(dato("pagina"))) || 1)) };
  const pregunta = { de: id("de") || deps.sistemas[0]?.id || "", dia: dato("dia", 10) };
  const ahora = deps.ahora();
  const ids = deps.sistemas.map((s) => s.id);
  let error = "";
  const oError = async <T>(hacer: () => Promise<T>, si: T): Promise<T> => {
    try {
      return await hacer();
    } catch (e) {
      if (!(e instanceof Rechazo)) throw e;
      error ||= e.message;
      return si;
    }
  };
  const alias = new Map([...(await deps.almacen.alias("componente")), ...(await deps.almacen.alias("modulo"))]);
  const piezas = f.pieza ? await deps.historial.nombresDePieza(f.pieza, alias) : [];
  const [lista, primeros, dia, cobertura, conocidas] = await Promise.all([
    oError(async () => deps.repos.cambios({ sistema: f.sistema, clase: "commit", q: f.q, piezas, desde: f.desde ? limitesDelDia(f.desde).desde : undefined, hasta: f.hasta ? limitesDelDia(f.hasta).hasta : undefined, limite: POR_PAGINA + 1, salto: (f.pagina - 1) * POR_PAGINA }), []),
    // Con palabras muy cortas no se puede decir quién fue primero: la lista sale igual y esa parte se calla.
    f.q || f.pieza ? deps.historial.primero(deps.registro.activos.filter((s) => s.repo).map((s) => s.id), { que: f.q, piezas }).catch((e: unknown): Candidato[] => { if (e instanceof Rechazo) return []; throw e; }) : Promise.resolve([] as Candidato[]),
    pregunta.dia && pregunta.de ? oError<DiaEnVivo | undefined>(() => deps.historial.enVivoElDia(pregunta.de, pregunta.dia, ahora), undefined) : Promise.resolve(undefined),
    deps.historial.cobertura(ids), deps.historial.piezasConocidas(),
  ]);
  const cambios = lista.slice(0, POR_PAGINA).filter((c) => ids.includes(c.sistema));
  const comunes = await deps.historial.compartidos([...cambios, ...primeros.flatMap((p) => p.cambios.slice(0, 1))].map((c) => c.ref));
  return html(paginaHistorial({ sistemas: deps.registro.activos, f, piezas, pregunta, cambios, hayMas: lista.length > POR_PAGINA, primeros, dia, cobertura, conocidas, comunes, error, ahora }), error ? 400 : 200);
}

export async function verCambio(url: URL, deps: Deps): Promise<Response> {
  const sistema = deps.registro.activos.find((s) => s.id === url.searchParams.get("sistema"));
  if (!sistema) return html(paginaNoEncontrada(), 404);
  let c;
  try {
    c = await deps.historial.unCambio(sistema.id, url.searchParams.get("commit") ?? "");
  } catch (e) {
    if (e instanceof Rechazo) return html(paginaNoEncontrada(), 404);
    throw e;
  }
  const parte = Math.min(100, Math.max(1, Math.floor(Number(url.searchParams.get("parte"))) || 1));
  const [archivos, comunes, porque] = await Promise.all([
    deps.historial.archivos(sistema.id, c.ref, 401), deps.historial.compartidos([c.ref]),
    explicacion(sistema.id, c.ref, parte, deps, "explicaciones-panel").catch((e: unknown) => { if (e instanceof Rechazo) return { no_se_pudo: e.message }; throw e; }),
  ]);
  return html(paginaCambio({ sistema, sistemas: deps.sistemas, c, archivos: archivos.slice(0, 400), hayMas: archivos.length > 400, comunes, porque, parte, ahora: deps.ahora() }));
}

export async function diferencias(url: URL, deps: Deps, yo: Persona): Promise<Response> {
  const sistemas = await conFicha(deps);
  if (sistemas.length < 2) return html(paginaFaltanFichas("/diferencias"));
  const p = url.searchParams;
  const tipo: Tipo = esTipo(p.get("tipo")) ? (p.get("tipo") as Tipo) : "modulo";
  const a = sistemas.find((s) => s.id === p.get("a")) ?? sistemas[0];
  const b = sistemas.find((s) => s.id === p.get("b") && s.id !== a.id) ?? sistemas.find((s) => s.id !== a.id)!;
  const filas = await matrizDe(tipo, deps, [a.id, b.id]);
  const falta = (f: Fila, id: string): boolean => f.celdas[id].estado === "falta" || f.celdas[id].estado === "no_aplica";
  const parecido = new Map<string, { cambian: number; total: number }>();
  if (tipo !== "herramienta") {
    const distintas = filas.filter((f) => f.diferencia && !falta(f, a.id) && !falta(f, b.id));
    const nombres = [...new Set(distintas.flatMap((f) => [f.celdas[a.id].nombre, f.celdas[b.id].nombre]))];
    const piezas = await deps.almacen.piezas(tipo, nombres);
    for (const f of distintas) {
      const pa = piezas.find((x) => x.sistema === a.id && x.nombre === f.celdas[a.id].nombre);
      const pb = piezas.find((x) => x.sistema === b.id && x.nombre === f.celdas[b.id].nombre);
      if (!pa || !pb) continue;
      const c = compararArchivos(pa.archivos, pb.archivos);
      const cambian = c.distintos.length + c.soloA.length + c.soloB.length;
      parecido.set(f.clave, { cambian, total: cambian + c.iguales });
    }
  }
  const alias = sugerirAlias(
    filas.filter((f) => falta(f, b.id)).map((f) => f.clave),
    filas.filter((f) => falta(f, a.id)).map((f) => f.clave),
  );
  return html(paginaDiferencias({ sistemas, tipo, a, b, filas, parecido, alias, escribe: puedeEscribir(yo) }));
}

export async function elemento(url: URL, deps: Deps, yo: Persona, error?: string): Promise<Response> {
  const p = url.searchParams;
  let nombre = (p.get("nombre") ?? "").slice(0, 80);
  const tipo = p.get("tipo");
  if (!esTipo(tipo) || !nombre) return html(paginaNoEncontrada(), 404);
  let sistemas = await conFicha(deps);
  let filas = await matrizDe(tipo, deps, sistemas.map((s) => s.id));
  // Un enlace viejo con el otro nombre lleva al principal.
  const principal = (await deps.almacen.alias(tipo)).get(nombre);
  if (principal && principal !== nombre) {
    if (!error) return redirigir(`/elemento?${new URLSearchParams({ tipo, nombre: principal })}`);
    nombre = principal; // con un error que enseñar no se redirige: se perdería el motivo
  }
  let fila = filas.find((f) => f.clave === nombre);
  if (!fila) return html(paginaNoEncontrada(), 404);
  // Solo los del molde de quien la tiene: a una aplicación distinta no «le falta» un módulo de Odoo.
  const suyos = porMolde(sistemas).filter((g) => g.some((s) => !["falta", "no_aplica"].includes(fila!.celdas[s.id].estado))).flat();
  if (suyos.length < sistemas.length) {
    sistemas = suyos;
    filas = await matrizDe(tipo, deps, sistemas.map((s) => s.id));
    fila = filas.find((f) => f.clave === nombre)!;
  }
  // Los nombres reales en cada sistema (por si hay alias).
  const nombres = [...new Set(Object.values(fila.celdas).map((c) => c.nombre).filter(Boolean))];
  const decidir = seccionDecidir({ tipo, nombre, sistemas, fila, otros: await deps.decisiones.otrosNombres(tipo, nombre), escribe: puedeEscribir(yo), error });
  const estado = error ? 400 : 200;
  if (tipo === "herramienta") return html(paginaHerramienta(nombre, sistemas, fila, await deps.almacen.herramientas(nombres), decidir), estado);
  return html(paginaPieza(tipo, nombre, sistemas, fila, await deps.almacen.piezas(tipo, nombres), decidir), estado);
}

export const puedeEscribir = (yo: Persona): boolean => yo.rol !== "lector";

export async function verTemas(url: URL, deps: Deps, yo: Persona, error = ""): Promise<Response> {
  const p = url.searchParams;
  const pedida = p.get("sala") ?? "";
  const sala = pedida === "entre" || deps.sistemas.some((s) => s.id === pedida) ? pedida : "";
  const filtros = { tipo: p.get("tipo") ?? "", estado: p.get("estado") ?? "", para: p.get("para") ?? "", de: (p.get("de") ?? "").slice(0, 40), q: (p.get("q") ?? "").slice(0, 80), sala };
  const hilos = await deps.chat.hilos({ ...(sala === "entre" ? { entreSistemas: true } : sala ? { equipo: sala } : {}), tipo: filtros.tipo, estado: filtros.estado, para: filtros.para, de: filtros.de, q: filtros.q, vivos: filtros.estado === "", limite: 80 });
  const [sinLeer, menciones, directorio, recientes, vistas, lecturas, agentes, pausa, salas] = await Promise.all([deps.leido.sinLeer(yo.id, yo.nombre), deps.chat.menciones.paraPersona(yo), deps.chat.menciones.directorio(), deps.chat.menciones.recientes(), deps.chat.vistas(hilos.map((x) => x.id)), deps.chat.lecturas(hilos.map((x) => x.id)), deps.chat.agentes(), deps.chat.enPausa(), deps.chat.salas()]);
  return html(paginaChat({ esDueno: yo.rol === "dueno", sinLeer, menciones, directorio, recientes, sistemas: deps.sistemas, archivados: archivados(deps), hilos, vistas, lecturas, agentes, filtros, salas, pausa, ahora: deps.ahora(), error, escribe: puedeEscribir(yo), conMedia: deps.media.disponible, mira: { nombre: yo.nombre, dueno: yo.rol === "dueno" } }), error ? 400 : 200, puedeEscribir(yo) ? CON_GUION : {});
}

/**
 * Archivar varios temas de una vez. `?marca=3,8` escoge cuáles salen marcados (así un agente le prepara la lista a la persona
 * dueña): solo marca, no archiva nada. Sin él salen los que se sugieren. El chat de una sala no sale nunca.
 */
export async function verOrdenar(url: URL, deps: Deps): Promise<Response> {
  const p = url.searchParams;
  const numeros = (que: string): number[] => (p.get(que) ?? "").split(",").filter((n) => /^\d{1,9}$/.test(n)).slice(0, 200).map(Number);
  const hilos = (await deps.chat.hilos({ vivos: true, limite: 200 })).filter((t) => !t.suelto);
  const pedidos = new Set(numeros("marca"));
  const marcados = new Set(hilos.filter((t) => (p.has("marca") ? pedidos.has(t.id) : seSugiere(t))).map((t) => t.id));
  return html(paginaOrdenar({ hilos, marcados, ahora: deps.ahora(), ...(/^\d{1,3}$/.test(p.get("listo") ?? "") ? { listo: Number(p.get("listo")) } : {}), fallaron: numeros("fallo") }));
}

/** Cuántos mensajes trae la pantalla del chat de una vez. Con 60 eran 20 pantallas del celular que casi nunca se miran; lo demás, en «Ver anteriores». */
export const MENSAJES_EN_PANTALLA = 30;

/** El chat continuo: todo lo que se habla en una sala, en orden. */
export async function verChat(url: URL, deps: Deps, yo: Persona, extra: { error?: string; borrador?: string } = {}): Promise<Response> {
  const p = url.searchParams;
  const pedida = p.get("sala") ?? "";
  const sala = pedida === "entre" || deps.sistemas.some((s) => s.id === pedida) ? pedida : "";
  const de = (p.get("de") ?? "").slice(0, 40);
  // Qué lista se ve al lado (temas, salas o agentes), o ninguna («no»: la persona escondió la columna).
  const lista = LISTAS_DEL_CHAT.find((x) => x === p.get("lista")) ?? "salas";
  const antes = /^\d{1,12}$/.test(p.get("antes") ?? "") ? Number(p.get("antes")) : 0;
  const citada = /^mensaje:(\d{1,9})$/.exec(p.get("traer") ?? "");
  const cita = citada ? { clase: "mensaje" as const, id: Number(citada[1]) } : undefined;
  const ahora = deps.ahora();
  // Se abre donde la persona dejó de leer. No aplica mirando hacia atrás, a un solo agente ni cuando pidió ir a lo último.
  const sigue = !antes && !de && p.get("ultimo") !== "1";
  const desdeAqui = /^\d{1,12}$/.test(p.get("desde") ?? "") ? Number(p.get("desde")) : 0;
  const [ultimos, guardado, leido] = await Promise.all([deps.chat.corriente({ sala, de, antesDe: antes || undefined, limite: MENSAJES_EN_PANTALLA }), extra.borrador === undefined ? deps.borradores.leer(yo.id, "chat", ahora) : null, sigue ? deps.leido.de(yo.id) : null]);
  let { mensajes, hayMas } = ultimos;
  let siguen = false;
  const guardada = leido && Math.max(desdeAqui, leido.get("") ?? 0, sala ? (leido.get(sala) ?? 0) : 0);
  const hasta = guardada || (sigue ? await deps.leido.ultimoSuyo(yo.nombre) : undefined);
  const esNuevo = (x: MensajeEnChat): boolean =>
    hasta !== undefined && x.clase === "mensaje" && x.id > hasta && !(x.autor_oficio === "dueno" && x.autor === yo.nombre) &&
    // Lo que ya leyó dentro de su tema (o en su sala, si mira todo) no vuelve a salir como nuevo.
    x.id > (leido?.get(`hilo:${x.hilo}`) ?? 0) && (sala !== "" || x.id > leidoEn(leido ?? new Map(), { id: x.hilo, para: x.hilo_para, autor_sistema: x.hilo_autor_sistema }));
  // Lo que se contesta también se abre en su lugar: tocar «Responder» no puede hacer perder el hilo.
  const aqui = sigue ? (cita?.id ?? (hasta === undefined ? 0 : hasta + 1)) : 0;
  if (aqui && hayMas && mensajes[0].id > aqui) {
    // Hay más de lo que cabe en una página: se empieza por ahí, con un poco de lo anterior, y al final sale «Ver los que siguen».
    const siguientes = (despuesDe: number) => deps.chat.corriente({ sala, despuesDe, limite: MENSAJES_EN_PANTALLA });
    const anteriores = (antesDe: number) => deps.chat.corriente({ sala, antesDe, limite: 4 });
    // Lo primero sin leer viaja con la página: casi siempre cae en ella. Si todo lo que trae ya se leyó dentro de sus temas, se abre donde
    // diga esa consulta, sin importar cuántos mensajes haya de por medio.
    let [previos, nuevos, primero] = await Promise.all([anteriores(aqui), siguientes(aqui - 1), cita ? undefined : deps.leido.primeroSinLeer(yo.id, yo.nombre, sala, hasta ?? 0)]);
    if (primero && !nuevos.mensajes.some(esNuevo)) [previos, nuevos] = await Promise.all([anteriores(primero), siguientes(primero - 1)]);
    const hay = nuevos.mensajes.some(esNuevo);
    if (cita || hay) ({ mensajes, hayMas, siguen } = { mensajes: [...previos.mensajes, ...nuevos.mensajes], hayMas: previos.hayMas, siguen: nuevos.hayMas });
  }
  const nuevos = mensajes.filter(esNuevo);
  const ids = mensajes.map((m) => m.id);
  const refs = mensajes.flatMap((m) => referencias(m.texto));
  const { menciones: m } = deps.chat;
  // En la página más nueva, lo que cuelga de los mensajes se pide «desde el más viejo de la página» (redondeado), no
  // con la lista exacta: así la consulta no cambia con cada mensaje nuevo y viaja con todo lo demás, en un solo viaje.
  const desde = !antes && ids.length ? Math.floor(Math.min(...ids) / 25) * 25 : null;
  const [menciones, pendientes, traidos, directorio, recientes, agentes, adjuntos, pausa, cierres, destino] = await Promise.all([
    Promise.resolve(desde === null ? null : m.desdeMensaje(desde)).then((x) => x ?? m.deMensajes(ids)), m.paraPersona(yo), m.traer(cita ? [...refs, cita] : refs), m.directorio(), m.recientes(), deps.chat.agentes(),
    Promise.resolve(desde === null ? null : deps.media.desdeMensaje(desde)).then((x) => x ?? deps.media.deMensajes(ids)), deps.chat.enPausa(), deps.chat.cierresDeHoy(ahora),
    cita ? deps.chat.destinoDe(cita.id) : null,
  ]);
  return html(
    paginaConversacion({
      mensajes, hayMas, siguen, primerNuevo: nuevos[0]?.id ?? 0, nuevos: nuevos.length, leido: hasta ?? 0, todoLeido: p.get("ultimo") === "1" && p.get("visto") === "1", antes, sala, de, lista, sistemas: deps.sistemas, archivados: archivados(deps), agentes, menciones, pendientes, traidos, adjuntos, cierres, directorio, recientes,
      cita: destino && cita ? traidos.get(claveDe(cita)) : undefined, destino, borrador: extra.borrador ?? guardado?.texto ?? "", sinEnviar: guardado !== null, faltanArchivos: guardado?.archivos === 1, envio: crypto.randomUUID(), error: extra.error ?? "", pausa, yo: yo.nombre, escribe: puedeEscribir(yo), oye: yo.rol === "dueno" && deps.voz.disponible, conMedia: deps.media.disponible, ahora, mira: { nombre: yo.nombre, dueno: yo.rol === "dueno" },
    }),
    extra.error ? 400 : 200,
    CON_GUION,
  );
}

/** La propuesta que se acaba de contestar (`?contestada=3`): se confirma arriba y se puede cambiar. */
async function laContestada(deps: Deps, url?: URL): Promise<Propuesta | undefined> {
  const id = Number(url?.searchParams.get("contestada") ?? 0);
  const p = id ? await deps.propuestas.una(id) : null;
  return p && p.estado !== "espera" ? p : undefined;
}

export async function verPropuestas(deps: Deps, yo: Persona, error = "", url?: URL): Promise<Response> {
  const ahora = deps.ahora();
  const [propuestas, agentes, contestada, despertadores] = await Promise.all([deps.propuestas.ultimas(ahora, 60), deps.chat.agentes(), laContestada(deps, url), deps.despertadores.todos()]);
  return html(paginaPropuestas({ despertadores, propuestas, sistemas: deps.sistemas, agentes, esDueno: yo.rol === "dueno", ahora, error, contestada, ver: (["camino", "decididas"] as const).find((v) => v === url?.searchParams.get("ver")) }), error ? 400 : 200);
}

export async function verEncargos(deps: Deps, yo: Persona, error = ""): Promise<Response> {
  const [encargos, agentes] = await Promise.all([deps.encargos.ultimas(60), deps.chat.agentes()]);
  return html(paginaEncargos({ encargos, agentes, sistemas: deps.sistemas, esDueno: yo.rol === "dueno", ahora: deps.ahora(), error }), error ? 400 : 200);
}

export async function verMejoras(url: URL, deps: Deps, yo: Persona, extra: { error?: string; borrador?: Record<string, string> } = {}): Promise<Response> {
  const descartadas = url.searchParams.get("descartadas") === "1";
  const [vistos, mejoras] = await Promise.all([deps.leido.vistos(yo.id), deps.mejoras.lista({ descartadas })]);
  return conVisto(paginaMejoras({ visto: vistos.get("mejoras"), mejoras, sistemas: deps.sistemas, esDueno: yo.rol === "dueno", escribe: puedeEscribir(yo), descartadas, ahora: deps.ahora(), ...extra }), extra.error ? 400 : 200);
}

/** Los sistemas archivados: ya no se comparan, pero lo que escribieron sigue llevando su nombre. */
export function archivados(deps: Deps): Sistema[] {
  return deps.registro.todos.filter((s) => s.archivado);
}

/** Cuántos mensajes de un tema caben en su pantalla. Si tiene más, van el primero y los últimos, y la pantalla lo dice. */
export const MENSAJES_DE_UN_TEMA = 400;

export async function verHilo(id: number, deps: Deps, yo: Persona, extra: { error?: string; borrador?: string; traer?: string; inicio?: boolean } = {}): Promise<Response> {
  const { error = "" } = extra;
  if (!Number.isInteger(id) || id <= 0) return html(paginaNoEncontrada(), 404);
  // Todo lo que no depende de los mensajes viaja con ellos: abrir un tema eran siete viajes seguidos a la base (medio segundo).
  const [leido, dato, marco, leidas, directorio, recientes, lecturas, agentes, fichas, adjuntos, guardado] = await Promise.all([
    deps.leido.de(yo.id), deps.chat.hilo(id, extra.inicio ? {} : { ultimos: MENSAJES_DE_UN_TEMA - 1 }), yo.id || yo.rol === "dueno" ? deps.chat.menciones.marcarVistas(yo, id, deps.ahora()) : false, deps.chat.menciones.deHilo(id),
    deps.chat.menciones.directorio(), deps.chat.menciones.recientes(id), deps.chat.lecturas([id]), deps.chat.agentes(), deps.almacen.ultimasFichas(), deps.media.deHilo(id),
    extra.borrador === undefined ? deps.borradores.leer(yo.id, `hilo:${id}`, deps.ahora()) : null,
  ]);
  if (!dato) return html(paginaNoEncontrada(), 404);
  const hasta = leidoEn(leido, dato.hilo) || ((await deps.leido.ultimoSuyo(yo.nombre)) ?? Infinity);
  const nuevos = dato.mensajes.filter((x) => x.clase === "mensaje" && x.id > hasta && !(x.autor_oficio === "dueno" && x.autor === yo.nombre));
  const refs = dato.mensajes.flatMap((m) => referencias(m.texto));
  // «Citar» llega en la dirección: se trae también, para enseñar qué se está citando.
  const citada = /^(tema|mensaje|captura|leccion):(\d{1,9})$/.exec(extra.traer ?? "");
  const cita = citada ? { clase: citada[1] as ClaseDeReferencia, id: Number(citada[2]) } : undefined;
  const [menciones, traidos, conocidos] = await Promise.all([
    marco ? deps.chat.menciones.deHilo(id) : leidas, deps.chat.menciones.traer(cita ? [...refs, cita] : refs), deps.almacen.commitsCitados(dato.mensajes.map((m) => m.commit_ref)),
  ]);
  const commits = new Map(fichas.map((f) => [f.sistema, f.commit_sha.slice(0, 12)]));
  // El comienzo de cada archivo de texto, para leerlo sin abrirlo.
  const textos = new Map<number, string>();
  await Promise.all(
    adjuntos
      .filter((a) => !a.retirado && claseDe(a.tipo) === "texto")
      .slice(0, 12)
      .map(async (a) => {
        const bytes = await deps.media.contenido(a, { offset: 0, length: Math.min(a.bytes, 4000) });
        if (bytes) textos.set(a.id, new TextDecoder().decode(bytes) + (a.bytes > 4000 ? "\n…" : ""));
      }),
  );
  return html(
    paginaHilo({ primerNuevo: nuevos[0]?.id ?? 0, nuevos: nuevos.length, leido: Number.isFinite(hasta) ? hasta : 0, oye: yo.rol === "dueno" && deps.voz.disponible, sinEnviar: guardado !== null, faltanArchivos: guardado?.archivos === 1, envio: crypto.randomUUID(), menciones, traidos, directorio, recientes, cita: cita && traidos.get(claveDe(cita)), borrador: extra.borrador ?? guardado?.texto ?? "", sistemas: deps.sistemas, archivados: archivados(deps), conocidos, ...dato, desdeElInicio: extra.inicio === true, lecturas, agentes, commits, ahora: deps.ahora(), error, yo: yo.nombre, escribe: puedeEscribir(yo), conMedia: deps.media.disponible, adjuntos, textos, mira: { nombre: yo.nombre, dueno: yo.rol === "dueno" } }),
    error ? 400 : 200,
    CON_GUION,
  );
}

export async function verAjustes(deps: Deps, yo: Persona, extra: { error?: string; aviso?: string } = {}): Promise<Response> {
  const [personas, caras] = await Promise.all([yo.rol === "dueno" ? deps.usuarios.lista() : [], deps.usuarios.caras()]);
  return html(
    paginaAjustes({ yo, conFoto: caras.some((c) => c.id === yo.id), personas, conGoogle: deps.google !== undefined, conMedia: deps.media.disponible, hayDuenoDeclarado: Boolean(deps.duenoCorreo), ahora: deps.ahora(), ...extra }),
    extra.error ? 400 : 200,
  );
}

/** A dónde puede regresar «Cerrar»: solo al chat o a un tema del propio panel. Cualquier otra cosa se ignora. */
const VUELTA_DEL_VISOR = /^\/chat(?:\/hilo)?(?:\?[A-Za-z0-9_=&%.~-]{0,200})?$/;

/** El visor de una imagen del chat, con la anterior y la siguiente del mismo tema. */
export async function verImagen(url: URL, deps: Deps): Promise<Response> {
  const id = Number(url.searchParams.get("id"));
  const adjunto = await deps.media.porId(id);
  if (!adjunto || adjunto.retirado || claseDe(adjunto.tipo) !== "imagen") return html(paginaNoEncontrada(), 404);
  const imagenes = await deps.media.imagenesDe(adjunto.hilo);
  const puesto = imagenes.findIndex((i) => i.id === adjunto.id);
  const pedida = url.searchParams.get("v") ?? "";
  const vuelve = VUELTA_DEL_VISOR.test(pedida) ? pedida : "";
  return html(
    paginaImagen({
      id: adjunto.id, nombre: adjunto.nombre, puesto: puesto + 1, total: puesto < 0 ? 1 : imagenes.length,
      antes: puesto > 0 ? imagenes[puesto - 1]!.id : 0, despues: puesto >= 0 && puesto < imagenes.length - 1 ? imagenes[puesto + 1]!.id : 0,
      cerrar: `${vuelve || `/chat/hilo?id=${adjunto.hilo}`}#m${adjunto.mensaje}`, vuelve,
    }),
  );
}

/** Sirve un archivo del chat. Siempre con su tipo exacto y dentro de una caja cerrada: nunca como página. */
export async function verMedia(id: number, peticion: Request, deps: Deps): Promise<Response> {
  const adjunto = await deps.media.porId(id);
  if (!adjunto || adjunto.retirado) return html(paginaNoEncontrada(), 404);
  const cabeceras: Record<string, string> = {
    "Content-Type": adjunto.tipo === "text/plain" ? "text/plain; charset=utf-8" : adjunto.tipo,
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": adjunto.tipo === "application/pdf" ? "default-src 'none'; frame-ancestors 'none'" : "default-src 'none'; sandbox; frame-ancestors 'none'",
    "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(adjunto.nombre)}`,
    "Cache-Control": "private, max-age=3600",
    "Referrer-Policy": "no-referrer",
    "Accept-Ranges": "bytes",
  };
  // Los videos se piden por tramos (sin eso un iPhone no los reproduce).
  const tramo = /^bytes=(\d*)-(\d*)$/.exec(peticion.headers.get("Range") ?? "");
  if (tramo && (tramo[1] || tramo[2])) {
    let desde = tramo[1] ? Number(tramo[1]) : Math.max(0, adjunto.bytes - Number(tramo[2]));
    let hasta = tramo[1] && tramo[2] ? Math.min(Number(tramo[2]), adjunto.bytes - 1) : adjunto.bytes - 1;
    if (desde >= adjunto.bytes || desde > hasta) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${adjunto.bytes}` } });
    hasta = Math.min(hasta, desde + 8 * 1024 * 1024 - 1);
    const parte = await deps.media.contenido(adjunto, { offset: desde, length: hasta - desde + 1 });
    if (!parte) return html(paginaNoEncontrada(), 404);
    desde = Math.min(desde, hasta);
    return new Response(parte, { status: 206, headers: { ...cabeceras, "Content-Range": `bytes ${desde}-${hasta}/${adjunto.bytes}`, "Content-Length": String(parte.length) } });
  }
  const todo = await deps.media.contenido(adjunto);
  if (!todo) return html(paginaNoEncontrada(), 404);
  return new Response(todo, { headers: { ...cabeceras, "Content-Length": String(todo.length) } });
}

/** Solo quien es dueño: cada muestra nueva gasta un poco (una sola vez; después sale del depósito). */
export async function verMuestraDeVoz(url: URL, deps: Deps, yo: Persona, peticion: Request): Promise<Response> {
  const voz = url.searchParams.get("voz");
  if (yo.rol !== "dueno" || !esVoz(voz)) return html(paginaNoEncontrada(), 404);
  const audio = await deps.voz.clip({ voz, texto: fraseDeMuestra(voz) }, deps.ahora());
  return conMedida(audio ? servirAudio(audio, peticion) : sinAudio(), deps.voz.como);
}

const sinAudio = (porque = "La voz no salió. Prueba otra vez en un momento."): Response => new Response(porque, { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

async function verVoces(deps: Deps, listo: boolean): Promise<Response> {
  const [agentes, gastado, guardadas] = await Promise.all([deps.chat.agentes(), deps.voz.gastado(deps.ahora()), deps.voz.guardadas()]);
  return html(paginaVoces({ disponible: deps.voz.disponible, agentes, gastado, guardadas, listo }));
}

export async function verAlfred(deps: Deps, extra: { probada?: boolean; error?: string } = {}): Promise<Response> {
  return html(paginaAlfred({ estado: await deps.alfred.estado(deps.ahora()), ahora: deps.ahora(), ...extra }));
}

/** Una parte de un mensaje, leída en voz alta. Si no se puede, el porqué va en palabras: el guion lo pone debajo del mensaje. */
export async function verVozDeMensaje(url: URL, deps: Deps, yo: Persona, peticion: Request): Promise<Response> {
  const [id, parte] = [Number(url.searchParams.get("m")), Number(url.searchParams.get("p") ?? 0)];
  if (yo.rol !== "dueno" || !Number.isInteger(id) || id < 1) return html(paginaNoEncontrada(), 404);
  const [{ mensajes }, agentes] = await Promise.all([deps.chat.corriente({ despuesDe: id - 1, limite: 1 }), deps.chat.agentes()]);
  const dicho = mensajes[0]?.id === id ? loQueSeDice(mensajes[0], agentes)[parte] : undefined;
  if (!dicho) return html(paginaNoEncontrada(), 404);
  const audio = await deps.voz.oir(dicho, deps.ahora());
  // La cabecera es para el medidor (src/index.ts): no sale de aquí.
  const medida = `${parte ? "sigue" : "primera"} ${deps.voz.como}`;
  if (audio) return conMedida(servirAudio(audio, peticion), medida);
  return conMedida((await deps.voz.sinCupo(dicho, deps.ahora())) ? sinAudio("Chatman frenó la voz por hoy para cuidar tu saldo: ya se leyó muchísimo. Vuelve a las 7 de la noche, hora de Panamá.") : sinAudio(), medida);
}
/** Una cabecera no admite tildes: va codificada. */
const conMedida = (r: Response, medida: string): Response => (r.headers.set("X-Medida", encodeURIComponent(medida)), r);

export async function verAgentes(url: URL, deps: Deps, extra: { llave?: { nombre: string; llave: string }; error?: string } = {}, yo?: Persona): Promise<Response> {
  const [agentes, eventos, pausa, conexiones] = await Promise.all([deps.chat.agentes(), deps.chat.eventos(), deps.chat.enPausa(), deps.puerta.conexiones(deps.ahora())]);
  return html(paginaAgentes({ sistemas: deps.sistemas, agentes, eventos, pausa, conexiones, ahora: deps.ahora(), direccion: `${url.origin}/mcp`, conMedia: deps.media.disponible, edita: !yo || yo.rol === "dueno", ...extra }), extra.error ? 400 : 200);
}

export async function verParticipan(deps: Deps, extra: { listo?: boolean; error?: string } = {}): Promise<Response> {
  return html(paginaParticipan({ sistemas: deps.sistemas, agentes: await deps.chat.agentes(), listo: extra.listo === true, error: extra.error }), extra.error ? 400 : 200);
}

export async function verRondas(deps: Deps, yo: Persona, extra: { listo?: boolean; error?: string } = {}): Promise<Response> {
  const [agentes, rondas, visitas] = await Promise.all([deps.chat.agentes(), deps.rondas.todas(), deps.turnos.leer(deps.ahora())]);
  return html(paginaRondas({ sistemas: deps.sistemas, agentes, rondas, hoy: new Set(visitas.deHoy.map((v) => v.agente_id)), edita: yo.rol === "dueno", ahora: deps.ahora(), ...extra }), extra.error ? 400 : 200);
}

/** Hasta cuántas propuestas se cuentan en el mapa: las mismas que enseña «Por aprobar». */
const PROPUESTAS_DEL_MAPA = 60;

/** El sistema entero en un dibujo. Todo sale junto, en un solo viaje. */
/** El recorrido de un negocio: qué lleva cada agente ahí y en qué paso va. */
export async function verRecorrido(url: URL, deps: Deps, yo?: Persona, error = ""): Promise<Response> {
  const negocio = deps.sistemas.find((x) => x.id === url.searchParams.get("negocio")) ?? deps.sistemas[0];
  if (!negocio) return redirigir("/");
  const ahora = deps.ahora();
  const [empujes, agentes, visitas, despertadores, propuestas, ramas, temas, rondas] = await Promise.all([deps.empujes.recientes(), deps.chat.agentes(), deps.turnos.leer(ahora), deps.despertadores.todos(), deps.propuestas.recientes(PROPUESTAS_DEL_MAPA), deps.ramas.de([negocio.id]), deps.chat.hilos({ para: negocio.id, vivos: true, limite: 100 }), deps.rondas.todas()]);
  return html(paginaRecorrido({ sistemas: deps.sistemas, negocio, agentes, propuestas, ramas: ramas[0]?.ramas ?? [], temas, rondas, hoy: new Set(visitas.deHoy.map((v) => v.agente_id)), alMomento: new Set(despertadores.map((x) => x.agente_id)), ahora, esDueno: yo?.rol === "dueno", empujes: ultimoPorCosa(empujes), sesiones: new Map(despertadores.filter((x) => x.sesion).map((x) => [x.agente_id, x.sesion])), error }), error ? 400 : 200);
}

/** El estado de lo que se mira en el mapa. Solo entonces se leen los temas (un viaje más); sin mirar nada, no cuesta. */
async function panelDelMapa(deps: Deps, mira: string, en: string, agentes: readonly Agente[], propuestas: readonly Propuesta[], ramas: readonly RamasDe[], ahora: Date): Promise<string | undefined> {
  if (!mira) return undefined;
  const temas = await deps.chat.hilos({ vivos: true, limite: 200 });
  return estadoDelMapa({ mira, en, sistemas: deps.sistemas, agentes, propuestas, ramas: new Map(ramas.map((r) => [r.sistema, r.ramas])), temas, ahora });
}

export async function verMapa(deps: Deps, url?: URL): Promise<Response> {
  const ahora = deps.ahora();
  const [agentes, visitas, despertadores, propuestas, temas, ramas] = await Promise.all([deps.chat.agentes(), deps.turnos.leer(ahora), deps.despertadores.todos(), deps.propuestas.recientes(PROPUESTAS_DEL_MAPA), deps.chat.salas(), deps.ramas.de(deps.sistemas.map((x) => x.id))]);
  const mira = loQueMira(url?.searchParams.get("mira"), deps.sistemas, agentes);
  return html(paginaMapa({ sistemas: deps.sistemas, agentes, hoy: new Set(visitas.deHoy.map((v) => v.agente_id)), alMomento: new Set(despertadores.map((x) => x.agente_id)), propuestas, hayMasPropuestas: propuestas.length >= PROPUESTAS_DEL_MAPA, temas, mira, en: "/mapa", panel: await panelDelMapa(deps, mira, "/mapa", agentes, propuestas, ramas, ahora) }));
}

const HECHO: Record<string, string> = { guardar: "Guardado. Toca «Despertarlo ahora» para probarlo.", quitar: "Quitado. Empezará en su próxima hora, como antes." };
export async function verDespertar(deps: Deps, extra: { error?: string; abierto?: number; hecho?: string } = {}): Promise<Response> {
  const [agentes, despertadores] = await Promise.all([deps.chat.agentes(), deps.despertadores.todos()]);
  return html(paginaDespertar({ agentes, despertadores, ahora: deps.ahora(), error: extra.error, abierto: extra.abierto, aviso: HECHO[extra.hecho ?? ""] }), extra.error ? 400 : 200);
}

export async function verEditarAgente(id: number, deps: Deps, yo: Persona, extra: { error?: string; nombre?: string; oficio?: string } = {}): Promise<Response> {
  if (yo.rol !== "dueno") return redirigir("/agentes");
  const agente = await deps.chat.agente(id);
  if (!agente) return html(paginaNoEncontrada(), 404);
  return html(paginaEditarAgente({ agente, sistemas: agente.sistema ? deps.registro.todos : deps.registro.activos, conMedia: deps.media.disponible, ...extra }), extra.error ? 400 : 200);
}

/** La foto de un agente. */
export async function verFoto(id: number, deps: Deps): Promise<Response> {
  const agente = await deps.chat.agente(id);
  return servirFoto(agente && { clave: agente.foto, tipo: agente.foto_tipo }, deps);
}

/** La foto de una persona (0 = quien entra con la clave). */
export async function verFotoDePersona(id: number, deps: Deps): Promise<Response> {
  return servirFoto((await deps.usuarios.caras()).find((c) => c.id === id) ?? null, deps);
}

/** Mismas reglas que un archivo del chat: su tipo exacto y dentro de una caja cerrada. */
async function servirFoto(cara: { clave: string; tipo: string } | null, deps: Deps): Promise<Response> {
  const foto = cara?.clave ? await deps.media.leerFoto(cara.clave) : null;
  if (!foto) return html(paginaNoEncontrada(), 404);
  return new Response(foto, {
    headers: {
      "Content-Type": cara!.tipo, "Content-Length": String(foto.length), "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "default-src 'none'; sandbox; frame-ancestors 'none'", "Cache-Control": "private, max-age=604800, immutable",
    },
  });
}

export async function verSistemas(url: URL, deps: Deps, yo: Persona, extra: { llave?: { sistema: SistemaGuardado; llave: string; nuevo: boolean }; error?: string } = {}): Promise<Response> {
  const [fichas, agentes, eventos] = await Promise.all([deps.almacen.ultimasFichas(), deps.chat.agentes(), deps.registro.eventos()]);
  return html(
    paginaSistemas({ sistemas: deps.registro.todos, fichas, agentes, eventos, ahora: deps.ahora(), origen: url.origin, esDueno: yo.rol === "dueno", conSecreto: (id) => !!deps.llaveIngesta(id), ...extra }),
    extra.error ? 400 : 200,
  );
}

export async function verMemoria(url: URL, deps: Deps, yo: Persona): Promise<Response> {
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 120);
  const ver = url.searchParams.get("ver") ?? "";
  const filtro = ["comprobadas", "fallas", "reglas", "en_duda", "retiradas"].includes(ver) ? ver : "";
  const pedida = url.searchParams.get("vista") ?? "";
  // Buscar siempre contesta con la lista: es donde se ve el pedazo que coincide.
  // Sin pedir nada se abre el Cerebro; un filtro o una pieza son de la lista.
  const vista: Vista = pedida === "mapa" || pedida === "piezas" || pedida === "lista" ? (q && pedida === "piezas" ? "lista" : pedida) : q || filtro || url.searchParams.get("sistema") || url.searchParams.get("pieza") ? "lista" : "mapa";
  const sistema = deps.sistemas.some((s) => s.id === url.searchParams.get("sistema")) ? url.searchParams.get("sistema")! : "";
  const pieza = (url.searchParams.get("pieza") ?? "").trim().toLowerCase().slice(0, 80);
  const elegida = Number(url.searchParams.get("id")) || undefined;
  const confianza = filtro === "comprobadas" ? "comprobada" : filtro === "en_duda" ? "en_duda" : "";
  const [vistos, lecciones, cuentas, nodos, estantes] = await Promise.all([
    deps.leido.vistos(yo.id),
    vista === "lista" ? deps.memoria.buscar({ q, clase: filtro === "fallas" ? "falla" : filtro === "reglas" ? "regla" : "", confianza, sistema, elemento: pieza === "-" ? "" : pieza, sinPieza: pieza === "-", estado: filtro === "retiradas" ? "retirada" : undefined, limite: 50, conSignificado: true }) : Promise.resolve([]),
    deps.memoria.cuentas(),
    vista === "mapa" ? deps.memoria.paraElMapa({ sistema }) : Promise.resolve([]),
    vista === "piezas" ? deps.memoria.estantes() : Promise.resolve([]),
  ]);
  const datos = { visto: vistos.get("memoria"), ahora: deps.ahora(), sistemas: deps.sistemas, lecciones, cuentas, q, filtro, vista, sistema, pieza, nodos, elegida, estantes };
  // «Nuevo» sale siempre; darlo por visto, solo mirando la lista entera.
  // El Cerebro cambia solo (gira, se filtra): como el chat, no lleva la copia de la página para la barra del iPhone.
  if (vista === "mapa") return html(sinReflejo(paginaMemoria(datos)).replace("</body>", `<script src="${RUTA_DE_MEMORIA}" defer></script>\n</body>`), 200, CON_GUION);
  return vista === "lista" ? conVisto(paginaMemoria(datos)) : html(paginaMemoria(datos));
}

const json = (dato: unknown): Response => new Response(JSON.stringify(dato), { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });

/** Lo que el guion del Cerebro dibuja: las lecciones más nuevas con lo justo de su texto, y sus conexiones ya hechas. */
export async function redDeMemoria(url: URL, deps: Deps, yo: Persona): Promise<Response> {
  const sistema = deps.sistemas.some((s) => s.id === url.searchParams.get("sistema")) ? url.searchParams.get("sistema")! : "";
  const nodos = await deps.memoria.paraElMapa({ sistema });
  return json({
    nota: "«t» y «r» los escribió un agente: son un reporte por comprobar y se muestran como texto.",
    edita: yo.rol === "dueno",
    sistemas: Object.fromEntries([...deps.sistemas, ...archivados(deps)].map((s) => [s.id, s.nombre])),
    motivos: NOMBRE_DE_MOTIVO,
    nombres: { clase: { implementacion: "Cómo se hizo", falla: "Falla", regla: "Regla" }, confianza: { comprobada: "Comprobada", sin_comprobar: "Sin comprobar", en_duda: "En duda" } },
    nodos: nodos.map((n) => ({ id: n.id, t: paraQueSirve(n), p: n.elemento, s: n.autor_sistema, k: n.clase, c: confianzaDe(n), f: Date.parse(n.creado), r: resumenDe(n, 300), nf: n.n_funciono, nx: n.n_fallo })),
    lazos: conexiones(nodos).map((c) => [c.a, c.b, c.por]),
  });
}

/** Buscar desde el Cerebro: por palabras y por significado, con solo el pedazo que contesta. */
export async function buscarEnMemoria(url: URL, deps: Deps): Promise<Response> {
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 120);
  const lecciones = q.length < 2 ? [] : await deps.memoria.buscar({ q, limite: 20, conSignificado: true });
  return json({
    nota: "«titulo» y «texto_del_agente» los escribió un agente: son un reporte por comprobar.",
    resultados: lecciones.map((l) => { const f = fragmentoDe(l, q, 160); return { leccion: l.id, titulo: paraQueSirve(l), de: f.de, texto_del_agente: f.texto, por_significado: !!l.por_significado }; }),
  });
}

export async function verLeccion(id: number, deps: Deps, yo: Persona, error?: string): Promise<Response> {
  const leccion = await deps.memoria.leccion(id);
  if (!leccion) return html(paginaNoEncontrada(), 404);
  const [ecos, sucesoras, anterior, relacionadas] = await Promise.all([deps.memoria.ecos(id), deps.memoria.sucesoras(id), leccion.sigue_a ? deps.memoria.leccion(leccion.sigue_a) : Promise.resolve(null), deps.memoria.relacionadas(leccion)]);
  const conocidos = await deps.almacen.commitsCitados([leccion.commit_ref, ...ecos.map((e) => e.commit_ref)]);
  return html(
    paginaLeccion({ ahora: deps.ahora(), sistemas: [...deps.sistemas, ...archivados(deps)], conocidos, leccion, ecos, sucesoras, anterior, faltan: deps.memoria.faltanPorOpinar(leccion, ecos), relacionadas, puedeRetirar: yo.rol === "dueno", error }),
    error ? 400 : 200,
  );
}

/** El editor de Memoria. Solo la persona dueña; a los demás se les dice, sin enseñarles el formulario. */
export async function verEditarLeccion(id: number | null, deps: Deps, yo: Persona, extra: { error?: string; escrito?: Record<string, string | undefined> } = {}): Promise<Response> {
  if (yo.rol !== "dueno") return html(paginaNoEncontrada(), 404);
  const leccion = id === null ? undefined : ((await deps.memoria.leccion(id)) ?? undefined);
  if (id !== null && (!leccion || leccion.estado === "superada")) return html(paginaNoEncontrada(), 404);
  return html(paginaEditarLeccion({ sistemas: deps.sistemas, leccion, escrito: extra.escrito, error: extra.error }), extra.error ? 400 : 200);
}

export async function pantalla(ruta: string, url: URL, deps: Deps, yo: Persona): Promise<Response> {
  if (ruta === "/") return inicio(deps, yo, url);
  if (ruta === "/matriz") return matriz(url, deps);
  if (ruta === "/diferencias") return diferencias(url, deps, yo);
  if (ruta === "/historial") return verHistorial(url, deps);
  if (ruta === "/cambio") return verCambio(url, deps);
  if (ruta === "/versiones") return verVersiones(url, deps, yo);
  if (ruta === "/ramas") return verRamas(url, deps, yo);
  if (ruta === "/ramas/estado") return verEstadoDeRamas(url, deps, yo);
  if (ruta === "/elemento") return elemento(url, deps, yo);
  if (ruta === "/chat") return verChat(url, deps, yo);
  if (ruta === "/temas") return verTemas(url, deps, yo);
  if (ruta === "/temas/ordenar") return yo.rol === "dueno" ? verOrdenar(url, deps) : redirigir("/temas");
  if (ruta === "/mejoras") return verMejoras(url, deps, yo);
  if (ruta === "/propuestas") return verPropuestas(deps, yo, "", url);
  // Lo que mira el botón de desplegar antes de publicar: solo el estado, nunca el texto.
  if (ruta === "/propuestas/estado") {
    const p = await deps.propuestas.una(Number(url.searchParams.get("id")));
    return p ? json({ propuesta: p.id, estado: p.estado, alcance: p.alcance ?? "", negocio: p.negocio ?? "", salio: p.salio ?? "", decidido: p.decidido }) : json({ error: "No existe esa propuesta." });
  }
  if (ruta === "/tareas") return verEncargos(deps, yo);
  if (ruta === "/chat/imagen") return verImagen(url, deps);
  if (ruta === "/chat/hilo") return verHilo(Number(url.searchParams.get("id")), deps, yo, { traer: url.searchParams.get("traer") ?? "", inicio: url.searchParams.get("inicio") === "1" });
  if (ruta === "/agentes") return verAgentes(url, deps, {}, yo);
  if (ruta === "/participan") return yo.rol === "dueno" ? verParticipan(deps, { listo: url.searchParams.has("listo") }) : redirigir("/agentes");
  if (ruta === "/despertar") return yo.rol === "dueno" ? verDespertar(deps, { abierto: Number(url.searchParams.get("agente")), hecho: url.searchParams.get("hecho") ?? "" }) : redirigir("/agentes");
  if (ruta === "/mapa") return verMapa(deps, url);
  if (ruta === "/recorrido") return verRecorrido(url, deps, yo);
  if (ruta === "/rondas") return verRondas(deps, yo, { listo: url.searchParams.has("listo") });
  if (ruta === "/agentes/editar") return verEditarAgente(Number(url.searchParams.get("id")), deps, yo);
  if (ruta === "/personas/foto") return verFotoDePersona(Number(url.searchParams.get("id")), deps);
  if (ruta === "/agentes/foto") return verFoto(Number(url.searchParams.get("id")), deps);
  if (ruta === "/sistemas") return verSistemas(url, deps, yo);
  if (ruta === "/memoria") return verMemoria(url, deps, yo);
  if (ruta === "/memoria/red.json") return redDeMemoria(url, deps, yo);
  if (ruta === "/memoria/buscar.json") return buscarEnMemoria(url, deps);
  if (ruta === "/memoria/nueva") return verEditarLeccion(null, deps, yo);
  if (ruta === "/memoria/editar") return verEditarLeccion(Number(url.searchParams.get("id")), deps, yo);
  if (ruta === "/memoria/leccion") return verLeccion(Number(url.searchParams.get("id")), deps, yo);
  if (ruta === "/ajustes") return verAjustes(deps, yo, url.searchParams.has("guardado") ? { aviso: "Guardado. Así te ven ahora." } : {});
  if (ruta === "/voces") return yo.rol === "dueno" ? verVoces(deps, url.searchParams.has("listo")) : redirigir("/ajustes");
  if (ruta === "/alfred") return yo.rol === "dueno" ? verAlfred(deps, { probada: url.searchParams.has("probada") }) : redirigir("/ajustes");
  if (ruta === "/escuchar") return redirigir("/chat");
  if (ruta === "/resumen") {
    const ahora = deps.ahora();
    const resumen = await armarResumen({ ...deps, orden: deps.alfred.orden }, ahora);
    return html(paginaResumen({ resumen, texto: textoDelResumen(resumen), ahora }));
  }
  if (ruta === "/avisos") return verAvisos(deps, yo, url.searchParams.has("encendido") ? { aviso: "Listo: este aparato ya recibe los avisos. Manda uno de prueba para oírlo." } : {});
  if (ruta === "/control") return verControl(deps);
  if (ruta === "/incidentes") return verIncidentes(url, deps, yo);
  if (ruta === "/incidentes/ver") {
    const [uno, cuentas] = await Promise.all([deps.incidentes.uno(Number(url.searchParams.get("id"))), deps.incidentes.cuentas()]);
    return uno ? html(paginaIncidente(uno, deps.sistemas, cuentas.map((c) => c.sistema), deps.ahora())) : html(paginaNoEncontrada(), 404);
  }
  return html(paginaNoEncontrada(), 404);
}
