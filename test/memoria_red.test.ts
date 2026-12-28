/**
 * La memoria como red (2026-12-28): las conexiones entre lecciones salen de reglas (sin modelo), la búsqueda entiende
 * plurales y premia lo comprobado, y un agente busca con un tope de letras. Todos los datos son inventados.
 */
import { describe, expect, it } from "vitest";
import { type Quien } from "../src/chat";
import { atender, type Deps } from "../src/handler";
import { acomodar, conexiones, conPresupuesto, fragmentoDe, mejorFrase, resumenDe, type Nodo } from "../src/memoria_red";
import { ULTIMAS_HERRAMIENTAS } from "../src/mcp/turno";
import { resaltar } from "../src/paginas_memoria";
import { GUION_DE_MEMORIA, RUTA_DE_MEMORIA } from "../src/guion_memoria";
import { consultaDeBusqueda, palabrasDeBusqueda, raiz } from "../src/texto";
import { confianzaDe } from "../src/memoria";
import { leerFicha } from "../src/tipos";
import { AHORA, CLAVE, depsDePrueba, ficha } from "./datos";

const BASE = "https://chatman.example";
const ANA: Quien = { nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" };
const BETO: Quien = { nombre: "Beto de Beta", sistema: "beta", oficio: "programa" };
const despues = (minutos: number) => new Date(AHORA.getTime() + minutos * 60000);
const ERROR = "psycopg2.errors.UndefinedColumn: column adj_destino of relation ir_attachment does not exist";

const nodo = (id: number, extra: Partial<Nodo> = {}): Nodo => ({
  id, clase: "implementacion", titulo: `Lección ${id}`, elemento: "", que_se_hizo: "", causa: "", arreglo: "", autor_sistema: "alfa", resultado: "funciono",
  firma_error: null, hilo_id: null, sigue_a: null, confirmaciones: 0, fallos: 0, ...extra,
} as Nodo);

async function sembrar(deps: Deps): Promise<{ ana: string; beto: string }> {
  const ana = (await deps.chat.crearAgente(ANA, AHORA)).llave;
  const beto = (await deps.chat.crearAgente(BETO, AHORA)).llave;
  await deps.memoria.registrar(ANA, { clase: "implementacion", titulo: "mod_adjuntos: guardar los archivos en el depósito", elemento: "mod_adjuntos", que_se_hizo: "1) Heredé el modelo en models/adjunto.py. 2) Añadí la variable al arranque. 3) Probé con scripts/test.sh mod_adjuntos.", resultado: "funciono", commit: "abc1234def", modelo: "modelo-grande" }, despues(1));
  await deps.memoria.registrar(ANA, { clase: "falla", titulo: "mod_adjuntos: el arranque revienta si la migración no corrió", elemento: "mod_adjuntos", que_se_hizo: "Desplegué sin esperar la migración.", resultado: "fallo", donde_fallo: "odoo", sintoma: ERROR, causa: "El arranque no actualiza el módulo si la versión no sube.", arreglo: "Subir la versión del manifiesto para que corra la migración.", modelo: "modelo-grande" }, despues(2));
  await deps.memoria.registrar(BETO, { clase: "implementacion", titulo: "mod_avisos: avisar cuando falta una migración", elemento: "mod_avisos", que_se_hizo: "Antes de arrancar comparo la versión del manifiesto con la instalada, igual que en mod_adjuntos, y aviso si la migración no corrió.", resultado: "funciono", commit: "abc1234dea", modelo: "modelo-grande" }, despues(3));
  await deps.memoria.registrar(BETO, { clase: "regla", titulo: "Nunca se despliega con migraciones pendientes", que_se_hizo: "Se corre la lista de migraciones pendientes antes de cada despliegue y se espera a que termine.", resultado: "funciono", modelo: "modelo-grande" }, despues(4));
  return { ana, beto };
}

async function usar(deps: Deps, llave: string, name: string, args: Record<string, unknown> = {}): Promise<{ error: boolean; dato: any; largo: number }> {
  const respuesta = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
  const cuerpo = JSON.parse(await respuesta.text());
  return { error: cuerpo.result.isError, dato: JSON.parse(cuerpo.result.content[0].text), largo: cuerpo.result.content[0].text.length };
}

async function ver(deps: Deps, ruta: string): Promise<string> {
  const entrada = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: BASE }, body: `clave=${CLAVE}` }), deps);
  const galleta = (entrada.headers.get("Set-Cookie") ?? "").split(";")[0];
  return (await atender(new Request(`${BASE}${ruta}`, { headers: { Cookie: galleta } }), deps)).text();
}

