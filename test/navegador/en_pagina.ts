/**
 * Lo que corre DENTRO de la página (Playwright manda el texto de cada función al navegador). Por eso cada función se
 * basta sola: no puede usar nada de fuera de sí misma, ni importar.
 *
 * El `tsconfig` del repositorio no trae los tipos del navegador (chocan con los del Worker), así que lo poco que se usa
 * de la página se declara aquí, sin tipo.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
declare const document: any;
declare const window: any;
declare const innerWidth: number;
declare const innerHeight: number;
declare function getComputedStyle(elemento: unknown, pseudo?: string): any;
declare function requestAnimationFrame(hacer: (t: number) => void): number;

export interface Caja {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

/** Las medidas de la barra, de su capa de agua y de la página, tal como quedaron dibujadas. */
export function medir() {
  const caja = (e: any): Caja | null => {
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return { x: r.x, y: r.y, ancho: r.width, alto: r.height };
  };
  const nav = document.querySelector("nav");
  const agua = document.querySelector(".reflejo");
  const hoja = document.querySelector("body>main");
  const marca = document.querySelector("body>.cabecera .marca, body>header .marca");
  const raiz = document.documentElement;
  return {
    ancho: innerWidth as number,
    alto: innerHeight as number,
    barra: caja(nav),
    posicion: nav ? (getComputedStyle(nav).position as string) : "",
    transform: nav ? (getComputedStyle(nav).transform as string) : "",
    fondoDeLaBarra: nav ? (getComputedStyle(nav).backdropFilter as string) : "",
    lenteDeLaBarra: nav ? (getComputedStyle(nav, "::before").backdropFilter as string) : "",
    hayCopia: !!agua,
    agua: agua && getComputedStyle(agua).display !== "none" ? caja(agua) : null,
    sobraDeAncho: (raiz.scrollWidth - innerWidth) as number,
    sobraDeAnchoEnLaHoja: (hoja.scrollWidth - hoja.clientWidth) as number,
    documentoBaja: (raiz.scrollHeight - innerHeight) as number,
    desbordeDelDocumento: [getComputedStyle(raiz).overflowY, getComputedStyle(document.body).overflowY] as string[],
    hojaBaja: (hoja.scrollHeight - hoja.clientHeight) as number,
    hojaAlto: hoja.clientHeight as number,
    desbordeDeLaHoja: getComputedStyle(hoja).overflowY as string,
    marcaALaVista: !!marca && getComputedStyle(marca).display !== "none",
    alto_: getComputedStyle(raiz).getPropertyValue("--alto").trim() as string,
    // Una animación sin fin obliga a redibujar la barra aunque nada se mueva (ya pasó: gota y onda).
    animacionesSinFin: document.getAnimations().filter((a: any) => a.effect?.getComputedTiming().iterations === Infinity).length as number,
    // Dos piezas con el mismo nombre de transición la anulan entera.
    nombresDeTransicion: [...document.querySelectorAll("*")]
      .filter((e: any) => e.getClientRects().length > 0)
      .map((e: any) => getComputedStyle(e).viewTransitionName as string)
      .filter((n: string) => n && n !== "none"),
  };
}

/** Espera a que la barra deje de cambiar de tamaño (su transición dura menos de medio segundo) y dice su ancho. */
export async function asentar(): Promise<number> {
  const nav = document.querySelector("nav");
  const cuadro = () => new Promise((listo) => requestAnimationFrame(listo));
  const t0 = performance.now();
  let quietos = 0;
  let antes = -1;
  while ((quietos < 12 || performance.now() - t0 < 250) && performance.now() - t0 < 5000) {
    await cuadro();
    const ancho = nav.getBoundingClientRect().width;
    quietos = Math.abs(ancho - antes) < 0.01 ? quietos + 1 : 0;
    antes = ancho;
  }
  return antes;
}

/**
 * Mueve la página por fases y apunta el ancho de la barra EN CADA CUADRO. Una fase: `px` por paso (negativo = subir, 0 =
 * quieta), un paso cada `cada` cuadros, durante al menos `ms` milisegundos. `px` puede ser una lista que se repite (para
 * imitar un dedo que tiembla). Devuelve una serie de anchos por fase.
 */
