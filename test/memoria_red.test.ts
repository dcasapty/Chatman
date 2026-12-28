/**
 * La memoria como red (2026-12-28): las conexiones entre lecciones salen de reglas (sin modelo), la búsqueda entiende
 * plurales y premia lo comprobado, y un agente busca con un tope de letras. Todos los datos son inventados.
 */
import { describe, expect, it } from "vitest";
import { type Quien } from "../src/chat";
import { atender, type Deps } from "../src/handler";
import { acomodar, conexiones, conPresupuesto, fragmentoDe, resumenDe, type Nodo } from "../src/memoria_red";
import { ULTIMAS_HERRAMIENTAS } from "../src/mcp/turno";
import { resaltar } from "../src/paginas_memoria";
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
    expect(ULTIMAS_HERRAMIENTAS[0]).toBe("buscar_en_memoria");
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
    const lista = await ver(deps, "/memoria");
    for (const vista of ["vista=mapa", "vista=piezas"]) expect(lista).toContain(vista);
    expect(lista).toContain('class="mem-buscar"');
    const mapa = await ver(deps, "/memoria?vista=mapa");
    expect(mapa.match(/class="mem-nodo[ "]/g)!.length).toBeGreaterThanOrEqual(8); // cuatro lecciones, en los dos dibujos
    expect(mapa).toContain("<line");
    expect(mapa).not.toMatch(/<script(?![^>]*src="\/guion)/);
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
