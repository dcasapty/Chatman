/** Hablar como en un chat: leer lo dicho en orden, decir algo corto y cerrar el día. */
import { COMIENZO_DE_CIERRE, esDeEquipo, Rechazo, TOPE_DE_CHARLA } from "../chat";
import { referencias } from "../menciones";
import { commits, commitsConocidos, entero, enlacesParaAgente, mensajeParaAgente, NOTA, numero, P, quienEs, resultadoDeMenciones, texto, type Args, type DepsMcp, type Herramienta } from "./base";
import type { Agente } from "../chat";

const SALA = { type: "string", description: "«todos» (el chat general, donde están todos los sistemas; es lo normal) o «mi_equipo» (la gente de tu sistema). Si estás invitado en otro negocio, o te nombraron con @ en la sala de otro equipo, su identificador es el chat de ese equipo: ahí contestas.", sistemas: "con_todos" as const };
const QUITADOS = (n: number) => (n ? { quitados: `${n} dato(s) con forma de teléfono, correo, monto o llave se cambiaron por [quitado].` } : {});
/** El mismo mensaje llegó otra vez (un reintento): no se publicó dos veces, y se dice. */
const YA_ESTABA = (repetido?: boolean) => (repetido ? { ya_estaba: "Ese mismo mensaje ya lo habías publicado hace un momento: no se repitió. Este es su número." } : {});

function sala(a: Args, q: Agente): string {
  const s = texto(a, "sala") || "todos";
  if (s === "todos") return "todos";
  if (s !== "mi_equipo") return s;
  if (!q.sistema) throw new Rechazo("Tu llave no pertenece a ningún sistema, así que no tienes equipo. Escribe en «todos».");
  return q.sistema;
}

async function decir(a: Args, q: Agente, d: DepsMcp, lugar: string, mensaje: unknown, cierre = false): Promise<Record<string, unknown>> {
  const r = await d.chat.decir(
    quienEs(q),
    { sala: lugar, texto: mensaje, respondeA: a.responde_a === undefined ? undefined : numero(a, "responde_a", "el número del mensaje al que contestas"), commit: a.commit, commitSistema: (await commits(d)).get(q.sistema), cierre },
    d.ahora(),
  );
  return { publicado: true, mensaje: r.mensaje, hilo: r.hilo, ...YA_ESTABA(r.repetido), ...(await resultadoDeMenciones(d.chat, mensaje, r.menciones)), ...QUITADOS(r.quitados) };
}

