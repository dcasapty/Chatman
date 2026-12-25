/**
 * El guion del chat: el triángulo que lee un mensaje, y el que lo copia. Es propio, no lee ni manda nada más, y solo va donde
 * hay conversación (lo pidió la persona dueña el 2026-12-24). Sin él, el chat funciona igual: los botones no se ven.
 *
 * Como en WhatsApp: al terminar un mensaje empieza el de abajo, hasta que se pausa. Un solo `Audio` para todos: en un iPhone, solo el
 * que se encendió con el dedo puede seguir con el siguiente sin otro toque.
 *
 * Para que suene al tocar: la primera frase (corta) de los últimos mensajes se trae al abrir, y mientras suena una parte se trae la que
 * sigue. Lo ya traído se guarda en la página (`listos`); lo demás se pide directo, dentro del toque, que es lo que un iPhone exige.
 */
export const GUION_DEL_CHAT = `(() => {
  const raiz = document.querySelector("body > main");
  if (!raiz) return;
  document.documentElement.classList.add("con-guion");
  const botones = [...raiz.querySelectorAll("button.oir")];
  const NOMBRES = { quieto: "Escuchar", carga: "Preparando la voz", suena: "Pausar", pausa: "Seguir escuchando" };
  const audio = new Audio();
  let actual = null, parte = 0, pedida = "", turno = 0, esperando = false, toque = 0;
  const listos = new Map();
  const direccion = (b, p) => "/chat/voz?m=" + b.value + "&p=" + p;
  const poner = (b, estado) => {
    b.dataset.estado = estado;
    b.setAttribute("aria-label", NOMBRES[estado]);
    b.closest("li").classList.toggle("sonando", estado !== "quieto");
  };
  const nota = (b, texto) => {
    const burbuja = b.closest(".burbuja");
    burbuja.querySelector(".nota-voz")?.remove();
    if (!texto) return;
    const p = document.createElement("p");
    p.className = "nota-voz";
    p.setAttribute("role", "status");
    p.textContent = texto;
    burbuja.append(p);
  };
  const siguiente = () => (!actual ? null : parte + 1 < Number(actual.dataset.partes) ? [actual, parte + 1] : botones[botones.indexOf(actual) + 1] ? [botones[botones.indexOf(actual) + 1], 0] : null);
  const preparar = (d) => {
    if (listos.has(d)) return listos.get(d).va;
    const x = { url: "" };
    listos.set(d, x);
    x.va = fetch(d).then((r) => (r.ok ? r.blob() : null)).catch(() => null).then((b) => (b ? (x.url = URL.createObjectURL(b)) : (listos.delete(d), "")));
    return x.va;
  };
  const tocar = async (b, p, conDedo) => {
    const mio = ++turno;
    toque = conDedo ? performance.now() : 0;
    if (actual && actual !== b) poner(actual, "quieto");
    if (actual !== b) nota(b, "");
    actual = b;
    parte = p;
    poner(b, "carga");
    const d = direccion(b, p);
    // Si ya viene en camino se espera (pedirlo otra vez lo haría dos veces), salvo con el dedo: ahí tiene que sonar en el mismo toque.
    if (!conDedo && listos.has(d) && !listos.get(d).url) {
      esperando = true;
      await listos.get(d).va;
      if (mio !== turno) return;
      esperando = false;
    }
    audio.src = listos.get(d)?.url || d;
    audio.play().catch(() => {});
  };
  // Lo que sigue se pide un poco antes: así no hay silencio entre uno y otro, y si se pausa no se gastó de más.
  const adelantar = () => {
    const s = siguiente();
    if (!s || (s[0] !== actual && !(audio.duration - audio.currentTime < 10))) return;
    const d = direccion(s[0], s[1]);
    if (pedida === d) return;
    pedida = d;
    preparar(d);
  };
  const parar = () => {
    if (actual) poner(actual, "quieto");
    actual = null;
    turno++;
    esperando = false;
  };
  audio.addEventListener("playing", () => {
    if (actual) poner(actual, "suena");
    // Cuánto se esperó de verdad en este teléfono: lo único que se manda es ese número.
    if (toque) fetch("/__visto?r=/oir&t=" + Math.round(performance.now() - toque), { keepalive: true }).catch(() => {});
    toque = 0;
  });
  audio.addEventListener("timeupdate", adelantar);
  audio.addEventListener("pause", () => actual && !audio.ended && poner(actual, "pausa"));
  audio.addEventListener("ended", () => {
    const s = siguiente();
    if (!s) return parar();
    if (s[0] !== actual) s[0].closest("li").scrollIntoView({ block: "nearest", behavior: "smooth" });
    tocar(s[0], s[1]);
  });
  audio.addEventListener("error", async () => {
    const b = actual, donde = audio.src;
    if (!b) return;
    if (donde.startsWith("blob:")) {
      listos.delete(direccion(b, parte));
      audio.src = direccion(b, parte);
      audio.play().catch(() => {});
      return;
    }
    parar();
    let texto = "La voz no salió. Prueba otra vez en un momento.";
    try {
      const r = await fetch(donde);
      if ((r.headers.get("Content-Type") || "").startsWith("text/plain")) texto = await r.text();
    } catch {}
    nota(b, texto);
  });
  raiz.addEventListener("click", async (e) => {
    const b = e.target.closest("button.oir, button.copiar");
    if (!b) return;
    if (b.classList.contains("copiar")) {
      const cuerpos = b.closest(".burbuja").querySelectorAll(".cuerpo");
      try {
        await navigator.clipboard.writeText(cuerpos[cuerpos.length - 1].textContent.trim());
        b.dataset.estado = "listo";
        b.setAttribute("aria-label", "Copiado");
      } catch {
        nota(b, "Este aparato no dejó copiar.");
      }
      setTimeout(() => { delete b.dataset.estado; b.setAttribute("aria-label", "Copiar"); }, 1600);
    } else if (b !== actual) tocar(b, 0, true);
    else if (esperando) parar();
    else if (audio.paused) audio.play().catch(() => {});
    else audio.pause();
  });
  // De los tres últimos, solo la primera frase. Se guarda en Chatman: abrir otra vez no la vuelve a hacer.
  const alAbrir = () => document.visibilityState === "visible" && botones.slice(-3).reverse().forEach((b) => preparar(direccion(b, 0)));
  if (document.prerendering) document.addEventListener("prerenderingchange", alAbrir, { once: true });
  else setTimeout(alAbrir, 600);
})();
`;
/** Lleva la huella del contenido: el teléfono lo guarda y no vuelve a preguntar por él hasta que cambie. */
export const RUTA_DEL_GUION = `/chat.js?v=${[...GUION_DEL_CHAT].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 7).toString(36)}`;
export const conGuionDelChat = (pagina: string): string => pagina.replace("</body>", `<script src="${RUTA_DEL_GUION}" defer></script>\n</body>`);