export async function recorrer({ donde, fases }: { donde: string; fases: Array<{ px: number | number[]; ms: number; cada?: number }> }) {
  const hoja = document.querySelector(donde);
  const nav = document.querySelector("nav");
  const agua = document.querySelector(".reflejo");
  const cuadro = () => new Promise((listo) => requestAnimationFrame(listo));
  const series: Array<{ anchos: number[]; bajado: number; centro: [number, number]; alto: number; aguaIgual: boolean }> = [];
  for (const fase of fases) {
    const anchos: number[] = [];
    const pasos = Array.isArray(fase.px) ? fase.px : [fase.px];
    const t0 = performance.now();
    let aguaIgual = true;
    // La página se mueve POR TIEMPO: un «paso» es lo que dura un cuadro a 60 por segundo. En una máquina lenta, que
    // dibuja menos cuadros, cada cuadro junta los pasos que se le pasaron: la velocidad del dedo es la misma.
    const cadaCuantos = fase.cada ?? 1;
    let dados = 0;
    for (let i = 0; performance.now() - t0 < fase.ms; i++) {
      const debidos = Math.floor((performance.now() - t0) / (1000 / 60)) + 1;
      let mover = 0;
      for (; dados < debidos; dados++) if (dados % cadaCuantos === 0) mover += pasos[Math.floor(dados / cadaCuantos) % pasos.length];
      if (mover) hoja.scrollBy(0, mover);
      await cuadro();
      const r = nav.getBoundingClientRect();
      anchos.push(r.width);
      if (agua && getComputedStyle(agua).display !== "none") {
        const a = agua.getBoundingClientRect();
        if (Math.abs(a.width - r.width) > 0.5 || Math.abs(a.x - r.x) > 0.5 || Math.abs(a.y - r.y) > 0.5 || Math.abs(a.height - r.height) > 0.5) aguaIgual = false;
      }
    }
    const r = nav.getBoundingClientRect();
    series.push({ anchos, bajado: hoja.scrollTop, centro: [r.x + r.width / 2, r.y + r.height / 2], alto: r.height, aguaIgual });
  }
  return series;
}

/**
 * Compara la copia de la página que va dentro de la píldora (el agua de Safari) con la página de verdad: cada pieza que
 * pasa por detrás de la barra tiene que caer en el mismo sitio en las dos. Si la barra está achicada, la copia se mide
 * deshaciendo esa escala (se achica desde el centro).
 */