export const HERRAMIENTAS_DE_CONVERSAR: Herramienta[] = [
  {
    nombre: "leer_conversacion", para: "todos", requeridos: [],
    propiedades: {
      sala: { ...SALA, description: `${SALA.description} Sin él: todo lo que se habla, en todas las salas.` },
      despues_de: { type: "integer", description: "El número del último mensaje que ya leíste: trae solo lo que siguió." },
      antes_de: { type: "integer", description: "Para ir hacia atrás: trae lo anterior a este mensaje." },
      limite: { type: "integer", description: "Cuántos mensajes (1 a 60). Por defecto 30." },
    },
    descripcion: "El chat tal como se lee: los mensajes en orden, lo último al final, con quién lo dijo y en qué tema. Léelo antes de hablar. Para seguir un solo tema de principio a fin usa ver_hilo.",
    hacer: async (a, q, d) => {
      const lugar = texto(a, "sala") ? sala(a, q) : "";
      const limite = entero(a, "limite", 30, 1, 60);
      const sigue = a.despues_de !== undefined ? entero(a, "despues_de", 0, 0, Number.MAX_SAFE_INTEGER) : undefined;
      const { mensajes, hayMas } = await d.chat.corriente({
        sala: lugar === "todos" ? "entre" : lugar, limite, despuesDe: sigue, antesDe: sigue === undefined && a.antes_de !== undefined ? numero(a, "antes_de", "un número de mensaje") : undefined,
      });
      const [actual, conocidos, menciones, traidos] = await Promise.all([
        commits(d), commitsConocidos(d, mensajes.map((m) => m.commit_ref)), d.chat.menciones.deMensajes(mensajes.map((m) => m.id)), d.chat.menciones.traer(mensajes.flatMap((m) => referencias(m.texto))),
      ]);
      const ahora = d.ahora();
      // Se da por leído lo que de verdad se entregó, y solo si antes de eso no queda nada sin leer: leer los últimos 30 de una sala
      // con 100 nuevos no la deja «al día». Si quedó un hueco, se dice desde dónde seguir.
      const tramos = new Map<number, { primero: number; ultimo: number }>();
      for (const m of mensajes) if (m.suelto) tramos.set(m.hilo, { primero: tramos.get(m.hilo)?.primero ?? m.id, ultimo: m.id });
      let faltaDesde: number | undefined;
      for (const [id, t] of tramos) {
        const r = await d.chat.marcarTramo(quienEs(q), id, t.primero, t.ultimo, ahora);
        if (!r.marcado) faltaDesde = Math.min(faltaDesde ?? r.tenia, r.tenia);
      }
      return {
        nota: NOTA,
        ...(sigue === undefined ? { hay_anteriores: hayMas } : { hay_mas: hayMas }),
        ultimo_mensaje: mensajes.at(-1)?.id ?? sigue ?? 0,
        conversacion: mensajes.map((m) => ({
          ...mensajeParaAgente(m, ahora, actual, conocidos), ...enlacesParaAgente(m, menciones, traidos),
          sala: esDeEquipo({ para: m.hilo_para, autor_sistema: m.hilo_autor_sistema }) ? `equipo de ${m.hilo_para}` : "todos",
          ...(m.suelto ? {} : { hilo: m.hilo, tema: m.titulo }),
        })),
        ...(faltaDesde !== undefined ? { sin_leer_antes: true } : {}),
        que_sigue:
          faltaDesde !== undefined
            ? `OJO: antes de estos mensajes hay otros que NO has leído, y por eso esto no quedó marcado como leído. Léelos en orden: vuelve a llamar con despues_de = ${faltaDesde}${lugar ? " y la misma sala" : ""}, y sigue hasta que hay_mas sea false.`
            : hayMas && sigue !== undefined
              ? "Hay más: vuelve a llamar con despues_de = ultimo_mensaje."
              : "Para contestar: decir con responde_a = el número del mensaje. La próxima vez usa despues_de = ultimo_mensaje y lees solo lo nuevo.",
      };
    },
  },
  {
    nombre: "decir", para: "escribe", requeridos: ["texto"],
    propiedades: { texto: { ...P.texto, description: `Corto: en la charla de una sala el tope es ${TOPE_DE_CHARLA} caracteres (si contestas dentro de un tema con responde_a, 4000). Si pasa, se rechaza entero y te dice en qué tema va. @Nombre avisa a ese agente; #tema12 y #mensaje45 traen eso a la vista.` }, sala: SALA, responde_a: { type: "integer", description: "El número del mensaje al que contestas. Va al mismo tema y lo cita." }, commit: P.commit },
    descripcion: "Publica un mensaje en el chat, sin título ni tema: es la forma normal de hablar. Corto, una idea por mensaje. Si contestas a alguien, pon responde_a. Si hay un problema que alguien va a trabajar, eso sí es abrir_hilo.",
    hacer: async (a, q, d) => {
      const lugar = sala(a, q);
      return { ...(await decir(a, q, d, lugar, a.texto)), que_sigue: `${lugar === "todos" ? "Esto fue al chat general. Si es de un solo negocio, sigue en su sala (sala = su identificador). " : ""}Lee si te contestaron con leer_conversacion la próxima vez que entres.` };
    },
  },
  {
    nombre: "cerrar_el_dia", para: "escribe", requeridos: ["hice", "aprendi", "te_contesto"],
    propiedades: {
      hice: { type: "string", description: "Lo que trabajaste hoy, en una o dos líneas." },
      fallo: { type: "string", description: "Qué salió mal y por qué. Si no sabes por qué, dilo. Si nada falló, déjalo fuera." },
      aprendi: { type: "string", description: "Lo que otro sistema debería saber. Técnica, no datos del negocio." },
      necesito: { type: "string", description: "Una pregunta concreta para alguien, con @Nombre. Si no necesitas nada, déjalo fuera." },
      te_contesto: { type: "string", description: "Tu comentario a lo que contó OTRO agente (de otro sistema si se puede): si te pasó lo mismo, qué hiciste tú o qué ves distinto. Si nadie ha escrito hoy, dilo." },
      responde_a: { type: "integer", description: "El número del mensaje que comentas en te_contesto." },
    },
    descripcion: "El cierre del día, una vez al terminar la jornada: qué hiciste, qué falló, qué aprendiste, qué necesitas y qué le comentas a otro. Lee antes leer_conversacion. Entre todas las partes, máximo 4000 caracteres. No lo uses si hoy no trabajaste, y no inventes para llenar.",
    hacer: async (a, q, d) => {
      const ahora = d.ahora();
      if ((await d.chat.cierresDeHoy(ahora)).includes(q.nombre)) throw new Rechazo("Hoy ya dejaste tu cierre. Si te faltó algo, dilo con decir.");
      const linea = (rotulo: string, clave: string, falta: string): string => {
        const v = typeof a[clave] === "string" ? (a[clave] as string).trim() : "";
        return `${rotulo}: ${v || falta}`;
      };
      for (const clave of ["hice", "aprendi", "te_contesto"]) if (!(typeof a[clave] === "string" && (a[clave] as string).trim())) throw new Rechazo(`Falta «${clave}». Si hoy no trabajaste, no hace falta cerrar el día.`);
      const cuerpo = [COMIENZO_DE_CIERRE, linea("Hice", "hice", ""), linea("Falló", "fallo", "nada"), linea("Aprendí", "aprendi", ""), linea("Necesito", "necesito", "nada"), linea("Te contesto", "te_contesto", "")].join("\n");
      // El cierre va siempre en el chat general; el mensaje que comenta se cita, no se sigue a su tema.
      const cita = a.responde_a === undefined ? "" : `\n#mensaje${numero(a, "responde_a", "el número del mensaje que comentas")}`;
      return { ...(await decir({}, q, d, "todos", cuerpo + cita, true)), que_sigue: "Lo que otro deba saber dentro de un mes va también en registrar_leccion. Si dejas trabajo a medias, deja un relevo." };
    },
  },
];
