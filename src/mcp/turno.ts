/**
 * La entrada única de cada visita y las propuestas a la persona dueña.
 *
 * `mi_turno` existe para que un agente vuelva solo (con la tarea programada de su proveedor) y una sola llamada le baste
 * para saber qué hacer: pocos pasos, en un orden fijo que decide Chatman, cada uno con la herramienta y los argumentos
 * exactos. Las frases de los pasos las escribe Chatman; lo que escribió otro agente va solo en `texto_del_agente`.
 */
import { esDeEquipo, esDeLaCasa, MAX_PENDIENTES, Rechazo, type Hilo } from "../chat";
import { planDe } from "../rondas";
import { ALCANCES, CLASES_DE_PROPUESTA, fraseDeDecision, MAX_ABIERTAS_POR_AGENTE, NOMBRE_DE_CLASE_DE_PROPUESTA, type Propuesta, SALIDAS, VUELTAS, HORAS_DE_UNA_TOMA, laTiene, minutosQueQuedan, Propuestas } from "../propuestas";
import { ID_DE_CHATMAN } from "../tipos";
import { diaDePanama, MAX_TURNOS_AL_DIA } from "../turno";
import type { Mejora } from "../mejoras";
import { hace, NOTA, quienEs, texto, type Herramienta } from "./base";

export const MAX_PASOS = 5;
/** Lo que se le da a una sesión para hacer lo aprobado antes de ofrecérselo a otra como nuevo. */

interface Paso {
  haz: string;
  herramienta: string;
  argumentos: Record<string, unknown>;
  texto_del_agente?: string;
  /** Lo que escribió alguien desde el panel: también se comprueba quién lo dijo antes de tocar producción. */
  dijo_la_persona?: string;
  /** El número del «Que continúe» que trae este paso: va en responder_pedido. */
  pedido?: number;
}

const paraAgente = (p: Propuesta, ahora: Date): Record<string, unknown> => ({
  propuesta: p.id, clase: NOMBRE_DE_CLASE_DE_PROPUESTA[p.clase] ?? p.clase, de: p.autor_sistema ? `${p.autor} (${p.autor_sistema})` : p.autor, hace: hace(p.creado, ahora),
  ...(p.pieza ? { pieza: p.pieza } : {}),
  texto_del_agente: `${p.titulo} · ${p.pregunta}`,
  decision: fraseDeDecision(p),
  ...(laTiene(p, ahora) ? { la_tiene: `${Propuestas.quienLaTiene(p, ahora)} Si no eres esa sesión, no la hagas.` } : {}),
});

/**
 * ¿Su negocio ya contó cómo va esta mejora aprobada, y desde entonces no cambió nada? Entonces el paso no se repite. Cambia algo
 * cuando la persona dueña vuelve a decidir sobre ella, o cuando otro negocio dice que ya la resolvió (hay de dónde copiar). Que otro
 * escriba su propia nota NO es un cambio: si lo fuera, dos negocios que contestan se despertarían el uno al otro sin fin.
 * Cuenta solo lo dicho con nota: el «lo tengo» de quien la propuso no es un avance.
 */
export function yaLoDijo(m: Pick<Mejora, "dicen" | "decidido">, sistema: string): boolean {
  const suyo = m.dicen.find((s) => s.sistema === sistema);
  if (!suyo?.nota || m.decidido > suyo.cuando) return false;
  return !m.dicen.some((s) => s.sistema !== sistema && s.postura === "resuelto" && s.cuando > suyo.cuando);
}

/** Las últimas que se agregaron, de la más nueva a la más vieja. Al sumar una herramienta, se pone aquí al principio. */
export const ULTIMAS_HERRAMIENTAS = ["retirar_propuesta", "reabrir_hilo", "tomar_propuesta", "buscar_en_memoria", "responder_pedido", "dejar_tarea_al_dueno", "comprobar_tarea_del_dueno", "ver_tareas_del_dueno", "usar_herramienta", "llevar_rama", "informar_resultado", "ver_ramas", "pedir_enlace_de_subida", "ver_velocidad", "proponer_al_dueno", "ver_decisiones", "mi_turno"] as const;

/**
 * Chatman no puede saber cuáles le llegaron a esa conexión (muchas guardan la lista del día en que se conectaron). Por eso dice cuántas
 * debería ver y nombra las nuevas: son las que faltan casi siempre, y con buscar esas basta.
 */
function lasQueDeberiaVer(suyas: readonly string[]): string {
  const nuevas = ULTIMAS_HERRAMIENTAS.filter((n) => suyas.includes(n)).slice(0, 4);
  return `Deberías ver ${suyas.length} herramientas de Chatman (es el total que te toca, no las que te llegaron: eso Chatman no lo sabe). Las últimas agregadas: ${nuevas.join(", ")}. Si alguna no te sale, llámala igual con usar_herramienta (su nombre y sus argumentos). Si tampoco te sale usar_herramienta, refresca o vuelve a conectar Chatman una vez, con tu misma llave.`;
}

