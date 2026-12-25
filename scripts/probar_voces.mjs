/**
 * Prueba la llave de ElevenLabs sin que nadie la vea: ¿la acepta?, ¿deja usar las voces de su biblioteca?, ¿cuánto tarda?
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

export async function probarVoces(llave, traer = fetch, reloj = () => Date.now()) {
  if (!llave) return ["Sin LLAVE_ELEVENLABS: no hay nada que probar."];
  const pedir = (ruta, mas = {}) => traer(`${API}${ruta}`, { ...mas, headers: { "xi-api-key": llave, "Content-Type": "application/json" }, signal: AbortSignal.timeout(20000) });
  const dice = [];
  const mias = await pedir("/voices?page_size=100");
  dice.push(mias.ok ? "La llave sirve para ver las voces." : `La llave no pudo ver las voces: ${await motivo(mias)}.`);
  const lista = await pedir("/shared-voices?page_size=30&language=es&sort=trending&include_custom_rates=false");
  if (!lista.ok) return [...dice, `No se pudo leer la biblioteca: ${await motivo(lista)}.`];
  const { voices = [] } = await lista.json();
  const casos = [
    ["De la biblioteca, abierta a cuentas gratis", voices.find((v) => v.free_users_allowed)],
    ["De la biblioteca, solo para cuentas con plan", voices.find((v) => v.free_users_allowed === false)],
  ];
  for (const [nombre, voz] of casos) {
    if (!voz) {
      dice.push(`${nombre}: no apareció ninguna para probar.`);
      continue;
    }
    const antes = reloj();
    const r = await pedir(`/text-to-speech/${encodeURIComponent(voz.voice_id)}?output_format=mp3_44100_128`, { method: "POST", body: JSON.stringify({ text: "Hola.", model_id: MODELO, language_code: "es" }) });
    if (r.ok) {
      const bytes = (await r.arrayBuffer()).byteLength;
      dice.push(`${nombre}: SÍ sale (${bytes} bytes, ${reloj() - antes} ms).`);
    } else dice.push(`${nombre}: NO sale: ${await motivo(r)}.`);
  }
  return dice;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dice = await probarVoces((process.env.LLAVE_ELEVENLABS ?? "").trim()).catch(() => ["ElevenLabs no respondió."]);
  const texto = `### Las voces de ElevenLabs\n${dice.map((x) => `- ${x}`).join("\n")}`;
  console.log(texto);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${texto}\n`);
}
