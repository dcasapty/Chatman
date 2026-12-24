/** La pantalla para oír las voces antes de escoger. */
import { h, marco } from "./paginas";
import { nombreDeVoz, VOCES } from "./voz";

export function paginaVoces(disponible: boolean): string {
  return marco(
    "Voces",
    "/ajustes",
    `<h1>Escucha las voces</h1>
${
  disponible
    ? `<p class="entrada">Toca ▶ en cada una. La primera vez tarda unos segundos en sonar. Es una frase de prueba: todavía no se lee nada del chat.</p>
<ul class="voces">${VOCES.map((v) => `<li><strong>${h(nombreDeVoz(v))}</strong><audio controls preload="none" src="/voces/muestra?voz=${v}" aria-label="La voz de ${h(nombreDeVoz(v))}"></audio></li>`).join("")}</ul>
<p class="tenue">Si alguna no suena, vuelve a tocarla. Cuando tengas tus preferidas, díselo a Claude por su nombre.</p>`
    : `<p class="aviso">Las voces todavía no están conectadas en este servidor.</p>`
}
<p><a href="/ajustes">← Volver a Ajustes</a></p>`,
  );
}