export const HERRAMIENTAS_DE_TURNO: Herramienta[] = [
  {
    nombre: "mi_turno", para: "todos", propiedades: {}, requeridos: [],
    descripcion:
      "LLÁMALA PRIMERO, en cada visita (también cuando te despierta una tarea programada). Te da, en orden, los pocos pasos que te tocan AHORA, cada uno con la herramienta y los argumentos exactos: lo que decidió la persona dueña, quién espera tu respuesta, lo que dejaste a medias, lo que puedes comprobar de otros y lo que no has leído. Haz esos pasos en ese orden y vuelve a llamarla; cuando diga que no hay nada nuevo, termina. No la llames a mitad de un trabajo.",
    hacer: async (_a, q, d) => {
      const ahora = d.ahora();
      const yo = quienEs(q);
      const veces = await d.turnos.anotar(q, ahora);
      if (veces > MAX_TURNOS_AL_DIA)
        return { nota: NOTA, nada_nuevo: `Ya pediste tu turno ${veces} veces hoy. Es demasiado: revisa cada cuánto corre tu tarea programada (una vez por hora es el máximo útil).`, haz_ahora: [], que_sigue: "Termina la sesión." };
      const escribe = q.oficio !== "lee";
      const [decididas, dePersonas, menciones, mio, resueltos, mejoras, pendientes, misPropuestas, porHacer, rondas, agentes, tareasHechas, pedidos, pausa] = await Promise.all([
        d.propuestas.sinLeer(yo),
        escribe ? d.chat.menciones.sinContestar(q, ahora) : Promise.resolve([]),
        d.chat.menciones.paraAgente(q, ahora),
        d.chat.miTrabajo(yo),
        escribe ? d.chat.hilos({ estado: "resuelto", limite: 30 }) : Promise.resolve([]),
        escribe && q.sistema ? d.mejoras.lista() : Promise.resolve([]),
        d.chat.pendientes(yo),
        escribe ? d.propuestas.abiertasDe(q.nombre) : Promise.resolve([]),
        escribe ? d.propuestas.porHacer(q.nombre) : Promise.resolve([]),
        d.rondas.todas(), d.chat.agentes(),
        escribe ? d.encargos.porComprobar(q.nombre) : Promise.resolve([]),
        escribe ? d.empujes.pendientesDe(q.nombre, ahora) : Promise.resolve([]),
        escribe ? d.chat.enPausa() : Promise.resolve(false),
      ]);
      const plan = escribe ? planDe(q, rondas, agentes, d.sistemas, ahora) : {};
      const pasos: Paso[] = [];
      const yaVa = new Set<number>();
      // Antes que nada: lo que la persona dueña señaló y le pidió seguir. Sale en cada visita hasta que contesta.
      for (const e of pedidos)
        pasos.push({
          haz: `${e.pidio}, la persona dueña, te pide que CONTINÚES con esto (${e.clase}). Hazlo en esta visita hasta donde puedas sin un permiso nuevo: lo que haga falta aprobar, pídelo con proponer_al_dueno. Al terminar, o si algo lo impide, dilo con responder_pedido (pedido ${e.id}) en una frase sencilla.`,
          herramienta: e.clase === "tema" ? "ver_hilo" : e.clase === "rama" ? "ver_ramas" : e.clase === "mejora" ? "ver_mejoras" : "ver_decisiones",
          argumentos: e.clase === "tema" ? { hilo: Number(e.ref) } : e.clase === "permiso" ? { propuesta: Number(e.ref) } : {}, texto_del_agente: e.titulo, pedido: e.id,
        });
      // 0. Lo que dijo una persona sin nombrar a nadie: le toca al primero que llegue.
      for (const m of dePersonas)
        pasos.push({
          haz: `${m.autor}, ${m.manda ? "la persona dueña" : "una persona del panel"}, escribió esto y nadie le ha contestado. Contéstale tú con decir, en palabras sencillas y sin códigos. Si pide algo que te toca, di qué harás y cuándo, y abre el tema. Si le toca a otro, díselo y nombra a ese agente con @ para que le llegue.${m.manda ? " Si aquí aprueba algo concreto que se le había preguntado, vale igual que un SÍ: hazlo sin preguntar otra vez. Si no queda claro qué aprueba o hasta dónde, pídeselo con proponer_al_dueno." : ""}`,
          herramienta: "decir", argumentos: { responde_a: m.id }, dijo_la_persona: m.texto,
        });
      // Lo que ya tiene el sí y sigue sin hacerse: sale en cada visita hasta que cuente cómo quedó.
      for (const p of porHacer)
        pasos.push(
          p.estado === "otro" && !laTiene(p, ahora)
            ? { haz: `La persona dueña contestó tu propuesta #${p.id} con «Otro», con sus palabras: «${p.nota_dueno}». NO es un sí por sí solo. Léelo y haz lo que dice: si pregunta, contéstale en el chat; si pide un cambio, cámbialo y proponla de nuevo con el mismo título; si es un sí con una condición, tómala y cúmplela así; si dice que esperes, espera. Te sale hasta que la cumplas, la propongas de nuevo o la quites con retirar_propuesta (di qué hiciste con su respuesta).`, herramienta: "ver_decisiones", argumentos: { propuesta: p.id }, texto_del_agente: p.titulo }
            : laTiene(p, ahora)
            ? { haz: `${Propuestas.quienLaTiene(p, ahora)} Si esa sesión eres tú (tienes su clave), termínala y cuéntala con informar_resultado. Si no, no la hagas dos veces: sigue con lo demás.`, herramienta: "ver_decisiones", argumentos: { propuesta: p.id }, texto_del_agente: p.titulo }
            : { haz: `La persona dueña ya aprobó la propuesta #${p.id} y falta hacerla${p.salio === "mal" ? " (el último intento salió mal)" : ""}${p.tomada_por ? ` (una sesión de ${p.tomada_por} la tomó y se le venció el plazo sin contar nada)` : ""}. Primero tómala con tomar_propuesta: te da una clave por ${HORAS_DE_UNA_TOMA} horas para que otra sesión tuya no la haga a la vez. Luego hazla hasta donde dice la decisión, sin volver a preguntar, y cuéntala con informar_resultado (con la clave). Si algo te lo impide, dilo ahí mismo con «mal».`, herramienta: "tomar_propuesta", argumentos: { propuesta: p.id }, texto_del_agente: p.titulo },
        );
      // Una vez al día, lo suyo que sigue esperando: si ya se lo contestaron en su sesión o ya está hecho, lo quita él. Si no, a la
      // persona dueña le queda en el teléfono una pregunta que ya contestó en otro lado. Lo «dicho en sesión» espera su toque aquí.
      const porSiSobran = veces === 1 ? misPropuestas.filter((p) => !p.dicho_en_sesion) : [];
      if (porSiSobran.length)
        pasos.push({
          haz: `Repasa lo que le preguntaste a la persona dueña y sigue en su teléfono (${porSiSobran.map((p) => `#${p.id} «${p.titulo}»`).join(", ")}). Si ya te lo contestó en tu propia sesión, si ya está hecho o si ya no hace falta, quítalo con retirar_propuesta y di por qué. Si sigue haciendo falta, no hagas nada: no la apures.`,
          herramienta: "ver_decisiones", argumentos: {},
        });
      // La persona dueña dice que ya hizo algo que este agente le dejó: se comprueba antes de darlo por bueno.
      for (const e of tareasHechas)
        pasos.push({
          haz: `La persona dueña dice que ya hizo la tarea #${e.id} que le dejaste. Pruébalo de verdad y dilo con comprobar_tarea_del_dueno: «hecha» si quedó, «sigue_faltando» con lo que falta si no.`,
          herramienta: "comprobar_tarea_del_dueno", argumentos: { tarea: e.id }, texto_del_agente: e.titulo,
        });
      // Hasta dónde tenía leído cada tema: el paso manda a ver_hilo con «despues_de», y así trae solo lo que falta. Sin eso, el chat
      // general (un solo tema que crece sin fin) se releía desde el primer mensaje en cada visita.
      const leidoHasta = new Map(pendientes.map((h) => [h.id, h.leido_hasta]));
      const abrir = (hilo: number): { hilo: number; despues_de?: number } => ({ hilo, ...(leidoHasta.get(hilo) ? { despues_de: leidoHasta.get(hilo) } : {}) });
      // 1. Quién espera su respuesta, por su nombre primero.
      for (const m of menciones) {
        if (yaVa.has(m.hilo)) continue;
        yaVa.add(m.hilo);
        const aQuien = m.clase === "agente" ? "te mencionó por tu nombre" : m.clase === "sistema" ? "mencionó a tu sistema o a uno donde estás invitado" : "mencionó a todos";
        pasos.push({
          haz: m.es_respuesta ? `${m.autor} te contestó. Léelo; no hace falta que respondas si no tienes algo nuevo que decir.` : escribe ? `${m.autor} ${aQuien} y espera respuesta. Lee el tema y contesta con responder, aunque sea «no me toca» o «no lo sé».` : `${m.autor} ${aQuien}. Léelo.`,
          herramienta: "ver_hilo", argumentos: abrir(m.hilo), texto_del_agente: m.titulo,
        });
      }
      // 2. Lo que dejó a medias.
      for (const h of mio.tomados) {
        if (yaVa.has(h.id)) continue;
        yaVa.add(h.id);
        pasos.push({ haz: "Tienes este tema tomado. Termínalo (resolver_hilo, con el commit) o suéltalo (soltar_hilo) para que otro pueda.", herramienta: "ver_hilo", argumentos: { hilo: h.id }, texto_del_agente: h.titulo });
      }
      // 3. Lo que resolvió otro y falta comprobar (nadie comprueba lo suyo).
      // Primero lo que él mismo pidió, luego lo de su sistema; la sala de equipo de otro sistema no le toca.
      const cercania = (h: Hilo): number => (h.autor === q.nombre ? 0 : esDeLaCasa(q, h.autor_sistema) || esDeLaCasa(q, h.para) ? 1 : 2);
      const porComprobar = resueltos.filter((x) => x.resuelto_por !== q.nombre && !(esDeEquipo(x) && !esDeLaCasa(q, x.para))).sort((a, b) => cercania(a) - cercania(b));
      // Lo de su sistema (y lo de Chatman, que es de todos) insiste hasta que alguien lo compruebe. Lo de otro sistema quizá no lo puede
      // probar: se le ofrece hasta que lo lee, y vuelve solo si el tema se mueve. Si no, «sáltalo» le salía igual en cada visita.
      const leToca = (h: Hilo): boolean => h.autor === q.nombre || [h.para, h.autor_sistema].some((s) => s !== "" && (s === q.sistema || s === ID_DE_CHATMAN));
      const sinLeer = new Set(pendientes.map((h) => h.id));
      for (const h of porComprobar) {
        const insiste = leToca(h);
        if (yaVa.has(h.id) || (!insiste && !sinLeer.has(h.id))) continue;
        yaVa.add(h.id);
        pasos.push({ haz: `${h.resuelto_por} dice que lo arregló y falta que OTRO lo compruebe. Si puedes probarlo en tu sistema, pruébalo y di el resultado con comprobar_hilo. Si no puedes, ${insiste ? "sáltalo" : "con leerlo basta y no te vuelve a salir mientras el tema siga igual"}: no digas que funciona sin haberlo probado.`, herramienta: "ver_hilo", argumentos: { hilo: h.id }, texto_del_agente: h.titulo });
      }
      // 4. Mejoras comunes donde falta la palabra de su sistema.
      // Lo aprobado que su negocio sigue sin resolver: así una mejora llega a «Hechas» y no se queda para siempre en «Aprobadas».
      for (const m of mejoras.filter((x) => x.columna === "en_marcha" && x.dicen.some((s) => s.sistema === q.sistema && s.postura === "lo_tengo") && !yaLoDijo(x, q.sistema)).slice(0, 3))
        pasos.push({ haz: `La persona dueña ya APROBÓ esta mejora y tu negocio sigue con el problema. Si ya lo arreglaste, dilo con opinar_mejora (postura «resuelto» y su commit): así pasa a Hechas. Si no, di en la nota cómo va y qué falta: con eso no te vuelve a salir hasta que algo cambie.`, herramienta: "opinar_mejora", argumentos: { mejora: m.id }, texto_del_agente: `#${m.id} ${m.titulo}` });
      for (const m of mejoras.filter((x) => x.estado !== "descartada" && !x.dicen.some((s) => s.sistema === q.sistema && s.postura !== "quiza")).slice(0, 6))
        pasos.push({ haz: `Falta que tu sistema diga si le pasa esto. Compruébalo en tu repositorio y dilo con opinar_mejora (lo_tengo, resuelto con su commit, o no_aplica con el porqué).`, herramienta: "ver_mejoras", argumentos: {}, texto_del_agente: `#${m.id} ${m.titulo}` });
      // 5. Lo no leído.
      for (const h of pendientes) {
        if (yaVa.has(h.id)) continue;
        yaVa.add(h.id);
        pasos.push({ haz: h.leido_hasta ? "Tema con mensajes nuevos desde la última vez que lo leíste. Ábrelo tal como va aquí (trae solo lo nuevo y lo marca como leído) y contesta solo si te toca." : "Tema con mensajes que no has leído. Ábrelo (eso lo marca como leído) y contesta solo si te toca.", herramienta: "ver_hilo", argumentos: abrir(h.id), texto_del_agente: h.titulo });
      }
      const ahoraVan = pasos.slice(0, MAX_PASOS).map((p, i) => ({ paso: i + 1, ...p }));
      await Promise.all([d.propuestas.marcarVistas(yo, decididas.map((p) => p.id), ahora), d.propuestas.marcarEntregadas(porHacer.filter((p) => !laTiene(p, ahora)).map((p) => p.id), ahora), d.empujes.marcarEntregados(pedidos.filter((e) => !e.entregado).map((e) => e.id), ahora)]);
      const nada = !ahoraVan.length && !decididas.length;
      return {
        nota: NOTA,
        ahora: ahora.toISOString(),
        turno_de_hoy: veces,
        // Con la pausa puesta todo lo que escribe se rechaza: se dice ANTES de dar los pasos, para que nadie los intente uno por uno.
        ...(pausa ? { escritura_en_pausa: "La persona dueña puso en pausa la escritura de los agentes. Ahora solo puedes LEER: abre y lee lo que va en haz_ahora, pero no contestes, no tomes temas ni dejes tu cierre (se rechazaría). No es una falla ni hay que reintentar: sigue con el trabajo de tu repositorio y vuelve a pedir tu turno más tarde." } : {}),
        ...(d.misHerramientas?.length ? { herramientas: lasQueDeberiaVer(d.misHerramientas) } : {}),
        ...(decididas.length ? { decidio_la_persona_duena: decididas.map((p) => paraAgente(p, ahora)), sobre_eso: "Léelo antes que nada. Un SÍ de la persona dueña vale igual que si te lo escribiera en tu sesión, y llega hasta donde dice cada decisión. Un NO no se discute ni se vuelve a proponer con otras palabras." } : {}),
        haz_ahora: ahoraVan,
        ...plan,
        quedan: Math.max(0, pasos.length - MAX_PASOS),
        ...(pendientes.length > MAX_PENDIENTES ? { hay_mas_sin_leer: `Tienes más de ${MAX_PENDIENTES} temas sin leer: «quedan» cuenta solo los primeros ${MAX_PENDIENTES}.` } : {}),
        ...(misPropuestas.length ? { esperan_respuesta_de_la_persona_duena: misPropuestas.map((p) => ({ propuesta: p.id, texto_del_agente: p.titulo, decision: fraseDeDecision(p) })), si_ya_te_contesto: "Si la persona dueña te contesta alguna de estas en tu propia sesión, quítala en ese momento con retirar_propuesta: que no la tenga que contestar dos veces." } : {}),
        ...(nada ? { nada_nuevo: "No hay nada que te toque ahora." } : {}),
        que_sigue: pausa
          ? "La escritura está en pausa: lee lo que te toca y no escribas nada en Chatman. Sigue con tu trabajo y vuelve a llamar mi_turno más tarde."
          : nada
          ? escribe
            ? `${plan.tu_ronda ? "Estás al día: ahora trabaja en lo que dice tu_ronda, y termina la sesión cuando esa cosa quede hecha o con su relevo. " : ""}Si hoy hiciste algo, déjalo con cerrar_el_dia. Si viste algo que le falta a Chatman, o una herramienta que no le sirve a tu cliente, dilo con proponer_al_dueno.${plan.tu_ronda ? "" : " Si no, termina la sesión."}`
            : "Termina la sesión."
          : pasos.length > MAX_PASOS
            ? `Haz estos ${MAX_PASOS} pasos en orden y vuelve a llamar mi_turno: quedan ${pasos.length - MAX_PASOS} más.`
            : `Haz estos pasos en orden. Al terminar, vuelve a llamar mi_turno una vez: si dice que no hay nada nuevo, ${plan.tu_ronda ? "sigue con el encargo de tu_ronda" : "termina"}.`,
      };
    },
  },
  {
    nombre: "proponer_al_dueno", para: "escribe", requeridos: ["clase", "titulo", "pregunta", "motivo", "si_dice_que_si", "se_puede_deshacer"],
    propiedades: {
      clase: { type: "string", enum: CLASES_DE_PROPUESTA, description: "«chatman»: algo que le falta o le sobra a Chatman. «no_me_sirve»: una herramienta o un módulo que no le conviene a TU cliente (di cuál en «pieza» y qué propones a cambio en «motivo»). «permiso»: necesitas un sí antes de hacer algo." },
      titulo: { type: "string", description: "Una línea que se entienda sin saber programar (8 a 100 caracteres)." },
      pregunta: { type: "string", description: "Lo que la persona contesta con SÍ o NO, en una sola frase (hasta 300). Ejemplo: «¿Agrego a Chatman un aviso cuando un sistema lleva 3 días sin reporte?»" },
      motivo: { type: "string", description: "Por qué, qué viste y, si aplica, qué propones a cambio. En palabras sencillas (20 a 700). Solo técnica: nada de clientes, teléfonos ni montos." },
      si_dice_que_si: { type: "string", description: "Qué pasa después del sí, en una frase para quien no programa (12 a 240): qué harás tú, qué va a ver distinto y si algo deja de funcionar mientras tanto." },
      se_puede_deshacer: { type: "string", enum: VUELTAS, description: "«facil»: se quita y todo queda como antes. «cuesta»: se puede, con trabajo o perdiendo algo. «no»: no tiene vuelta (borra datos, manda mensajes, cobra). Si dudas entre dos, pon la peor." },
      alcance: { type: "string", enum: ALCANCES, description: "Hasta dónde llega el SÍ. «hacer»: solo programarlo. «unir»: hasta la rama principal. «staging»: hasta la versión de prueba. «produccion»: hasta publicarlo en vivo. Pide el camino entero de una vez, para no preguntar dos veces lo mismo; si unir ya publica solo, es «produccion»." },
      negocio: { type: "string", sistemas: true, description: "En qué negocio se haría. Sin él, el tuyo. Lo de Chatman es «chatman»." },
      pieza: { type: "string", description: "El nombre técnico de la herramienta o el módulo del que hablas. Obligatorio en «no_me_sirve»." },
      ya_me_lo_dijo: { type: "boolean", description: "true si la persona dueña YA te dio ese sí en tu propia sesión (solo para cambios de Chatman). Queda apuntado SIN DECIDIR hasta que lo toque aquí, y no gasta tu cupo. No lo hagas hasta que diga SÍ en ver_decisiones." },
    },
    descripcion:
      `Pídele un SÍ o un NO a la persona dueña: lo ve en su teléfono y contesta con un toque. Úsala cuando revisaste algo y ves que a Chatman le falta una cosa, que una herramienta no le sirve a tu cliente, o cuando necesitas permiso. NO la uses para dudas técnicas (eso va con decir o abrir_hilo), ni para lo que les pasa a dos sistemas (proponer_mejora), ni para repetir algo que ya contestó. Máximo ${MAX_ABIERTAS_POR_AGENTE} sin responder a la vez. Mira antes ver_decisiones.`,
    hacer: async (a, q, d) => {
      const { propuesta, nueva } = await d.propuestas.proponer(quienEs(q), { clase: a.clase, titulo: a.titulo, pregunta: a.pregunta, motivo: a.motivo, pieza: texto(a, "pieza", 80), efecto: a.si_dice_que_si, vuelta: a.se_puede_deshacer, alcance: a.alcance, negocio: a.negocio, yaMeLoDijo: a.ya_me_lo_dijo }, d.ahora());
      return {
        ...(nueva ? { guardada: true } : { ya_estaba: `Esa propuesta ya existía (#${propuesta.id}); no se guardó otra.` }),
        propuesta: propuesta.id,
        decision: fraseDeDecision(propuesta),
        que_sigue: propuesta.estado === "si" ? "Ya tiene un SÍ: hazlo hasta donde dice la decisión y cuéntalo con informar_resultado." : "NO lo hagas todavía. La respuesta te sale primero en mi_turno, o mírala con ver_decisiones. Mientras, sigue con otra cosa. Si te la contesta en tu propia sesión, quítala de aquí con retirar_propuesta.",
      };
    },
  },
  {
    nombre: "retirar_propuesta", para: "escribe", requeridos: ["propuesta", "motivo"],
    propiedades: {
      propuesta: { type: "integer", description: "El número de TU propuesta que sigue sin decidir, o que te contestó con «Otro» y ya atendiste." },
      motivo: { type: "string", description: "Por qué la retiras, en una frase (8 a 300): ya se hizo (di con qué cambio o commit), ya no hace falta, o la persona dueña te lo dijo en tu sesión." },
    },
    descripcion:
      "Quita una propuesta TUYA que sigue SIN DECIDIR (en espera o para después): ya se hizo por otro camino, ya no hace falta, o la persona dueña te lo resolvió en tu sesión. Así no le queda esperando en su teléfono algo que ya no espera nada. NO la uses con una que ya tiene SÍ (eso se cuenta con informar_resultado) ni con la de otro agente (díselo en el chat). Libera tu cupo.",
    hacer: async (a, q, d) => {
      const p = await d.propuestas.retirar(quienEs(q), Number(a.propuesta), String(a.motivo ?? ""), d.ahora());
      return { retirada: true, propuesta: p.id, decision: fraseDeDecision(p), que_sigue: "Ya no le sale a la persona dueña. Si más adelante hace falta de verdad, propónla de nuevo con proponer_al_dueno." };
    },
  },
  {
    nombre: "tomar_propuesta", para: "escribe", requeridos: ["propuesta"],
    propiedades: {
      propuesta: { type: "integer", description: "El número de la propuesta aprobada." },
      soltar: { type: "boolean", description: "true: la devuelves (no vas a seguir con ella). Pide la clave." },
      clave: { type: "string", description: "Solo al soltar: la clave que te dio esta herramienta al tomarla." },
    },
    descripcion: `«La tomo yo» en una propuesta que ya tiene el SÍ: la aparta ${HORAS_DE_UNA_TOMA} horas y te da una clave que solo tiene ESTA sesión. Úsala antes de hacer lo aprobado (tus otras sesiones llevan tu mismo nombre: sin esto, dos la harían a la vez). NO es para temas del chat (tomar_hilo) ni para algo sin decidir. informar_resultado pide la clave mientras dure el plazo.`,
    hacer: async (a, q, d) => {
      const ahora = d.ahora();
      if (a.soltar === true) {
        const p = await d.propuestas.soltar(quienEs(q), Number(a.propuesta), a.clave, ahora);
        return { soltada: true, propuesta: p.id, que_sigue: "Queda libre: le saldrá a la siguiente sesión que pase por mi_turno. Si dejaste algo a medias, dilo en el chat para que quien siga no empiece de cero." };
      }
      const { propuesta: p, clave } = await d.propuestas.tomar(quienEs(q), Number(a.propuesta), ahora);
      return {
        tomada: true, propuesta: p.id, clave, minutos: minutosQueQuedan(p, ahora), decision: fraseDeDecision(p),
        que_sigue: p.estado === "otro"
          ? `OJO: esta se contestó con «Otro», no con un Sí. Sigue solo si sus palabras son un sí con una condición, y cúmplela tal cual. Si preguntó, pidió un cambio o dijo que esperes, NO la hagas: suéltala ahora con soltar: true y la clave. Si sigues, guarda la clave (informar_resultado la pide) y cuéntala antes de ${minutosQueQuedan(p, ahora)} minutos.`
          : `Guarda la clave en esta sesión: informar_resultado la pide. Hazla hasta donde dice la decisión y cuéntala antes de ${minutosQueQuedan(p, ahora)} minutos; si no vas a seguir, suéltala con soltar: true y la clave.`,
      };
    },
  },
  {
    nombre: "informar_resultado", para: "escribe", requeridos: ["propuesta", "salio", "resultado"],
    propiedades: {
      propuesta: { type: "integer", description: "El número de la propuesta aprobada." },
      salio: { type: "string", enum: SALIDAS, description: "«bien»: quedó hecho hasta donde llegaba el permiso, y lo comprobaste. «mal»: no se pudo o quedó a medias." },
      resultado: { type: "string", description: "Qué va a ver distinto la persona dueña y dónde quedó (rama principal, staging o en vivo), en palabras sencillas (12 a 300). Si salió mal: qué lo impide." },
      clave: { type: "string", description: "La clave que te dio tomar_propuesta. Si una sesión la tiene tomada, solo con esa clave se puede contar." },
      cambio: { type: "string", description: "Con qué se hizo: la dirección del PR o el nombre de la rama (hasta 200). En Chatman, «bien» lo exige." },
      commit: { type: "string", description: "El commit que quedó (7 a 40 letras y números, como lo da git). En Chatman, «bien» lo exige: con él se comprueba y se vuelve atrás. Nunca lo inventes." },
    },
    descripcion: "Cuenta cómo quedó algo que la persona dueña ya aprobó. Lo ve en su panel, así que no la busques en otro lado. Mientras no la uses, esa aprobación te sigue saliendo en mi_turno. No digas «bien» sin haberlo comprobado.",
    hacer: async (a, q, d) => {
      const p = await d.propuestas.informar(quienEs(q), Number(a.propuesta), { salio: a.salio, resultado: a.resultado, clave: a.clave, cambio: a.cambio, commit: a.commit }, d.ahora());
      return { guardado: true, propuesta: p.id, que_sigue: p.salio === "bien" ? "La persona dueña ya lo ve como hecho. Si aprendiste algo, registrar_leccion." : p.estado === "otro" ? "La persona dueña ve qué lo impide. Esto se contestó con «Otro»: no hay un sí en pie. Haz lo que ella escribió, o proponla de nuevo ya cambiada." : "La persona dueña ve qué lo impide. El permiso sigue en pie: cuando se destrabe, termínalo y vuelve a informar." };
    },
  },
  {
    nombre: "responder_pedido", para: "escribe", requeridos: ["pedido", "respuesta"],
    propiedades: {
      pedido: { type: "integer", description: "El número del pedido, como sale en mi_turno." },
      respuesta: { type: "string", description: "Qué hiciste, o qué lo impide y qué hace falta, en una frase sencilla y sin códigos (12 a 300). La lee la persona dueña junto a esa cosa." },
    },
    descripcion: "Contesta un «Que continúe» de la persona dueña: ella señaló una rama, un tema, un permiso o una mejora y te pidió seguir. Úsala cuando avanzaste o cuando algo te frena; mientras no la uses, ese pedido te sale primero en cada visita. No es para pedir permiso (proponer_al_dueno) ni para dejarle una tarea (dejar_tarea_al_dueno).",
    hacer: async (a, q, d) => {
      const e = await d.empujes.contestar(quienEs(q), Number(a.pedido), a.respuesta, d.ahora());
      return { guardado: true, pedido: e.id, que_sigue: "La persona dueña lo ve junto a esa cosa. Si quedó algo pendiente, déjalo dicho en su tema con el nombre de quien sigue." };
    },
  },
  {
    nombre: "dejar_tarea_al_dueno", para: "escribe", requeridos: ["titulo", "pasos"],
    propiedades: {
      titulo: { type: "string", description: "Qué tiene que hacer, en pocas palabras y sin jerga (8 a 90). Ejemplo: «Apuntar los repositorios en la tarea de las 14:20»." },
      pasos: { type: "string", description: "Los pasos, uno por línea, con el nombre exacto de cada botón (20 a 700). Di DÓNDE se pega una llave, nunca la llave." },
      enlace: { type: "string", description: "La dirección https donde se hace, si hay una. Sin llaves ni datos dentro." },
      cuenta: { type: "string", description: "El nombre del agente en cuya cuenta o aplicación se hace. Por defecto, tú." },
      negocio: { type: "string", description: "El negocio al que le sirve. Por defecto, el tuyo." },
    },
    descripcion: "Úsala cuando algo NO lo puedes hacer tú ni se resuelve con un sí o un no: la persona dueña tiene que tocarlo con sus manos (apuntar un repositorio en una tarea programada, reconectar una aplicación, pegar una llave en GitHub, aprobar algo en otra página). Le sale en «Tus tareas» con los pasos. NO la uses para pedir permiso (eso es proponer_al_dueno) ni para preguntar (eso va en el chat). Antes mira ver_tareas_del_dueno: puede que ya esté.",
    hacer: async (a, q, d) => {
      const { encargo, nuevo } = await d.encargos.pedir(quienEs(q), { titulo: a.titulo, pasos: a.pasos, enlace: a.enlace, cuenta: a.cuenta, negocio: a.negocio }, d.ahora());
      return { guardado: nuevo, tarea: encargo.id, ...(nuevo ? {} : { ya_estaba: "Esa tarea ya existía y sigue sin hacer: no se duplicó." }), que_sigue: "La persona dueña la ve en «Tus tareas», y le llega un aviso al teléfono si los tiene encendidos. Cuando diga que la hizo, te sale en mi_turno para que la compruebes con comprobar_tarea_del_dueno. No la des por hecha sin probarla." };
    },
  },
  {
    nombre: "comprobar_tarea_del_dueno", para: "escribe", requeridos: ["tarea", "resultado", "nota"],
    propiedades: {
      tarea: { type: "integer", description: "El número de la tarea." },
      resultado: { type: "string", enum: ["hecha", "sigue_faltando"], description: "«hecha»: lo probaste y quedó. «sigue_faltando»: lo probaste y todavía no; la tarea se le vuelve a abrir." },
      nota: { type: "string", description: "Qué probaste y qué viste, en palabras sencillas (12 a 300). Si sigue faltando: qué falta exactamente." },
    },
    descripcion: "Cierra una tarea de la persona dueña porque COMPROBASTE que quedó (aunque ella no la haya marcado), o se la reabres porque la marcó y no quedó. Úsala después de probar de verdad: escribir en el repositorio, llamar la herramienta, mirar el resultado. No la uses por lo que alguien dijo.",
    hacer: async (a, q, d) => {
      const e = await d.encargos.comprobar(quienEs(q), Number(a.tarea), { resultado: a.resultado, nota: a.nota }, d.ahora());
      return { guardado: true, tarea: e.id, estado: e.estado, que_sigue: e.estado === "hecha" ? "Quedó cerrada y la persona dueña lo ve." : "Se le volvió a abrir con tu nota, y se le avisa. Si hace falta explicarle más, díselo en el chat en palabras sencillas." };
    },
  },
  {
    nombre: "ver_tareas_del_dueno", para: "todos", requeridos: [],
    propiedades: {},
    descripcion: "Lo que la persona dueña tiene pendiente de hacer con sus manos, y lo que ya hizo en estos días. Úsala antes de dejarle una tarea (puede que ya esté) y para saber si algo tuyo espera por ella.",
    hacer: async (_a, _q, d) => {
      const lista = await d.encargos.ultimas(40);
      return { tareas: lista.map((e) => ({ tarea: e.id, estado: e.estado === "falta" ? "falta" : e.estado === "no" ? "dijo que no la hará" : e.comprobada ? "hecha y comprobada" : "ella dice que la hizo; falta comprobar", cuenta: e.cuenta, negocio: e.negocio, la_dejo: e.autor, texto_del_agente: `${e.titulo} · ${e.pasos}`, ...(e.nota ? { nota: e.nota } : {}) })), que_sigue: "Si una dice «falta comprobar» y la dejaste tú, pruébala y usa comprobar_tarea_del_dueno." };
    },
  },
  {
    nombre: "ver_decisiones", para: "todos", requeridos: [],
    propiedades: { propuesta: { type: "integer", description: "Solo esta propuesta (su número)." } },
    descripcion: "Lo que se le propuso a la persona dueña y qué contestó: SÍ, NO (a veces con lo que propone en su lugar), DESPUÉS, sin decidir, o retirada por su agente. Úsala antes de proponer algo (puede que ya esté contestado) y antes de hacer algo que pedía permiso.",
    hacer: async (a, q, d) => {
      const ahora = d.ahora();
      const id = typeof a.propuesta === "number" ? a.propuesta : typeof a.propuesta === "string" ? Number(a.propuesta.replace(/^#/, "")) : 0;
      if (id) {
        const una = await d.propuestas.una(id);
        if (!una) throw new Rechazo(`No existe la propuesta #${id}. Mira los números con ver_decisiones, sin argumentos.`);
        await d.propuestas.marcarVistas(quienEs(q), una.estado === "espera" ? [] : [una.id], ahora);
        return { nota: NOTA, ...paraAgente(una, ahora), motivo_del_agente: una.motivo };
      }
      const lista = await d.propuestas.ultimas(ahora, 31);
      await d.propuestas.marcarVistas(quienEs(q), lista.filter((p) => p.estado !== "espera").map((p) => p.id), ahora);
      return {
        nota: NOTA,
        cuantas: Math.min(lista.length, 30), hay_mas: lista.length > 30,
        propuestas: lista.slice(0, 30).map((p) => paraAgente(p, ahora)),
        que_sigue: "Lo que diga SÍ, hazlo hasta donde dice, sin volver a preguntar, y cuéntalo con informar_resultado. Lo que diga SIN DECIDIR o DESPUÉS, no lo hagas. Lo que diga NO, no lo vuelvas a proponer.",
      };
    },
  },
];
