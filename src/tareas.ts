/** Lo que corre solo: la revisión de cada hora (limpieza, salud, avisos) y la lista de sistemas al día. */
import { enDescanso } from "./turno";
import { horaEnPunto } from "./base_rapida";
import type { Almacen } from "./almacen";
import { avisoDeMensajes, candidatos, JUNTAR_MENSAJES_MS } from "./avisos";
import { porTodos } from "./push";
import { leidoEn } from "./leido";
import { armarVersiones } from "./versiones";
import { diaDelParte } from "./alfred";
import { armarResumen, lineaDelResumen } from "./resumen_dia";
import { leerSalud, sinRespuesta } from "./salud";
import { CON_LLAVE, SIN_LLAVE, type Topes } from "./historial";
import { ErrorDeGithub, lector, traerRepo } from "./repos";
import { RAMAS_POR_LECTURA } from "./ramas";
import { PLAZO_SALUD_MS, type Deps } from "./http";

/** Lee el registro de sistemas una vez y deja en `sistemas` los activos. */
export async function alDia(deps: Deps): Promise<Deps> {
  await deps.registro.cargar(deps.ahora());
  return { ...deps, sistemas: deps.registro.activos };
}

/** Los mensajes de más de este rato ya no son novedad: no se avisan. */
const MENSAJE_NUEVO_MS = 2 * 3600000;

/** Un aviso por todo lo escrito desde el anterior, y no antes de unos minutos. Lo que ya sale como urgente o mención no se repite. */
async function mensajesNuevos(deps: Deps, yaAvisados: ReadonlySet<number>, ahora: Date): Promise<ReturnType<typeof avisoDeMensajes>> {
  const { hasta, cuando } = await deps.avisos.ultimoDeMensajes();
  if (cuando && ahora.getTime() - Date.parse(cuando) < JUNTAR_MENSAJES_MS) return null;
  const desde = ahora.getTime() - MENSAJE_NUEVO_MS;
  const [recientes, leidos] = await Promise.all([deps.chat.recientes(hasta), deps.leido.deLosDuenos(ahora)]);
  // Lo que quien es dueño ya leyó en el panel no es novedad: avisarlo era hacer sonar el teléfono por algo que acababa de ver.
  // Si hay varios dueños, basta que a uno le falte leerlo. Sin ninguna marca guardada, todo cuenta como nuevo.
  const yaLeido = (m: (typeof recientes)[number]): boolean => leidos.length > 0 && leidos.every((leido) => m.id <= leidoEn(leido, { id: m.hilo, para: m.para, autor_sistema: m.autor_sistema }));
  return avisoDeMensajes(recientes.filter((m) => Date.parse(m.cuando) >= desde && !yaAvisados.has(m.hilo) && !yaLeido(m)));
}

/**
 * Mira qué merece un aviso, lo anota y manda lo que falte. `rapido` (tras una llamada de un agente) solo mira lo que
 * no puede esperar: los temas urgentes, las menciones, las propuestas, las tareas para la persona dueña y las conexiones nuevas.
 */
