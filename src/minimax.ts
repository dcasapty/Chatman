/**
 * La voz que la persona dueña clonó en MiniMax, con su llave (secreto LLAVE_MINIMAX). Es por consumo: cada letra gasta de su saldo.
 * Aquí solo se LEE con una voz que ya existe allá: Chatman no clona ni sube grabaciones.
 * Un fallo se anota con su código, nunca con la llave ni con el texto que manda el otro lado.
 */
const API = "https://api.minimax.io/v1/t2a_v2";
/** El rápido: contesta en unos segundos y cuesta menos que el de estudio. */
const MODELO = "speech-2.8-turbo";

/** Solo lo que Chatman usa de esa marca. */
export interface EstudioQueLee {
  hacer(id: string, texto: string): Promise<Uint8Array>;
}

const deHex = (hex: string): Uint8Array => {
  if (hex.length % 2 || /[^0-9a-f]/i.test(hex)) throw new Error("audio ilegible");
  const salida = new Uint8Array(hex.length / 2);
  for (let i = 0; i < salida.length; i++) salida[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return salida;
};

export function miniMax(llave: string, traer: typeof fetch): EstudioQueLee {
  return {
    async hacer(id, texto) {
      const r = await traer(API, {
        method: "POST",
        headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: MODELO, text: texto, stream: false, language_boost: "Spanish", output_format: "hex",
          // Sin tocar velocidad, tono ni emoción: la voz suena como la grabó su dueña.
          voice_setting: { voice_id: id, speed: 1, vol: 1, pitch: 0 },
          audio_setting: { sample_rate: 32000, bitrate: 64000, format: "mp3", channel: 1 },
        }),
        signal: AbortSignal.timeout(20000),
      });
      if (!r.ok) throw new Error(String(r.status));
      // MiniMax contesta 200 también cuando falla: el motivo va en base_resp.
      const d = (await r.json().catch(() => null)) as { data?: { audio?: unknown } | null; base_resp?: { status_code?: unknown } } | null;
      const codigo = d?.base_resp?.status_code;
      if (codigo !== 0) throw new Error(typeof codigo === "number" ? `minimax_${codigo}` : "respuesta ilegible");
      if (typeof d?.data?.audio !== "string") throw new Error("sin audio");
      return deHex(d.data.audio);
    },
  };
}
