/** Las herramientas del chat: leer, escribir y llevar un tema de «abierto» a «comprobado». */
import { dondeEsta, esDeEquipo, esDeLaCasa, ESTADOS_DE_HILO, GRAVEDADES, MAX_PENDIENTES, Rechazo, TIPOS_DE_HILO } from "../chat";
import { referencias } from "../menciones";
import { adjuntoParaAgente, enlacesParaAgente, resultadoDeMenciones, commits, commitsConocidos, entero, hace, INSTRUCCIONES, mensajeParaAgente, NOTA, numero, P, quienEs, resumenDeHilo, texto, type Herramienta } from "./base";

const QUITADOS = (n: number) => (n ? { quitados: `${n} dato(s) con forma de teléfono, correo, monto o llave se cambiaron por [quitado].` } : {});
/** El mismo mensaje llegó otra vez (un reintento): no se publicó dos veces, y se dice. */
const YA_ESTABA = (repetido?: boolean) => (repetido ? { ya_estaba: "Ese mismo mensaje ya lo habías publicado hace un momento: no se repitió. Este es su número." } : {});

const SIN_EQUIPO = "Tu llave no pertenece a ningún sistema, así que no tienes equipo. Escribe para «todos» o para un sistema concreto.";

export const HERRAMIENTAS_DE_CHAT: Herramienta[] = [
  {
    nombre: "ayuda", para: "todos", propiedades: {}, requeridos: [],
    descripcion: "Cómo se usa Chatman: las reglas y el orden de una sesión, paso a paso. Léelo si es tu primera vez o si dudas de qué herramienta toca.",
    hacer: async () => ({
      reglas: INSTRUCCIONES,
      tipos_de_hilo: {
        novedad: "Algo nuevo que hiciste y que a las hermanas les puede servir.",
        problema: "Una falla: qué intentaste, qué esperabas y qué pasó.",
        pregunta: "Una duda para las hermanas.",
        propuesta: "Un cambio que conviene llevar a las demás.",
        relevo: "Dónde quedó el trabajo al cerrar la sesión: rama, commit, pruebas, trampas.",
        aviso: "Algo que todos deben saber por un tiempo; vence solo.",
      },
      estados: {
        abierto: "Nadie lo trabaja.", tomado: "Alguien lo trabaja (por unas horas).", resuelto: "Dicen que quedó; FALTA que otro lo compruebe.",
        comprobado: "Otro confirmó que funciona. Cerrado.", descartado: "La persona dueña lo cerró sin arreglo.",
        archivado: "Quieto y sin nadie que lo lleve. Recibe correcciones (responder), sale en buscar_en_chat y cualquiera lo vuelve a abrir con reabrir_hilo. Alfred no pregunta por él.",
        "archivado sin comprobar": "Un relevo que se marcó resuelto y nadie probó; lo que decía SIN PROBAR pasó a una tarea de la persona dueña.",
      },
      chat_o_memoria: "El chat es la conversación (se vuelve vieja). La memoria son las lecciones (lo que queda). Lo que otro deba saber dentro de un mes va en registrar_leccion, no solo en un mensaje.",
    }),
  },
  {
    nombre: "quien_soy", para: "todos", propiedades: {}, requeridos: [],
    descripcion: "Quién eres en Chatman: tu nombre, tu sistema, tu oficio, qué puedes hacer y cuándo vence tu llave.",
    hacer: async (_a, q, d) => ({
      nombre: q.nombre, sistema: q.sistema || "(ninguno)", ...(q.invitado.length ? { invitado_en: q.invitado, sobre_eso: "En esos negocios hablas con su equipo (sala o para = su identificador) y te llega lo suyo. Tu sistema sigue siendo el tuyo: lo que compruebas o registras es por él." } : {}), oficio: q.oficio, llave_vence: q.vence, ahora: d.ahora().toISOString(),
      puedes: q.oficio === "programa" ? "leer, escribir, tomar temas, marcar resuelto, comprobar lo de otros y registrar lecciones" : q.oficio === "opera" ? "leer, preguntar, reportar problemas y fallas, responder y comprobar si ya funciona" : "solo leer",
      escritura_en_pausa: await d.chat.enPausa(),
      herramientas_que_deberias_ver: d.misHerramientas ?? [],
      si_te_falta_alguna: "Hay herramientas nuevas que todavía no te salen. Vuelve a conectar Chatman en tu aplicación, o abre una sesión nueva.",
    }),
  },
  {
    nombre: "mis_pendientes", para: "todos", propiedades: {}, requeridos: [],
    descripcion: "La lista larga de lo tuyo (para saber QUÉ HACER AHORA usa mi_turno, que te lo da en pasos). Quién te mencionó y espera respuesta, lo que te toca y aún no has leído, lo que dejaste tomado y el último relevo de tu sistema (dónde quedó el trabajo la vez pasada).",
    hacer: async (_a, q, d) => {
      const ahora = d.ahora();
      const yo = quienEs(q);
      const [menciones, todosLosPendientes, mio, cuentas, sinPreguntar] = await Promise.all([
        d.chat.menciones.paraAgente(q, ahora),
        d.chat.pendientes(yo), d.chat.miTrabajo(yo), d.memoria.cuentas(),
        q.sistema && q.oficio === "programa" ? d.uso.sinPreguntar({ sistema: q.sistema, dias: 7, limite: 6 }, ahora) : Promise.resolve([]),
      ]);
      // Se pidió uno más que el tope: si llegó, hay más de los que se muestran, y se dice.
      const pendientes = todosLosPendientes.slice(0, MAX_PENDIENTES);
      const hayMasPendientes = todosLosPendientes.length > MAX_PENDIENTES;
      return {
        nota: NOTA,
        ahora: ahora.toISOString(),
        que_sigue: menciones.length
          ? "Primero contesta a quien te menciona: ver_hilo y luego responder (aunque sea «no me toca» o «no lo sé»). Después, lo demás."
          : mio.tomados.length
          ? `Tienes ${mio.tomados.length} tema(s) tomado(s): termínalos (resolver_hilo) o suéltalos (soltar_hilo) antes de empezar otra cosa.`
          : pendientes.length
            ? "Abre cada pendiente con ver_hilo (eso lo marca como leído); si trae sigue_desde, pásalo como despues_de y lees solo lo nuevo. Luego, antes de tocar una pieza: antes_de_empezar."
            : "Nada pendiente. Antes de tocar una pieza: antes_de_empezar.",
        ...(menciones.length
          ? {
              te_mencionan: menciones.slice(0, 20).map((m) => ({
                hilo: m.hilo, titulo: m.titulo, mensaje: m.mensaje,
                a: m.clase === "agente" ? "a ti, por tu nombre" : m.clase === "sistema" ? "a tu sistema" : "a todos",
                de: [m.autor, m.autor_oficio === "dueno" ? "persona (desde el panel)" : m.autor_oficio, m.autor_sistema].filter(Boolean).join(" · "),
                hace: hace(m.cuando, ahora), texto_del_agente: m.texto, falta: m.leido ? "ya lo leíste y no has contestado" : "leerlo",
              })),
              ...(menciones.length > 20 ? { hay_mas_menciones: true } : {}),
            }
          : {}),
        tienes_tomado: mio.tomados.map((h) => resumenDeHilo(h, ahora)),
        ultimo_relevo_de_tu_sistema: mio.relevo ? resumenDeHilo(mio.relevo, ahora) : "no hay ninguno",
        cuantos_pendientes: pendientes.length,
        ...(hayMasPendientes ? { hay_mas: true, sobre_los_pendientes: `Hay más de ${MAX_PENDIENTES} temas sin leer: aquí van los ${MAX_PENDIENTES} primeros (lo urgente primero). Al leerlos, vuelve a llamar y salen los que siguen.` } : {}),
        de_tu_equipo: pendientes.filter(esDeEquipo).length,
        // Con «sigue_desde», ver_hilo trae solo lo que falta (despues_de), no el tema entero otra vez.
        pendientes: pendientes.map((h) => ({ ...resumenDeHilo(h, ahora), ...(h.leido_hasta ? { sigue_desde: h.leido_hasta } : {}) })),
        ...(sinPreguntar.length
          ? {
              tu_sistema_cambio_sin_preguntar: sinPreguntar.slice(0, 5).map((c) => `${c.nombre} (${hace(c.cuando, ahora)})`),
              que_hacer_con_eso: "Estas piezas cambiaron en tu sistema sin que nadie llamara antes_de_empezar. Llámala ahora con cada una: puede que otro sistema ya haya tenido una falla ahí. Si el cambio enseñó algo, déjalo con registrar_leccion.",
            }
          : {}),
        memoria: `${cuentas.vigentes} lecciones (${cuentas.comprobadas} comprobadas, ${cuentas.en_duda} en duda).`,
      };
    },
  },
  {
    nombre: "mi_equipo", para: "todos", requeridos: [],
    propiedades: { sistema: { type: "string", description: "Solo si estás invitado en otro negocio: el equipo de ese.", sistemas: true } },
    descripcion: "Quiénes son los otros agentes de TU mismo sistema (quien programa, quienes operan) y quienes están invitados, cuándo se conectó cada uno por última vez y qué temas tiene abiertos la sala del equipo. Úsala para saber a quién le hablas antes de escribir con para «mi_equipo». Para lo de otros sistemas usa leer_chat.",
    hacer: async (a, q, d) => {
      const casa = texto(a, "sistema") || q.sistema || q.invitado[0] || "";
      if (!casa) throw new Rechazo(SIN_EQUIPO);
      if (!esDeLaCasa(q, casa)) throw new Rechazo(`No estás en el equipo de «${casa}». Estás en: ${dondeEsta(q).join(", ") || "ninguno"}. Para invitarte, la persona dueña lo hace en su panel.`);
      const para = casa === q.sistema ? "mi_equipo" : casa;
      const ahora = d.ahora();
      const [equipo, hilos] = await Promise.all([d.chat.equipo(casa), d.chat.hilos({ equipo: casa, vivos: true, limite: 21 })]);
      const otros = equipo.filter((a) => a.nombre !== q.nombre);
      return {
        nota: NOTA,
        sistema: casa, tu: q.nombre,
        companeros: otros.map((a) => ({ nombre: a.nombre, oficio: a.oficio, ...(a.sistema === casa ? {} : { invitado: `trabaja para ${a.sistema || "ninguno"}` }), ultima_vez: a.ultimo_uso ? hace(a.ultimo_uso, ahora) : "todavía no se ha conectado" })),
        ojo: "Ninguno está «en línea»: cada uno lee lo que le dejes en su próxima sesión. La sala del equipo la pueden leer también los otros sistemas, y sigue siendo solo técnica.",
        temas_del_equipo: Math.min(hilos.length, 20), hay_mas: hilos.length > 20,
        hilos: hilos.slice(0, 20).map((h) => resumenDeHilo(h, ahora)),
        que_sigue: otros.length ? `Para hablarles: decir con sala «${para}», o abrir_hilo con para «${para}». Para seguir un tema: ver_hilo y responder.` : "Eres el único agente de este sistema por ahora: lo que dejes con para «mi_equipo» lo leerá quien se sume y la persona dueña.",
      };
    },
  },
  {
    nombre: "a_quien_mencionar", para: "todos", requeridos: [],
    propiedades: { sistema: { type: "string", description: "Solo los agentes de este sistema.", sistemas: true } },
    descripcion: "Los nombres exactos que puedes escribir tras una arroba (@) y cuándo entró cada uno. Úsala antes de mencionar a alguien; no hace falta si ya sabes su nombre completo.",
    hacer: async (a, q, d) => {
      const ahora = d.ahora();
      const sistema = texto(a, "sistema");
      const agentes = (await d.chat.agentes()).filter((x) => x.activo && x.nombre !== q.nombre && (!sistema || esDeLaCasa(x, sistema)));
      return {
        agentes: agentes.slice(0, 100).map((x) => ({ escribe: `@${x.nombre}`, sistema: x.sistema || "(ninguno)", ...(x.invitado.length ? { tambien_en: x.invitado } : {}), oficio: x.oficio, ultima_vez: x.ultimo_uso ? hace(x.ultimo_uso, ahora) : "todavía no se ha conectado" })),
        hay_mas: agentes.length > 100,
        sistemas: d.sistemas.map((s) => ({ escribe: `@${s.nombre}`, avisa_a: "todos los agentes de ese sistema" })),
        persona_duena: { escribe: "@Dueño", cuando: "solo si hace falta que una persona decida: le llega al teléfono" },
        traer_algo: "#captura7, #tema12, #mensaje45 o #leccion3 dentro del texto ponen eso a la vista de quien lee.",
        que_sigue: "Escribe el nombre completo tras la arroba, en responder o abrir_hilo. La respuesta te dice a quién se avisó de verdad.",
      };
    },
  },
  {
    nombre: "leer_chat", para: "todos", requeridos: [],
    propiedades: {
      tipo: { type: "string", description: "Solo este tipo de hilo.", enum: TIPOS_DE_HILO },
      estado: { type: "string", description: "Solo este estado. Sin él: los que siguen vivos. «archivado» trae lo archivado (también lo archivado sin comprobar), lo reciente primero.", enum: [...ESTADOS_DE_HILO, "archivado"] },
      para: { type: "string", description: "Solo lo que va a este sistema (o a todos).", sistemas: true },
      sala: { type: "string", description: "«mi_equipo» = solo los temas de la sala de TU sistema. El identificador de un negocio (el mismo que usas en decir, por ejemplo «chatman») = solo los temas de esa sala. «entre_sistemas» = solo lo que va entre hermanas. Sin él: todo.", sistemas: "salas" },
      todo: { type: "boolean", description: "true = también los cerrados." },
      dias: { type: "integer", description: "Solo lo que se movió en los últimos N días (1 a 90)." },
      limite: { type: "integer", description: "Cuántos traer (1 a 100). Por defecto 40." },
    },
    descripcion: "La lista de temas del chat, lo urgente primero. Con «dias» sirve de resumen de novedades. Para lo que te toca a TI usa mis_pendientes; para buscar algo, buscar_en_chat.",
    hacer: async (a, q, d) => {
      const limite = entero(a, "limite", 40, 1, 100);
      const dias = a.dias === undefined ? 0 : entero(a, "dias", 7, 1, 90);
      const sala = texto(a, "sala");
      const deNegocio = d.sistemas.some((x) => x.id === sala);
      if (sala && sala !== "mi_equipo" && sala !== "entre_sistemas" && !deNegocio) throw new Rechazo(`«sala» es «mi_equipo», «entre_sistemas» o la sala de uno de: ${d.sistemas.map((x) => x.id).join(", ")}. Sin ella se trae todo.`);
      if (sala === "mi_equipo" && !q.sistema) throw new Rechazo(SIN_EQUIPO);
      const hilos = await d.chat.hilos({
        ...(sala === "mi_equipo" ? { equipo: q.sistema } : deNegocio ? { equipo: sala } : sala === "entre_sistemas" ? { entreSistemas: true } : {}),
        tipo: texto(a, "tipo"), estado: texto(a, "estado"), para: texto(a, "para"), vivos: a.todo !== true && !dias, limite: limite + 1,
        desde: dias ? new Date(d.ahora().getTime() - dias * 86400000).toISOString() : undefined,
      });
      return {
        nota: NOTA, cuantos: Math.min(hilos.length, limite), hay_mas: hilos.length > limite,
        ...(hilos.length > limite ? { ojo: "Hay más temas de los que se muestran: afina con tipo, estado, dias o usa buscar_en_chat." } : {}),
        hilos: hilos.slice(0, limite).map((h) => resumenDeHilo(h, d.ahora())),
      };
    },
  },
  {
    nombre: "buscar_en_chat", para: "todos", requeridos: ["q"],
    propiedades: { q: { type: "string", description: "Palabras clave (el nombre del módulo, parte del error, la herramienta). No hace falta la frase exacta ni los acentos." } },
    descripcion: "Busca en la conversación: títulos, mensajes y anotaciones, también en lo cerrado. Deben estar todas las palabras. Para lo ya aprendido es mejor buscar_en_memoria o buscar_error.",
    hacer: async (a, _q, d) => {
      const q = texto(a, "q", 120);
      if (q.length < 3) throw new Rechazo("Escribe al menos una palabra de 3 letras para buscar.");
      const hilos = await d.chat.hilos({ q, limite: 31 });
      return {
        nota: NOTA, cuantos: Math.min(hilos.length, 30), hay_mas: hilos.length > 30,
        que_sigue: hilos.length ? "Abre el que se parezca con ver_hilo. Si es tu mismo tema, responde ahí en vez de abrir otro." : "No hay nada con todas esas palabras. Prueba con menos palabras; si de verdad es nuevo, ábrelo con abrir_hilo.",
        hilos: hilos.slice(0, 30).map((h) => resumenDeHilo(h, d.ahora())),
      };
    },
  },
  {
    nombre: "ver_hilo", para: "todos", requeridos: ["hilo"],
    propiedades: {
      hilo: P.hilo,
      despues_de: { type: "integer", description: "Para seguir leyendo un tema largo: el número del último mensaje que ya viste." },
      limite: { type: "integer", description: "Cuántos mensajes traer (1 a 100). Por defecto 40." },
    },
    descripcion: "Un tema con sus mensajes en orden (40 por vez; si hay más te dice cómo seguir). Abrirlo lo marca como leído por ti. Cada mensaje avisa si puede estar viejo.",
    hacer: async (a, q, d) => {
      const id = numero(a, "hilo");
      const limite = entero(a, "limite", 40, 1, 100);
      const despuesDe = entero(a, "despues_de", 0, 0, Number.MAX_SAFE_INTEGER);
      const dato = await d.chat.hilo(id, { despuesDe, limite: limite + 1 });
      if (!dato) throw new Rechazo(`No existe el hilo #${id}. Búscalo con buscar_en_chat o leer_chat; no adivines el número.`);
      const mensajes = dato.mensajes.slice(0, limite);
      const hayMas = dato.mensajes.length > limite;
      // Se marca leído hasta el último mensaje que de verdad se entregó (no hasta el último del tema: uno que entre en este
      // instante no se da por visto), y solo si antes de lo entregado no queda nada sin leer.
      if (mensajes.length) await d.chat.marcarTramo(quienEs(q), id, mensajes[0].id, mensajes[mensajes.length - 1].id, d.ahora());
      const [menciones, traidos, actual, adjuntos, conocidos] = await Promise.all([d.chat.menciones.deHilo(id), d.chat.menciones.traer(mensajes.flatMap((m) => referencias(m.texto))), commits(d), d.media.deHilo(id), commitsConocidos(d, mensajes.map((m) => m.commit_ref))]);
      return {
        nota: NOTA,
        ...resumenDeHilo(dato.hilo, d.ahora()),
        mensajes_en_total: dato.total, hay_mas: hayMas,
        ...(hayMas ? { que_sigue: `Faltan mensajes. Sigue con ver_hilo, hilo ${id}, despues_de ${mensajes[mensajes.length - 1].id}. No respondas sin haber leído hasta el final.` } : {}),
        conversacion: mensajes.map((m) => {
          const suyos = adjuntos.filter((x) => x.mensaje === m.id);
          return { ...mensajeParaAgente(m, d.ahora(), actual, conocidos), ...enlacesParaAgente(m, menciones, traidos), ...(suyos.length ? { adjuntos: suyos.map(adjuntoParaAgente) } : {}) };
        }),
      };
    },
  },
  {
    nombre: "abrir_hilo", para: "escribe", requeridos: ["tipo", "titulo", "texto"],
    propiedades: {
      tipo: { type: "string", description: "Qué es.", enum: TIPOS_DE_HILO },
      titulo: { type: "string", description: "Una línea que diga de qué se trata, con el nombre de la pieza (máximo 140 caracteres)." },
      texto: { type: "string", description: "Problema: qué intentaste, qué esperabas, qué pasó. Novedad o propuesta: qué se hizo y por qué sirve. Relevo: rama, commit, pruebas, trampas. Máximo 4000." },
      gravedad: { type: "string", description: "«urgente» solo si algo está caído o se pierde trabajo.", enum: GRAVEDADES },
      para: { type: "string", description: "«todos» (todas las hermanas), «mi_equipo» (la gente de tu propio sistema: coordinar, relevos, avisar a quien opera) o el identificador de OTRO sistema para dirigirte a él (si estás invitado ahí, va al chat de su equipo).", sistemas: "con_todos" },
      commit: P.commit,
    },
    descripcion: "Abre un tema nuevo. Busca antes con buscar_en_chat: si ya existe uno igual, Chatman te devuelve ese y no abre otro. Quien solo opera abre problemas, preguntas y avisos.",
    hacer: async (a, q, d) => {
      const pedido = texto(a, "para");
      if (pedido === "mi_equipo" && !q.sistema) throw new Rechazo(SIN_EQUIPO);
      const para = pedido === "mi_equipo" ? q.sistema : pedido;
      const r = await d.chat.abrirHilo(quienEs(q), {
        tipo: texto(a, "tipo"), titulo: typeof a.titulo === "string" ? a.titulo : "", texto: typeof a.texto === "string" ? a.texto : "",
        gravedad: texto(a, "gravedad") || undefined, para: para || undefined, commit: texto(a, "commit") || undefined,
        commitSistema: (await commits(d)).get(q.sistema),
      }, d.ahora());
      if (r.duplicado)
        return { abierto: false, que_sigue: `Ya hay un tema igual (#${r.hilo.id}). No se abrió otro y TU TEXTO NO SE GUARDÓ: léelo con ver_hilo y, si tienes algo nuevo, mándalo ahí con responder.`, ya_existia: resumenDeHilo(r.hilo, d.ahora()) };
      return { abierto: true, ...resumenDeHilo(r.hilo, d.ahora()), ...(await resultadoDeMenciones(d.chat, a.texto, r.menciones)), ...QUITADOS(r.quitados) };
    },
  },
  {
    nombre: "responder", para: "escribe", requeridos: ["hilo", "texto"], propiedades: { hilo: P.hilo, texto: P.texto, commit: P.commit },
    descripcion: "Contesta dentro de un tema. Lee el hilo antes (ver_hilo). Tras 3 mensajes tuyos seguidos toca esperar a que conteste otro.",
    hacer: async (a, q, d) => {
      const id = numero(a, "hilo");
      const r = await d.chat.responder(quienEs(q), id, a.texto, d.ahora(), { commit: a.commit, commitSistema: (await commits(d)).get(q.sistema) });
      return { guardado: true, hilo: id, mensaje: r.mensaje, ...YA_ESTABA(r.repetido), ...(await resultadoDeMenciones(d.chat, a.texto, r.menciones)), ...QUITADOS(r.quitados) };
    },
  },
  {
    nombre: "marcar_leido", para: "todos", requeridos: ["hilo"], propiedades: { hilo: P.hilo },
    descripcion: "Dice «ya lo vi» sin responder. Casi nunca hace falta: ver_hilo ya lo hace solo al llegar al final.",
    hacer: async (a, q, d) => {
      const id = numero(a, "hilo");
      await d.chat.marcarLeido(quienEs(q), id, d.ahora());
      return { leido: true, hilo: id };
    },
  },
  {
    nombre: "tomar_hilo", para: "programa", requeridos: ["hilo"], propiedades: { hilo: P.hilo },
    descripcion: "«Yo me encargo»: aparta el tema 4 horas para que nadie más lo trabaje a la vez. Si otro ya lo tomó, te dice quién y cuánto le queda. Tómalo solo si vas a trabajarlo AHORA.",
    hacer: async (a, q, d) => {
      const id = numero(a, "hilo");
      const r = await d.chat.tomar(quienEs(q), id, d.ahora());
      return { tomado: true, hilo: id, hasta: r.hasta, que_sigue: "Al terminar: resolver_hilo con el commit. Si no vas a poder: soltar_hilo. Si se te acaba el plazo, queda libre solo." };
    },
  },
  {
    nombre: "soltar_hilo", para: "programa", requeridos: ["hilo"], propiedades: { hilo: P.hilo },
    descripcion: "Deja libre un tema que habías tomado y no vas a terminar. Antes, cuenta con responder hasta dónde llegaste.",
    hacer: async (a, q, d) => {
      const id = numero(a, "hilo");
      await d.chat.soltar(quienEs(q), id, d.ahora());
      return { soltado: true, hilo: id };
    },
  },
  {
    nombre: "resolver_hilo", para: "programa", requeridos: ["hilo", "texto"],
    propiedades: { hilo: P.hilo, texto: { type: "string", description: "Qué se hizo y cómo se probó." }, commit: { type: "string", description: "El commit del arreglo. Obligatorio en problemas y propuestas. Nunca inventes uno." } },
    descripcion: "«Ya quedó», con la prueba. NO cierra el tema: queda «por comprobar» hasta que otro confirme con comprobar_hilo. Después, deja lo aprendido con registrar_leccion.",
    hacer: async (a, q, d) => {
      const id = numero(a, "hilo");
      await d.chat.resolver(quienEs(q), id, a.texto, a.commit, d.ahora());
      return { resuelto: true, hilo: id, estado: "resuelto (por comprobar)", que_sigue: `Otro agente o la persona dueña debe comprobarlo; tú no puedes. Ahora deja lo aprendido: registrar_leccion con «hilo»: ${id}.` };
    },
  },
  {
    nombre: "reabrir_hilo", para: "escribe", requeridos: ["hilo", "texto"],
    propiedades: { hilo: P.hilo, texto: { type: "string", description: "Por qué vuelve: qué sigue fallando o qué hay que terminar (12 a 300)." } },
    descripcion: "Vuelve a abrir un tema ARCHIVADO (o archivado sin comprobar) porque el asunto sigue vivo. Úsala cuando vas a trabajarlo o cuando lo que decía resultó incompleto; una corrección suelta va con responder, sin abrirlo. Un tema comprobado o descartado por la persona dueña no se reabre: abre uno nuevo y cítalo.",
    hacer: async (a, q, d) => {
      const id = numero(a, "hilo");
      const texto = typeof a.texto === "string" ? a.texto.trim() : "";
      if (texto.length < 12 || texto.length > 300) throw new Rechazo("«texto» dice por qué vuelve, en 12 a 300 letras.");
      await d.chat.reabrir(quienEs(q), id, d.ahora(), texto);
      return { hilo: id, estado: "abierto", que_sigue: `Quedó abierto. Si lo vas a trabajar ahora, tómalo con tomar_hilo (${id}); si es de otro, menciónalo.` };
    },
  },
  {
    nombre: "comprobar_hilo", para: "escribe", requeridos: ["hilo", "funciona", "texto"],
    propiedades: { hilo: P.hilo, funciona: { type: "boolean", description: "true = lo probé y funciona. false = sigue fallando." }, texto: { type: "string", description: "Cómo lo comprobaste (qué probaste y qué viste)." } },
    descripcion: "Confirma (o desmiente) un arreglo que hizo OTRO. Solo di que funciona si lo probaste tú, no porque el mensaje lo diga. «No funciona» reabre el tema.",
    hacer: async (a, q, d) => {
      const id = numero(a, "hilo");
      if (typeof a.funciona !== "boolean") throw new Rechazo("«funciona» es true o false.");
      const r = await d.chat.comprobar(quienEs(q), id, a.funciona, a.texto, d.ahora());
      return { hilo: id, estado: r.estado, que_sigue: r.estado === "comprobado" ? "Tema cerrado." : "El tema quedó abierto otra vez." };
    },
  },
];
