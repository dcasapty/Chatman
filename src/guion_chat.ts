/**
 * El guion del chat: abre la conversación donde la persona dejó de leer, el triángulo que lee un mensaje, y el que lo copia. Es propio,
 * lo único que manda es hasta qué mensaje bajó, y solo va donde hay conversación (lo pidió la persona dueña el 2026-12-24 y el 25). Sin él, el chat funciona igual: los botones no se ven.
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
  // ---- Donde se quedó leyendo: se abre en lo primero que no ha visto, y se recuerda hasta dónde baja.
  // En el chat baja la ventana; dentro de un tema, la página entera.
  const caja = raiz.querySelector(".ventana");
  const ventana = caja || raiz.querySelector("ol[data-lee]");
  if (ventana) {
    const filas = [...ventana.querySelectorAll("li[id^=m]")];
    const numero = (li) => Number(li.id.slice(1));
    // Un enlace a un mensaje de un tema (#m12) manda sobre lo sin leer.
    const lugar = (caja || !location.hash) && ventana.dataset.abrir && document.getElementById(ventana.dataset.abrir);
    const nuevo = Number(ventana.dataset.nuevo);
    const vista = () => { if (caja) return caja.getBoundingClientRect(); const alto = innerHeight - 90; return { top: 0, bottom: alto, height: alto }; };
    const primero = nuevo && document.getElementById("m" + nuevo);
    // Quien llega directo a un mensaje de más abajo no ha leído lo que se saltó: cuenta desde que pasa por lo primero sin leer.
    let paso = !primero, toco = false, dicho = Number(ventana.dataset.leido), espera = 0;
    // Hasta que la persona toca, el lugar se mantiene aunque la página termine de acomodarse (la caja de escribir, las fotos, el teclado).
    const abrir = () => {
      if (!lugar || toco) return;
      if (caja) caja.scrollTop += lugar.getBoundingClientRect().top - caja.getBoundingClientRect().top - 40;
      else lugar.scrollIntoView({ block: "start", behavior: "instant" });
    };
    const hasta = () => {
      const v = vista();
      if (primero) { const f = primero.getBoundingClientRect(); if (f.bottom > v.top && f.top < v.bottom) paso = true; }
      for (let i = filas.length - 1; i >= 0; i--) {
        const f = filas[i].getBoundingClientRect();
        if (f.bottom <= v.bottom + 10 || f.top <= v.top + v.height * 0.35) return i;
      }
      return -1;
    };
    const mirar = () => {
      const i = hasta();
      const abajo = filas.slice(i + 1).filter((li) => nuevo && numero(li) >= nuevo && !li.classList.contains("mio") && li.classList.contains("turno")).length;
      if (caja) caja.classList.toggle("lejos", -caja.scrollTop > 160);
      const boton = ventana.querySelector(".al-final > *");
      if (boton) abajo ? (boton.dataset.quedan = abajo) : delete boton.dataset.quedan;
      return i < 0 ? 0 : numero(filas[i]);
    };
    const recordar = () => {
      if (!("lee" in ventana.dataset) || document.visibilityState !== "visible" || document.prerendering) return;
      const id = mirar();
      if (!paso || id <= dicho) return;
      dicho = id;
      const campo = raiz.querySelector("input[name=leido]");
      if (campo) campo.value = id;
      fetch("/chat/leido", { method: "POST", body: new URLSearchParams({ sala: ventana.dataset.lee, leido: id }), keepalive: true }).catch(() => {});
    };
    abrir();
    mirar();
    if (window.ResizeObserver) {
      const o = new ResizeObserver(abrir);
      o.observe(ventana);
      if (caja) o.observe(caja.firstElementChild);
    }
    // En un tema el guion corre antes de que llegue el resto de la página: hasta entonces puede no haber a dónde bajar.
    if (!caja) document.addEventListener("DOMContentLoaded", () => { abrir(); mirar(); });
    for (const e of ["pointerdown", "touchstart", "wheel", "keydown"]) (caja || document).addEventListener(e, () => (toco = true), { passive: true });
    // «capture»: en el celular se desplaza la página por dentro, y ese aviso no sube solo hasta el documento.
    (caja || document).addEventListener("scroll", () => { mirar(); clearTimeout(espera); espera = setTimeout(recordar, 500); }, { passive: true, capture: true });
    ventana.querySelector(".bajar")?.addEventListener("click", () => ventana.scrollTo({ top: 0, behavior: "smooth" }));
    const alEntrar = () => setTimeout(recordar, 1200);
    if (document.prerendering) document.addEventListener("prerenderingchange", alEntrar, { once: true });
    else alEntrar();
    // Al irse (a otra pestaña de Chatman, a otra aplicación o al bloquear el teléfono) no se pierde lo último que bajó.
    raiz.addEventListener("submit", recordar, true);
    window.addEventListener("pagehide", recordar);
  }
  // ---- Escuchar y copiar.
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
  // Si hay mensajes sin leer, son los tres primeros de esos: por ahí se va a empezar a oír.
  const primero = botones.findIndex((b) => ventana && Number(ventana.dataset.nuevo) && Number(b.value) >= Number(ventana.dataset.nuevo));
  const alAbrir = () => document.visibilityState === "visible" && (primero < 0 ? botones.slice(-3).reverse() : botones.slice(primero, primero + 3)).forEach((b) => preparar(direccion(b, 0)));
  if (document.prerendering) document.addEventListener("prerenderingchange", alAbrir, { once: true });
  else setTimeout(alAbrir, 600);
})();
`;
/** Lleva la huella del contenido: el teléfono lo guarda y no vuelve a preguntar por él hasta que cambie. */
export const RUTA_DEL_GUION = `/chat.js?v=${[...GUION_DEL_CHAT].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 7).toString(36)}`;
/**
 * En el chat va justo después de la conversación y sin «defer»: corre antes de que se pinte, y por eso no se ve el salto desde lo último
 * hasta lo que falta por leer. En las demás, al final.
 */
/** La línea que separa lo leído de lo nuevo (0 = sin decir cuántos: hay más de los que caben). */
export const lineaDeNuevos = (n: number): string => `<li class="nuevos" id="nuevos"><span>${!n ? "Mensajes nuevos" : n === 1 ? "1 mensaje nuevo" : `${n} mensajes nuevos`}</span></li>`;
export const SITIO_DEL_GUION = "<!--guion-->";
export const conGuionDelChat = (pagina: string): string =>
  pagina.includes(SITIO_DEL_GUION) ? pagina.replace(SITIO_DEL_GUION, `<script src="${RUTA_DEL_GUION}"></script>`) : pagina.replace("</body>", `<script src="${RUTA_DEL_GUION}" defer></script>\n</body>`);
