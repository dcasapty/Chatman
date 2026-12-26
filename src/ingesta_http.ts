/** Lo que manda cada sistema con su llave: su ficha y su documento de contexto. */
import { ContextoInvalido, leerContexto } from "./incidentes";
import { iguales } from "./sesion";
import { FichaInvalida, leerFicha, type Sistema } from "./tipos";
import { MAX_BYTES_FICHA, type Deps, json } from "./http";

/** La parte común de lo que manda un sistema: su llave, el tope de tamaño y que sea JSON. */
export async function loQueManda(peticion: Request, idSistema: string, deps: Deps): Promise<{ sistema: Sistema; dato: unknown } | Response> {
  if (peticion.method !== "POST") return json({ error: "Se envía con POST." }, 405);
  const sistema = deps.sistemas.find((s) => s.id === idSistema);
  const cabecera = peticion.headers.get("Authorization") ?? "";
  const recibida = cabecera.startsWith("Bearer ") ? cabecera.slice(7).trim() : "";
  // Vale la llave creada en el panel o, si existe, la guardada como secreto.
  const secreto = sistema ? deps.llaveIngesta(sistema.id) : undefined;
  const vale = !!sistema && !!recibida && ((await deps.registro.llaveEsDe(sistema.id, recibida)) || (!!secreto && (await iguales(recibida, secreto))));
  // Misma respuesta si el sistema no existe, si está archivado o si la llave no es: no se dan pistas. Lo único que se explica es
  // lo que ya sabe quien la mandó: qué clase de llave es, o de cuál negocio, si es una buena puesta en el lugar equivocado.
  if (!sistema || !vale) return json({ error: `Llave no válida.${sistema ? await deps.registro.porQueNoVale(recibida) : ""}` }, 401);

  if (Number(peticion.headers.get("Content-Length") ?? "0") > MAX_BYTES_FICHA) return json({ error: "Lo enviado es demasiado grande." }, 413);
  const texto = await peticion.text();
  if (texto.length > MAX_BYTES_FICHA) return json({ error: "Lo enviado es demasiado grande." }, 413);
  try {
    return { sistema, dato: JSON.parse(texto) };
  } catch {
    return json({ error: "Lo enviado no es JSON." }, 400);
  }
}

/** El documento de contexto de un sistema, partido por secciones. Reemplaza lo que ese sistema había mandado. */
export async function ingestaDeContexto(peticion: Request, idSistema: string, deps: Deps): Promise<Response> {
  const llegada = await loQueManda(peticion, idSistema, deps);
  if (llegada instanceof Response) return llegada;
  let contexto;
  try {
    contexto = leerContexto(llegada.dato);
  } catch (error) {
    if (error instanceof ContextoInvalido) return json({ error: error.message }, 400);
    throw error;
  }
  if (contexto.sistema !== llegada.sistema.id) return json({ error: "El contexto dice ser de otro sistema." }, 400);
  const guardados = await deps.incidentes.guardar(llegada.sistema.id, contexto.commit, contexto.incidentes, deps.ahora());
  return json({ ok: true, sistema: llegada.sistema.id, incidentes: guardados, quitados: contexto.quitados });
}

export async function ingesta(peticion: Request, idSistema: string, deps: Deps): Promise<Response> {
  const llegada = await loQueManda(peticion, idSistema, deps);
  if (llegada instanceof Response) return llegada;
  const { sistema, dato } = llegada;
  let ficha;
  try {
    ficha = leerFicha(dato);
  } catch (error) {
    if (error instanceof FichaInvalida) return json({ error: error.message }, 400);
    throw error;
  }
  if (ficha.sistema !== sistema.id) return json({ error: "La ficha dice ser de otro sistema." }, 400);
  // Medir nunca frena una ficha: si algo de esto falla, la ficha entra igual.
  const sinFrenar = async (que: string, tarea: () => Promise<unknown>): Promise<void> => {
    try {
      await tarea();
    } catch (error) {
      console.error(`chatman: ${que} falló`, error instanceof Error ? error.message : error);
    }
  };
  await sinFrenar("la comparación de la ficha", () => deps.uso.compararFicha(ficha, deps.ahora()));
  await deps.almacen.guardarFicha(ficha, deps.ahora().toISOString());
  await sinFrenar("anotar de qué está hecho", () => deps.registro.ponerMolde(sistema.id, ficha.molde));
  await sinFrenar("la revisión de pruebas", () => deps.memoria.revisarPruebas(sistema.id));
  return json({
    ok: true,
    sistema: sistema.id,
    modulos: ficha.piezas.filter((p) => p.tipo === "modulo").length,
    componentes: ficha.piezas.filter((p) => p.tipo === "componente").length,
    herramientas: ficha.herramientas.length,
    quitados: ficha.quitados,
  });
}