describe("las palabras de una búsqueda", () => {
  it("un plural y su singular son la misma palabra, y las vacías no cuentan", () => {
    expect(palabrasDeBusqueda("migraciones")).toEqual(palabrasDeBusqueda("migración"));
    expect(raiz("archivos")).toBe(raiz("archivo"));
    expect(palabrasDeBusqueda("¿Cómo se guardan los archivos de las migraciones?")).not.toContain("los");
    expect(consultaDeBusqueda("los archivos")).toMatch(/^"archiv\w*"\*$/);
    expect(consultaDeBusqueda("el la los")).toBe("");
  });
});

describe("las conexiones, sin ningún modelo", () => {
  it("une por pieza, por error, por la que sigue, por la que nombra y por parecido; nunca dos veces la misma pareja", () => {
    const red = conexiones([
      nodo(1, { elemento: "mod_adjuntos", titulo: "mod_adjuntos: guardar archivos" }),
      nodo(2, { elemento: "mod_adjuntos", clase: "falla", firma_error: "f1", titulo: "mod_adjuntos: falla el arranque" }),
      nodo(3, { elemento: "mod_avisos", firma_error: "f1", que_se_hizo: "Igual que en mod_adjuntos, comparo la versión." }),
      nodo(4, { sigue_a: 1, titulo: "Otra cosa sin relación" }),
      nodo(5, { titulo: "Suelta del todo", que_se_hizo: "Nada que ver con lo demás: pintura azul." }),
    ]);
    const de = (a: number, b: number) => red.find((c) => (c.a === a && c.b === b) || (c.a === b && c.b === a))?.por ?? [];
    expect(de(1, 2)).toContain("pieza");
    expect(de(2, 3)).toContain("error");
    expect(de(1, 4)).toContain("sigue");
    expect(de(3, 1).concat(de(3, 2))).toContain("nombra");
    expect(red.some((c) => c.a === 5 || c.b === 5)).toBe(false);
    expect(new Set(red.map((c) => [c.a, c.b].sort().join("-"))).size).toBe(red.length);
  });

  it("el mapa sale siempre igual y nadie queda fuera del cuadro", () => {
    const nodos = Array.from({ length: 30 }, (_, i) => nodo(i + 1, { autor_sistema: i % 2 ? "alfa" : "beta", elemento: `pieza_${i % 5}` }));
    const lazos = conexiones(nodos);
    const uno = acomodar(nodos, lazos);
    const otro = acomodar(nodos, lazos);
    expect([...uno]).toEqual([...otro]);
    expect(uno.size).toBe(30);
    for (const p of uno.values()) { expect(p.x).toBeGreaterThanOrEqual(0); expect(p.x).toBeLessThanOrEqual(1); expect(p.y).toBeGreaterThanOrEqual(0); expect(p.y).toBeLessThanOrEqual(1); }
  });
});

describe("leer poco", () => {
  it("el resumen cabe en su tope y el fragmento es el pedazo que contesta, diciendo de dónde sale", () => {
    const l = { titulo: "t", que_se_hizo: "Primero heredé el modelo. ".repeat(40), sintoma: "", registro: "", causa: "El arranque no actualiza el módulo.", arreglo: "Subir la versión del manifiesto para que corra la migración." };
    expect(resumenDe(l, 200).length).toBeLessThanOrEqual(200);
    const f = fragmentoDe(l as any, "migraciones", 160);
    expect(f.de).toBe("el arreglo");
    expect(f.texto).toContain("migración");
    expect(f.texto.length).toBeLessThanOrEqual(160);
  });

  it("el presupuesto deja entrar siempre al primero y dice cuántos quedaron fuera", () => {
    expect(conPresupuesto([500, 500, 500], (n) => n, 800)).toEqual({ caben: [500], fuera: 2 });
    expect(conPresupuesto([900], (n) => n, 100)).toEqual({ caben: [900], fuera: 0 });
    expect(conPresupuesto([100, 100, 100], (n) => n, 1000).fuera).toBe(0);
  });

  it("lo resaltado no deja pasar etiquetas", () => {
    const pintado = resaltar('<script>alert(1)</script> las migraciones', "migración");
    expect(pintado).not.toContain("<script>");
    expect(pintado).toContain("<mark>migraciones</mark>");
  });
});