export async function compararCopia(altura: number | "fin") {
  const agua = document.querySelector(".reflejo");
  const hoja = document.querySelector("body>main");
  const copia = agua?.querySelector(".reflejo-hoja main");
  if (!agua || !copia || getComputedStyle(agua).display === "none") return null;
  // De un golpe a esa altura, y dos cuadros para que el navegador mueva la copia (la mueve él, con scroll()).
  hoja.scrollTo(0, altura === "fin" ? hoja.scrollHeight : altura);
  for (let i = 0; i < 3; i++) await new Promise((listo) => requestAnimationFrame(listo));
  // La barra puede ir a medio achicarse. Medir cientos de piezas tarda, y WebKit da el valor del instante de cada medida:
  // sin congelar ese movimiento, la escala del marco y la de la última pieza no serían la misma foto.
  const enMarcha = document.getAnimations().filter((a: any) => a instanceof (globalThis as any).CSSTransition && a.playState === "running");
  enMarcha.forEach((a: any) => a.pause());
  const enPagina = [...hoja.querySelectorAll("*")];
  const enCopia = [...copia.querySelectorAll("*")];
  const marco = agua.getBoundingClientRect();
  const escala = marco.width / agua.offsetWidth;
  const cx = marco.x + marco.width / 2;
  const cy = marco.y + marco.height / 2;
  const arriba = cy - agua.offsetHeight / 2;
  const abajo = cy + agua.offsetHeight / 2;
  let comparadas = 0;
  let peor = 0;
  let donde = "";
  if (enPagina.length === enCopia.length) {
    enPagina.forEach((pieza: any, i: number) => {
      const p = pieza.getBoundingClientRect();
      // Solo lo que se ve y pasa por detrás de la barra (lo de un desplegable cerrado no se ve en ninguna de las dos, y un control con
      // opacidad 0, como los botones de «Tema», no se dibuja: la copia lo omite a propósito).
      if (!p.width || !p.height || p.bottom <= arriba || p.top >= abajo || !pieza.checkVisibility({ opacityProperty: true })) return;
      const c = enCopia[i].getBoundingClientRect();
      const desvio = Math.max(Math.abs(cx + (c.x - cx) / escala - p.x), Math.abs(cy + (c.y - cy) / escala - p.y), Math.abs(c.width / escala - p.width), Math.abs(c.height / escala - p.height));
      comparadas++;
      if (desvio > peor) {
        peor = desvio;
        donde = `<${pieza.tagName.toLowerCase()} class="${pieza.className?.baseVal ?? pieza.className}"> «${(pieza.textContent ?? "").trim().slice(0, 40)}»`;
      }
    });
  }
  // Una capa propia dentro de la copia (posición, transform, opacidad…) hace que Safari pase el filtro por la página entera.
  const conCapa = [...agua.querySelectorAll(".reflejo-hoja *")].filter((e: any) => {
    const s = getComputedStyle(e);
    return s.position !== "static" || s.transform !== "none" || s.filter !== "none" || s.opacity !== "1" || s.animationName !== "none" || (s.backdropFilter ?? "none") !== "none";
  }).length;
  // Tampoco un ::before o ::after que se mueva (rehace el lente en cada cuadro) o que vaya suelto (se dibuja en medio de la barra).
  const sueltos = [...agua.querySelectorAll(".reflejo-hoja *")].flatMap((e: any) =>
    ["::before", "::after"].map((cual) => ({ cual, s: getComputedStyle(e, cual) })).filter(({ s }) => s.content !== "none" && s.content !== "normal" && s.display !== "none" && (s.animationName !== "none" || s.position === "absolute" || s.position === "fixed")).map(({ cual }) => `<${e.tagName.toLowerCase()} class="${e.className?.baseVal ?? e.className}">${cual}`),
  );
  enMarcha.forEach((a: any) => a.play());
  return {
    piezasEnPagina: enPagina.length as number,
    piezasEnCopia: enCopia.length as number,
    comparadas,
    peor,
    donde,
    altoDeLaPagina: hoja.scrollHeight as number,
    altoDeLaCopia: copia.offsetHeight as number,
    bajado: hoja.scrollTop as number,
    escala: escala as number,
    /** Cuántos cambios de tamaño iban en marcha (y se congelaron) al medir. */
    enMarcha: enMarcha.length as number,
    conCapa,
    sueltos: sueltos as string[],
    filtro: getComputedStyle(agua.querySelector(".reflejo-agua")).filter as string,
    hayLente: !!document.querySelector("#lente-tercio"),
    inerte: agua.hasAttribute("inert") && agua.getAttribute("aria-hidden") === "true",
  };
}

/** Las pestañas de la barra, como las ve y las toca una persona. */
export function pestanas() {
  const nav = document.querySelector("nav");
  const caja = (e: any): Caja => {
    const r = e.getBoundingClientRect();
    return { x: r.x, y: r.y, ancho: r.width, alto: r.height };
  };
  // Un color de referencia: lo que el navegador entiende por «naranja» en este tema.
  const muestra = document.createElement("i");
  muestra.style.color = "var(--naranja)";
  nav.append(muestra);
  const naranja = getComputedStyle(muestra).color as string;
  muestra.remove();
  const filas = [...nav.querySelectorAll("li")].filter((li: any) => getComputedStyle(li).display !== "none");
  return {
    naranja,
    capsulas: [...document.querySelectorAll(".pastilla")].filter((e: any) => e.getClientRects().length > 0).map(caja),
    lista: filas.map((li: any) => {
      const enlace = li.querySelector("a,button");
      const nombre = enlace.querySelector("span");
      const icono = enlace.querySelector("svg");
      return {
        nombre: (nombre?.textContent ?? "") as string,
        marcada: enlace.getAttribute("aria-current") === "page",
        caja: caja(enlace),
        nombreALaVista: caja(nombre),
        icono: caja(icono),
        trazo: getComputedStyle(icono).strokeWidth as string,
        color: getComputedStyle(enlace).color as string,
        toque: getComputedStyle(enlace, "::before").backgroundColor as string,
        cajaDelToque: { x: caja(enlace).x + parseFloat(getComputedStyle(enlace, "::before").left), ancho: parseFloat(getComputedStyle(enlace, "::before").width) },
      };
    }),
  };
}

