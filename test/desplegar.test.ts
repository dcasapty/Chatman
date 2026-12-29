import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const flujo = readFileSync("./.github/workflows/desplegar.yml", "utf8");

describe("el botón de desplegar", () => {
  it("lee las claves del entorno donde se guardan, y las pruebas corren sin ellas", () => {
    const [probar, cloudflare] = flujo.split("\n  cloudflare:\n");
    expect(cloudflare).toMatch(/^    environment: Produccion$/m);
    expect(probar).not.toContain("environment:");
    expect(probar).not.toContain("secrets.");
  });

  it("solo se corre a mano, desde la rama principal, y empieza en «revisar»", () => {
    expect(flujo).toMatch(/^on:\n  workflow_dispatch:/m);
    expect(flujo).toContain("default: revisar");
    expect(flujo).toContain("github.ref_name == github.event.repository.default_branch && (inputs.accion == 'volver' || needs.probar.result == 'success')");
  });
});
