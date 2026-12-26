/**
 * Prueba la llave de ElevenLabs sin que nadie la vea: ¿la acepta?, ¿salen estas voces?, ¿cuánto tarda cada una?
 *
 *   node scripts/probar_voces.mjs <número de voz> [otro…]
 *
 * Lo llama «Desplegar Chatman» cuando se escoge «revisar». Gasta unas pocas letras. No falla nunca: solo cuenta lo que pasó, y nunca la llave.
 */
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const API = "https://api.elevenlabs.io/v1";
const MODELO = "eleven_flash_v2_5";

/** El porqué de un rechazo, en una palabra técnica (su código), sin copiar textos ajenos al registro. */
async function motivo(r) {
  const d = (await r.json().catch(() => ({})))?.detail;
  const codigo = [d?.code, d?.status].filter((x) => typeof x === "string").join(" / ").replace(/[^\w /-]/g, "").slice(0, 80);
  return `${r.status}${codigo ? ` ${codigo}` : ""}`;
}

/** Las que ya están guardadas y, si se pide un estilo, las de hombre en español de la biblioteca: para escoger sin salir de aquí. */
export async function listarVoces(llave, estilo = "", traer = fetch) {
  if (!llave) return [];
  const pedir = async (ruta) => {
    const r = await traer(`${API}${ruta}`, { headers: { "xi-api-key": llave }, signal: AbortSignal.timeout(20000) });
    return r.ok ? { voces: (await r.json()).voices ?? [] } : { falla: await motivo(r) };
  };
  const dice = [];
  const mias = await pedir("/voices?page_size=100");
  if (mias.falla) dice.push(`No se pudo leer «My Voices»: ${mias.falla}.`);
  for (const v of (mias.voces ?? []).filter((x) => x.category !== "premade")) dice.push(`Guardada: ${v.name} · ${v.labels?.gender ?? "?"} · ${v.labels?.accent ?? "?"} · ${v.voice_id}`);
  if (estilo) {
    const otras = await pedir(`/shared-voices?${new URLSearchParams({ page_size: "12", language: "es", gender: "male", search: estilo })}`);
    if (otras.falla) dice.push(`No se pudo leer la biblioteca: ${otras.falla}.`);
    for (const v of otras.voces ?? [])
      dice.push(`Biblioteca (${estilo}): ${v.name} · ${v.accent} · ${v.age} · ${v.descriptive ?? ""} · ${v.use_case ?? ""} · gratis ${!!v.free_users_allowed} · moderada ${!!v.live_moderation_enabled} · aviso ${v.notice_period ?? "no dice"} · ${v.voice_id} · ${v.public_owner_id}`);
  }
  return dice;
}

export async function probarVoces(llave, ids = [], traer = fetch, reloj = () => Date.now()) {
  if (!llave) return ["Sin LLAVE_ELEVENLABS: no hay nada que probar."];
  const pedir = (ruta, mas = {}) => traer(`${API}${ruta}`, { ...mas, headers: { "xi-api-key": llave, "Content-Type": "application/json" }, signal: AbortSignal.timeout(20000) });
  const dice = [];
  const mias = await pedir("/voices?page_size=100");
  dice.push(mias.ok ? "La llave sirve para ver las voces." : `La llave no pudo ver las voces: ${await motivo(mias)}.`);
  for (const id of ids) {
    const ficha = await pedir(`/voices/${encodeURIComponent(id)}`);
    const v = ficha.ok ? await ficha.json() : null;
    const quien = v ? `${v.name} (${v.labels?.gender ?? "sin decir si es de hombre o de mujer"}, ${v.labels?.accent ?? "sin acento"})` : `${id} (no se pudo ver: ${await motivo(ficha)})`;
    // Tres veces: de una pieza, otra vez (ya despierta) y por partes, que es lo que dice cuándo puede empezar a sonar.
    const tiempos = [];
    let falla = "";
    for (const [ruta, texto] of [["", "Hola, ya quedó listo el arreglo y pasaron todas las pruebas."], ["", "Buenas, revisé lo de ayer y está todo en orden por aquí."], ["/stream", "Listo, eso ya está arriba y funcionando como lo pediste."]]) {
      const antes = reloj();
      const r = await pedir(`/text-to-speech/${encodeURIComponent(id)}${ruta}?output_format=mp3_44100_64`, { method: "POST", body: JSON.stringify({ text: texto, model_id: MODELO, language_code: "es" }) });
      if (!r.ok) {
        falla = await motivo(r);
        break;
      }
      if (ruta) {
        const lector = r.body.getReader();
        await lector.read();
        tiempos.push(`empieza a llegar en ${reloj() - antes} ms`);
        await lector.cancel();
      } else {
        await r.arrayBuffer();
        tiempos.push(`${reloj() - antes} ms`);
      }
    }
    dice.push(`${quien}: ${falla ? `NO sale: ${falla}` : `SÍ sale: ${tiempos.join(", ")}`}.`);
  }
  return dice;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const llave = (process.env.LLAVE_ELEVENLABS ?? "").trim();
  const dice = await probarVoces(llave, process.argv.slice(2)).catch(() => ["ElevenLabs no respondió."]);
  for (const estilo of (process.env.ESTILOS ?? "").split(",").map((x) => x.trim()).filter(Boolean)) dice.push(...(await listarVoces(llave, estilo).catch(() => ["ElevenLabs no respondió."])));
  const texto = `### Las voces de ElevenLabs\n${dice.map((x) => `- ${x}`).join("\n")}`;
  console.log(texto);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${texto}\n`);
}
