/** La base más cerca (src/replicas.ts): quién puede leer de una copia, y que nadie lea algo más viejo que lo que ya vio. */
import { describe, expect, it } from "vitest";
import { alVolver, comoEmpezar, CUALQUIERA, esMirar, fueSinSesion, galletaDeMarca, hayPendiente, marcaDe, masNueva, nuevoProceso, PRINCIPAL } from "../src/replicas";

const BASE = "https://chatman.example";
const VIEJA = "00000085-0000024c-00004c6d-8e61117bf38d7adb71b934ebbf891683";
const NUEVA = "00000085-0000024f-00004c6d-0d3c1b7c9d5a4b6e8f0a1b2c3d4e5f60";
const con = (marca: string) => ({ ...nuevoProceso(), marca });
const pedir = (ruta: string, extra: { method?: string; cookie?: string } = {}) => new Request(BASE + ruta, { method: extra.method ?? "GET", headers: extra.cookie ? { Cookie: extra.cookie } : {} });

describe("quién puede leer de una copia", () => {
  it("mirar una pantalla del panel, sí", () => {
    for (const ruta of ["/", "/chat", "/chat/hilo?id=3", "/chat/vivo", "/media/7", "/versiones"]) expect(esMirar(pedir(ruta)), ruta).toBe(true);
  });

  it("escribir, los agentes, las fichas, las subidas y entrar van siempre a la base principal", () => {
    expect(esMirar(pedir("/chat/decir", { method: "POST" }))).toBe(false);
    for (const ruta of ["/mcp", "/subir/abc", "/ingesta/alfa", "/ingesta/alfa/contexto", "/oauth/autorizar", "/.well-known/oauth-authorization-server", "/entrar", "/entrar/google/vuelta", "/__salud"]) {
      expect(esMirar(pedir(ruta)), ruta).toBe(false);
      // Sin sesión: la base tal cual, que es la principal.
      expect(comoEmpezar(pedir(ruta, { cookie: `marca=${NUEVA}` }), con(NUEVA)), ruta).toBe("");
    }
  });

  it("quien acaba de escribir lee de la principal y CON sesión: su marca ya incluye lo suyo, dure lo que dure «recien»", () => {
    const pagina = pedir("/chat", { cookie: `__Host-chatman=x; recien=1; marca=${VIEJA}` });
    expect(esMirar(pagina)).toBe(true);
    expect(comoEmpezar(pagina, con(""))).toBe(PRINCIPAL);
    // Lo que volvió de la principal se le guarda: la próxima lectura, ya sin «recien», espera a que la copia llegue hasta ahí.
    const proceso = nuevoProceso();
    expect(galletaDeMarca(pagina, alVolver(proceso, PRINCIPAL, 0, NUEVA).marca)).toContain(NUEVA);
  });
});

describe("nadie lee algo más viejo que lo que ya vio", () => {
  it("sin marca en ninguna parte, empieza donde quede más cerca", () => {
    expect(comoEmpezar(pedir("/"), con(""))).toBe(CUALQUIERA);
  });

  it("empieza en la marca más nueva entre la de la persona y la del proceso", () => {
    expect(comoEmpezar(pedir("/", { cookie: `marca=${VIEJA}` }), con(""))).toBe(VIEJA);
    expect(comoEmpezar(pedir("/", { cookie: `otra=1; marca=${VIEJA}` }), con(NUEVA))).toBe(NUEVA);
    expect(comoEmpezar(pedir("/", { cookie: `marca=${NUEVA}` }), con(VIEJA))).toBe(NUEVA);
    expect(masNueva(VIEJA, NUEVA)).toBe(NUEVA);
  });

  it("una galleta que no tiene forma de marca no se le pasa a la base", () => {
    for (const mala of ["first-primary", "x", "'; DROP TABLE hilos", "0000008g-0000024c", "../../etc", "a".repeat(300)]) {
      expect(marcaDe(pedir("/", { cookie: `marca=${mala}` })), mala).toBe("");
      expect(comoEmpezar(pedir("/", { cookie: `marca=${mala}` }), con(""))).toBe(CUALQUIERA);
    }
  });

  it("la marca se guarda en el navegador solo cuando avanza, y nunca una que no lo sea", () => {
    expect(galletaDeMarca(pedir("/"), NUEVA)).toBe(`marca=${NUEVA}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=3600`);
    expect(galletaDeMarca(pedir("/", { cookie: `marca=${VIEJA}` }), NUEVA)).toContain(NUEVA);
    expect(galletaDeMarca(pedir("/", { cookie: `marca=${NUEVA}` }), NUEVA)).toBe("");
    expect(galletaDeMarca(pedir("/", { cookie: `marca=${NUEVA}` }), VIEJA)).toBe("");
    expect(galletaDeMarca(pedir("/"), null)).toBe("");
    expect(galletaDeMarca(pedir("/"), "no-es-una-marca")).toBe("");
  });
});

