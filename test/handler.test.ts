import { describe, expect, it } from "vitest";
import { atender, MAX_INTENTOS, revisarSalud, type Deps } from "../src/handler";
import { DURACION_MS, GALLETA } from "../src/sesion";
import { AHORA, CLAVE, depsDePrueba, enviarFicha, ficha, herramienta, LLAVES, modulo } from "./datos";

const BASE = "https://chatman.example";

async function entrar(deps: Deps, clave = CLAVE, ip = "203.0.113.7"): Promise<Response> {
  return atender(
    new Request(`${BASE}/entrar`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "CF-Connecting-IP": ip },
      body: `clave=${encodeURIComponent(clave)}`,
    }),
    deps,
  );
}

async function galleta(deps: Deps): Promise<string> {
  const respuesta = await entrar(deps);
  return respuesta.headers.get("Set-Cookie")!.split(";")[0];
}

async function ver(deps: Deps, ruta: string, cookie: string): Promise<{ status: number; texto: string }> {
  const respuesta = await atender(new Request(`${BASE}${ruta}`, { headers: { Cookie: cookie } }), deps);
  return { status: respuesta.status, texto: await respuesta.text() };
}

async function cargar(deps: Deps): Promise<void> {
  const comun = { "models/a.py": "aaaaaaaa", "views/a.xml": "bbbbbbbb" };
  const respuestas = await Promise.all([
    atender(
      enviarFicha(deps, "alfa", ficha("alfa", [modulo("mod_base", "19.0.1.0", comun), modulo("mod_ventas", "19.0.1.2", { "models/v.py": "cccccccc" }), modulo("mod_solo_alfa", "19.0.1.0", comun)], [herramienta("buscar_cosas", "11111111"), herramienta("ensenar_a_juan", "22222222")])),
      deps,
    ),
    atender(
      enviarFicha(deps, "beta", ficha("beta", [modulo("mod_base", "19.0.1.0", comun), modulo("mod_ventas", "19.0.1.10", { "models/v.py": "dddddddd", "models/w.py": "eeeeeeee" })], [herramienta("buscar_cosas", "99999999"), herramienta("ensenar_a_caleb", "22222222")])),
      deps,
    ),
  ]);
  for (const r of respuestas) expect(r.status).toBe(200);
}