/** Se pone antes de cargar cada página: apunta el ancho de la barra en CADA cuadro, desde el primero en que ya tiene su estilo. */
export function vigilarAnchoAlCargar() {
  const anchos: number[] = [];
  (window as any).__anchosAlCargar = anchos;
  const paso = () => {
    const nav = document.querySelector("nav");
    if (nav && getComputedStyle(nav).position === "fixed") anchos.push(nav.getBoundingClientRect().width);
    requestAnimationFrame(paso);
  };
  requestAnimationFrame(paso);
}

/** Se pone antes de cargar cada página: apunta si el navegador hizo la transición entre páginas y qué piezas movió. */
export function vigilarTransicion() {
  window.addEventListener("pagereveal", (suceso: any) => {
    const t = suceso.viewTransition;
    const nota: any = { hay: !!t, lista: false, fin: false, error: "", piezas: [] };
    window.__transicion = nota;
    if (!t) return;
    t.ready.then(
      () => {
        nota.lista = true;
        nota.piezas = document
          .getAnimations()
          .filter((a: any) => String(a.effect?.pseudoElement ?? "").startsWith("::view-transition"))
          .map((a: any) => ({ pieza: a.effect.pseudoElement, dura: a.effect.getComputedTiming().duration, desde: String(a.effect.getKeyframes()[0]?.transform ?? "") }));
      },
      (error: unknown) => (nota.error = String(error)),
    );
    t.finished.then(
      () => (nota.fin = true),
      (error: unknown) => (nota.error = String(error)),
    );
  });
}

/** Baja la página hasta el final y dice dónde termina lo último que se ve (y si el documento se movió). */
export function bajarAlFinal() {
  const hoja = document.querySelector("body>main");
  hoja.scrollTo(0, hoja.scrollHeight);
  const ultimo = [...hoja.children].filter((e: any) => e.getBoundingClientRect().height > 0).at(-1) as any;
  return { finDeLoUltimo: ultimo.getBoundingClientRect().bottom as number, bajado: hoja.scrollTop as number, documento: [window.scrollY, document.documentElement.scrollTop, document.body.scrollTop] as number[] };
}

/** Pone la página en una altura (o al final) de un golpe, como cuando se suelta un deslizamiento largo. */
export function ponerEn(altura: number | "fin") {
  const hoja = document.querySelector("body>main");
  hoja.scrollTo(0, altura === "fin" ? hoja.scrollHeight : altura);
  return hoja.scrollTop as number;
}

/** El chat: dónde termina la caja de escribir y cuánto se puede subir en la ventana de mensajes. */
export function medirChat() {
  const ventana = document.querySelector(".charla .ventana");
  const caja = document.querySelector(".charla .linea-de-escribir") ?? document.querySelector(".charla");
  // Lo primero del chat ya no son las salas en fila (2026-12-26): es el renglón con el botón que abre la lista de temas, salas
  // y agentes. Lo que no puede quedar bajo la hora del teléfono es ese botón.
  const arriba = document.querySelector(".charla .chat-arriba");
  const sala = arriba?.querySelector("a,button");
  const c = sala?.getBoundingClientRect();
  return {
    finDeLaCaja: caja.getBoundingClientRect().bottom as number,
    sube: (ventana.scrollHeight - ventana.clientHeight) as number,
    inicioDeLoDeArriba: (arriba ? arriba.getBoundingClientRect().top : -1) as number,
    // Lo que recibe el dedo en el centro de la primera sala es esa sala (nada la tapa).
    loDeArribaSeToca: (c ? sala.contains(document.elementFromPoint(c.left + c.width / 2, c.top + c.height / 2)) : false) as boolean,
  };
}

/** Dónde empieza lo primero de la pantalla (para saber que no queda bajo la hora del teléfono). */
export function inicioDeLaHoja() {
  return document.querySelector("body>main").firstElementChild.getBoundingClientRect().top as number;
}

