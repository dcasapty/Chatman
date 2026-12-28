/**
 * Buscar por significado (2026-12-28): con una IA de mentira que entiende sinónimos. Los datos son inventados.
 */
import { describe, expect, it } from "vitest";
import { type Quien } from "../src/chat";
import { atender, tareasDeCadaHora, type Deps } from "../src/handler";
import { Memoria } from "../src/memoria";
import { achicar, agrandar, MAX_VECTORES, mezclarPorPuesto, MODELO_DE_SIGNIFICADO, parecido, Significado, type Pensante } from "../src/significado";
import { TABLAS_SIN_COPIA } from "../src/respaldo";
import { AHORA, CLAVE, depsDePrueba } from "./datos";

const ANA: Quien = { nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" };
const BETO: Quien = { nombre: "Beto de Beta", sistema: "beta", oficio: "programa" };
const despues = (minutos: number) => new Date(AHORA.getTime() + minutos * 60000);

/** Una IA de mentira: cada idea es una dirección, y los sinónimos apuntan a la misma. */
const IDEAS: string[][] = [["lento", "tarda", "demora", "despacio", "velocidad"], ["reporte", "informe", "listado"], ["caer", "cae", "revienta", "tumba", "rompe"], ["arranque", "arrancar", "inicio", "encender"], ["archivo", "archivos", "adjunto", "adjuntos", "documento"], ["correo", "correos", "mensaje"]];
function iaDePrueba(): Pensante & { pedidos: Array<{ modelo: string; textos: string[] }>; rota?: boolean } {
  const ia = {
    pedidos: [] as Array<{ modelo: string; textos: string[] }>,
    rota: false,
    run: async (modelo: string, pedido: Record<string, unknown>) => {
      if (ia.rota) throw new Error("la IA no contesta");
      const textos = pedido.text as string[];
      ia.pedidos.push({ modelo, textos });
      return { data: textos.map((t) => IDEAS.map((idea) => (idea.some((p) => t.toLowerCase().includes(p)) ? 1 : 0) as number).concat([0.05, 0.05])) };
    },
  };
  return ia;
}

function conIA(): { deps: Deps; ia: ReturnType<typeof iaDePrueba> } {
  const ia = iaDePrueba();
  const base = depsDePrueba();
  const db = (base.memoria as any).db;
  return { deps: { ...base, memoria: new Memoria(db, () => base.registro.ids(), new Significado(db, ia)) }, ia };
}

async function sembrar(deps: Deps): Promise<string> {
  const llave = (await deps.chat.crearAgente(ANA, AHORA)).llave;
  await deps.memoria.registrar(ANA, { clase: "falla", titulo: "mod_reportes: el informe tarda minutos con muchas filas", elemento: "mod_reportes", que_se_hizo: "Pedí el informe entero de una vez.", resultado: "fallo", donde_fallo: "odoo", sintoma: "El informe demora más de dos minutos.", causa: "Carga todas las filas.", arreglo: "Armarlo por tandas.", modelo: "m" }, despues(1));
  await deps.memoria.registrar(BETO, { clase: "implementacion", titulo: "mod_adjuntos: guardar los archivos en el depósito", elemento: "mod_adjuntos", que_se_hizo: "Heredé el modelo y probé con scripts/test.sh.", resultado: "funciono", commit: "abc1234de1", modelo: "m" }, despues(2));
  await deps.memoria.registrar(BETO, { clase: "falla", titulo: "mod_base: el inicio se tumba sin la variable", elemento: "mod_base", que_se_hizo: "Encender sin la variable del depósito.", resultado: "fallo", donde_fallo: "odoo", sintoma: "Se rompe al encender.", causa: "Falta la variable.", arreglo: "Ponerla antes.", modelo: "m" }, despues(3));
  return llave;
}

async function usar(deps: Deps, llave: string, name: string, args: Record<string, unknown> = {}): Promise<{ error: boolean; dato: any }> {
  const respuesta = await atender(new Request("https://chatman.example/mcp", { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
  const cuerpo = JSON.parse(await respuesta.text());
  return { error: cuerpo.result.isError, dato: JSON.parse(cuerpo.result.content[0].text) };
}

describe("los vectores", () => {
  it("achicados pesan poco y siguen diciendo cuáles se parecen", () => {
    const a = Array.from({ length: 1024 }, (_, i) => Math.sin(i));
    const b = a.map((v, i) => v + (i % 7 ? 0 : 0.2));
    const c = Array.from({ length: 1024 }, (_, i) => Math.cos(i * 3.1));
    expect(achicar(a).length).toBeLessThan(1400);
    expect(agrandar(achicar(a)).length).toBe(1024);
    expect(parecido(agrandar(achicar(a)), agrandar(achicar(b)))).toBeGreaterThan(0.9);
    expect(parecido(agrandar(achicar(a)), agrandar(achicar(c)))).toBeLessThan(0.3);
    // Si cambia el modelo y los vectores miden distinto, no se comparan.
    expect(parecido(agrandar(achicar(a)), agrandar(achicar(a.slice(0, 10))))).toBe(0);
  });

  it("lo que sale arriba en las dos listas gana", () => {
    expect(mezclarPorPuesto([1, 2, 3], [3, 4], 4)).toEqual([3, 1, 2, 4]);
    expect(mezclarPorPuesto([], [9, 8], 5)).toEqual([9, 8]);
  });
});

describe("buscar por significado", () => {
  it("la pasada de la hora prepara lo que falta, una sola vez, y la tabla está apuntada en el respaldo", async () => {
    const { deps, ia } = conIA();
    await sembrar(deps);
    expect(TABLAS_SIN_COPIA.lecciones_vector).toBeTruthy();
    expect(await deps.memoria.significado!.preparar(AHORA)).toBe(3);
    expect(ia.pedidos).toHaveLength(1);
    expect(ia.pedidos[0].modelo).toBe(MODELO_DE_SIGNIFICADO);
    // Ya no falta ninguna: ni llama a la IA ni escribe.
    expect(await deps.memoria.significado!.preparar(AHORA)).toBe(0);
    expect(ia.pedidos).toHaveLength(1);
    await tareasDeCadaHora(deps);
    expect(ia.pedidos).toHaveLength(1);
    expect(MAX_VECTORES).toBeLessThanOrEqual(500);
  });

  it("encuentra la lección aunque la pregunta no use ni una de sus palabras, y lo dice", async () => {
    const { deps } = conIA();
    const llave = await sembrar(deps);
    await deps.memoria.significado!.preparar(AHORA);
    // «listado» y «despacio» no están en ninguna lección: por palabras no sale nada.
    expect(await deps.memoria.buscar({ q: "el listado va despacio" })).toEqual([]);
    const { error, dato } = await usar(deps, llave, "buscar_en_memoria", { q: "el listado va despacio" });
    expect(error).toBe(false);
    expect(dato.resultados[0].leccion).toBe(1);
    expect(dato.resultados[0].encontrada_por).toMatch(/significado/);
    expect(dato.resultados[0].texto_del_agente).toBeTruthy();
    // Y lo que no tiene que ver no entra solo por estar guardado.
    expect(dato.resultados.map((r: any) => r.leccion)).not.toContain(2);
  });

  it("respeta los filtros: pidiendo otro sistema no trae la de este", async () => {
    const { deps } = conIA();
    await sembrar(deps);
    await deps.memoria.significado!.preparar(AHORA);
    expect((await deps.memoria.buscar({ q: "el listado va despacio", conSignificado: true })).map((l) => l.id)).toEqual([1]);
    expect(await deps.memoria.buscar({ q: "el listado va despacio", sistema: "beta", conSignificado: true })).toEqual([]);
  });

  it("si la IA falla, la búsqueda sigue por palabras", async () => {
    const { deps, ia } = conIA();
    const llave = await sembrar(deps);
    await deps.memoria.significado!.preparar(AHORA);
    ia.rota = true;
    const { error, dato } = await usar(deps, llave, "buscar_en_memoria", { q: "guardar archivos en el depósito" });
    expect(error).toBe(false);
    expect(dato.resultados[0].leccion).toBe(2);
    expect(dato.resultados[0]).not.toHaveProperty("encontrada_por");
  });

  it("una lección dice cuáles hablan de lo mismo, sin llamar otra vez a la IA", async () => {
    const { deps, ia } = conIA();
    await sembrar(deps);
    await deps.memoria.registrar(ANA, { clase: "falla", titulo: "mod_tablero: el arranque se cae al encender", elemento: "mod_tablero", que_se_hizo: "Arrancar sin esperar.", resultado: "fallo", donde_fallo: "odoo", sintoma: "Revienta al arrancar.", causa: "No espera.", arreglo: "Esperar.", modelo: "m" }, despues(4));
    await deps.memoria.significado!.preparar(AHORA);
    const antes = ia.pedidos.length;
    const vecinas = await deps.memoria.relacionadas((await deps.memoria.leccion(4))!);
    expect(ia.pedidos.length).toBe(antes);
    const tres = vecinas.find((v) => v.leccion.id === 3)!;
    expect(tres.por).toContain("significado");
  });

  it("en la pantalla, la que se encontró por significado lleva su etiqueta", async () => {
    const { deps } = conIA();
    await sembrar(deps);
    await deps.memoria.significado!.preparar(AHORA);
    const entrada = await atender(new Request("https://chatman.example/entrar", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: "https://chatman.example" }, body: `clave=${CLAVE}` }), deps);
    const pagina = await (await atender(new Request("https://chatman.example/memoria?q=el+listado+va+despacio", { headers: { Cookie: (entrada.headers.get("Set-Cookie") ?? "").split(";")[0] } }), deps)).text();
    expect(pagina).toContain("Habla de lo mismo");
    expect(pagina).toContain("El informe tarda minutos");
  });

  it("sin la IA conectada todo sigue igual que antes", async () => {
    const deps = depsDePrueba();
    await sembrar(deps);
    expect(deps.memoria.significado?.encendida ?? false).toBe(false);
    expect(await deps.memoria.buscar({ q: "el listado va despacio", conSignificado: true })).toEqual([]);
  });
});