describe("ingesta", () => {
  it("guarda la ficha y contesta cuánto recibió", async () => {
    const deps = depsDePrueba();
    const respuesta = await atender(enviarFicha(deps, "alfa", ficha("alfa", [modulo("mod_base", "19.0.1.0", { "a.py": "aaaaaaaa" })], [herramienta("buscar_cosas", "11111111")])), deps);
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toMatchObject({ ok: true, sistema: "alfa", modulos: 1, herramientas: 1, quitados: 0 });
    expect(await deps.almacen.ultimasFichas()).toMatchObject([{ sistema: "alfa", n_modulos: 1, recibida: AHORA.toISOString() }]);
  });

  it.each([
    ["sin llave", ""],
    ["con la llave de otro sistema", LLAVES.beta],
    ["con una llave inventada", "x".repeat(40)],
  ])("rechaza %s", async (_caso, llave) => {
    const deps = depsDePrueba();
    const respuesta = await atender(enviarFicha(deps, "alfa", ficha("alfa", []), llave), deps);
    expect(respuesta.status).toBe(401);
    expect(await deps.almacen.ultimasFichas()).toEqual([]);
  });

  it("un sistema sin llave cargada o desconocido contesta lo mismo que una llave mala", async () => {
    const deps = depsDePrueba();
    for (const sistema of ["zeta", "inventado"]) {
      const respuesta = await atender(enviarFicha(deps, sistema, ficha(sistema, []), "x".repeat(40)), deps);
      expect(respuesta.status).toBe(401);
      expect(await respuesta.json()).toEqual({ error: "Llave no válida." });
    }
  });

  it("no deja que un sistema mande la ficha de otro", async () => {
    const deps = depsDePrueba();
    const respuesta = await atender(enviarFicha(deps, "alfa", ficha("beta", [])), deps);
    expect(respuesta.status).toBe(400);
    expect(await deps.almacen.ultimasFichas()).toEqual([]);
  });

  it("rechaza lo que no es una ficha", async () => {
    const deps = depsDePrueba();
    expect((await atender(enviarFicha(deps, "alfa", "esto no es json"), deps)).status).toBe(400);
    expect((await atender(enviarFicha(deps, "alfa", { ficha_version: 99, sistema: "alfa" }), deps)).status).toBe(400);
    expect((await atender(new Request(`${BASE}/ingesta/alfa`), deps)).status).toBe(405);
  });

  it("una ficha nueva reemplaza el estado anterior y conserva el historial", async () => {
    const deps = depsDePrueba();
    await atender(enviarFicha(deps, "alfa", ficha("alfa", [modulo("viejo", "1.0", { "a.py": "aaaaaaaa" })])), deps);
    await atender(enviarFicha(deps, "alfa", ficha("alfa", [modulo("nuevo", "1.0", { "a.py": "aaaaaaaa" })])), deps);
    expect((await deps.almacen.elementos("modulo")).map((e) => e.nombre)).toEqual(["nuevo"]);
    expect(await deps.almacen.ultimasFichas()).toHaveLength(1);
  });

  it("quita teléfonos, correos y montos de las descripciones antes de guardar", async () => {
    const deps = depsDePrueba();
    const respuesta = await atender(
      enviarFicha(deps, "alfa", ficha("alfa", [], [herramienta("avisar", "11111111", { descripcion: "Avisa al 6123-4567 o a persona@ejemplo.com por $25.00" })])),
      deps,
    );
    expect(await respuesta.json()).toMatchObject({ quitados: 3 });
    const [guardada] = await deps.almacen.herramientas(["avisar"]);
    expect(guardada.descripcion).not.toMatch(/6123|ejemplo|25\.00/);
  });
});

