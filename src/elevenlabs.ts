/**
 * Las voces de ElevenLabs, con la llave de la persona dueña (secreto LLAVE_ELEVENLABS). Es por consumo: cada letra gasta de su saldo.
 * Las voces que ella guarda allá («My Voices») aparecen solas en Ajustes › Voces: no hay que copiar ningún número.
 * Un fallo se anota con su código, nunca con la llave ni con el texto que manda el otro lado.
 */
const API = "https://api.elevenlabs.io";
/** El rápido: la mitad de precio que los demás. */
const MODELO = "eleven_flash_v2_5";

export interface VozGuardada {
  id: string;
  nombre: string;
  /** De dónde suena y cómo, si la voz lo dice. */
  acento: string;
  mujer: boolean;
}

export interface Estudio {
  hacer(id: string, texto: string): Promise<Uint8Array>;
  guardadas(): Promise<VozGuardada[]>;
}

const ACENTOS: Record<string, string> = {
  mexican: "México", colombian: "Colombia", argentine: "Argentina", argentinian: "Argentina", chilean: "Chile", peruvian: "Perú", venezuelan: "Venezuela",
  "puerto rican": "Puerto Rico", cuban: "Cuba", dominican: "República Dominicana", panamanian: "Panamá", "latin american": "Latina", latin: "Latina", peninsular: "España", castilian: "España",
};

async function codigoDe(r: Response): Promise<string> {
  const d = ((await r.json().catch(() => null)) as { detail?: { code?: unknown; status?: unknown } } | null)?.detail;
  const codigo = [d?.status, d?.code].find((x): x is string => typeof x === "string" && /^[\w-]{1,40}$/.test(x));
  return codigo ?? String(r.status);
}

export function elevenLabs(llave: string, traer: typeof fetch, esperar = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))): Estudio {
  const pedir = async (ruta: string, cuerpo?: unknown): Promise<Response> => {
    // La cuenta deja hacer tres a la vez: si está ocupada, se espera un poco y se pide otra vez.
    for (let intento = 0; ; intento++) {
      const r = await traer(`${API}${ruta}`, {
        method: cuerpo ? "POST" : "GET",
        headers: { "xi-api-key": llave, "Content-Type": "application/json" },
        ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
        // La lista se pide al abrir una pantalla: si tarda, mejor la pantalla sin ella.
        signal: AbortSignal.timeout(cuerpo ? 15000 : 5000),
      });
      if (r.ok) return r;
      if (r.status !== 429 || intento === 2) throw new Error(await codigoDe(r));
      await esperar(600 * (intento + 1));
    }
  };
  return {
    async hacer(id, texto) {
      const r = await pedir(`/v1/text-to-speech/${encodeURIComponent(id)}?output_format=mp3_44100_64`, { text: texto, model_id: MODELO, language_code: "es" });
      return new Uint8Array(await r.arrayBuffer());
    },
    async guardadas() {
      // Sin las que trae la cuenta de fábrica: están en inglés y ElevenLabs las retira.
      const r = await pedir("/v2/voices?page_size=100&voice_type=non-default&include_total_count=false");
      const { voices = [] } = (await r.json()) as { voices?: Array<{ voice_id?: unknown; name?: unknown; category?: unknown; labels?: Record<string, string> | null }> };
      return voices
        .filter((v) => typeof v.voice_id === "string" && /^[A-Za-z0-9]{10,40}$/.test(v.voice_id) && v.category !== "premade")
        .map((v) => {
          const acento = String(v.labels?.accent ?? "").toLowerCase();
          return { id: v.voice_id as string, nombre: String(v.name ?? "Sin nombre").slice(0, 60), acento: ACENTOS[acento] ?? acento.slice(0, 30), mujer: v.labels?.gender === "female" };
        });
    },
  };
}