describe("buscar_en_memoria", () => {
  it("es la primera de las herramientas nuevas, encuentra con otras palabras y trae el pedazo, no la lección entera", async () => {
    const deps = depsDePrueba();
    const { ana } = await sembrar(deps);
    expect(ULTIMAS_HERRAMIENTAS.slice(0, 3)).toContain("buscar_en_memoria");
    const { error, dato, largo } = await usar(deps, ana, "buscar_en_memoria", { q: "las migraciones pendientes al desplegar" });
    expect(error).toBe(false);
    expect(Object.keys(dato)[0]).toBe("nota");
    expect(dato.que_sigue).toBeTruthy();
    expect(dato.resultados.length).toBeGreaterThanOrEqual(2);
    for (const r of dato.resultados) { expect(r.texto_del_agente).toBeTruthy(); expect(r).not.toHaveProperty("que_se_hizo"); }
    expect(largo).toBeLessThan(4500);
  });

  it("con poco presupuesto trae menos y lo dice: nada se corta en silencio", async () => {
    const deps = depsDePrueba();
    const { ana } = await sembrar(deps);
    const todo = await usar(deps, ana, "buscar_en_memoria", { q: "migración arranque versión", presupuesto: 6000 });
    const poco = await usar(deps, ana, "buscar_en_memoria", { q: "migración arranque versión", presupuesto: 400 });
    expect(poco.dato.resultados.length).toBeLessThan(todo.dato.resultados.length);
    expect(poco.dato.hay_mas).toBe(true);
    expect(poco.dato.para_ver_mas).toBeTruthy();
    expect(poco.largo).toBeLessThan(todo.largo);
  });

  it("sin nada que buscar es un rechazo que dice qué hacer", async () => {
    const deps = depsDePrueba();
    const { ana } = await sembrar(deps);
    const { error, dato } = await usar(deps, ana, "buscar_en_memoria", { q: "el la los" });
    expect(error).toBe(true);
    expect(JSON.stringify(dato)).toMatch(/palabra/i);
  });

  it("lo comprobado por otro sistema va antes que lo que nadie comprobó", async () => {
    const deps = depsDePrueba();
    const { ana } = await sembrar(deps);
    await deps.memoria.registrar(ANA, { clase: "implementacion", titulo: "mod_avisos: avisar cuando falta una migración, otra manera", elemento: "mod_avisos", que_se_hizo: "Antes de arrancar comparo la versión del manifiesto con la instalada y aviso si la migración no corrió, con un correo.", resultado: "funciono", commit: "abc1234deb", modelo: "modelo-grande" }, despues(5));
    await deps.memoria.confirmar(ANA, 3, { veredicto: "me_funciono", commit: "abc1234dec", nota: "Lo seguí tal cual en alfa y avisó bien." }, despues(6));
    // La palabra no basta: cuenta cuando el commit llega en una ficha de ese sistema.
    await deps.almacen.guardarFicha(leerFicha({ ...ficha("alfa", []), commits: [{ sha: "abc1234dec".padEnd(40, "0"), fecha: despues(7).toISOString() }] }), AHORA.toISOString());
    await deps.memoria.revisarPruebas("alfa");
    expect(confianzaDe((await deps.memoria.leccion(3))!)).toBe("comprobada");
    const lista = await deps.memoria.buscar({ q: "avisar cuando falta una migración", limite: 5 });
    expect(lista[0].id).toBe(3);
  });

  it("ver_leccion en resumen pesa menos que entera y dice con cuáles está conectada", async () => {
    const deps = depsDePrueba();
    const { ana } = await sembrar(deps);
    const corta = await usar(deps, ana, "ver_leccion", { leccion: 2, detalle: "resumen" });
    const entera = await usar(deps, ana, "ver_leccion", { leccion: 2 });
    expect(corta.error).toBe(false);
    expect(corta.largo).toBeLessThan(entera.largo);
    expect(corta.dato.conectadas.map((c: any) => c.leccion)).toContain(1);
    expect(entera.dato.conectadas.length).toBeGreaterThan(0);
  });
});

