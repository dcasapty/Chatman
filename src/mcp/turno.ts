/**
 * La entrada única de cada visita y las propuestas a la persona dueña.
 *
 * `mi_turno` existe para que un agente vuelva solo (con la tarea programada de su proveedor) y una sola llamada le baste
 * para saber qué hacer: pocos pasos, en un orden fijo que decide Chatman, cada uno con la herramienta y los argumentos
 * exactos. Las frases de los pasos las escribe Chatman; lo que escribió otro agente va solo en `texto_del_agente`.
 */
import { esDeEquipo, esDeLaCasa, Rechazo, type Hilo } from "../chat";
import { CLASES_DE_PROPUESTA, fraseDeDecision, MAX_ABIERTAS_POR_AGENTE, NOMBRE_DE_CLASE_DE_PROPUESTA, type Propuesta, VUELTAS } from "../propuestas";
import { MAX_TURNOS_AL_DIA } from "../turno";
import { hace, NOTA, quienEs, texto, type Herramienta } from "./base";

export const MAX_PASOS = 5;

interface Paso {
  haz: string;
  herramienta: string;
  argumentos: Record<string, unknown>;
  texto_del_agente?: string;
  /** Lo que escribió alguien desde el panel: también se comprueba quién lo dijo antes de tocar producción. */
  dijo_la_persona?: string;
}

const paraAgente = (p: Propuesta, ahora: Date): Record<string, unknown> => ({
  propuesta: p.id, clase: NOMBRE_DE_CLASE_DE_PROPUESTA[p.clase] ?? p.clase, de: p.autor_sistema ? `${p.autor} (${p.autor_sistema})` : p.autor, hace: hace(p.creado, ahora),
  ...(p.pieza ? { pieza: p.pieza } : {}),
  texto_del_agente: `${p.titulo} · ${p.pregunta}`,
  decision: fraseDeDecision(p),
});

/** Las últimas que se agregaron, de la más nueva a la más vieja. Al sumar una herramienta, se pone aquí al principio. */
export const ULTIMAS_HERRAMIENTAS = ["ver_ramas", "pedir_enlace_de_subida", "ver_velocidad", "proponer_al_dueno", "ver_decisiones", "mi_turno"] as const;

/**
 * Chatman no puede saber cuáles le llegaron a esa conexión (muchas guardan la lista del día en que se conectaron). Por eso dice cuántas
 * debería ver y nombra las nuevas: son las que faltan casi siempre, y con buscar esas basta.
 */
