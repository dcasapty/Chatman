/**
 * El guion del chat: abre la conversación donde la persona dejó de leer, el triángulo que lee un mensaje, y el que lo copia. Es propio,
 * lo único que manda es hasta qué mensaje bajó, y solo va donde hay conversación (lo pidió la persona dueña el 2026-12-24 y el 25). Sin él, el chat funciona igual: los botones no se ven.
 *
 * Y la arroba (lo pidió la persona dueña el 2026-12-26): al escribir «@» en una caja del chat (el chat, responder en un tema, tema
 * nuevo) sale a quién se puede mencionar y se filtra mientras se escribe. La lista la pone el servidor en la página
 * (`quienesEnArroba`, src/paginas_menciones.ts): no se pide nada a la red. Lo elegido se escribe como texto, igual que a mano, y
 * lo lee `reconocer` (src/menciones.ts) como siempre: sin guion, escribir «@Nombre» sigue valiendo.
 *
 * En vivo (lo pidió la persona dueña el 2026-12-26): con el chat o un tema a la vista, cada 4 segundos pregunta a `/chat/vivo` por el
 * número del último mensaje. Si subió, trae esta misma página y agrega al final los mensajes que le siguen al último que hay aquí: los
 * arma el servidor, igual que siempre. No recarga: lo escrito, lo que suena y el lugar donde se lee quedan como estaban. Con la
 * pantalla apagada o en otra pestaña no pregunta; al volver, pregunta de una vez. Mirando mensajes anteriores no corre.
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
  // ---- La arroba: al escribir «@» sale, encima de la caja, a quién se puede mencionar; se filtra al seguir escribiendo.
  // La lista viene en la página (no se pide nada). Lo que se elige se escribe igual que a mano: el servidor lo lee como siempre.
  {
    const MAX = 30;
    const ATRIBUTOS = ["role", "aria-expanded", "aria-controls", "aria-autocomplete", "aria-haspopup", "aria-activedescendant"];
    let campo = null, caja = null, lista = null, resto = null, voz = null, quienes = null, vistos = [], activo = 0, desde = -1, cerrado = -1, tocando = false;
    // Sin mayúsculas, tildes, espacios ni signos: «d casa» y «dcasa» son lo mismo.
    const plano = (s) => s.normalize("NFD").toLowerCase().replace(/[^\\p{L}\\p{N}]+/gu, "");
    const todos = () => {
      if (quienes) return quienes;
      const pieza = document.getElementById("arroba");
      if (!pieza) return [];
      quienes = [];
      try {
        for (const [n, d, i, f, c] of JSON.parse(pieza.dataset.quienes)) quienes.push({ n, d, i, f, c, p: plano(n), colas: n.split(/\\s+/).map((_, k, a) => plano(a.slice(k).join(""))) });
      } catch {}
      return quienes;
    };
    const abierta = () => !!caja && !caja.hidden;
    const cerrar = () => {
      if (!abierta()) return;
      caja.hidden = true;
      desde = -1;
      for (const a of ATRIBUTOS) campo.removeAttribute(a);
    };
    const marcar = (k) => {
      const filas = lista.children;
      if (!filas.length) return;
      activo = (k + filas.length) % filas.length;
      for (let i = 0; i < filas.length; i++) filas[i].setAttribute("aria-selected", i === activo ? "true" : "false");
      campo.setAttribute("aria-activedescendant", filas[activo].id);
      const li = filas[activo];
      if (li.offsetTop < caja.scrollTop) caja.scrollTop = li.offsetTop - 6;
      else if (li.offsetTop + li.offsetHeight > caja.scrollTop + caja.clientHeight) caja.scrollTop = li.offsetTop + li.offsetHeight - caja.clientHeight + 6;
    };
    // Encima de la caja de escribir (el teclado del teléfono tapa lo de abajo), y nunca más alta que lo que queda a la vista.
    const colocar = () => {
      const f = campo.form.getBoundingClientRect(), t = campo.getBoundingClientRect();
      const izquierda = f.width <= 480 ? 0 : t.left - f.left;
      const techo = Math.max(raiz.getBoundingClientRect().top, window.visualViewport ? visualViewport.offsetTop : 0, 0);
      caja.style.left = izquierda + "px";
      caja.style.width = Math.min(440, f.width - izquierda) + "px";
      caja.style.bottom = f.bottom - t.top + 6 + "px";
      caja.style.maxHeight = Math.max(104, Math.min(300, t.top - techo - 14)) + "px";
    };
    const pintar = () => {
      lista.replaceChildren(...vistos.slice(0, MAX).map((x, k) => {
        const li = document.createElement("li");
        li.id = "arroba-" + k;
        li.dataset.k = k;
        li.setAttribute("role", "option");
        li.setAttribute("aria-label", x.n + ", " + x.d);
        const cara = document.createElement("span");
        cara.className = "avatar" + (x.c === "h" ? " humano" : "");
        cara.setAttribute("aria-hidden", "true");
        cara.textContent = x.i;
        if (x.f) {
          const foto = document.createElement("img");
          foto.alt = "";
          foto.src = x.f;
          cara.append(foto);
        }
        const nombre = document.createElement("strong"), de = document.createElement("small"), texto = document.createElement("span");
        nombre.textContent = x.n;
        de.textContent = x.d;
        texto.append(nombre, de);
        li.append(cara, texto);
        return li;
      }));
      const mas = vistos.length - MAX;
      resto.hidden = mas <= 0;
      resto.textContent = mas > 0 ? "Hay " + mas + " más: sigue escribiendo el nombre." : "";
    };
    const armar = () => {
      caja = document.createElement("div");
      caja.className = "arroba";
      caja.hidden = true;
      lista = document.createElement("ul");
      lista.id = "arroba-lista";
      lista.setAttribute("role", "listbox");
      lista.setAttribute("aria-label", "A quién mencionar");
      resto = document.createElement("p");
      resto.className = "tenue";
      voz = document.createElement("p");
      voz.className = "oculto";
      voz.setAttribute("role", "status");
      caja.append(lista, resto);
      // Tocar la lista no le quita el cursor a la caja de escribir (ni cierra el teclado).
      caja.addEventListener("mousedown", (e) => e.preventDefault());
      caja.addEventListener("pointerdown", () => (tocando = true));
      for (const e of ["pointerup", "pointercancel"]) caja.addEventListener(e, () => setTimeout(() => { tocando = false; if (document.activeElement !== campo) cerrar(); }, 350));
      caja.addEventListener("click", (e) => {
        const li = e.target.closest("li[role=option]");
        if (li) elegir(Number(li.dataset.k));
      });
    };
    const elegir = (k) => {
      const x = vistos[k];
      if (!x || desde < 0) return;
      const i = desde, fin = campo.selectionStart;
      // Si ya seguía un espacio, se aprovecha: no quedan dos.
      const yaHay = /^[ \\t]/.test(campo.value.slice(fin));
      campo.focus();
      campo.setRangeText("@" + x.n + (yaHay ? "" : " "), i, fin, "end");
      if (yaHay) campo.setSelectionRange(campo.selectionStart + 1, campo.selectionStart + 1);
      cerrar();
      cerrado = i;
      voz.textContent = "Mencionaste a " + x.n + ".";
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    };
    const mirar = (pegado) => {
      const v = campo.value, c = campo.selectionStart;
      const i = c === campo.selectionEnd ? v.lastIndexOf("@", c - 1) : -1;
      const q = i < 0 ? "" : v.slice(i + 1, c);
      // La misma regla del servidor: una «@» pegada a una letra, a un punto o a otra «@» (un correo, «a@b») no menciona a nadie.
      if (i < 0 || q.length > 40 || /^\\s|[\\n@]/.test(q) || (i > 0 && /[\\p{L}\\p{N}_.@\\/+-]/u.test(v[i - 1]))) { cerrado = -1; return cerrar(); }
      if (i === cerrado || pegado || !campo.form) return cerrar();
      cerrado = -1;
      const p = plano(q);
      // Por el comienzo del nombre, por el de una de sus palabras o, con dos letras o más, por un pedazo de en medio.
      const rango = (x) => (x.p.startsWith(p) ? 0 : x.colas.some((cola) => cola.startsWith(p)) ? 1 : p.length > 1 && x.p.includes(p) ? 2 : 3);
      const hallados = !q ? todos() : !p ? [] : [0, 1, 2].flatMap((r) => todos().filter((x) => rango(x) === r));
      // Nadie se llama así, o ya escribió el nombre entero y siguió de largo: se quita sola.
      if (!hallados.length || (/\\s$/.test(q) && hallados.every((x) => x.p === p))) return cerrar();
      if (!caja) armar();
      if (caja.parentNode !== campo.form) {
        campo.form.classList.add("con-arroba");
        campo.form.append(caja, voz);
      }
      desde = i;
      vistos = hallados;
      pintar();
      caja.hidden = false;
      colocar();
      caja.scrollTop = 0;
      campo.setAttribute("role", "combobox");
      campo.setAttribute("aria-expanded", "true");
      campo.setAttribute("aria-controls", "arroba-lista");
      campo.setAttribute("aria-autocomplete", "list");
      campo.setAttribute("aria-haspopup", "listbox");
      marcar(0);
      const n = hallados.length;
      voz.textContent = (n === 1 ? "1 nombre: " + hallados[0].n + "." : n + " nombres. Flechas para moverte.") + " Enter para elegir, Escape para cerrar.";
    };
    const esCampo = (e) => e.target instanceof HTMLTextAreaElement && "arroba" in e.target.dataset;
    raiz.addEventListener("input", (e) => {
      if (!esCampo(e)) return;
      if (campo !== e.target) { if (campo) cerrar(); campo = e.target; cerrado = -1; }
      mirar(e.inputType === "insertFromPaste" || e.inputType === "insertFromDrop");
    });
    // Si mueve el cursor con la lista abierta, la lista lo sigue (o se quita).
    for (const e of ["click", "keyup"]) raiz.addEventListener(e, (x) => { if (abierta() && x.target === campo && (e === "click" || /^(Arrow(Left|Right)|Home|End)$/.test(x.key))) mirar(false); });
    raiz.addEventListener("keydown", (e) => {
      if (!abierta() || e.target !== campo || e.isComposing) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") marcar(activo + (e.key === "ArrowDown" ? 1 : -1));
      else if (e.key === "Enter" || (e.key === "Tab" && !e.shiftKey)) elegir(activo);
      // Escape quita la lista y nada más: lo escrito se queda, y no vuelve a salir para esa misma «@».
      else if (e.key === "Escape") { cerrado = desde; cerrar(); }
      else return;
      e.preventDefault();
    });
    raiz.addEventListener("focusout", (e) => { if (e.target === campo && !tocando) cerrar(); });
    window.visualViewport?.addEventListener("resize", () => abierta() && colocar());
  }
  // ---- Antes de enviar (auditoría del 2026-12-27). Dos cosas que el servidor no puede rescatar después:
  // un envío de más de 40 MB no se lee (y lo escrito se perdía), y un botón de decidir sobre el tema no llevaba lo que había en la caja.
  {
    // El mismo tope del servidor (MAX_BYTES_ENVIO, src/http.ts): una prueba exige que sean iguales.
    const TOPE = 41943040;
    raiz.addEventListener("submit", (e) => {
      const f = e.target;
      if (!(f instanceof HTMLFormElement)) return;
      // Los botones de decidir (otro formulario) se llevan lo que estaba a medio escribir en la caja de responder: se guarda como borrador.
      const guarda = f.querySelector("input[name=borrador]"), caja = raiz.querySelector("form#responder textarea[name=texto]");
      if (guarda && caja) guarda.value = caja.value;
      // Un enlace de la pantalla (que también es un botón del formulario) no manda archivos: solo cuenta el envío de verdad.
      if (e.submitter && e.submitter.hasAttribute("formaction")) return;
      let peso = 0;
      for (const campo of f.querySelectorAll("input[type=file]")) for (const a of campo.files || []) peso += a.size;
      f.querySelector(".muy-pesado")?.remove();
      if (peso <= TOPE) return;
      e.preventDefault();
      const p = document.createElement("p");
      p.className = "aviso muy-pesado";
      p.setAttribute("role", "alert");
      p.textContent = "Los archivos pesan " + Math.ceil(peso / 1048576) + " MB y el tope es " + Math.floor(TOPE / 1048576) + " MB por envío. No se envió nada y tu texto sigue aquí: quita algún archivo o mándalos en mensajes separados.";
      f.prepend(p);
      p.scrollIntoView({ block: "nearest" });
    }, true);
  }
  // ---- Donde se quedó leyendo: se abre en lo primero que no ha visto, y se recuerda hasta dónde baja.
  // En el chat baja la ventana; dentro de un tema, la página entera.
  const caja = raiz.querySelector(".ventana");
  const ventana = caja || raiz.querySelector("ol[data-lee]");
  if (ventana) {
    const filas = [...ventana.querySelectorAll("li[id^=m]")];
    const numero = (li) => Number(li.id.slice(1));
    // Un enlace a un mensaje de un tema (#m12) manda sobre lo sin leer.
    const lugar = (caja || !location.hash) && ventana.dataset.abrir && document.getElementById(ventana.dataset.abrir);
    let nuevo = Number(ventana.dataset.nuevo);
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
    // «Ir a lo último» da por leído todo lo de esta sala (lo pidió el dueño el 2026-12-27): quien salta al final ya no quiere que lo de
    // en medio le siga saliendo como nuevo. Vale para el botón de bajar y para llegar con ese enlace desde otra página.
    const todoLeido = () => {
      const ultimo = filas.length ? numero(filas[filas.length - 1]) : 0;
      paso = true;
      if (!("lee" in ventana.dataset) || ultimo <= dicho) return;
      dicho = ultimo;
      const campo = raiz.querySelector("input[name=leido]");
      if (campo) campo.value = ultimo;
      fetch("/chat/leido", { method: "POST", body: new URLSearchParams({ sala: ventana.dataset.lee, leido: ultimo }), keepalive: true }).catch(() => {});
    };
    ventana.querySelector(".bajar")?.addEventListener("click", () => { ventana.scrollTo({ top: 0, behavior: "smooth" }); todoLeido(); });
    if ("todoLeido" in ventana.dataset) todoLeido();
    const alEntrar = () => setTimeout(recordar, 1200);
    if (document.prerendering) document.addEventListener("prerenderingchange", alEntrar, { once: true });
    else alEntrar();
    // Al irse (a otra pestaña de Chatman, a otra aplicación o al bloquear el teléfono) no se pierde lo último que bajó.
    raiz.addEventListener("submit", recordar, true);
    window.addEventListener("pagehide", recordar);
    // ---- En vivo (lo pidió la persona dueña el 2026-12-26): con el chat a la vista se pregunta cada pocos segundos por el número del
    // último mensaje. Si subió, se trae esta misma página y se agregan al final los mensajes que le siguen al último que hay aquí.
    // Lo escrito, lo que suena y el lugar donde se lee no se tocan. Con la pantalla apagada o en otra pestaña no se pregunta nada.
    const lista = caja ? caja.querySelector("ol.conversacion") : ventana;
    if ("vivo" in ventana.dataset) {
      const CADA = 4000;
      // «sabido»: hasta qué mensaje está al día esta pantalla. Solo sube cuando la página se trajo bien: si falla, se vuelve a intentar.
      let sabido = filas.length ? numero(filas[filas.length - 1]) : 0, reloj = 0, ocupado = false, fallas = 0, saltar = 0, fin = false;
      // Un letrero arriba, uno por asunto. Donde se escribe es un botón del formulario, como los demás enlaces: se lleva lo escrito.
      const avisar = (clave, texto) => {
        if (raiz.querySelector('.novedad[data-de="' + clave + '"]')) return;
        const p = document.createElement("p"), donde = location.pathname + location.search, forma = raiz.querySelector("form#escribir, form#responder");
        const a = document.createElement(forma ? "button" : "a");
        p.className = "novedad";
        p.dataset.de = clave;
        p.setAttribute("role", "status");
        if (forma) {
          a.className = "ir";
          a.setAttribute("role", "link");
          a.setAttribute("form", forma.id);
          a.formMethod = "post";
          a.formAction = "/chat/ir";
          a.formEnctype = "application/x-www-form-urlencoded";
          a.formNoValidate = true;
          a.name = "a";
          a.value = donde;
        } else a.href = donde;
        a.textContent = texto;
        p.append(a);
        raiz.append(p);
      };
      const callar = (clave) => raiz.querySelector('.novedad[data-de="' + clave + '"]')?.remove();
      const escribiendo = () => [...raiz.querySelectorAll("textarea")].some((t) => t.value.trim());
      // Devuelve si la página quedó al día (o avisada). Si no se pudo traer, no: se intenta otra vez en la próxima vuelta.
      const traer = async () => {
        const r = await fetch(location.pathname + location.search, { headers: { "Cache-Control": "no-cache" } });
        if (!r.ok || r.redirected) return false;
        const otra = new DOMParser().parseFromString(await r.text(), "text/html").querySelector(caja ? ".ventana ol.conversacion" : "ol[data-lee]");
        if (!filas.length || !lista) {
          // La sala estaba vacía y llegó lo primero: no hay lista a la que agregar. Se abre de nuevo, salvo que haya algo a medio escribir.
          if (!otra || !otra.querySelector("li[id^=m]")) return true;
          if (escribiendo()) avisar("nuevos", "Hay mensajes nuevos · Actualizar");
          else location.reload();
          return true;
        }
        const ancla = otra && otra.querySelector('[id="' + filas[filas.length - 1].id + '"]');
        // Llegaron más de los que caben en una página (o esta ya no es la última): no se adivina, se ofrece actualizar.
        if (!ancla || !("vivo" in (otra.closest(".ventana") || otra).dataset)) { if (otra) avisar("nuevos", "Hay mensajes nuevos · Actualizar"); return true; }
        const llegan = [];
        for (let n = ancla.nextElementSibling; n; n = n.nextElementSibling) if (!n.classList.contains("nuevos")) llegan.push(n);
        const frescas = llegan.filter((n) => /^m\\d+$/.test(n.id));
        if (!frescas.length) return true;
        // Quien no lo está viendo llegar (lee más arriba, o tiene el chat en otra pestaña) encuentra la línea de «Mensajes nuevos».
        const lejos = document.visibilityState !== "visible" || (caja ? -caja.scrollTop > 160 : lista.getBoundingClientRect().bottom > innerHeight + 160);
        if (lejos && !lista.querySelector(".nuevos") && frescas.some((n) => !n.classList.contains("mio"))) {
          const linea = document.createElement("li"), dentro = document.createElement("span");
          linea.className = "nuevos";
          linea.id = "nuevos";
          dentro.textContent = "Mensajes nuevos";
          linea.append(dentro);
          llegan.unshift(linea);
          // Desde aquí cuenta el botón de bajar: lo que vio llegar estando al final no se le cuenta como pendiente.
          nuevo = Number(frescas.find((n) => !n.classList.contains("mio")).id.slice(1));
        }
        // La ventana del chat crece desde abajo: a quien lee más arriba no se le mueve el renglón.
        const guia = lejos && caja ? filas[Math.max(0, hasta())] : null, estaba = guia ? guia.getBoundingClientRect().top : 0;
        lista.append(...llegan);
        if (guia) caja.scrollTop += guia.getBoundingClientRect().top - estaba;
        filas.push(...frescas);
        for (const n of frescas) botones.push(...n.querySelectorAll("button.oir"));
        mirar();
        if (!lejos) setTimeout(recordar, 800);
        return true;
      };
      // Una falla no apaga el vivo: se espera cada vez un poco más (hasta un minuto) y, si sigue, se dice arriba. Al volver, el letrero se quita.
      const fallo = () => {
        saltar = Math.min(15, 2 ** fallas++);
        if (fallas > 3) avisar("caido", "Sin conexión en vivo · Actualizar");
      };
      const preguntar = async () => {
        if (ocupado || fin || document.visibilityState !== "visible") return;
        if (saltar > 0) return void saltar--;
        ocupado = true;
        try {
          const r = await fetch("/chat/vivo", { cache: "no-store" });
          const n = r.ok && !r.redirected ? Number(await r.text()) : NaN;
          if (Number.isInteger(n)) {
            // Al día, o recién traído sin tropiezos.
            if (n <= sabido || (await traer())) { sabido = Math.max(sabido, n); fallas = 0; callar("caido"); }
            else fallo();
          } else if (r.redirected || r.ok || r.status === 401 || r.status === 403) {
            // La sesión venció: preguntar más no sirve. Se dice, y al tocarlo se entra de nuevo sin perder lo escrito.
            fin = true;
            callar("caido");
            avisar("sesion", "Tu sesión venció · Entrar de nuevo");
          } else if (r.status === 404) fin = true;
          else fallo();
        } catch {
          // Sin señal, o el servidor tropezó a medias.
          fallo();
        }
        ocupado = false;
      };
      const andar = () => {
        clearInterval(reloj);
        if (document.visibilityState !== "visible" || fin) return;
        // Al volver a mirar no se espera: se pregunta de una vez.
        saltar = 0;
        preguntar();
        reloj = setInterval(preguntar, CADA);
      };
      document.addEventListener("visibilitychange", andar);
      // Al volver con «atrás» la página sale tal como quedó: se pone al día de una vez.
      window.addEventListener("pageshow", (e) => e.persisted && andar());
      if (document.prerendering) document.addEventListener("prerenderingchange", andar, { once: true });
      else reloj = setInterval(preguntar, CADA);
    }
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
/** `pieza`: lo que el guion lee de la página (la lista de la arroba). Va al final, fuera de la copia de la barra. */
export const conGuionDelChat = (pagina: string, pieza = ""): string =>
  (pagina.includes(SITIO_DEL_GUION) ? pagina.replace(SITIO_DEL_GUION, `<script src="${RUTA_DEL_GUION}"></script>`) : pagina.replace("</body>", `<script src="${RUTA_DEL_GUION}" defer></script>\n</body>`)).replace("</body>", `${pieza}</body>`);
