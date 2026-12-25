/**
 * El guion de las listas: cuando la persona llega a lo último que tiene como «Nuevo», avisa que ya lo vio. Va solo en las pantallas que
 * tienen algo nuevo, y manda dos datos: qué lista y hasta qué fecha (lo pidió la persona dueña el 2026-12-25). Sin él, todo se lee igual.
 */
import { CON_GUION, html } from "./http";

export const GUION_DE_VISTO = `(() => {
  const ultimo = document.querySelector("body > main [data-visto]");
  if (!ultimo || !window.IntersectionObserver) return;
  let espera = 0;
  const avisar = () => {
    if (document.visibilityState !== "visible" || document.prerendering) return;
    mira.disconnect();
    fetch("/visto", { method: "POST", body: new URLSearchParams({ que: ultimo.dataset.visto, hasta: ultimo.dataset.hasta }), keepalive: true }).catch(() => {});
  };
  // Un segundo a la vista: pasar de largo no es verlo.
  const mira = new IntersectionObserver((e) => {
    clearTimeout(espera);
    if (e.at(-1).isIntersecting) espera = setTimeout(avisar, 1000);
  }, { rootMargin: "0px 0px -90px 0px" });
  const empezar = () => mira.observe(ultimo);
  if (document.prerendering) document.addEventListener("prerenderingchange", empezar, { once: true });
  else empezar();
  document.addEventListener("visibilitychange", () => { mira.unobserve(ultimo); if (document.visibilityState === "visible") empezar(); });
})();
`;
export const RUTA_DE_VISTO = `/visto.js?v=${[...GUION_DE_VISTO].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 7).toString(36)}`;

/** Una pantalla de lista: lleva el guion solo si hay algo que marcar como visto. */
export function conVisto(pagina: string, status = 200): Response {
  if (!pagina.includes(" data-visto=")) return html(pagina, status);
  return html(pagina.replace("</body>", `<script src="${RUTA_DE_VISTO}" defer></script>\n</body>`), status, CON_GUION);
}
