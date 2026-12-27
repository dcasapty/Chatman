/**
 * El guion de «Copiar el estado»: pasa al portapapeles el texto de la pantalla «Estado para una sesión nueva» (lo pidió la persona
 * dueña el 2026-12-27). Va solo en esa pantalla. Sin él, el texto se copia a mano: está entero a la vista y se puede seleccionar.
 */
export const GUION_DE_COPIAR = `(() => {
  const boton = document.querySelector("body > main button[data-copia]");
  const texto = boton && document.getElementById(boton.dataset.copia);
  if (!texto) return;
  const dice = boton.querySelector("span") || boton;
  const antes = dice.textContent;
  boton.hidden = false;
  boton.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(texto.value);
      dice.textContent = "Copiado";
    } catch {
      texto.focus();
      texto.select();
      dice.textContent = "No se pudo: copia el texto marcado";
    }
    setTimeout(() => { dice.textContent = antes; }, 2500);
  });
})();
`;
export const RUTA_DE_COPIAR = `/copiar.js?v=${[...GUION_DE_COPIAR].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 7).toString(36)}`;
