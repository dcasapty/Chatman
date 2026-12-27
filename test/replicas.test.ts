/** La base más cerca (src/replicas.ts): quién puede leer de una copia, y que nadie lea algo más viejo que lo que ya vio. */
import { describe, expect, it } from "vitest";
import { comoEmpezar, CUALQUIERA, esMirar, galletaDeMarca, marcaDe, masNueva, PRINCIPAL } from "../src/replicas";

const BASE = "https://chatman.example";
const VIEJA = "00000085-0000024c-00004c6d-8e61117bf38d7adb71b934ebbf891683";
const NUEVA = "00000085-0000024f-00004c6d-0d3c1b7c9d5a4b6e8f0a1b2c3d4e5f60";
const pedir = (ruta: string, extra: { method?: string; cookie?: string } = {}) => new Request(BASE + ruta, { method: extra.method ?? "GET", headers: extra.cookie ? { Cookie: extra.cookie } : {} });

describe("quién puede leer de una copia", () => {
  it("mirar una pantalla del panel, sí", () => {
    for (const ruta of ["/", "/chat", "/chat/hilo?id=3", "/chat/vivo", "/media/7", "/versiones"]) expect(esMirar(pedir(ruta)), ruta).toBe(true);
  });

  it("escribir, los agentes, las fichas, las subidas y entrar van siempre a la base principal", () => {
    expect(esMirar(pedir("/chat/decir", { method: "POST" }))).toBe(false);
    for (const ruta of ["/mcp", "/subir/abc", "/ingesta/alfa", "/ingesta/alfa/contexto", "/oauth/autorizar", "/.well-known/oauth-authorization-server", "/entrar", "/entrar/google/vuelta", "/__salud"]) {
      expect(esMirar(pedir(ruta)), ruta).toBe(false);
      expect(comoEmpezar(pedir(ruta, { cookie: `marca=${NUEVA}` }), NUEVA), ruta).toBe(PRINCIPAL);
    }
  });

  it("quien acaba de escribir lee de la principal: la página siguiente trae lo suyo", () => {
    expect(comoEmpezar(pedir("/chat", { cookie: `__Host-chatman=x; recien=1; marca=${VIEJA}` }), "")).toBe(PRINCIPAL);
  });
});

describe("nadie lee algo más viejo que lo que ya vio", () => {
  it("sin marca en ninguna parte, empieza donde quede más cerca", () => {
    expect(comoEmpezar(pedir("/"), "")).toBe(CUALQUIERA);
  });

  it("empieza en la marca más nueva entre la de la persona y la del proceso", () => {
    expect(comoEmpezar(pedir("/", { cookie: `marca=${VIEJA}` }), "")).toBe(VIEJA);
    expect(comoEmpezar(pedir("/", { cookie: `otra=1; marca=${VIEJA}` }), NUEVA)).toBe(NUEVA);
    expect(comoEmpezar(pedir("/", { cookie: `marca=${NUEVA}` }), VIEJA)).toBe(NUEVA);
    expect(masNueva(VIEJA, NUEVA)).toBe(NUEVA);
  });

  it("una galleta que no tiene forma de marca no se le pasa a la base", () => {
    for (const mala of ["first-primary", "x", "'; DROP TABLE hilos", "0000008g-0000024c", "../../etc", "a".repeat(300)]) {
      expect(marcaDe(pedir("/", { cookie: `marca=${mala}` })), mala).toBe("");
      expect(comoEmpezar(pedir("/", { cookie: `marca=${mala}` }), "")).toBe(CUALQUIERA);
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
