/**
 * El guion del Cerebro de Memoria (lo pidió la persona dueña el 2026-12-28: «que se vea como el cerebro de Agents Office»).
 * Va solo en /memoria, en la vista Cerebro. Dibuja las lecciones como una red en tres dimensiones que gira y se acerca, con
 * los filtros a la izquierda («Explorar»), el buscador al instante y la ficha de la lección a la derecha. Es código propio:
 * no trae nada de terceros. Sin él, la misma pantalla muestra el dibujo quieto hecho en el servidor.
 *
 * Lo que escribió un agente entra siempre como texto (textContent), nunca como HTML.
 */
export const GUION_DE_MEMORIA = String.raw`(() => {
  const raiz = document.querySelector("body > main [data-cerebro]");
  if (!raiz) return;
  const vivo = raiz.querySelector(".mem-vivo"), quieto = raiz.querySelector(".mem-sin-guion");
  const lienzo = raiz.querySelector("canvas"), c = lienzo.getContext("2d");
  const explorar = raiz.querySelector(".mem-explorar"), ficha = raiz.querySelector(".mem-ficha"), globo = raiz.querySelector(".mem-globo");
  const caja = raiz.querySelector("[data-busca]"), hallados = raiz.querySelector("[data-hallados]"), cuerpo = raiz.querySelector("[data-filtros]");
  const cuenta = raiz.querySelector("[data-cuenta]"), nada = raiz.querySelector("[data-nada]");
  const el = (tag, clase, texto) => { const e = document.createElement(tag); if (clase) e.className = clase; if (texto !== undefined) e.textContent = texto; return e; };
  const llano = (s) => String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const azar = (n) => { let x = (n * 2654435761) >>> 0; x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13; return (x >>> 0) / 4294967296; };
  const DIA = 86400000, CENTRAL = 5;
  let N = [], L = [], porId = new Map(), vec = [], sistemas = {}, motivos = {}, edita = false, nombres = {};
  let F = { sis: [], cuando: "todo", conf: "todo", clase: "", conn: "todas", solo: false, color: "sistema", mot: {} };
  try { F = Object.assign(F, JSON.parse(localStorage.getItem("chatman.mem.f") || "{}")); } catch {}
  const guardar = () => { try { localStorage.setItem("chatman.mem.f", JSON.stringify(F)); } catch {} };
  let barrio = null, hallazgo = null, deServidor = new Map(), elegido = null, encima = null, listaAbierta = false;
  let ry = 0.5, rx = -0.25, cerca = 1, gira = !matchMedia("(prefers-reduced-motion: reduce)").matches, sucio = true, rotulos = [], ancho = 0, alto = 0, tinta = {};

  /* ---------- colores: los de la hoja, y uno estable por sistema ---------- */
  function leerTinta() {
    const s = getComputedStyle(raiz), v = (n) => s.getPropertyValue(n).trim();
    tinta = { tinta: v("--tinta"), tenue: v("--tenue"), agua: v("--agua"), naranja: v("--naranja"), fondo: v("--fondo"), solido: v("--solido"), claro: s.colorScheme.indexOf("light") === 0 || /^#[ef]/i.test(v("--fondo")) };
  }
  const tono = (s) => { let t = 7; for (const ch of String(s)) t = (Math.imul(t, 31) + ch.charCodeAt(0)) >>> 0; return t % 360; };
  const tonos = new Map();
  function repartirTonos() { const ids = Object.keys(sistemas).sort(); ids.forEach((id, i) => tonos.set(id, Math.round((200 + i * 360 / Math.max(ids.length, 1) * 0.618 * 1.618) % 360))); }
  const colorDe = (n, a) => {
    if (F.color === "confianza") return n.c === "comprobada" ? tinta.agua : n.c === "en_duda" ? tinta.naranja : tinta.tenue;
    const t = tonos.has(n.s) ? tonos.get(n.s) : tono(n.s);
    return "hsl(" + t + " " + (tinta.claro ? "52% 42%" : "58% 66%") + (a === undefined ? "" : " / " + a) + ")";
  };
  const colorDeSistema = (id) => "hsl(" + (tonos.has(id) ? tonos.get(id) : tono(id)) + " " + (tinta.claro ? "52% 42%" : "58% 66%") + ")";

  /* ---------- acomodar en tres dimensiones: cada sistema tira de las suyas a su lóbulo ---------- */
  function acomodar() {
    const ids = [...new Set(N.map((n) => n.s))].sort(), centro = new Map();
    ids.forEach((s, i) => { const y = ids.length === 1 ? 0 : 1 - 2 * (i + 0.5) / ids.length, r = Math.sqrt(1 - y * y), a = i * 2.39996; centro.set(s, [Math.cos(a) * r * 0.62, y * 0.5, Math.sin(a) * r * 0.62]); });
    for (const n of N) { const o = centro.get(n.s); n.x = o[0] + (azar(n.id) - 0.5) * 0.5; n.y = o[1] + (azar(n.id + 7919) - 0.5) * 0.5; n.z = o[2] + (azar(n.id + 104729) - 0.5) * 0.5; }
    for (let v = 0; v < 140; v++) {
      const calor = 0.06 * (1 - v / 140) + 0.004;
      for (const n of N) { n.fx = 0; n.fy = 0; n.fz = 0; }
      for (let i = 0; i < N.length; i++) for (let j = i + 1; j < N.length; j++) {
        const a = N[i], b = N[j]; let dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z; const d2 = dx * dx + dy * dy + dz * dz + 0.0004, f = 0.0035 / d2, d = Math.sqrt(d2);
        dx = dx / d * f; dy = dy / d * f; dz = dz / d * f; a.fx += dx; a.fy += dy; a.fz += dz; b.fx -= dx; b.fy -= dy; b.fz -= dz;
      }
      for (const l of L) { const a = N[l.a], b = N[l.b], dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 0.0001, f = (d - (l.fuerte ? 0.16 : 0.3)) * (l.fuerte ? 0.09 : 0.025) / d; a.fx += dx * f; a.fy += dy * f; a.fz += dz * f; b.fx -= dx * f; b.fy -= dy * f; b.fz -= dz * f; }
      for (const n of N) { const o = centro.get(n.s); n.fx += (o[0] - n.x) * 0.03; n.fy += (o[1] - n.y) * 0.03; n.fz += (o[2] - n.z) * 0.03; const m = Math.sqrt(n.fx * n.fx + n.fy * n.fy + n.fz * n.fz) || 1, p = Math.min(m, calor) / m; n.x += n.fx * p; n.y += n.fy * p; n.z += n.fz * p; }
    }
    let lejos = 0.0001; for (const n of N) lejos = Math.max(lejos, Math.sqrt(n.x * n.x + n.y * n.y + n.z * n.z));
    for (const n of N) { n.x /= lejos; n.y /= lejos; n.z /= lejos; }
  }
  const POLVO = Array.from({ length: 260 }, (_, i) => { const y = 1 - 2 * azar(i + 31), r = Math.sqrt(1 - y * y), a = azar(i + 977) * 6.2832, d = 1.15 + azar(i + 5) * 0.75; return [Math.cos(a) * r * d, y * d * 0.8, Math.sin(a) * r * d, 0.4 + azar(i + 3) * 0.9]; });

  /* ---------- qué pasa los filtros ---------- */
  const desde = () => { if (F.cuando === "hoy") { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); } return F.cuando === "7" ? Date.now() - 7 * DIA : F.cuando === "30" ? Date.now() - 30 * DIA : 0; };
  const lazoVale = (l) => l.por.some((m) => F.mot[m] !== false);
  const pasa = (n, sin) => (sin === "sis" || !F.sis.length || F.sis.includes(n.s)) && (!desde() || n.f >= desde()) && (F.conf === "todo" || n.c === F.conf) && (!F.clase || n.k === F.clase)
    && (F.conn !== "sueltas" || !n.d) && (F.conn !== "centrales" || n.d >= CENTRAL) && (!F.solo || !hallazgo || hallazgo.has(n.i)) && (!barrio || barrio.set.has(n.i));
  function ponerBarrio(n, saltos) {
    if (!n) { barrio = null; pintarFiltros(); return; }
    const set = new Set([n.i]); let orilla = [n.i];
    for (let s = 0; s < saltos; s++) { const sig = []; for (const i of orilla) for (const j of vec[i]) if (!set.has(j)) { set.add(j); sig.push(j); } orilla = sig; }
    barrio = { de: n, saltos, set }; pintarFiltros();
  }
  function limpiar() { F.sis = []; F.cuando = "todo"; F.conf = "todo"; F.clase = ""; F.conn = "todas"; F.solo = false; F.mot = {}; barrio = null; guardar(); pintarFiltros(); }

  /* ---------- el panel «Explorar» ---------- */
  function tramo(titulo, nota) { const s = el("section", "mem-tramo"); const h3 = el("h3", "", titulo); if (nota) h3.appendChild(el("small", "", nota)); s.appendChild(h3); return s; }
  function gajos(clave, opciones, valor, alElegir) {
    const g = el("span", "mem-gajos"); g.setAttribute("role", "group");
    for (const [v, t] of opciones) { const b = el("button", valor === v ? "on" : "", t); b.type = "button"; b.setAttribute("aria-pressed", String(valor === v)); b.addEventListener("click", () => alElegir(v)); g.appendChild(b); }
    return g;
  }
  function pintarFiltros() {
    cuerpo.textContent = "";
    const reg = tramo("Regiones", "cada sistema, un lóbulo");
    const fila = (id, nombre, n, on, color) => { const b = el("button", "mem-region" + (on ? " on" : "")); b.type = "button"; b.setAttribute("aria-pressed", String(on)); const i = el("i"); if (color) i.style.background = color; else i.className = "todas"; b.append(i, el("span", "", nombre), el("b", "", String(n)));
      b.addEventListener("click", () => { if (id === null) F.sis = []; else F.sis = F.sis.includes(id) ? F.sis.filter((x) => x !== id) : F.sis.concat(id); guardar(); pintarFiltros(); }); return b; };
    reg.appendChild(fila(null, "Todas las regiones", N.length, !F.sis.length));
    for (const id of [...new Set(N.map((n) => n.s))].sort()) reg.appendChild(fila(id, sistemas[id] || id, N.filter((n) => n.s === id && pasa(n, "sis")).length, F.sis.includes(id), colorDeSistema(id)));
    cuerpo.appendChild(reg);
    const pon = (k) => (v) => { F[k] = v; guardar(); pintarFiltros(); };
    let t = tramo("Cuándo"); t.appendChild(gajos("cuando", [["todo", "Siempre"], ["hoy", "Hoy"], ["7", "7 días"], ["30", "30 días"]], F.cuando, pon("cuando"))); cuerpo.appendChild(t);
    t = tramo("Confianza"); t.appendChild(gajos("conf", [["todo", "Todo"], ["comprobada", "Comprobadas"], ["sin_comprobar", "Sin comprobar"], ["en_duda", "En duda"]], F.conf, pon("conf"))); cuerpo.appendChild(t);
    t = tramo("Clase"); t.appendChild(gajos("clase", [["", "Todas"], ["implementacion", "Cómo se hizo"], ["falla", "Fallas"], ["regla", "Reglas"]], F.clase, pon("clase"))); cuerpo.appendChild(t);
    t = tramo("Sinapsis", "por qué se conectan");
    for (const m of Object.keys(motivos)) { const n = L.filter((l) => l.por.includes(m)).length; if (!n) continue; const r = el("label", "mem-sinapsis"); const ch = el("input"); ch.type = "checkbox"; ch.checked = F.mot[m] !== false; ch.addEventListener("change", () => { F.mot[m] = ch.checked; guardar(); pintarFiltros(); }); r.append(ch, el("i", "m-" + m), el("span", "", motivos[m]), el("b", "", String(n))); t.appendChild(r); }
    cuerpo.appendChild(t);
    t = tramo("Conexiones"); t.appendChild(gajos("conn", [["todas", "Todas"], ["centrales", "Centrales " + N.filter((n) => n.d >= CENTRAL).length], ["sueltas", "Sueltas " + N.filter((n) => !n.d).length]], F.conn, pon("conn"))); cuerpo.appendChild(t);
    t = tramo("Color"); t.appendChild(gajos("color", [["sistema", "Por sistema"], ["confianza", "Por confianza"]], F.color, pon("color"))); cuerpo.appendChild(t);
    if (barrio) { t = tramo("Vecindario"); const p = el("p", "mem-barrio", "Lo que está a " + barrio.saltos + (barrio.saltos === 1 ? " salto de «" : " saltos de «") + barrio.de.t + "»"); const x = el("button", "mem-x", "✕"); x.type = "button"; x.setAttribute("aria-label", "Quitar el vecindario"); x.addEventListener("click", () => ponerBarrio(null)); p.appendChild(x); t.append(p, gajos("barrio", [[1, "1 salto"], [2, "2 saltos"], [3, "3 saltos"]], barrio.saltos, (v) => ponerBarrio(barrio.de, v))); cuerpo.appendChild(t); }
    if (hallazgo) { const r = el("label", "mem-sinapsis"); const ch = el("input"); ch.type = "checkbox"; ch.checked = !!F.solo; ch.addEventListener("change", () => { F.solo = ch.checked; pintarFiltros(); }); r.append(ch, el("span", "", "Solo lo que encontré")); cuerpo.appendChild(r); }
    const visibles = N.filter((n) => pasa(n));
    if (F.sis.length || F.cuando !== "todo" || F.conf !== "todo" || F.clase || F.conn !== "todas" || F.solo || barrio || Object.values(F.mot).includes(false)) { const b = el("button", "mem-limpiar", "↺ Limpiar filtros"); b.type = "button"; b.addEventListener("click", limpiar); cuerpo.appendChild(b); }
    t = tramo("Herramientas");
    const util = (texto, href) => { const a = el("a", "mem-util", texto); a.href = href; return a; };
    if (edita) t.appendChild(util("✎ Nueva lección", "/memoria/nueva"));
    t.append(util("☰ Lista completa", "/memoria?vista=lista"), util("▤ Biblioteca por pieza", "/memoria?vista=piezas"), util("🗑 Retiradas", "/memoria?vista=lista&ver=retiradas"), util("⚑ Incidentes de cada sistema", "/incidentes"));
    cuerpo.appendChild(t);
    const d = el("details", "mem-tramo mem-lista"); d.open = listaAbierta; const su = el("summary", "", "Lista de lecciones "); su.appendChild(el("b", "", String(visibles.length))); d.appendChild(su);
    const ul = el("div", "mem-items"); const llenar = () => { ul.textContent = ""; for (const n of visibles) { const b = el("button", "", n.t); b.type = "button"; const i = el("i"); i.style.background = colorDe(n); b.prepend(i); b.addEventListener("click", () => elegir(n, true)); ul.appendChild(b); } };
    if (listaAbierta) llenar(); d.addEventListener("toggle", () => { listaAbierta = d.open; if (d.open) llenar(); }); d.appendChild(ul); cuerpo.appendChild(d);
    cuenta.textContent = visibles.length + " de " + N.length + " lecciones · " + L.filter(lazoVale).length + " conexiones";
    nada.hidden = visibles.length > 0;
    sucio = true;
  }

  /* ---------- buscar: al instante aquí, y a fondo (palabras y significado) en el servidor ---------- */
  let espera = 0, pedido = 0;
  function buscar() {
    const q = caja.value.trim(); clearTimeout(espera);
    if (q.length < 2) { hallazgo = null; deServidor = new Map(); F.solo = false; hallados.hidden = true; pintarFiltros(); return; }
    const palabras = llano(q).split(/\s+/).filter(Boolean);
    hallazgo = new Set(N.filter((n) => palabras.every((p) => n.llano.includes(p))).map((n) => n.i));
    deServidor = new Map(); pintarHallados(); pintarFiltros();
    const mio = ++pedido;
    espera = setTimeout(async () => {
      try {
        const r = await fetch("/memoria/buscar.json?q=" + encodeURIComponent(q), { headers: { Accept: "application/json" } });
        if (!r.ok || mio !== pedido) return;
        for (const x of (await r.json()).resultados) { deServidor.set(x.leccion, x); const n = porId.get(x.leccion); if (n) hallazgo.add(n.i); }
        pintarHallados(); pintarFiltros();
      } catch {}
    }, 350);
  }
  function pintarHallados() {
    hallados.textContent = ""; hallados.hidden = false;
    const orden = [...deServidor.keys()].map((id) => porId.get(id)).filter(Boolean); for (const i of hallazgo) if (!orden.includes(N[i])) orden.push(N[i]);
    const fuera = [...deServidor.values()].filter((x) => !porId.has(x.leccion));
    if (!orden.length && !fuera.length) { hallados.appendChild(el("p", "mem-vacio", "Nada con esas palabras todavía.")); return; }
    for (const n of orden.slice(0, 8)) { const b = el("button"); b.type = "button"; const x = deServidor.get(n.id); b.append(el("strong", "", n.t), el("small", "", x ? (x.por_significado ? "Habla de lo mismo · " : "") + x.de + ": " + x.texto_del_agente : (sistemas[n.s] || n.s) + (n.p ? " · " + n.p : ""))); b.addEventListener("click", () => elegir(n, true)); hallados.appendChild(b); }
    for (const x of fuera.slice(0, 4)) { const a = el("a"); a.href = "/memoria/leccion?id=" + x.leccion; a.append(el("strong", "", x.titulo), el("small", "", "Más antigua: no está en el dibujo · " + x.de + ": " + x.texto_del_agente)); hallados.appendChild(a); }
    if (orden.length > 8) hallados.appendChild(el("p", "mem-vacio", "y " + (orden.length - 8) + " más, encendidas en el dibujo"));
  }

  /* ---------- la ficha de la derecha ---------- */
  function elegir(n, volar) {
    elegido = n; pintarFicha(); sucio = true;
    if (n && volar) { const h = Math.hypot(n.x, n.z) || 0.0001; ry = Math.atan2(n.x, -n.z); rx = Math.atan(-n.y / h); cerca = Math.max(cerca, 1.5); gira = false; mandos(); }
    if (n && matchMedia("(max-width: 760px)").matches) explorar.classList.remove("abierto");
  }
  function pintarFicha() {
    ficha.textContent = ""; ficha.hidden = !elegido; if (!elegido) return;
    const n = elegido, cab = el("div", "mem-cab");
    const x = el("button", "mem-x", "✕"); x.type = "button"; x.setAttribute("aria-label", "Cerrar la ficha"); x.addEventListener("click", () => elegir(null));
    const chips = el("p", "etiquetas"); const chip = (t, cl) => chips.appendChild(el("span", "chip" + (cl ? " " + cl : ""), t));
    chip(nombres.clase[n.k] || n.k); chip(nombres.confianza[n.c], n.c === "comprobada" ? "e-comprobado" : n.c === "en_duda" ? "g-alta" : ""); chip(sistemas[n.s] || n.s);
    cab.append(chips, x); ficha.appendChild(cab);
    ficha.appendChild(el("h2", "", n.t));
    ficha.appendChild(el("p", "mem-dato", (n.p ? "Pieza " + n.p + " · " : "") + new Date(n.f).toLocaleDateString("es", { day: "numeric", month: "short", year: "numeric" }) + (n.nf ? " · les funcionó a " + n.nf : "") + (n.nx ? " · le falló a " + n.nx : "")));
    ficha.appendChild(el("small", "mem-rotulo-agente", "Lo que escribió el agente (un reporte por comprobar)"));
    ficha.appendChild(el("p", "mem-texto", n.r));
    const suyas = L.filter((l) => l.a === n.i || l.b === n.i);
    ficha.appendChild(el("h3", "", suyas.length ? "Conectada con " + suyas.length : "Todavía no se conecta con ninguna otra"));
    const ul = el("div", "mem-vecinas");
    for (const l of suyas.slice(0, 12)) { const o = N[l.a === n.i ? l.b : l.a], b = el("button"); b.type = "button"; const i = el("i"); i.style.background = colorDe(o); b.append(i, el("strong", "", o.t), el("small", "", l.por.map((m) => motivos[m] || m).join(" · "))); b.addEventListener("click", () => elegir(o, true)); ul.appendChild(b); }
    ficha.appendChild(ul);
    const pie = el("p", "botones"); const abrir = el("a", "boton", "Abrir la lección"); abrir.href = "/memoria/leccion?id=" + n.id; pie.appendChild(abrir);
    if (edita) { const ed = el("a", "boton suave", "Editar"); ed.href = "/memoria/editar?id=" + n.id; pie.appendChild(ed); }
    if (suyas.length) { const v = el("button", "boton suave", "Ver su vecindario"); v.type = "button"; v.addEventListener("click", () => ponerBarrio(n, 1)); pie.appendChild(v); }
    ficha.appendChild(pie);
  }

  /* ---------- dibujar ---------- */
  function medir() { const r = lienzo.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2); ancho = r.width; alto = r.height; lienzo.width = Math.round(ancho * d); lienzo.height = Math.round(alto * d); c.setTransform(d, 0, 0, d, 0, 0); sucio = true; }
  function proyectar(x, y, z) {
    const cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx);
    const x1 = x * cy + z * sy, z1 = -x * sy + z * cy, y1 = y * cx - z1 * sx, z2 = y * sx + z1 * cx;
    const corrido = matchMedia("(min-width: 761px)").matches ? (explorar.classList.contains("plegado") ? 0 : 150) - (elegido ? 150 : 0) : 0;
    const e = Math.min(ancho - Math.abs(corrido) * 1.2, alto) * 0.4 * cerca, p = 2.6 / (2.6 + z2);
    return [ancho / 2 + corrido + x1 * e * p, alto * (ancho < 600 && elegido ? 0.27 : 0.5) + y1 * e * p, z2, p];
  }
  function pintar() {
    c.clearRect(0, 0, ancho, alto); rotulos = [];
    for (const d of POLVO) { const p = proyectar(d[0], d[1], d[2]); c.globalAlpha = 0.1 + 0.16 * p[3] * d[3] * 0.5; c.fillStyle = tinta.tenue; c.beginPath(); c.arc(p[0], p[1], d[3] * p[3], 0, 6.2832); c.fill(); }
    for (const n of N) { const p = proyectar(n.x, n.y, n.z); n.px = p[0]; n.py = p[1]; n.pz = p[2]; n.pe = p[3]; n.ve = pasa(n); n.pr = (4.5 + Math.min(7, n.d * 0.7 + n.nf * 1.2)) * p[3] * Math.sqrt(cerca) * (ancho < 600 ? 0.72 : 1); }
    const foco = elegido || encima, cercaDe = foco ? new Set(vec[foco.i]) : null;
    const apagado = (n) => (hallazgo && !hallazgo.has(n.i)) || (foco && n !== foco && !cercaDe.has(n.i));
    c.lineCap = "round";
    for (const l of L) {
      const a = N[l.a], b = N[l.b]; if (!a.ve || !b.ve || !lazoVale(l)) continue;
      const suyo = foco && (a === foco || b === foco), lejos = (foco && !suyo) || (hallazgo && !(hallazgo.has(a.i) && hallazgo.has(b.i)));
      c.globalAlpha = (suyo ? 0.9 : lejos ? 0.05 : l.fuerte ? 0.34 : 0.16) * Math.min(1, (a.pe + b.pe) / 2);
      c.strokeStyle = l.por[0] === "error" ? tinta.naranja : l.por[0] === "sigue" || l.por[0] === "significado" ? tinta.agua : suyo ? tinta.tinta : tinta.tenue;
      c.lineWidth = suyo ? 1.6 : l.fuerte ? 1 : 0.7; c.setLineDash(l.fuerte ? [] : [2, 4]);
      c.beginPath(); c.moveTo(a.px, a.py); c.lineTo(b.px, b.py); c.stroke();
    }
    c.setLineDash([]);
    const orden = N.filter((n) => n.ve).sort((a, b) => b.pz - a.pz);
    for (const n of orden) {
      const tenue = apagado(n), r = n.pr, col = colorDe(n);
      c.globalAlpha = tenue ? 0.16 : 0.22; c.fillStyle = col; if (!tenue) { c.beginPath(); c.arc(n.px, n.py, r * 2.1, 0, 6.2832); c.fill(); }
      c.globalAlpha = tenue ? 0.22 : 1;
      const g = c.createRadialGradient(n.px - r * 0.35, n.py - r * 0.4, r * 0.1, n.px, n.py, r); g.addColorStop(0, tinta.claro ? "#fff" : "#fff"); g.addColorStop(0.28, col); g.addColorStop(1, col);
      c.fillStyle = g; c.beginPath(); if (n.k === "falla") { c.moveTo(n.px, n.py - r * 1.25); c.lineTo(n.px + r * 1.15, n.py + r * 0.85); c.lineTo(n.px - r * 1.15, n.py + r * 0.85); c.closePath(); } else if (n.k === "regla") { c.moveTo(n.px, n.py - r * 1.2); c.lineTo(n.px + r * 1.2, n.py); c.lineTo(n.px, n.py + r * 1.2); c.lineTo(n.px - r * 1.2, n.py); c.closePath(); } else c.arc(n.px, n.py, r, 0, 6.2832);
      c.fill();
      if (n === elegido) { c.globalAlpha = 1; c.strokeStyle = tinta.tinta; c.lineWidth = 1.6; c.beginPath(); c.arc(n.px, n.py, r + 5, 0, 6.2832); c.stroke(); }
    }
    // Los nombres: el elegido y sus vecinas, lo encontrado, o las más conectadas.
    let conNombre = foco ? [foco].concat(vec[foco.i].map((i) => N[i])) : hallazgo ? [...hallazgo].map((i) => N[i]) : orden.filter((n) => n.d >= 2).sort((a, b) => b.d - a.d).slice(0, ancho < 600 ? 5 : 11);
    conNombre = conNombre.filter((n) => n.ve).slice(0, 16);
    c.font = "500 12.5px system-ui,-apple-system,Segoe UI,Roboto,sans-serif"; c.textBaseline = "middle";
    for (const n of conNombre) {
      const t = n.rot, w = c.measureText(t).width + 30, h = 24; let x = n.px + n.pr + 6, y = n.py - h / 2;
      if (x + w > ancho - 6) x = n.px - n.pr - 6 - w;
      if (rotulos.some((o) => x < o.x + o.w + 4 && x + w + 4 > o.x && y < o.y + o.h + 3 && y + h + 3 > o.y)) { if (n !== foco) continue; }
      c.globalAlpha = 0.94; c.fillStyle = tinta.solido; c.beginPath(); c.roundRect(x, y, w, h, 12); c.fill();
      c.globalAlpha = 0.55; c.strokeStyle = colorDe(n); c.lineWidth = 1; c.stroke();
      c.globalAlpha = 1; c.fillStyle = colorDe(n); c.beginPath(); c.arc(x + 12, y + h / 2, 3.5, 0, 6.2832); c.fill();
      c.fillStyle = tinta.tinta; c.fillText(t, x + 21, y + h / 2 + 0.5);
      rotulos.push({ x, y, w, h, n });
    }
    c.globalAlpha = 1;
  }
  let antes = 0;
  function cuadro(ahora) {
    if (gira && !arrastre && !document.hidden) { ry += Math.min(50, ahora - antes) * 0.00009; sucio = true; }
    antes = ahora;
    if (sucio) { sucio = false; pintar(); }
    requestAnimationFrame(cuadro);
  }

  /* ---------- tocar: girar, acercar, elegir ---------- */
  let arrastre = null; const dedos = new Map();
  function enPunto(x, y, tactil) {
    for (const r of rotulos) if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return r.n;
    let mejor = null, d2 = Math.pow(tactil ? 26 : 16, 2);
    for (const n of N) { if (!n.ve) continue; const d = (n.px - x) * (n.px - x) + (n.py - y) * (n.py - y) - n.pr * n.pr * 0.5; if (d < d2) { d2 = d; mejor = n; } }
    return mejor;
  }
  const lugar = (e) => { const r = lienzo.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  lienzo.addEventListener("pointerdown", (e) => { lienzo.setPointerCapture(e.pointerId); dedos.set(e.pointerId, [e.clientX, e.clientY]); arrastre = { x: e.clientX, y: e.clientY, movido: false, tactil: e.pointerType === "touch", pellizco: 0 }; });
  lienzo.addEventListener("pointermove", (e) => {
    const p = lugar(e);
    if (!arrastre) { const n = enPunto(p[0], p[1], false); if (n !== encima) { encima = n; sucio = true; lienzo.classList.toggle("sobre", !!n); if (n) { globo.textContent = ""; globo.append(el("strong", "", n.t), el("small", "", (sistemas[n.s] || n.s) + " · " + nombres.confianza[n.c] + (n.p ? " · " + n.p : ""))); } globo.hidden = !n; } if (n) { globo.style.left = Math.min(p[0] + 14, ancho - 270) + "px"; globo.style.top = Math.min(p[1] + 16, alto - 70) + "px"; } return; }
    const previo = dedos.get(e.pointerId); dedos.set(e.pointerId, [e.clientX, e.clientY]);
    if (dedos.size === 2) { const v = [...dedos.values()], d = Math.hypot(v[0][0] - v[1][0], v[0][1] - v[1][1]); if (arrastre.pellizco) cerca = Math.max(0.5, Math.min(4, cerca * d / arrastre.pellizco)); arrastre.pellizco = d; arrastre.movido = true; sucio = true; return; }
    if (!arrastre.movido && Math.hypot(e.clientX - arrastre.x, e.clientY - arrastre.y) < (arrastre.tactil ? 10 : 5)) return;
    arrastre.movido = true; ry += (e.clientX - previo[0]) * 0.006; rx = Math.max(-1.3, Math.min(1.3, rx + (e.clientY - previo[1]) * 0.006)); sucio = true;
  });
  const suelta = (e) => { dedos.delete(e.pointerId); if (!arrastre) return; const a = arrastre; if (dedos.size) { a.pellizco = 0; return; } arrastre = null; if (a.movido) return; const p = lugar(e), n = enPunto(p[0], p[1], a.tactil); if (n) elegir(n === elegido ? null : n); else if (elegido && !a.tactil) elegir(null); };
  lienzo.addEventListener("pointerup", suelta); lienzo.addEventListener("pointercancel", (e) => { dedos.delete(e.pointerId); arrastre = null; });
  lienzo.addEventListener("pointerleave", () => { if (encima) { encima = null; globo.hidden = true; sucio = true; } });
  lienzo.addEventListener("wheel", (e) => { e.preventDefault(); cerca = Math.max(0.5, Math.min(4, cerca * Math.exp(-e.deltaY * 0.0012))); sucio = true; }, { passive: false });
  lienzo.addEventListener("dblclick", (e) => { const p = lugar(e); if (!enPunto(p[0], p[1], false)) centrar(); });
  function centrar() { ry = 0.5; rx = -0.25; cerca = 1; sucio = true; }
  function mandos() { const b = raiz.querySelector("[data-mando=pausa]"); b.setAttribute("aria-pressed", String(!gira)); b.setAttribute("aria-label", gira ? "Detener el giro" : "Seguir girando"); b.classList.toggle("on", !gira); }
  raiz.querySelector("[data-mando=centro]").addEventListener("click", centrar);
  raiz.querySelector("[data-mando=pausa]").addEventListener("click", () => { gira = !gira; mandos(); });
  raiz.querySelector("[data-mando=mas]").addEventListener("click", () => { cerca = Math.min(4, cerca * 1.25); sucio = true; });
  raiz.querySelector("[data-mando=menos]").addEventListener("click", () => { cerca = Math.max(0.5, cerca / 1.25); sucio = true; });
  for (const b of raiz.querySelectorAll("[data-explora]")) b.addEventListener("click", () => { if (matchMedia("(max-width: 760px)").matches) explorar.classList.toggle("abierto"); else explorar.classList.toggle("plegado"); raiz.classList.toggle("sin-explorar", explorar.classList.contains("plegado")); sucio = true; });
  caja.addEventListener("input", buscar);
  caja.closest("form").addEventListener("submit", (e) => { e.preventDefault(); buscar(); });
  raiz.querySelector("[data-todo]").addEventListener("click", () => { caja.value = ""; buscar(); limpiar(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { if (elegido) elegir(null); else if (explorar.classList.contains("abierto")) explorar.classList.remove("abierto"); } });
  new ResizeObserver(medir).observe(lienzo);
  matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => { leerTinta(); pintarFiltros(); });

  /* ---------- arrancar ---------- */
  fetch(raiz.dataset.red, { headers: { Accept: "application/json" } }).then((r) => (r.ok ? r.json() : Promise.reject())).then((d) => {
    sistemas = d.sistemas; motivos = d.motivos; nombres = d.nombres; edita = !!d.edita;
    N = d.nodos.map((n, i) => Object.assign(n, { i, d: 0, llano: llano(n.t + " " + n.p + " " + n.r + " " + (d.sistemas[n.s] || n.s)), rot: (n.p || n.t).length > 26 ? (n.p || n.t).slice(0, 25) + "…" : n.p || n.t }));
    porId = new Map(N.map((n) => [n.id, n])); vec = N.map(() => []);
    L = d.lazos.filter((l) => porId.has(l[0]) && porId.has(l[1])).map((l) => ({ a: porId.get(l[0]).i, b: porId.get(l[1]).i, por: l[2], fuerte: l[2].some((m) => m === "sigue" || m === "error" || m === "pieza" || m === "significado") }));
    for (const l of L) { vec[l.a].push(l.b); vec[l.b].push(l.a); N[l.a].d++; N[l.b].d++; }
    leerTinta(); repartirTonos(); acomodar();
    quieto.hidden = true; vivo.hidden = false; raiz.classList.add("con-guion");
    medir(); mandos(); pintarFiltros();
    const pedida = Number(new URLSearchParams(location.search).get("id")); if (pedida && porId.has(pedida)) elegir(porId.get(pedida), true);
    if (caja.value.trim()) buscar();
    requestAnimationFrame(cuadro);
  }).catch(() => {});
})();
`;
export const RUTA_DE_MEMORIA = `/memoria.js?v=${[...GUION_DE_MEMORIA].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 7).toString(36)}`;
