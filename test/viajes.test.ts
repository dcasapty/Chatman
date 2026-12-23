/** Cambiar de página no debe esperar una fila de viajes a la base: en vivo cada viaje seguido cuesta unos 100 ms. */
import { afterEach, expect, it } from "vitest";
import { atender } from "../src/handler";
import { medidor } from "./d1";
import { CLAVE, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";
afterEach(() => {
  medidor.demora = 0;
});

it("las pantallas del menú hacen como mucho tres viajes seguidos a la base", async () => {
  const deps = depsDePrueba();
  const entrada = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { Origin: BASE, "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
  const galleta = entrada.headers.getSetCookie().map((g) => g.split(";")[0]).join("; ");
  // Demora larga a propósito: una pausa del procesador entre dos consultas no debe contarse como otro viaje.
  medidor.demora = 25;
  for (const ruta of ["/", "/chat", "/memoria", "/mejoras", "/ajustes"]) {
    medidor.viajes = 0;
    const r = await atender(new Request(BASE + ruta, { headers: { Cookie: galleta } }), deps);
    expect(r.status, ruta).toBe(200);
    expect(medidor.viajes, ruta).toBeLessThanOrEqual(3);
  }
});