describe("el pedazo que contesta", () => {
  it("no parte la frase donde el documento cortó el renglón, y separa los puntos de una lista", () => {
    const texto = "Antes de nada.\n- La base no cambia si la imagen\n  es la misma de antes\n- Otra cosa";
    expect(mejorFrase(texto, ["base", "imagen"]).texto).toBe("- La base no cambia si la imagen es la misma de antes");
  });

  it("en una frase larga escoge el tramo donde las palabras están juntas, sin partir la primera", () => {
    const frase = `La base ${"va y viene ".repeat(40)}y al final la imagen de la base quedó vieja ${"sin más ".repeat(40)}`;
    const p = mejorFrase(frase, ["base", "imagen"], 120);
    expect(p.texto).toContain("la imagen de la base quedó vieja");
    expect(p.texto.length).toBeLessThanOrEqual(120);
    expect(p.halladas.sort()).toEqual(["base", "imagen"]);
  });

  it("encuentra la palabra que está al final de una ruta larga, sin espacios antes", () => {
    const p = mejorFrase(`Se tocó ${"carpeta/".repeat(12)}imagen.ts ${"y otra cosa ".repeat(30)}`, ["imagen"], 120);
    expect(p.halladas).toEqual(["imagen"]);
    expect(p.texto).toMatch(/^…imagen\.ts/);
  });
});

describe("los incidentes parecidos", () => {
  it("sin incidentes no hay nada, y no se rompe con muchas palabras", async () => {
    const deps = depsDePrueba();
    expect(await deps.incidentes.parecidos(palabrasDeBusqueda("uno dos tres cuatro cinco seis siete ocho nueve diez once doce"))).toEqual([]);
    expect(await deps.incidentes.parecidos([])).toEqual([]);
  });
});

describe("la pantalla de Memoria", () => {
  it("tiene lista, mapa y biblioteca, y ningún guion", async () => {
    const deps = depsDePrueba();
    await sembrar(deps);
    const lista = await ver(deps, "/memoria?vista=lista");
    for (const vista of ["vista=mapa", "vista=piezas"]) expect(lista).toContain(vista);
    expect(lista).toContain('class="mem-buscar"');
    expect(lista).not.toContain(RUTA_DE_MEMORIA);
    const mapa = await ver(deps, "/memoria?vista=mapa");
    expect(mapa.match(/class="mem-nodo[ "]/g)!.length).toBeGreaterThanOrEqual(8); // cuatro lecciones, en los dos dibujos
    expect(mapa).toContain("<line");
    // El Cerebro lleva un solo guion, el suyo; sin él queda el dibujo quieto de siempre.
    expect(mapa.match(/<script[^>]*>/g)).toEqual([`<script src="${RUTA_DE_MEMORIA}" defer>`]);
    expect(mapa).toContain('class="mem-sin-guion"');
    const elegida = await ver(deps, "/memoria?vista=mapa&id=2");
    expect(elegida).toContain('id="elegida"');
    expect(elegida).toContain("/memoria?vista=mapa&amp;id=1#elegida");
    expect(elegida).toContain("/memoria/leccion?id=2");
    const piezas = await ver(deps, "/memoria?vista=piezas");
    expect(piezas).toContain("mod_adjuntos");
    expect(piezas).toContain("mod_avisos");
    expect(piezas).toContain("pieza=-");
    expect(await ver(deps, "/memoria?pieza=mod_avisos")).not.toContain("guardar los archivos en el depósito");
  });

  it("buscar resalta lo que se encontró y la lección muestra sus conexiones", async () => {
    const deps = depsDePrueba();
    await sembrar(deps);
    const hallado = await ver(deps, "/memoria?q=migraciones");
    expect(hallado).toMatch(/<mark>migraci[oó]n(es)?<\/mark>/);
    const leccion = await ver(deps, "/memoria/leccion?id=2");
    expect(leccion).toContain("Conectadas con esta");
    expect(leccion).toContain("vista=mapa&amp;id=2");
  });
});


