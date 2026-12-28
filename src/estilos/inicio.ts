/** Parte de la hoja de estilos (src/estilos.ts las junta en orden). Inicio en filas parejas y las dos pestañas de Versiones. */

export const INICIO = `/* INICIO EN FILAS (2026-12-28). El dueño: «elementos a la izquierda o a la derecha… no hay uniformidad, no hay coherencia».
   Antes eran dos columnas de largo distinto: la derecha se acababa y dejaba media pantalla vacía. Ahora cada zona es una fila
   que llena el ancho; sus paneles se reparten ese ancho por peso (--peso) y empiezan a la misma altura. La hoja sigue lisa:
   un panel no es una caja, solo una columna. En el celular y la tableta van uno debajo del otro, como siempre. */
.fila-de-paneles>.panel:first-child>:is(.tarjeta,.camino+.tarjeta):first-of-type,.fila-de-paneles>.panel:first-child>.camino+.tarjeta{border-top:0;padding-top:10px}
.panel>.camino:first-child{margin-top:12px}
.tablero-de-inicio>.zona:first-of-type{margin-top:22px}
.p-nuevo>.nadie-espera{margin:16px 0}
@media (min-width:1101px){
.tablero-de-inicio{display:block}
.fila-de-paneles{display:flex;align-items:stretch;gap:0 clamp(40px,3.6vw,76px)}
.fila-de-paneles+.fila-de-paneles{margin-top:8px;border-top:1px solid var(--linea)}
.panel{flex:var(--peso,1) 1 0;min-width:0}
.panel>.tarjeta:first-child,.panel>.camino:first-child+.tarjeta{border-top:0;padding-top:10px}
.p-decidir{--peso:7}.p-nuevo{--peso:5}.p-mapa{--peso:8;order:-1}.p-frenos{--peso:4}.p-negocios{--peso:5}.p-ramas{--peso:7}.p-equipo{--peso:7}.p-ultimo{--peso:5}
.panel .presentes.en-filas{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:6px clamp(32px,3vw,64px)}
.panel .camino{max-width:none}
.panel :is(.filas,.en-columnas,.hilos){grid-template-columns:minmax(0,1fr)}
.p-nuevo>.nadie-espera{margin:22px 0 0}
.tablero-de-inicio>.ver-mas{display:none}
}
/* VERSIONES Y COMPARAR, UNA SOLA ENTRADA (2026-12-28): dos pestañas iguales arriba de las dos pantallas. Son botones: tienen forma. */
.dos-miradas{display:inline-flex;grid-template-columns:none;gap:4px;max-width:100%;margin:12px 0 0;padding:4px;border-radius:999px;background:var(--velo)}
.mirada{flex-direction:row;align-items:center;gap:8px;min-height:44px;padding:0 18px;border-radius:999px;background:none;color:var(--tenue);font-size:.95rem;font-weight:500;line-height:1.2;white-space:nowrap}
.mirada .icono{flex:none;width:20px;height:20px}
a.mirada:hover{text-decoration:none;background:var(--toque);color:var(--tinta)}
.mirada[aria-current=page],a.mirada[aria-current=page]:hover{background:var(--pestana);color:var(--naranja)}
.mirada-responde{margin:10px 0 0;color:var(--tenue);font-size:.9rem}
.mirada-responde+h1{margin-top:14px}
@media (max-width:420px){.dos-miradas{display:flex}.mirada{flex:1;justify-content:center;padding:0 10px}}`;
