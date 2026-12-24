import { describe, expect, it } from "vitest";
import { atender } from "../src/handler";
import { fraseDeMuestra, servirAudio, VOCES, Voz } from "../src/voz";
import { CLAVE, depositoDePrueba, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";

describe("las voces", () => {
  it("cada muestra se hace una sola vez; oírla de nuevo sale del depósito", async () => {
    let veces = 0;
    const voz = new Voz(depositoDePrueba(), { run: async () => (veces++, new Uint8Array(2000).fill(1)) });
    expect(await voz.muestra("carina")).toHaveLength(2000);
    expect(await voz.muestra("carina")).toHaveLength(2000);
    expect(veces).toBe(1);
  });

  it("si la voz falla no se guarda nada, y la próxima vez se vuelve a intentar", async () => {
    let falla = true;
    const deposito = depositoDePrueba();
    const voz = new Voz(deposito, { run: async () => { if (falla) throw new Error("sin cupo"); return new Uint8Array(2000); } });
    expect(await voz.muestra("diana")).toBeNull();
    expect(deposito.objetos.size).toBe(0);
    falla = false;
    expect(await voz.muestra("diana")).not.toBeNull();
  });

  it("todas las muestras juntas caben de sobra en lo que Cloudflare regala al día (unas 3.600 letras)", () => {
    expect(VOCES.reduce((n, v) => n + fraseDeMuestra(v).length, 0)).toBeLessThan(1500);
  });

  it("se sirve por tramos: sin eso un iPhone no lo reproduce", async () => {
    const audio = Uint8Array.from({ length: 100 }, (_, i) => i);
    const pedir = (rango?: string) => servirAudio(audio, new Request(BASE, { headers: rango ? { Range: rango } : {} }));
    expect(pedir().status).toBe(200);
    const parte = pedir("bytes=0-1");
    expect([parte.status, parte.headers.get("Content-Range")]).toEqual([206, "bytes 0-1/100"]);
    expect([...new Uint8Array(await pedir("bytes=-3").arrayBuffer())]).toEqual([97, 98, 99]);
    expect(pedir("bytes=200-").status).toBe(416);
  });

  it("solo la persona dueña las oye, y una voz que no existe no gasta", async () => {
    const deps = depsDePrueba();
    expect((await atender(new Request(`${BASE}/voces/muestra?voz=carina`), deps)).status).toBe(303);
    const r = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${encodeURIComponent(CLAVE)}` }), deps);
    const ver = (ruta: string) => atender(new Request(`${BASE}${ruta}`, { headers: { Cookie: r.headers.get("Set-Cookie")!.split(";")[0] } }), deps);
    expect(await (await ver("/voces")).text()).toContain('src="/voces/muestra?voz=carina"');
    expect((await ver("/voces/muestra?voz=carina")).headers.get("Content-Type")).toBe("audio/mpeg");
    expect((await ver("/voces/muestra?voz=nadie")).status).toBe(404);
    expect(await (await ver("/ajustes")).text()).toContain('href="/voces"');
  });
});
