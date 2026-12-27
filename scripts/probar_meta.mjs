// Prueba mínima de la llave de Meta (para Alfred): lista los modelos y hace un pedido de pocas letras.
// Nunca imprime la llave ni lo que manda el otro lado: solo códigos, nombres de modelo y cuánto se gastó.
const API = "https://api.meta.ai/v1";
const llave = process.env.META_API_KEY ?? "";
const limpio = (x) => (typeof x === "string" && /^[\w .:-]{1,60}$/.test(x) ? x : "(ilegible)");

export async function probarMeta(llave, traer = fetch) {
  const lineas = [];
  if (!llave) return ["Meta: sin META_API_KEY en el entorno «Produccion». Alfred no puede pensar."];
  lineas.push(`Meta: hay llave (${llave.length} letras${llave.startsWith("LLM_") ? ", con la forma esperada" : ", SIN la forma esperada «LLM_…»"}).`);
  const cabeceras = { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" };
  try {
    const r = await traer(`${API}/models`, { headers: cabeceras, signal: AbortSignal.timeout(15000) });
    const d = await r.json().catch(() => null);
    if (!r.ok) lineas.push(`Meta: la lista de modelos contestó ${r.status} (${limpio(d?.error?.code ?? d?.error?.type)}).`);
    else lineas.push(`Meta: modelos a la vista: ${(d?.data ?? []).map((m) => limpio(m?.id)).filter((x) => x.startsWith("muse")).join(", ") || "ninguno «muse»"}.`);
  } catch (e) {
    lineas.push(`Meta: la lista de modelos no contestó (${limpio(e?.name)}).`);
  }
  for (const modelo of ["muse-ember-1.1", "muse-spark-1.3"]) {
    const t0 = Date.now();
    try {
      const r = await traer(`${API}/chat/completions`, {
        method: "POST", headers: cabeceras, signal: AbortSignal.timeout(40000),
        body: JSON.stringify({ model: modelo, messages: [{ role: "user", content: "Contesta solo con la palabra: listo" }], max_tokens: 200 }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) lineas.push(`Meta: ${modelo} contestó ${r.status} (${limpio(d?.error?.code ?? d?.error?.type)}).`);
      else lineas.push(`Meta: ${modelo} contestó bien en ${Date.now() - t0} ms; tokens de entrada ${Number(d?.usage?.prompt_tokens) || 0}, de salida ${Number(d?.usage?.completion_tokens) || 0}; ${String(d?.choices?.[0]?.message?.content ?? "").length} letras de respuesta.`);
    } catch (e) {
      lineas.push(`Meta: ${modelo} no contestó (${limpio(e?.name)}).`);
    }
  }
  return lineas;
}

if (import.meta.url === `file://${process.argv[1]}`) for (const l of await probarMeta(llave)) console.log(l);