export async function revisarAvisos(deps: Deps, origen: string, rapido = false): Promise<{ nuevos: number; enviados: number; fallidos: number }> {
  const ahora = deps.ahora();
  const [hilos, conexiones, agentes, menciones] = await Promise.all([deps.chat.hilos({ vivos: true, limite: 200 }), deps.puerta.conexiones(ahora), deps.chat.agentes(), deps.chat.menciones.alDueno(new Date(horaEnPunto(ahora) - 86400000).toISOString())]);
  let salud: Awaited<ReturnType<Almacen["salud"]>> = [];
  let versiones: ReturnType<typeof armarVersiones> = [];
  let respaldos: Awaited<ReturnType<Deps["respaldo"]["ultimos"]>> = [];
  if (!rapido) {
    const [fichas, historial, despliegues] = await Promise.all([deps.almacen.ultimasFichas(), deps.almacen.historialDeFichas(), deps.almacen.despliegues()]);
    salud = await deps.almacen.salud();
    if (deps.respaldo.disponible) respaldos = await deps.respaldo.ultimos();
    versiones = armarVersiones({ sistemas: deps.sistemas, fichas, historial, salud, despliegues, filas: [] });
  }
  const [propuestas, contadas, encargos, asistencia] = await Promise.all([deps.propuestas.enEspera(ahora), deps.propuestas.contadas(new Date(horaEnPunto(ahora) - 86400000).toISOString()), deps.encargos.pendientes(), rapido ? Promise.resolve([]) : deps.turnos.asistencia(agentes, ahora)]);
  const ausentes = asistencia.filter((a) => a.falta).map((a) => ({ id: a.agente.id, nombre: a.agente.nombre, dias: a.falta }));
  // El resumen del día sale a la hora del parte de Alfred, lo arma el código y no gasta nada; lo demás del aviso lo decide `candidatos`.
  const resumen = !rapido && diaDelParte(ahora) ? await resumenDeHoy(deps, ahora) : undefined;
  const lista = candidatos({ sistemas: deps.sistemas, hilos, salud, versiones, conexiones, agentes: rapido ? agentes.map((a) => ({ ...a, vence: "" })) : agentes, respaldos, menciones, propuestas, contadas, encargos, ausentes, resumen, ahora });
  const delChat = await mensajesNuevos(deps, new Set([...hilos.filter((h) => h.gravedad === "urgente").map((h) => h.id), ...menciones.map((m) => m.hilo)]), ahora);
  if (delChat) lista.push(delChat);
  const nuevos = await deps.avisos.anotar(lista, ahora);
  const publico = origen || deps.origenPublico || "";
  const envio = await deps.avisos.mandar(porTodos(deps.avisador, await deps.push.avisador(deps.traer, publico, ahora)), publico, ahora);
  return { nuevos, enviados: envio.enviados, fallidos: envio.fallidos };
}

/** La línea del resumen del día, o nada si no se pudo armar (el resto de los avisos sale igual). */
async function resumenDeHoy(deps: Deps, ahora: Date): Promise<{ dia: string; texto: string } | undefined> {
  try {
    const r = await armarResumen({ ...deps, orden: deps.alfred.orden }, ahora);
    return { dia: r.dia, texto: lineaDelResumen(r) };
  } catch (error) {
    console.error("chatman: el resumen del día falló", error instanceof Error ? error.message : error);
    return undefined;
  }
}

/** El cron de cada hora: la limpieza del chat (lo vencido deja de estorbar) y la salud de cada sistema. */
export async function tareasDeCadaHora(base: Deps): Promise<void> {
  const deps = await alDia(base);
  const [limpieza] = await Promise.allSettled([deps.chat.limpieza(deps.ahora()), revisarSalud(deps), revisarRepos(deps), deps.puerta.limpieza(deps.ahora()), deps.uso.limpieza(deps.ahora()), deps.borradores.limpieza(deps.ahora()), deps.subidas.limpieza(deps.ahora()), deps.turnos.limpieza(deps.ahora()), deps.propuestas.despertar(deps.ahora())]);
  if (limpieza.status === "rejected") console.error("chatman: la limpieza falló", limpieza.reason);
  // El respaldo del día: la primera pasada que lo encuentre sin hacer.
  try {
    await deps.respaldo.hacer(deps.ahora());
  } catch (error) {
    console.error("chatman: el respaldo falló", error instanceof Error ? error.message : error);
  }
  // Los avisos van al final: cuentan con la salud recién leída. Si fallan, lo demás ya quedó hecho.
  try {
    await revisarAvisos(deps, "");
  } catch (error) {
    console.error("chatman: los avisos fallaron", error instanceof Error ? error.message : error);
  }
  // Alfred: si está encendido y es la hora, deja su parte. Nunca frena lo demás.
  await deps.alfred.ronda(deps, deps.ahora());
  // De 11:30 de la noche a 7:00 de la mañana (Panamá) descansa: ni contesta lo pendiente ni hace su ronda. Nada se pierde:
  // lo que le escribieron queda esperando y sale en la primera pasada de la mañana. El parte no cae en ese rato.
  if (!enDescanso(deps.ahora())) {
    // Contesta lo que le quedó sin contestar: a los agentes que lo nombraron, y a las personas si el fondo no alcanzó.
    await deps.alfred.pendientes(deps, deps.ahora());
    // Y su ronda de bibliotecario: recuerda lo quieto y propone qué ordenar. Sin modelo: no gasta.
    await deps.alfred.ordenar(deps, deps.ahora());
  }
  // Las lecciones que todavía no tienen su vector para buscar por significado: de a pocas, y solo si falta alguna.
  try {
    await deps.memoria.significado?.preparar(deps.ahora());
  } catch (error) {
    console.error("chatman: preparar la búsqueda por significado falló", error instanceof Error ? error.message : error);
  }
  // Lo más largo, de último: si se queda sin tiempo, todo lo demás ya quedó hecho y la próxima hora sigue desde donde iba.
  await revisarRamas(deps);
  await cargarHistorial(deps);
}