describe("la puerta del panel", () => {
  it("sin clave de emergencia no se entra tecleando una, aunque el panel esté armado", async () => {
    const deps = depsDePrueba({ clavePanel: undefined });
    expect((await atender(new Request(`${BASE}/entrar`), deps)).status).toBe(200);
    expect((await entrar(deps, "")).status).toBe(401);
    expect((await entrar(deps, "undefined")).status).toBe(401);
  });

  it.each([undefined, "corto"])("sin un secreto de sesión largo el panel no abre (pero la salud sí): %s", async (secretoSesion) => {
    const deps = depsDePrueba({ secretoSesion });
    expect((await atender(new Request(`${BASE}/`), deps)).status).toBe(503);
    expect((await atender(new Request(`${BASE}/entrar`), deps)).status).toBe(503);
    expect((await atender(new Request(`${BASE}/__salud`), deps)).status).toBe(200);
  });

  it.each(["/", "/matriz", "/diferencias", "/elemento?tipo=modulo&nombre=x", "/lo-que-sea"])("sin sesión, %s manda a entrar", async (ruta) => {
    const respuesta = await atender(new Request(`${BASE}${ruta}`), depsDePrueba());
    expect(respuesta.status).toBe(303);
    expect(respuesta.headers.get("Location")).toBe("/entrar");
  });

  it("con la clave correcta da una galleta segura y deja pasar", async () => {
    const deps = depsDePrueba();
    const respuesta = await entrar(deps);
    expect(respuesta.status).toBe(303);
    const cabecera = respuesta.headers.get("Set-Cookie")!;
    expect(cabecera).toMatch(new RegExp(`^${GALLETA}=`));
    for (const marca of ["HttpOnly", "Secure", "SameSite=Strict", "Path=/"]) expect(cabecera).toContain(marca);
    expect((await ver(deps, "/", cabecera.split(";")[0])).status).toBe(200);
  });

  it("con otra clave no entra", async () => {
    const respuesta = await entrar(depsDePrueba(), "otra-clave");
    expect(respuesta.status).toBe(401);
    expect(respuesta.headers.get("Set-Cookie")).toBeNull();
  });

  it("una galleta inventada, cambiada o vencida no sirve", async () => {
    const deps = depsDePrueba();
    const buena = await galleta(deps);
    const [nombre, valor] = [buena.slice(0, buena.indexOf("=")), buena.slice(buena.indexOf("=") + 1)];
    const [vence, firma] = valor.split(".");
    for (const mala of [`${nombre}=1.abc`, `${nombre}=${Number(vence) + 1000}.${firma}`, `${nombre}=${vence}.${firma}x`]) {
      expect((await ver(deps, "/", mala)).status).toBe(303);
    }
    const despues = depsDePrueba({ almacen: deps.almacen, ahora: () => new Date(AHORA.getTime() + DURACION_MS + 1000) });
    expect((await ver(despues, "/", buena)).status).toBe(303);
  });

  it("la sesión la firma un secreto aparte: cambiarlo saca a todos, y la clave tecleada no sirve para fabricar una", async () => {
    const deps = depsDePrueba();
    const buena = await galleta(deps);
    expect((await ver({ ...deps, secretoSesion: "otro-secreto-de-sesion-0123456789-abcdefgh" }, "/", buena)).status).toBe(303);
    // Una galleta firmada con la clave que se teclea (lo que un atacante podría probar en su casa) no vale.
    const { crearSesion } = await import("../src/sesion");
    const falsa = `${GALLETA}=${await crearSesion(CLAVE, { uid: 0, ver: 0 }, AHORA.getTime())}`;
    expect((await ver(deps, "/", falsa)).status).toBe(303);
  });

  it(`frena después de ${MAX_INTENTOS} claves malas desde el mismo origen, y no a los demás`, async () => {
    const deps = depsDePrueba();
    for (let i = 0; i < MAX_INTENTOS; i += 1) expect((await entrar(deps, "mala")).status).toBe(401);
    expect((await entrar(deps, CLAVE)).status).toBe(429);
    expect((await entrar(deps, CLAVE, "198.51.100.9")).status).toBe(303);
  });

  it("no acepta un formulario que venga de otro sitio", async () => {
    const deps = depsDePrueba();
    const cookie = await galleta(deps);
    const sinOrigen = await atender(new Request(`${BASE}/agentes/pausa`, { method: "POST", headers: { Cookie: cookie }, body: "pausa=1" }), deps);
    expect(sinOrigen.status).toBe(403);
    const ajeno = await atender(new Request(`${BASE}/agentes/pausa`, { method: "POST", headers: { Cookie: cookie, Origin: "https://otro.example" }, body: "pausa=1" }), deps);
    expect(ajeno.status).toBe(403);
    expect(await deps.chat.enPausa()).toBe(false);
  });

  it("no acepta otros métodos", async () => {
    const deps = depsDePrueba();
    const respuesta = await atender(new Request(`${BASE}/matriz`, { method: "DELETE", headers: { Cookie: await galleta(deps) } }), deps);
    expect(respuesta.status).toBe(405);
  });

  it("toda página del panel lleva las cabeceras de seguridad", async () => {
    const deps = depsDePrueba();
    const respuesta = await atender(new Request(`${BASE}/`, { headers: { Cookie: await galleta(deps) } }), deps);
    expect(respuesta.headers.get("Content-Security-Policy")).toContain("default-src 'none'");
    expect(respuesta.headers.get("Cache-Control")).toBe("no-store");
    expect(respuesta.headers.get("X-Frame-Options")).toBe("DENY");
  });
});