/** Cada «en tal tema» del chat: cuánto mide de alto, si el título se cortó con «…» y cuánto se sale de su burbuja. */
export function renglonesDeTema() {
  return [...document.querySelectorAll(".charla .en-tema")].map((p: any) => {
    const titulo = p.querySelector(".de-tema");
    return {
      texto: p.textContent as string,
      alto: p.getBoundingClientRect().height as number,
      renglon: parseFloat(getComputedStyle(p).lineHeight),
      cortado: !!titulo && titulo.scrollWidth > titulo.clientWidth,
      sobra: (p.getBoundingClientRect().right - p.closest(".burbuja").getBoundingClientRect().right) as number,
    };
  });
}

/** El número de un mensaje cuyo tema no cabe en su renglón. */
export function mensajeDeTituloLargo() {
  const titulo: any = [...document.querySelectorAll(".charla .en-tema .de-tema")].find((x: any) => x.scrollWidth > x.clientWidth);
  return Number(titulo.closest(".turno").id.slice(1));
}

/** Los nombres y los códigos que se tocan dentro de un texto: cuánto mide lo que recibe el dedo, y si llega de verdad ahí. */
export function tocablesDelTexto() {
  return [...document.querySelectorAll(".charla .cuerpo :is(.mencion,.trae):is(a,button)")].map((x: any) => {
    x.scrollIntoView({ block: "center" });
    const c = x.getBoundingClientRect();
    const recibe = (y: number) => x.contains(document.elementFromPoint(c.left + c.width / 2, y)) as boolean;
    const [arriba, abajo] = [recibe(c.top + 2), recibe(c.bottom - 2)];
    // El párrafo tiene que medir lo mismo que si no creciera nada.
    const alto = () => x.closest(".cuerpo").getBoundingClientRect().height as number;
    const conToque = alto();
    x.style.cssText = "padding:0!important;margin:0!important";
    const sinToque = alto();
    x.style.cssText = "";
    return { texto: x.textContent as string, alto: c.height as number, arriba, abajo, separa: conToque - sinToque };
  });
}

/** «Leer N palabras más» y el pie de su mensaje: cuánto hueco queda de alto entre los dos, o si se pisan (menos de cero). */
export function huecoAntesDelPie() {
  return [...document.querySelectorAll(".charla .largo")].map((x: any) => {
    const pie = x.closest(".burbuja").querySelector(".pie").getBoundingClientRect();
    return (pie.top - x.querySelector(".leer").getBoundingClientRect().bottom) as number;
  });
}

/** «Escuchar» y «Copiar» de cada mensaje: cuánto miden, si reciben el toque en sus cuatro bordes y si tapan «Leer N palabras más». */
export function botonesDelPie() {
  return [...document.querySelectorAll(".charla .hacer button")].map((x: any) => {
    x.scrollIntoView({ block: "center" });
    const c = x.getBoundingClientRect();
    const recibe = (a: number, b: number) => x.contains(document.elementFromPoint(a, b)) as boolean;
    const [mx, my] = [c.left + c.width / 2, c.top + c.height / 2];
    const leer = x.closest(".burbuja").querySelector(".leer")?.getBoundingClientRect();
    return {
      nombre: x.getAttribute("aria-label") as string,
      // Lo que mide de verdad: al entrar, los mensajes crecen un poquito y la caja en pantalla sale menor.
      ancho: x.offsetWidth as number,
      alto: x.offsetHeight as number,
      recibe: [recibe(mx, c.top + 2), recibe(mx, c.bottom - 2), recibe(c.left + 2, my), recibe(c.right - 2, my)],
      izquierda: c.left as number,
      pisaLeer: leer ? ((leer.bottom - c.top) as number) : 0,
    };
  });
}

/** La línea que dice dónde cae la respuesta, con su «Quitar». */
export function aDondeVa() {
  const caja: any = document.querySelector(".a-donde");
  const titulo = caja.querySelector(".de-tema");
  const quitar = caja.lastElementChild.getBoundingClientRect();
  return {
    alto: caja.getBoundingClientRect().height as number,
    cortado: titulo.scrollWidth > titulo.clientWidth,
    quitar: { alto: quitar.height as number, ancho: quitar.width as number, derecha: quitar.right as number },
    ancho: document.documentElement.scrollWidth as number,
  };
}

