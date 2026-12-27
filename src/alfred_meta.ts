/**
 * El «pensador» de Alfred: los modelos de Meta, con la llave de la persona dueña (secreto META_API_KEY). Es por consumo.
 * Se usa Chat Completions (`POST /chat/completions`), que es compatible con OpenAI. Leído en la documentación de Meta el 2026-12-27:
 *  - el tope de salida es `max_completion_tokens` (`max_output_tokens` es de Responses y aquí se rechaza);
 *  - el razonamiento viene alto de fábrica y se baja a mano con `reasoning_effort` («none» da error 400);
 *  - `store` NO existe en este formato (es de Responses): no se manda. Aquí no se guarda una conversación entre un pedido y otro;
 *  - sin herramientas todavía: el parte no las necesita.
 * Un fallo se anota con su código, nunca con la llave ni con el texto que manda el otro lado.
 */
const API = "https://api.meta.ai/v1";
const PLAZO_MS = 45000;

export interface Pedido {
  modelo: string;
  /** Lo fijo va primero: así Meta lo cobra más barato cuando se repite. */
  instrucciones: string;
  mensajes: ReadonlyArray<{ rol: "user" | "assistant"; texto: string }>;
  /** Tokens de salida, como mucho (el razonamiento cuenta dentro). */
  maxSalida: number;
}

export interface Pensado {
  texto: string;
  /** Tokens que Meta dijo que usó. */
  entrada: number;
  salida: number;
}

/** Lo mínimo que Alfred necesita de un modelo (así las pruebas usan uno de mentira). */
export interface Pensador {
  pensar(p: Pedido): Promise<Pensado>;
}

/** El fallo de un pedido: el mensaje ES el código corto («429», «401 invalid_api_key», «tiempo»). */
export class FalloDelPensador extends Error {}

const codigoLimpio = (x: unknown): string => (typeof x === "string" && /^[\w.-]{1,40}$/.test(x) ? x : "");
const entero = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? Math.round(x) : 0);

export function meta(llave: string, traer: typeof fetch, plazoMs = PLAZO_MS): Pensador {
  return {
    async pensar(p) {
      let r: Response;
      try {
        r = await traer(`${API}/chat/completions`, {
          method: "POST",
          headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model: p.modelo,
            messages: [{ role: "system", content: p.instrucciones }, ...p.mensajes.map((m) => ({ role: m.rol, content: m.texto }))],
            max_completion_tokens: p.maxSalida,
            reasoning_effort: "low",
            prompt_cache_key: "alfred",
          }),
          signal: AbortSignal.timeout(plazoMs),
        });
      } catch (error) {
        // El texto de un error de red puede traer la dirección o lo enviado: solo se dice si fue el reloj.
        throw new FalloDelPensador(error instanceof Error && /Timeout|Abort/i.test(error.name) ? "tiempo" : "sin_respuesta");
      }
      const d = (await r.json().catch(() => null)) as { error?: { code?: unknown; type?: unknown }; choices?: Array<{ message?: { content?: unknown } }>; usage?: { prompt_tokens?: unknown; completion_tokens?: unknown } } | null;
      if (!r.ok) throw new FalloDelPensador([String(r.status), codigoLimpio(d?.error?.code) || codigoLimpio(d?.error?.type)].filter(Boolean).join(" "));
      const texto = d?.choices?.[0]?.message?.content;
      if (typeof texto !== "string") throw new FalloDelPensador("ilegible");
      return { texto, entrada: entero(d?.usage?.prompt_tokens), salida: entero(d?.usage?.completion_tokens) };
    },
  };
}