describe("las pantallas", () => {
  it("Inicio: una fila por negocio, con lo que tiene y con quien no ha mandado ficha", async () => {
    const deps = depsDePrueba();
    await cargar(deps);
    const { texto } = await ver(deps, "/", await galleta(deps));
    expect(texto).toContain("<strong>Alfa</strong>");
    expect(texto).toContain("Módulos: tiene 3 de 3");
    expect(texto).toContain("Módulos: tiene 2 de 3");
    // Zeta no ha mandado ficha: no se compara (no «le falta todo»), y su tarjeta no trae cuentas.
    expect(texto).not.toContain("tiene 0 de 3");
    expect(texto).toContain("Todavía no ha mandado su reporte");
    expect(texto).toContain("/matriz?tipo=modulo&amp;sistema=beta&amp;estado=falta");
  });

  it("Inicio: lo de quien programa va plegado, y primero los negocios y después los agentes", async () => {
    const deps = depsDePrueba();
    await cargar(deps);
    await deps.chat.crearAgente({ nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" }, AHORA);
    const { texto: pagina } = await ver(deps, "/", await galleta(deps));
    // A la vista queda la línea de cada fila; lo de dentro, no. Ninguna fila lleva otra adentro.
    expect(pagina).not.toMatch(/<details(?:(?!<\/details>)[\s\S])*<details/);
    const aLaVista = pagina.replace(/<\/summary>[\s\S]*?<\/details>/g, "");
    expect(pagina).toContain("archivos de prueba");
    expect(pagina).toContain("commit <code>");
    for (const tecnica of ["archivos de prueba", "commit", "herramientas ·", "dirección de salud", "pedido su turno"]) expect(aLaVista, tecnica).not.toContain(tecnica);
    expect(aLaVista.indexOf("<strong>Alfa</strong>")).toBeGreaterThan(0);
    expect(aLaVista.indexOf("<h2>Tu equipo</h2>")).toBeGreaterThan(aLaVista.indexOf("<strong>Alfa</strong>"));
    for (const ruta of ["/historial", "/versiones", "/matriz"]) expect(aLaVista).toContain(`<li><a class="fila" href="${ruta}">`);
  });

  it("escapa los nombres que vienen de fuera", async () => {
    const deps = depsDePrueba();
    const { texto } = await ver(deps, "/", await galleta(deps));
    expect(texto).toContain("Zeta &lt;b&gt;");
    expect(texto).not.toContain("Zeta <b>");
  });

  it("Matriz: muestra el estado de cada sistema y filtra", async () => {
    const deps = depsDePrueba();
    await cargar(deps);
    const cookie = await galleta(deps);
    const todo = (await ver(deps, "/matriz?tipo=modulo", cookie)).texto;
    expect(todo).toContain("Se muestran <strong>3</strong> de 3");
    expect(todo).toMatch(/mod_ventas[\s\S]*Atrasada[\s\S]*19\.0\.1\.2[\s\S]*La más nueva[\s\S]*19\.0\.1\.10/);
    const soloDiferencias = (await ver(deps, "/matriz?ver=diferencias", cookie)).texto;
    expect(soloDiferencias).toContain("Se muestran <strong>2</strong> de 3");
    const leFaltaABeta = (await ver(deps, "/matriz?sistema=beta&estado=falta", cookie)).texto;
    expect(leFaltaABeta).toContain("Se muestran <strong>1</strong> de 3");
    expect(leFaltaABeta).toContain("mod_solo_alfa");
    const buscada = (await ver(deps, "/matriz?tipo=herramienta&q=ensenar", cookie)).texto;
    expect(buscada).toContain("Se muestran <strong>2</strong> de 3");
  });

  it("Comparar, de entrada: todo a la vista sin escoger ni aplicar nada, y dice quién no ha mandado su reporte", async () => {
    const deps = depsDePrueba();
    await cargar(deps);
    const { texto } = await ver(deps, "/matriz", await galleta(deps));
    for (const titulo of ["Módulos (3)", "Herramientas (3)", "Componentes ("]) expect(texto).toContain(titulo);
    expect(texto).toMatch(/mod_ventas[\s\S]*Atrasada/);
    expect(texto).toContain("Ensenar a ");
    expect(texto).not.toContain(">Aplicar<");
    const sinReporte = deps.sistemas.filter((s) => !["alfa", "beta"].includes(s.id));
    expect(sinReporte.length).toBeGreaterThan(0);
    expect(texto).toMatch(/todavía no mandan? su reporte/);
  });

  it("Comparar dice en cuántos archivos cambia cada módulo, y el que más cambia va primero", async () => {
    const deps = depsDePrueba();
    const igual = { "models/a.py": "aaaaaaaa", "views/a.xml": "bbbbbbbb" };
    const mandar = async (sistema: string, poco: string, mucho: Record<string, string>) =>
      expect((await atender(enviarFicha(deps, sistema, ficha(sistema, [modulo("mod_a_poco", "19.0.1.0", { ...igual, "models/p.py": poco }), modulo("mod_igual", "19.0.1.0", igual), modulo("mod_z_mucho", "19.0.1.0", mucho)], [])), deps)).status).toBe(200);
    await mandar("alfa", "11111111", { "x.py": "11111111", "y.py": "22222222" });
    await mandar("beta", "33333333", { "x.py": "44444444", "z.py": "55555555" });
    const cookie = await galleta(deps);
    for (const ruta of ["/matriz", "/matriz?tipo=modulo"]) {
      const { texto } = await ver(deps, ruta, cookie);
      // De x, y, z: una cambió y las otras dos solo las tiene uno.
      expect(texto).toMatch(/mod_z_mucho<\/code><span class="cambian">cambian 3 de 3 archivos<[\s\S]*mod_a_poco<\/code><span class="cambian">cambian 1 de 3 archivos<[\s\S]*mod_igual<\/code><\/th>/);
    }
    // Un sistema que no se está comparando no cuenta.
    expect(await deps.almacen.archivosDistintos("modulo", ["alfa"])).toEqual(new Map());
  });

  it("Matriz y Diferencias: sin fichas suficientes lo dicen en vez de mostrar una tabla vacía", async () => {
    const deps = depsDePrueba();
    const cookie = await galleta(deps);
    for (const ruta of ["/matriz", "/diferencias"]) expect((await ver(deps, ruta, cookie)).texto).toContain("Todavía no hay qué comparar");
  });

  it("Matriz: un texto de búsqueda con HTML no se cuela en la página", async () => {
    const deps = depsDePrueba();
    await cargar(deps);
    const { texto } = await ver(deps, `/matriz?q=${encodeURIComponent('"><script>alert(1)</script>')}`, await galleta(deps));
    expect(texto).not.toContain("<script>");
  });

  it("Diferencias: solo en una, solo en otra, distintas con su parecido y posibles alias", async () => {
    const deps = depsDePrueba();
    await cargar(deps);
    const cookie = await galleta(deps);
    const modulos = (await ver(deps, "/diferencias?a=alfa&b=beta", cookie)).texto;
    expect(modulos).toContain("Solo en Alfa (1)");
    expect(modulos).toContain("Solo en Beta (0)");
    expect(modulos).toContain("En las dos, pero distintas (1)");
    expect(modulos).toContain("cambian 2 de 2 archivos");
    const herramientas = (await ver(deps, "/diferencias?a=alfa&b=beta&tipo=herramienta", cookie)).texto;
    expect(herramientas).toContain("¿La misma cosa con otro nombre?");
    expect(herramientas).toMatch(/ensenar_a_juan<\/code> en Alfa ↔ <code>ensenar_a_caleb<\/code> en Beta/);
  });

  it("Diferencias: comparar un sistema consigo mismo elige otro", async () => {
    const deps = depsDePrueba();
    await cargar(deps);
    const { status, texto } = await ver(deps, "/diferencias?a=beta&b=beta", await galleta(deps));
    expect(status).toBe(200);
    expect(texto).toContain("Solo en Beta");
    expect(texto).toContain("Solo en Alfa");
  });

  it("Elemento: el detalle de un módulo lista los archivos que cambian", async () => {
    const deps = depsDePrueba();
    await cargar(deps);
    const cookie = await galleta(deps);
    const { status, texto } = await ver(deps, "/elemento?tipo=modulo&nombre=mod_ventas", cookie);
    expect(status).toBe(200);
    expect(texto).toContain("Alfa y Beta: 0% de los archivos iguales");
    expect(texto).toContain("models/w.py");
    expect((await ver(deps, "/elemento?tipo=modulo&nombre=no_existe", cookie)).status).toBe(404);
    expect((await ver(deps, "/elemento?tipo=raro&nombre=mod_ventas", cookie)).status).toBe(404);
  });

  it("Elemento: el detalle de una herramienta muestra su descripción por sistema", async () => {
    const deps = depsDePrueba();
    await cargar(deps);
    const { texto } = await ver(deps, "/elemento?tipo=herramienta&nombre=buscar_cosas", await galleta(deps));
    expect(texto).toContain("Hace buscar_cosas.");
    expect(texto).toContain("Distinta");
  });
});

describe("la salud en vivo", () => {
  it("lee la versión de dentro del detalle y no pregunta a quien no tiene dirección", async () => {
    const pedidas: string[] = [];
    const deps = depsDePrueba({
      traer: async (entrada) => {
        pedidas.push(String(entrada));
        return new Response(JSON.stringify({ borde: "ok", odoo: "ok", detalle: JSON.stringify({ version: "abc12345def", base_al_dia: true, humo: "ok" }) }));
      },
    });
    await revisarSalud(deps);
    expect(pedidas).toEqual(["https://alfa.example/__edge/health"]);
    expect(await deps.almacen.salud()).toMatchObject([{ sistema: "alfa", estado: "ok", http: 200, version: "abc12345def", base_al_dia: "true", humo: "ok" }]);
    const { texto } = await ver(deps, "/", await galleta(deps));
    expect(texto).toContain("responde bien");
    expect(texto).toContain("abc12345");
  });

  it.each([[{ base_al_dia: false, humo: "ok" }], [{ base_al_dia: true, humo: "falló" }]])("una actualización a medias se dice a la vista en Inicio, no dentro del desplegable: %j", async (detalle) => {
    const deps = depsDePrueba({ traer: async () => new Response(JSON.stringify({ borde: "ok", odoo: "ok", detalle: JSON.stringify({ version: "abc12345def", ...detalle }) })) });
    await revisarSalud(deps);
    const { texto } = await ver(deps, "/", await galleta(deps));
    const aLaVista = texto.replace(/<\/summary>[\s\S]*?<\/details>/g, "");
    expect(aLaVista).toContain("quedó a medias");
    expect(aLaVista).not.toContain("responde bien");
  });

  it("si el sistema no contesta, queda anotado y no revienta", async () => {
    const deps = depsDePrueba({
      traer: async () => {
        throw new TypeError("sin red");
      },
    });
    await revisarSalud(deps);
    expect(await deps.almacen.salud()).toMatchObject([{ sistema: "alfa", estado: "sin_respuesta", http: 0 }]);
  });

  it("una segunda lectura reemplaza a la primera", async () => {
    let odoo = "ok";
    const deps = depsDePrueba({ traer: async () => new Response(JSON.stringify({ odoo }), { status: odoo === "ok" ? 200 : 503 }) });
    await revisarSalud(deps);
    odoo = "detenido";
    await revisarSalud(deps);
    expect(await deps.almacen.salud()).toMatchObject([{ estado: "detenido", http: 503 }]);
  });
});

describe("otras rutas", () => {
  it("la salud de Chatman no pide sesión ni cuenta nada privado", async () => {
    const respuesta = await atender(new Request(`${BASE}/__salud`), depsDePrueba());
    expect(await respuesta.json()).toEqual({ ok: true, version: "prueba", sistemas: 3 });
  });
  it("le dice a los buscadores que no entren", async () => {
    expect(await (await atender(new Request(`${BASE}/robots.txt`), depsDePrueba())).text()).toContain("Disallow: /");
  });
});