/** Lo que la barra hereda del ritmo: `--p` sigue los píxeles bajados; debajo de la barra la herencia se corta. */
export function ritmo() {
  const nav = document.querySelector("nav");
  const hoja = document.querySelector("body>main");
  const copia = document.querySelector(".reflejo-hoja");
  return {
    bajado: hoja.scrollTop as number,
    p: Number(getComputedStyle(nav).getPropertyValue("--p")),
    pDentro: Number(getComputedStyle(nav.querySelector("ul")).getPropertyValue("--p")),
    margenDeLaCopia: copia ? parseFloat(getComputedStyle(copia).marginTop) : null,
  };
}

/** Para esperar sin dormir: ¿ya bajó la hoja (o el documento, en pantalla ancha) más de `minimo`? */
export function yaBajo({ quien, minimo }: { quien: "hoja" | "documento"; minimo: number }): boolean {
  return (quien === "hoja" ? document.querySelector("body>main").scrollTop : window.scrollY) > minimo;
}

/** Para esperar sin dormir: la página nueva ya se mostró y su transición (si la hubo) terminó. Devuelve la nota. */
export function transicionTerminada() {
  const nota = window.__transicion;
  return nota && (nota.fin || nota.error || !nota.hay) ? (nota as { hay: boolean; lista: boolean; fin: boolean; error: string; piezas: Array<{ pieza: string; dura: number; desde: string }> }) : null;
}

/** El acabado de la barra: lo que tiene que ser igual en el celular y en pantalla ancha. */
export function acabado() {
  const nav = document.querySelector("nav");
  const [barra, antes, filo] = [getComputedStyle(nav), getComputedStyle(nav, "::before"), getComputedStyle(nav, "::after")];
  const capsula = [...document.querySelectorAll(".pastilla")].find((e: any) => e.getClientRects().length > 0);
  return {
    fondo: [barra.backgroundColor, antes.backgroundColor] as string[],
    vidrio: [barra.backdropFilter, antes.backdropFilter] as string[],
    filo: filo.boxShadow as string,
    redondeo: barra.borderRadius as string,
    capsula: getComputedStyle(capsula).backgroundColor as string,
  };
}

/** Las piezas que una caja de más arriba recorta (con 6 px de aire para su aro) o que se salen de la pantalla. */
export function piezasCortadas(cuales: string): string[] {
  return [...document.querySelectorAll(cuales)].flatMap((pieza: any) => {
    const p = pieza.getBoundingClientRect();
    if (p.left < 6 || p.right > innerWidth - 6) return [`${pieza.textContent}: fuera de la pantalla`];
    for (let caja = pieza.parentElement; caja && caja.tagName !== "MAIN"; caja = caja.parentElement) {
      const c = caja.getBoundingClientRect();
      if (getComputedStyle(caja).overflow !== "visible" && (p.top - 6 < c.top || p.left - 6 < c.left || p.right + 6 > c.right || p.bottom + 6 > c.bottom)) return [`${pieza.textContent}: la corta ${caja.className}`];
    }
    return [];
  });
}