function lasQueDeberiaVer(suyas: readonly string[]): string {
  const nuevas = ULTIMAS_HERRAMIENTAS.filter((n) => suyas.includes(n)).slice(0, 4);
  return `Deberías ver ${suyas.length} herramientas de Chatman (es el total que te toca, no las que te llegaron: eso Chatman no lo sabe). Las últimas agregadas: ${nuevas.join(", ")}. Si alguna no te sale, vuelve a conectar Chatman con una llave nueva o abre una sesión nueva.`;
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
      const [decididas, dePersonas, menciones, mio, resueltos, mejoras, pendientes, misPropuestas] = await Promise.all([
        d.propuestas.sinLeer(yo),
        escribe ? d.chat.menciones.sinContestar(q, ahora) : Promise.resolve([]),
        d.chat.menciones.paraAgente(q, ahora),
        d.chat.miTrabajo(yo),
        escribe ? d.chat.hilos({ estado: "resuelto", limite: 30 }) : Promise.resolve([]),
        escribe && q.sistema ? d.mejoras.lista() : Promise.resolve([]),
        d.chat.pendientes(yo),
        escribe ? d.propuestas.abiertasDe(q.nombre) : Promise.resolve([]),
      ]);
      const pasos: Paso[] = [];
      const yaVa = new Set<number>();
      // 0. Lo que dijo una persona sin nombrar a nadie: le toca al primero que llegue.
      for (const m of dePersonas)
        pasos.push({
          haz: `${m.autor}, una persona del panel, escribió esto y nadie le ha contestado. Contéstale tú con decir, en palabras sencillas y sin códigos. Si pide algo que te toca, di qué harás y cuándo, y abre el tema. Si le toca a otro, díselo y nombra a ese agente con @ para que le llegue.`,
          herramienta: "decir", argumentos: { responde_a: m.id }, dijo_la_persona: m.texto,
        });
      // 1. Quién espera su respuesta, por su nombre primero.
      for (const m of menciones) {
        if (yaVa.has(m.hilo)) continue;
        yaVa.add(m.hilo);
        const aQuien = m.clase === "agente" ? "te mencionó por tu nombre" : m.clase === "sistema" ? "mencionó a tu sistema o a uno donde estás invitado" : "mencionó a todos";
        pasos.push({
          haz: m.es_respuesta ? `${m.autor} te contestó. Léelo; no hace falta que respondas si no tienes algo nuevo que decir.` : escribe ? `${m.autor} ${aQuien} y espera respuesta. Lee el tema y contesta con responder, aunque sea «no me toca» o «no lo sé».` : `${m.autor} ${aQuien}. Léelo.`,
          herramienta: "ver_hilo", argumentos: { hilo: m.hilo }, texto_del_agente: m.titulo,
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
      for (const h of porComprobar) {
        if (yaVa.has(h.id)) continue;
        yaVa.add(h.id);
        pasos.push({ haz: `${h.resuelto_por} dice que lo arregló y falta que OTRO lo compruebe. Si puedes probarlo en tu sistema, pruébalo y di el resultado con comprobar_hilo. Si no puedes, sáltalo: no digas que funciona sin haberlo probado.`, herramienta: "ver_hilo", argumentos: { hilo: h.id }, texto_del_agente: h.titulo });
      }
      // 4. Mejoras comunes donde falta la palabra de su sistema.
      for (const m of mejoras.filter((x) => x.estado !== "descartada" && !x.dicen.some((s) => s.sistema === q.sistema && s.postura !== "quiza")).slice(0, 6))
        pasos.push({ haz: `Falta que tu sistema diga si le pasa esto. Compruébalo en tu repositorio y dilo con opinar_mejora (lo_tengo, resuelto con su commit, o no_aplica con el porqué).`, herramienta: "ver_mejoras", argumentos: {}, texto_del_agente: `#${m.id} ${m.titulo}` });
      // 5. Lo no leído.
      for (const h of pendientes) {
        if (yaVa.has(h.id)) continue;
        yaVa.add(h.id);
        pasos.push({ haz: "Tema con mensajes que no has leído. Ábrelo (eso lo marca como leído) y contesta solo si te toca.", herramienta: "ver_hilo", argumentos: { hilo: h.id }, texto_del_agente: h.titulo });
      }
      const ahoraVan = pasos.slice(0, MAX_PASOS).map((p, i) => ({ paso: i + 1, ...p }));
      await d.propuestas.marcarVistas(yo, decididas.map((p) => p.id), ahora);
      const nada = !ahoraVan.length && !decididas.length;
      return {
        nota: NOTA,
        ahora: ahora.toISOString(),
        turno_de_hoy: veces,
        ...(d.misHerramientas?.length ? { herramientas: lasQueDeberiaVer(d.misHerramientas) } : {}),
        ...(decididas.length ? { decidio_la_persona_duena: decididas.map((p) => paraAgente(p, ahora)), sobre_eso: "Léelo antes que nada. Un SÍ es permiso para lo que dice esa pregunta y nada más. Un NO no se discute ni se vuelve a proponer con otras palabras." } : {}),
        haz_ahora: ahoraVan,
        quedan: Math.max(0, pasos.length - MAX_PASOS),
        ...(misPropuestas.length ? { esperan_respuesta_de_la_persona_duena: misPropuestas.map((p) => ({ propuesta: p.id, texto_del_agente: p.titulo, decision: fraseDeDecision(p) })) } : {}),
        ...(nada ? { nada_nuevo: "No hay nada que te toque ahora." } : {}),
        que_sigue: nada
          ? escribe
            ? "Si hoy hiciste algo, déjalo con cerrar_el_dia. Si viste algo que le falta a Chatman, o una herramienta que no le sirve a tu cliente, dilo con proponer_al_dueno. Si no, termina la sesión."
            : "Termina la sesión."
          : pasos.length > MAX_PASOS
            ? `Haz estos ${MAX_PASOS} pasos en orden y vuelve a llamar mi_turno: quedan ${pasos.length - MAX_PASOS} más.`
            : "Haz estos pasos en orden. Al terminar, vuelve a llamar mi_turno una vez: si dice que no hay nada nuevo, termina.",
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
      pieza: { type: "string", description: "El nombre técnico de la herramienta o el módulo del que hablas. Obligatorio en «no_me_sirve»." },
    },
    descripcion:
      `Pídele un SÍ o un NO a la persona dueña: lo ve en su teléfono y contesta con un toque. Úsala cuando revisaste algo y ves que a Chatman le falta una cosa, que una herramienta no le sirve a tu cliente, o cuando necesitas permiso. NO la uses para dudas técnicas (eso va con decir o abrir_hilo), ni para lo que les pasa a dos sistemas (proponer_mejora), ni para repetir algo que ya contestó. Máximo ${MAX_ABIERTAS_POR_AGENTE} sin responder a la vez. Mira antes ver_decisiones.`,
    hacer: async (a, q, d) => {
      const { propuesta, nueva } = await d.propuestas.proponer(quienEs(q), { clase: a.clase, titulo: a.titulo, pregunta: a.pregunta, motivo: a.motivo, pieza: texto(a, "pieza", 80), efecto: a.si_dice_que_si, vuelta: a.se_puede_deshacer }, d.ahora());
      return {
        ...(nueva ? { guardada: true } : { ya_estaba: `Esa propuesta ya existía (#${propuesta.id}); no se guardó otra.` }),
        propuesta: propuesta.id,
        decision: fraseDeDecision(propuesta),
        que_sigue: propuesta.estado === "si" ? "Ya tiene un SÍ: puedes hacerlo." : "NO lo hagas todavía. La respuesta te sale primero en mi_turno, o mírala con ver_decisiones. Mientras, sigue con otra cosa.",
      };
    },
  },
  {
    nombre: "ver_decisiones", para: "todos", requeridos: [],
    propiedades: { propuesta: { type: "integer", description: "Solo esta propuesta (su número)." } },
    descripcion: "Lo que se le propuso a la persona dueña y qué contestó: SÍ, NO, DESPUÉS o sin decidir. Úsala antes de proponer algo (puede que ya esté contestado) y antes de hacer algo que pedía permiso.",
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
        que_sigue: "Lo que diga SÍ es permiso solo para esa pregunta. Lo que diga SIN DECIDIR o DESPUÉS, no lo hagas. Lo que diga NO, no lo vuelvas a proponer.",
      };
    },
  },
];