/** Las ramas de cada repositorio. Uno que falle no frena a los demás ni borra lo que ya se sabía. */
export async function revisarRamas(deps: Deps): Promise<void> {
  for (const s of deps.registro.activos.filter((x) => x.repo)) {
    try {
      await deps.ramas.leer(s.id, s.repo, lector(s.repo, deps.traer, deps.llaveGithub), deps.llaveGithub ? RAMAS_POR_LECTURA.con : RAMAS_POR_LECTURA.sin, deps.ahora());
    } catch (error) {
      if (error instanceof ErrorDeGithub) await deps.repos.fallo(s.id, s.repo, error.message);
      else console.error("chatman: las ramas fallaron", s.id, error instanceof Error ? error.message : error);
    }
  }
}

/** Un sistema tras otro, no a la vez: GitHub frena a quien pide demasiado en un minuto. */
export async function cargarHistorial(deps: Deps, topes: Topes = deps.llaveGithub ? CON_LLAVE : SIN_LLAVE): Promise<void> {
  for (const s of deps.registro.activos.filter((x) => x.repo)) {
    try {
      await deps.historial.cargar(s.id, s.repo, lector(s.repo, deps.traer, deps.llaveGithub), topes, deps.ahora());
    } catch (error) {
      if (error instanceof ErrorDeGithub) await deps.repos.fallo(s.id, s.repo, error.message);
      else console.error("chatman: el historial falló", s.id, error instanceof Error ? error.message : error);
    }
  }
}

/** Lee la bitácora de cada repositorio. Uno que falle no frena a los demás ni borra lo que ya se sabía. */
export async function revisarRepos(deps: Deps, solo?: string): Promise<void> {
  await Promise.all(
    deps.registro.activos
      .filter((s) => s.repo && (!solo || s.id === solo))
      .map(async (s) => {
        try {
          const cambios = await traerRepo(s.repo, deps.traer, deps.llaveGithub, await deps.repos.terminados(s.id), s.repo_leido);
          await deps.repos.guardar(s.id, s.repo, cambios, deps.ahora().toISOString());
        } catch (error) {
          await deps.repos.fallo(s.id, s.repo, error instanceof Error && error.name === "Error" ? error.message : "GitHub no respondió");
        }
      }),
  );
}

/** Lee la salud en vivo de cada sistema que tenga dirección. Una falla de uno no frena a los demás. */
export async function revisarSalud(deps: Deps): Promise<void> {
  await Promise.all(
    deps.sistemas
      .filter((s) => s.salud_url)
      .map(async (s) => {
        const cuando = deps.ahora().toISOString();
        let salud;
        try {
          const respuesta = await deps.traer(s.salud_url, {
            headers: { Accept: "application/json", "User-Agent": "chatman-salud/1" },
            signal: AbortSignal.timeout(PLAZO_SALUD_MS),
            redirect: "manual",
          });
          salud = leerSalud(s.id, respuesta.status, (await respuesta.text()).slice(0, 20000), cuando);
        } catch (error) {
          salud = sinRespuesta(s.id, cuando, error instanceof Error ? error.name : "error");
        }
        await deps.almacen.guardarSalud(salud);
        if (salud.version) await deps.almacen.anotarDespliegue(s.id, salud.version, cuando);
      }),
  );
}