/** La lista de la arroba (src/guion_chat.ts) tal como quedó: qué ofrece, cuál está marcada, dónde cae y cómo quedó la caja de escribir. */
export function arroba() {
  const campo = document.activeElement?.tagName === "TEXTAREA" ? document.activeElement : document.querySelector("body>main textarea[data-arroba]");
  const lista = document.querySelector("body>main .arroba");
  const abierta = !!lista && !lista.hidden && lista.getClientRects().length > 0;
  const caja = (e: any): Caja => {
    const r = e.getBoundingClientRect();
    return { x: r.x, y: r.y, ancho: r.width, alto: r.height };
  };
  const filas = abierta ? [...lista.querySelectorAll("[role=option]")] : [];
  const marcada = filas.find((f: any) => f.getAttribute("aria-selected") === "true");
  const enviar = campo.form.querySelector("button:not(.ir):not([type=button])");
  return {
    abierta,
    nombres: filas.map((f: any) => f.querySelector("strong").textContent as string),
    detalles: filas.map((f: any) => f.querySelector("small").textContent as string),
    marcada: marcada ? (marcada.querySelector("strong").textContent as string) : "",
    idMarcada: marcada ? (marcada.id as string) : "",
    cajaMarcada: marcada ? caja(marcada) : null,
    altos: filas.map((f: any) => f.getBoundingClientRect().height as number),
    resto: abierta ? (lista.querySelector("p").hidden ? "" : (lista.querySelector("p").textContent as string)) : "",
    etiquetasDentro: abierta ? (lista.querySelectorAll("b, i, script, a").length as number) : 0,
    lista: abierta ? caja(lista) : null,
    listaBaja: abierta ? ((lista.scrollHeight - lista.clientHeight) as number) : 0,
    posicion: abierta ? (getComputedStyle(lista).position as string) : "",
    fondo: abierta ? (getComputedStyle(lista).backgroundColor as string) : "",
    borde: abierta ? (getComputedStyle(lista).borderTopWidth as string) : "",
    rolDeLaLista: abierta ? (lista.querySelector("ul").getAttribute("role") as string) : "",
    idDeLaLista: abierta ? (lista.querySelector("ul").id as string) : "",
    campo: caja(campo),
    enviar: enviar ? caja(enviar) : null,
    valor: campo.value as string,
    cursor: [campo.selectionStart, campo.selectionEnd] as number[],
    conFoco: document.activeElement === campo,
    rol: campo.getAttribute("role") as string | null,
    expandido: campo.getAttribute("aria-expanded") as string | null,
    controla: campo.getAttribute("aria-controls") as string | null,
    apunta: campo.getAttribute("aria-activedescendant") as string | null,
    voz: (campo.form.querySelector("p[role=status].oculto")?.textContent ?? "") as string,
    ancho: innerWidth as number,
    alto: innerHeight as number,
    sobraDeAncho: (document.documentElement.scrollWidth - innerWidth) as number,
  };
}

/** Pone un texto en la caja con el cursor en un sitio, o lo «pega» ahí (el navegador avisa `insertFromPaste`, como al pegar de verdad). */
export function ponerTexto([texto, cursor, pegado]: [string, number, boolean]): void {
  const campo = document.querySelector("body>main textarea[data-arroba]");
  campo.focus();
  if (pegado) campo.setRangeText(texto, campo.selectionStart, campo.selectionEnd, "end");
  else {
    campo.value = texto;
    campo.setSelectionRange(cursor, cursor);
  }
  campo.dispatchEvent(new window.InputEvent("input", { bubbles: true, inputType: pegado ? "insertFromPaste" : "insertText" }));
}