/** Entra con la clave del panel (rol de dueño) y devuelve cómo pedir y cómo enviar. */
async function sesion(deps: Deps): Promise<{ pedir: (ruta: string) => Promise<Response>; enviar: (ruta: string, campos: Record<string, string>) => Promise<Response> }> {
  const entrada = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: BASE }, body: `clave=${CLAVE}` }), deps);
  const galleta = (entrada.headers.get("Set-Cookie") ?? "").split(";")[0];
  return {
    pedir: (ruta) => atender(new Request(`${BASE}${ruta}`, { headers: { Cookie: galleta } }), deps),
    enviar: (ruta, campos) => atender(new Request(`${BASE}${ruta}`, { method: "POST", headers: { Cookie: galleta, "Content-Type": "application/x-www-form-urlencoded", Origin: BASE }, body: new URLSearchParams(campos).toString() }), deps),
  };
}

describe("el Cerebro de Memoria", () => {
  it("sin pedir nada se abre el Cerebro, con su guion permitido y nada más", async () => {
    const deps = depsDePrueba();
    await sembrar(deps);
    const { pedir } = await sesion(deps);
    const r = await pedir("/memoria");
    const csp = r.headers.get("Content-Security-Policy") ?? "";
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toContain("unsafe");
    const pagina = await r.text();
    expect(pagina).toContain('data-red="/memoria/red.json"');
    expect(pagina).toContain(RUTA_DE_MEMORIA);
    expect(pagina).not.toMatch(/ style="/);
    // Buscar, filtrar o pedir una pieza siguen contestando con la lista, sin guion.
    for (const ruta of ["/memoria?q=migracion", "/memoria?ver=fallas", "/memoria?pieza=mod_avisos", "/memoria?sistema=alfa"]) expect(await (await pedir(ruta)).text(), ruta).toContain('class="mem-buscar"');
  });

  it("el guion se sirve con su versión, se guarda en el teléfono y no trae nada de fuera", async () => {
    const deps = depsDePrueba();
    const { pedir } = await sesion(deps);
    const r = await pedir(RUTA_DE_MEMORIA);
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Type")).toContain("javascript");
    expect(r.headers.get("Cache-Control")).toContain("immutable");
    expect(await r.text()).toBe(GUION_DE_MEMORIA);
    expect(GUION_DE_MEMORIA).not.toMatch(/https?:\/\//);
    // Lo que escribió un agente entra como texto, nunca como HTML.
    expect(GUION_DE_MEMORIA).not.toMatch(/innerHTML|insertAdjacentHTML|document\.write|eval\(/);
  });

  it("la red llega con lo justo de cada lección, rotulada, y con sus conexiones", async () => {
    const deps = depsDePrueba();
    await sembrar(deps);
    const { pedir } = await sesion(deps);
    const r = await pedir("/memoria/red.json");
    expect(r.headers.get("Content-Type")).toContain("application/json");
    const red = (await r.json()) as { nota: string; edita: boolean; sistemas: Record<string, string>; nodos: Array<{ id: number; t: string; p: string; s: string; k: string; c: string; r: string; f: number }>; lazos: Array<[number, number, string[]]> };
    expect(Object.keys(red)[0]).toBe("nota");
    expect(red.nota).toContain("reporte por comprobar");
    expect(red.edita).toBe(true);
    expect(red.nodos).toHaveLength(4);
    const uno = red.nodos.find((n) => n.id === 1)!;
    expect(uno).toMatchObject({ p: "mod_adjuntos", s: "alfa", k: "implementacion" });
    expect(uno.t).not.toContain("mod_adjuntos:");
    expect(uno.r.length).toBeLessThanOrEqual(300);
    expect(Number.isFinite(uno.f)).toBe(true);
    expect(red.lazos.some(([a, b, por]) => a === 1 && b === 2 && por.includes("pieza"))).toBe(true);
    expect(red.sistemas.alfa).toBeTruthy();
    const solo = (await (await pedir("/memoria/red.json?sistema=alfa")).json()) as { nodos: Array<{ s: string }> };
    expect(solo.nodos.every((n) => n.s === "alfa")).toBe(true);
  });

  it("buscar desde el Cerebro trae solo el pedazo que contesta, rotulado", async () => {
    const deps = depsDePrueba();
    await sembrar(deps);
    const { pedir } = await sesion(deps);
    const b = (await (await pedir("/memoria/buscar.json?q=migraciones")).json()) as { nota: string; resultados: Array<{ leccion: number; titulo: string; texto_del_agente: string }> };
    expect(Object.keys(b)[0]).toBe("nota");
    expect(b.resultados.length).toBeGreaterThan(0);
    expect(b.resultados.every((x) => x.texto_del_agente.length <= 170)).toBe(true);
    expect(((await (await pedir("/memoria/buscar.json?q=a")).json()) as { resultados: unknown[] }).resultados).toEqual([]);
    // Sin sesión no se entrega nada.
    expect((await atender(new Request(`${BASE}/memoria/red.json`), deps)).status).not.toBe(200);
  });
});

describe("el editor de Memoria", () => {
  const NUEVA = { sistema: "alfa", clase: "regla", resultado: "funciono", donde_fallo: "", titulo: "Antes de borrar una tabla se saca su copia", elemento: "", commit: "", que_se_hizo: "Se saca la copia de la tabla y se guarda antes de correr el borrado.", sintoma: "", registro: "", causa: "", arreglo: "" };

  it("la persona dueña escribe una lección nueva, a nombre de un sistema", async () => {
    const deps = depsDePrueba();
    await sembrar(deps);
    const { pedir, enviar } = await sesion(deps);
    const forma = await (await pedir("/memoria/nueva")).text();
    expect(forma).toContain('action="/memoria/guardar"');
    expect(forma).toContain('name="sistema"');
    expect(forma).not.toContain("<script");
    const r = await enviar("/memoria/guardar", NUEVA);
    expect(r.status).toBe(303);
    const id = Number(new URL(r.headers.get("Location")!, BASE).searchParams.get("id"));
    const l = (await deps.memoria.leccion(id))!;
    expect(l).toMatchObject({ clase: "regla", autor_sistema: "alfa", autor_oficio: "dueno", estado: "vigente" });
    // Se encuentra buscando, como cualquier otra.
    expect((await deps.memoria.buscar({ q: "copia tabla borrar", limite: 5 })).map((x) => x.id)).toContain(id);
  });

  it("si falta algo, lo dice y no se pierde lo escrito", async () => {
    const deps = depsDePrueba();
    await sembrar(deps);
    const { enviar } = await sesion(deps);
    const sinSistema = await enviar("/memoria/guardar", { ...NUEVA, sistema: "" });
    expect(sinSistema.status).toBe(400);
    const pagina = await sinSistema.text();
    expect(pagina).toContain("Elige de qué sistema");
    expect(pagina).toContain("Antes de borrar una tabla se saca su copia");
    const corto = await enviar("/memoria/guardar", { ...NUEVA, titulo: "corto" });
    expect(await corto.text()).toContain("El título es muy corto");
    expect((await deps.memoria.buscar({ limite: 50 })).length).toBe(4);
  });

  it("corrige el texto de una lección: pasa por el limpiador, se encuentra con las palabras nuevas y queda anotado quién", async () => {
    const deps = depsDePrueba();
    await sembrar(deps);
    const { pedir, enviar } = await sesion(deps);
    const forma = await (await pedir("/memoria/editar?id=1")).text();
    expect(forma).toContain('name="vista" value=""');
    expect(forma).toContain("guardar los archivos en el depósito");
    const antes = (await deps.memoria.leccion(1))!;
    const r = await enviar("/memoria/guardar", { id: "1", vista: "", titulo: "mod_adjuntos: guardar los archivos en la bodega nueva", elemento: "mod_adjuntos", que_se_hizo: "Heredé el modelo y lo apunté a la bodega nueva. Dudas a prueba@ejemplo.test.", sintoma: "", registro: "", causa: "", arreglo: "" });
    expect(r.status).toBe(303);
    const l = (await deps.memoria.leccion(1))!;
    expect(l.titulo).toContain("bodega nueva");
    expect(l.que_se_hizo).not.toContain("prueba@ejemplo.test");
    expect(l.quitados).toBe(antes.quitados + 1);
    expect(l.corregida).toBeTruthy();
    expect(l.corregida_por).toBeTruthy();
    expect(l).toMatchObject({ autor: antes.autor, autor_sistema: antes.autor_sistema, clase: antes.clase, resultado: antes.resultado, n_funciono: antes.n_funciono, commit_ref: antes.commit_ref });
    expect((await deps.memoria.buscar({ q: "bodega", limite: 5 })).map((x) => x.id)).toEqual([1]);
    expect((await deps.memoria.buscar({ q: "depósito", limite: 5 })).map((x) => x.id)).not.toContain(1);
    expect(await (await pedir("/memoria/leccion?id=1")).text()).toContain("Corregida por");
    // Con el formulario viejo (otro la corrigió entre tanto) no se pisa nada.
    const tarde = await enviar("/memoria/guardar", { id: "1", vista: "", titulo: "mod_adjuntos: un título que llega tarde", elemento: "mod_adjuntos", que_se_hizo: "Esto no debe guardarse porque el formulario es viejo.", sintoma: "", registro: "", causa: "", arreglo: "" });
    expect(tarde.status).toBe(400);
    expect(await tarde.text()).toContain("mientras la corregías");
    expect((await deps.memoria.leccion(1))!.titulo).toContain("bodega nueva");
  });

  it("a una falla no se le quita su mensaje de error, y un texto largo se rechaza entero", async () => {
    const deps = depsDePrueba();
    await sembrar(deps);
    const { enviar } = await sesion(deps);
    const falla = (await deps.memoria.leccion(2))!;
    const base = { id: "2", vista: "", titulo: falla.titulo, elemento: falla.elemento, que_se_hizo: falla.que_se_hizo, sintoma: falla.sintoma, registro: "", causa: "", arreglo: "" };
    expect(await (await enviar("/memoria/guardar", { ...base, sintoma: "" })).text()).toContain("no le quites el mensaje de error");
    expect(await (await enviar("/memoria/guardar", { ...base, causa: "x".repeat(1501) })).text()).toContain("pasa de 1500");
    expect((await deps.memoria.leccion(2))!.corregida).toBe("");
  });

  it("una retirada se puede recuperar, y solo una vez", async () => {
    const deps = depsDePrueba();
    await sembrar(deps);
    const { pedir, enviar } = await sesion(deps);
    await enviar("/memoria/retirar", { id: "3" });
    expect((await deps.memoria.leccion(3))!.estado).toBe("retirada");
    expect(await (await pedir("/memoria?vista=lista&ver=retiradas")).text()).toContain("cuando falta una migración");
    expect(await (await pedir("/memoria/leccion?id=3")).text()).toContain('action="/memoria/restaurar"');
    expect((await enviar("/memoria/restaurar", { id: "3" })).status).toBe(303);
    expect((await deps.memoria.leccion(3))!).toMatchObject({ estado: "vigente", retirada_por: "" });
    const otra = await enviar("/memoria/restaurar", { id: "3" });
    expect(otra.status).toBe(400);
    expect(await otra.text()).toContain("no está retirada");
  });

  it("quien no es dueño no ve el editor ni guarda", async () => {
    const deps = depsDePrueba();
    await sembrar(deps);
    await expect(deps.memoria.corregir(99, {}, "Nadie", "", AHORA)).rejects.toThrow("No existe");
    expect((await atender(new Request(`${BASE}/memoria/nueva`), deps)).status).not.toBe(200);
    expect((await atender(new Request(`${BASE}/memoria/guardar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: BASE }, body: "id=1&titulo=x" }), deps)).status).not.toBe(303);
    expect((await deps.memoria.leccion(1))!.corregida).toBe("");
  });
});
