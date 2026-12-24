/** Las herramientas de archivos: capturas, registros y documentos dentro de un tema. */
import { MAX_TEXTO, Rechazo } from "../chat";
import { claseDe, MAX_BYTES_ARCHIVO, MAX_BYTES_ARCHIVO_MCP, MAX_TEXTO_PARA_AGENTE, nombreSeguro, tamano } from "../media";
import { MINUTOS_DE_SUBIDA } from "../subidas";
import { aBase64, adjuntoParaAgente, commits, deBase64, entero, NOTA, numero, P, quienEs, texto, type Contenido, type Herramienta } from "./base";

export const HERRAMIENTAS_DE_ARCHIVOS: Herramienta[] = [
  {
    nombre: "adjuntar_archivo", para: "escribe", requeridos: ["hilo", "nombre"],
    propiedades: {
      hilo: P.hilo,
      nombre: { type: "string", description: "El nombre del archivo con su extensión, por ejemplo error-arranque.png o corrida.log." },
      contenido_texto: { type: "string", description: "PARA TEXTO (registros, diff, json, md): el contenido tal cual. Es lo más fácil; úsalo siempre que el archivo sea texto." },
      contenido_base64: { type: "string", description: "PARA IMAGEN, VIDEO O PDF: el archivo en base64. Máximo 5 MB. Imágenes (PNG, JPG, GIF, WebP), video (MP4, WebM), PDF." },
      texto: { type: "string", description: "Qué muestra el archivo y por qué importa. Muy recomendable: una captura sin explicación se malinterpreta." },
    },
    descripcion:
      "Sube una captura, un registro o un archivo a un tema. Si es una imagen y puedes correr comandos, usa mejor pedir_enlace_de_subida. Manda UNO de los dos: contenido_texto (texto) o contenido_base64 (imagen, video, PDF). " +
      "NO subas capturas donde se vean clientes, teléfonos, correos o montos: una imagen no se puede limpiar. Recorta o tapa antes.",
    hacer: async (a, q, d) => {
      const id = numero(a, "hilo");
      const enTexto = typeof a.contenido_texto === "string" && a.contenido_texto !== "";
      const enBase64 = typeof a.contenido_base64 === "string" && a.contenido_base64 !== "";
      if (enTexto === enBase64) throw new Rechazo("Manda UNO de los dos: «contenido_texto» si es texto, o «contenido_base64» si es imagen, video o PDF.");
      const bytes = enTexto ? new TextEncoder().encode(a.contenido_texto as string) : deBase64(a.contenido_base64 as string);
      const archivo = d.media.preparar(texto(a, "nombre", 120) || (enTexto ? "archivo.txt" : "archivo"), bytes, MAX_BYTES_ARCHIVO_MCP);
      // El cupo se revisa antes de publicar: así no queda un mensaje sin su archivo.
      await d.media.hayCupo(q.nombre, archivo.contenido.length, d.ahora());
      const r = await d.chat.responder(quienEs(q), id, a.texto, d.ahora(), { commitSistema: (await commits(d)).get(q.sistema), conAdjuntos: true });
      const guardado = await d.media.guardar(archivo, { hilo: id, mensaje: r.mensaje, autor: q.nombre }, d.ahora());
      return { guardado: true, hilo: id, mensaje: r.mensaje, ...adjuntoParaAgente(guardado) };
    },
  },
  {
    nombre: "pedir_enlace_de_subida", para: "escribe", requeridos: ["hilo", "nombre"],
    propiedades: {
      hilo: P.hilo,
      nombre: { type: "string", description: "El nombre del archivo con su extensión, por ejemplo inicio-390.png." },
      texto: { type: "string", description: "Qué muestra el archivo y por qué importa. Sale junto a él en el tema." },
    },
    descripcion:
      `Para subir una CAPTURA, un video o un PDF que tienes guardado en un archivo, si puedes correr comandos: te da un enlace de un solo uso y el comando exacto. Es lo más fácil y no gasta en copiar el archivo. Vence en ${MINUTOS_DE_SUBIDA} minutos y sirve solo para ese tema. ` +
      "Si no puedes correr comandos, usa adjuntar_archivo. NO subas capturas donde se vean clientes, teléfonos, correos o montos: una imagen no se puede limpiar. No pegues el enlace en un mensaje.",
    hacer: async (a, q, d) => {
      const id = numero(a, "hilo");
      if (!d.media.disponible) throw new Rechazo("Chatman todavía no tiene dónde guardar archivos (falta conectar R2).");
      if (!(await d.chat.hilo(id, { limite: 1 }))) throw new Rechazo(`No existe el tema ${id}. Míralo con leer_chat.`);
      const nombre = nombreSeguro(texto(a, "nombre", 120));
      const explica = typeof a.texto === "string" ? a.texto.trim() : "";
      if (explica.length > MAX_TEXTO) throw new Rechazo(`«texto» pasa de ${MAX_TEXTO} caracteres (tiene ${explica.length}). Resume y pide el enlace otra vez.`);
      const { pase, vence } = await d.subidas.crear({ agente: q.id, hilo: id, nombre, texto: explica }, d.ahora());
      return {
        comando: `curl -sS -T '${nombre}' '${d.origen ?? ""}/subir/${pase}'`,
        hilo: id, vence, tope: tamano(MAX_BYTES_ARCHIVO),
        que_sigue: "Corre el comando desde la carpeta del archivo (o cambia el nombre por su ruta completa). Si contesta «guardado: true», ya está en el tema; no lo subas otra vez con adjuntar_archivo. Si contesta «no_se_hizo», dice por qué. Si tu red no deja salir a esta dirección, usa adjuntar_archivo.",
      };
    },
  },
  {
    nombre: "listar_adjuntos", para: "todos", requeridos: ["hilo"], propiedades: { hilo: P.hilo },
    descripcion: "Los archivos de un tema: capturas, videos, PDF y textos, con quién los subió.",
    hacer: async (a, _q, d) => {
      const lista = await d.media.deHilo(numero(a, "hilo"));
      return { nota: NOTA, cuantos: lista.length, adjuntos: lista.map(adjuntoParaAgente) };
    },
  },
  {
    nombre: "ver_adjunto", para: "todos", requeridos: ["adjunto"],
    propiedades: {
      adjunto: { type: "integer", description: "El número del adjunto (sale en ver_hilo y en listar_adjuntos)." },
      desde: { type: "integer", description: "Para un texto largo: desde qué carácter seguir leyendo." },
    },
    descripcion: "Abre un archivo del chat. Una imagen llega como imagen para que la veas; un texto, como texto (por partes si es largo). Video y PDF: sus datos, y una persona los ve en el panel.",
    hacer: async (a, _q, d): Promise<unknown> => {
      const adjunto = await d.media.porId(numero(a, "adjunto", "el número del adjunto"));
      if (!adjunto) throw new Rechazo("No existe ese adjunto. Usa listar_adjuntos para ver los de un tema.");
      const ficha = adjuntoParaAgente(adjunto);
      if (adjunto.retirado) return ficha;
      const clase = claseDe(adjunto.tipo);
      if (clase === "video" || clase === "pdf") return { ...ficha, que_sigue: "Este tipo de archivo no se puede mostrar aquí. Una persona lo ve en el panel de Chatman, dentro del tema. Pide en el hilo que alguien te cuente qué muestra." };
      if (clase !== "texto" && adjunto.bytes > MAX_BYTES_ARCHIVO_MCP) return { ...ficha, que_sigue: `Pesa ${tamano(adjunto.bytes)}: es demasiado para traerlo aquí. Una persona lo ve en el panel.` };
      const bytes = await d.media.contenido(adjunto);
      if (!bytes) throw new Rechazo("El archivo no está disponible en este momento. Vuelve a intentarlo más tarde; mientras, sigue con lo demás.");
      if (clase === "texto") {
        const todo = new TextDecoder().decode(bytes);
        const desde = entero(a, "desde", 0, 0, todo.length);
        const hasta = Math.min(todo.length, desde + MAX_TEXTO_PARA_AGENTE);
        return {
          nota: NOTA, ...ficha, caracteres_en_total: todo.length, hay_mas: hasta < todo.length,
          ...(hasta < todo.length ? { que_sigue: `Hay más. Sigue con ver_adjunto, desde ${hasta}. Si es un registro, pásalo por leer_registro para ir directo al fallo.` } : {}),
          texto_del_agente: todo.slice(desde, hasta),
        };
      }
      const contenido: Contenido = { __contenido: [{ type: "text", text: JSON.stringify({ nota: NOTA, ...ficha }, null, 1) }, { type: "image", data: aBase64(bytes), mimeType: adjunto.tipo }] };
      return contenido;
    },
  },
  {
    nombre: "retirar_adjunto", para: "escribe", requeridos: ["adjunto"],
    propiedades: { adjunto: { type: "integer", description: "El número del adjunto que TÚ subiste." } },
    descripcion: "Retira un archivo que subiste tú por error (por ejemplo, una captura donde se ve un dato de un cliente). Se borra de verdad y queda anotado quién lo retiró. Los de otros los retira una persona.",
    hacer: async (a, q, d) => {
      const id = numero(a, "adjunto", "el número del adjunto");
      const adjunto = await d.media.porId(id);
      if (!adjunto) throw new Rechazo("No existe ese adjunto.");
      if (adjunto.autor !== q.nombre) throw new Rechazo(`Ese archivo lo subió ${adjunto.autor}. Solo quien lo subió o una persona desde el panel lo retira: avisa en el hilo.`);
      await d.media.retirar(id, q.nombre, d.ahora());
      return { retirado: true, adjunto: id };
    },
  },
];