/** La forma del chat: dónde cae la columna, qué lleva fondo y dónde quedan los botones de cada mensaje. */
export function formaDelChat() {
  const caja = (x: any) => {
    const c = x?.getBoundingClientRect();
    return c ? { izq: c.left as number, der: c.right as number, arriba: c.top as number, abajo: c.bottom as number, ancho: c.width as number, alto: c.height as number } : null;
  };
  const sinFondo = (x: any): boolean => {
    if (!x) return true;
    const e = getComputedStyle(x);
    return /rgba\(0, 0, 0, 0\)|transparent/.test(e.backgroundColor) && e.backgroundImage === "none";
  };
  const visible = (x: any): boolean => !!x && getComputedStyle(x).display !== "none" && x.getBoundingClientRect().width > 0;
  const ventana = document.querySelector(".charla .ventana");
  const lado = document.querySelector(".charla .lado");
  const centro = document.querySelector(".charla .centro");
  const medio = caja(centro)!;
  const enMedio = document.elementFromPoint((medio.izq + medio.der) / 2, (medio.arriba + medio.abajo) / 2);
  return {
    sobraDeAncho: (document.documentElement.scrollWidth - innerWidth) as number,
    ancho: innerWidth,
    centro: medio,
    columna: caja(document.querySelector(".charla .tira"))!,
    escribir: caja(document.querySelector(".charla .linea-de-escribir"))!,
    barra: caja(document.querySelector("nav"))!,
    ventanaSinCaja: sinFondo(ventana) && parseFloat(getComputedStyle(ventana).borderTopLeftRadius) === 0 && sinFondo(ventana.firstElementChild) && sinFondo(document.querySelector(".charla .conversacion")),
    lado: { visible: visible(lado), caja: caja(lado), tapaLaConversacion: !!lado && lado.contains(enMedio) },
    abre: visible(document.querySelector(".chat-arriba .abre-lista")),
    pliega: visible(document.querySelector(".chat-arriba .pliega-lista")),
    donde: (document.querySelector(".chat-donde strong")?.textContent ?? "") as string,
    opciones: [...document.querySelectorAll(".interruptor > *")].map((o: any) => ({ nombre: o.textContent as string, marcada: o.getAttribute("aria-current") === "true", alto: o.getBoundingClientRect().height as number, ancho: o.getBoundingClientRect().width as number })),
    filas: [...document.querySelectorAll(".charla .lado :is(.salas,.gente,.de-que li) > :is(a,button)")].filter(visible).map((f: any) => ({ texto: (f.textContent as string).trim(), alto: f.getBoundingClientRect().height as number, der: f.getBoundingClientRect().right as number })),
    mensajes: [...document.querySelectorAll(".charla .turno")].map((li: any) => {
      const burbuja = li.querySelector(".burbuja"), globo = li.querySelector(".globo"), pie = li.querySelector(".al-pie"), cuerpo = li.querySelector(".cuerpo, .largo"), cara = li.querySelector(".firma .avatar"), nombre = li.querySelector(".firma strong");
      return {
        mio: li.classList.contains("mio") as boolean,
        sigue: li.classList.contains("sigue") as boolean,
        burbujaSinFondo: sinFondo(burbuja) && sinFondo(li),
        globoSinFondo: sinFondo(globo),
        globo: caja(globo)!,
        pie: caja(pie)!,
        texto: caja(cuerpo),
        cara: caja(cara),
        nombre: caja(nombre),
        botones: [...pie.querySelectorAll("button, a")].map((b: any) => caja(b)!),
      };
    }),
  };
}

/**
 * El contraste de cada texto contra lo que tiene detrás (WCAG: 4,5 para letra normal). Los colores se leen ya calculados, y
 * los que llevan transparencia se ponen encima de lo que hay debajo, de afuera hacia adentro.
 */
export function contrastes(selectores: string[]) {
  const lienzo = document.createElement("canvas");
  lienzo.width = lienzo.height = 1;
  const tinta = lienzo.getContext("2d", { willReadFrequently: true });
  const leer = (color: string): number[] => {
    tinta.clearRect(0, 0, 1, 1);
    tinta.fillStyle = "rgba(0,0,0,0)";
    tinta.fillStyle = color;
    tinta.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = tinta.getImageData(0, 0, 1, 1).data;
    // El lienzo guarda el color ya multiplicado por su transparencia: se deshace.
    return a ? [r, g, b, a / 255] : [0, 0, 0, 0];
  };
  const sobre = (arriba: number[], abajo: number[]): number[] => [0, 1, 2].map((i) => arriba[i] * arriba[3] + abajo[i] * (1 - arriba[3])).concat(1);
  const luz = (c: number[]): number => {
    const [r, g, b] = c.slice(0, 3).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const fondoDe = (x: any): number[] => {
    const capas: number[][] = [];
    for (let e = x; e; e = e.parentElement) capas.push(leer(getComputedStyle(e).backgroundColor));
    let fondo = [255, 255, 255, 1];
    for (const capa of capas.reverse()) if (capa[3]) fondo = sobre(capa, fondo);
    return fondo;
  };
  return selectores.map((selector) => {
    const todos = [...document.querySelectorAll(selector)].filter((x: any) => x.getBoundingClientRect().width > 0);
    let peor = 99;
    for (const x of todos) {
      const fondo = fondoDe(x);
      const letra = sobre(leer(getComputedStyle(x).color), fondo);
      const [a, b] = [luz(letra), luz(fondo)].sort((m, n) => n - m);
      peor = Math.min(peor, (a + 0.05) / (b + 0.05));
    }
    return { selector, cuantos: todos.length, contraste: Math.round(peor * 100) / 100 };
  });
}