describe("lo que entró sin sesión (un agente, un formulario, la tarea de cada hora) también cuenta", () => {
  it("si alguien fue a la base sin sesión, la siguiente visita que mira empieza en la principal, y con eso el proceso queda al día", () => {
    const proceso = con(VIEJA);
    expect(comoEmpezar(pedir("/", { cookie: `marca=${VIEJA}` }), proceso)).toBe(VIEJA);
    // Un agente escribe por /mcp: va sin sesión, y lo dice al empezar y al terminar.
    fueSinSesion(proceso);
    fueSinSesion(proceso);
    const empezo = comoEmpezar(pedir("/", { cookie: `marca=${VIEJA}` }), proceso);
    expect(empezo).toBe(PRINCIPAL);
    const pendientes = proceso.sinSesion;
    expect(alVolver(proceso, empezo, pendientes, NUEVA)).toEqual({ marca: NUEVA, rara: false });
    // Ya está al día: la que sigue vuelve a poder leer de una copia, pero nunca más atrás que esa marca.
    expect(comoEmpezar(pedir("/"), proceso)).toBe(NUEVA);
  });

  it("si otro escribe MIENTRAS la visita está en camino, eso sigue pendiente aunque ella haya empezado en la principal", () => {
    const proceso = nuevoProceso();
    fueSinSesion(proceso);
    const pendientes = proceso.sinSesion;
    fueSinSesion(proceso); // entra otra escritura a mitad de la visita
    alVolver(proceso, PRINCIPAL, pendientes, NUEVA);
    expect(comoEmpezar(pedir("/"), proceso)).toBe(PRINCIPAL);
    // Y una visita que termina tarde (lo que dejó al fondo) no borra lo que entró después de que empezó.
    alVolver(proceso, PRINCIPAL, proceso.sinSesion, NUEVA);
    fueSinSesion(proceso);
    alVolver(proceso, PRINCIPAL, pendientes, NUEVA);
    expect(comoEmpezar(pedir("/"), proceso)).toBe(PRINCIPAL);
  });

  it("una visita que leyó de una copia no deja al proceso al día, y una sin viajes tampoco", () => {
    const proceso = nuevoProceso();
    fueSinSesion(proceso);
    alVolver(proceso, VIEJA, proceso.sinSesion, NUEVA);
    expect(comoEmpezar(pedir("/"), proceso)).toBe(PRINCIPAL);
    expect(alVolver(proceso, PRINCIPAL, proceso.sinSesion, null)).toEqual({ marca: NUEVA, rara: false });
    expect(comoEmpezar(pedir("/"), proceso)).toBe(PRINCIPAL);
  });

  it("a la persona se le guarda la marca del proceso: una página servida de memoria pudo traer algo más nuevo que su propio viaje", () => {
    const proceso = con(NUEVA);
    expect(alVolver(proceso, VIEJA, 0, VIEJA).marca).toBe(NUEVA);
    expect(galletaDeMarca(pedir("/", { cookie: `marca=${VIEJA}` }), alVolver(proceso, VIEJA, 0, VIEJA).marca)).toContain(NUEVA);
  });

  it("una marca con una forma que no se conoce no se guarda, y se avisa", () => {
    const proceso = nuevoProceso();
    expect(alVolver(proceso, CUALQUIERA, 0, "marca-con-otra-forma")).toEqual({ marca: "", rara: true });
    expect(proceso.marca).toBe("");
  });

  it("una página servida de memoria, sin viaje propio, se lleva igual la marca del proceso", () => {
    const proceso = con(NUEVA);
    expect(alVolver(proceso, NUEVA, 0, null)).toEqual({ marca: NUEVA, rara: false });
    expect(galletaDeMarca(pedir("/", { cookie: `marca=${VIEJA}` }), alVolver(proceso, NUEVA, 0, "").marca)).toContain(NUEVA);
    // Y un proceso que todavía no vio nada no inventa una.
    expect(alVolver(nuevoProceso(), CUALQUIERA, 0, null).marca).toBe("");
  });

  it("con algo pendiente sin sesión se sabe, para no contestar de memoria; al quedar al día, deja de estarlo", () => {
    const proceso = nuevoProceso();
    expect(hayPendiente(proceso)).toBe(false);
    fueSinSesion(proceso);
    expect(hayPendiente(proceso)).toBe(true);
    alVolver(proceso, PRINCIPAL, proceso.sinSesion, NUEVA);
    expect(hayPendiente(proceso)).toBe(false);
  });
});
