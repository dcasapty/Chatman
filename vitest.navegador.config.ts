import { defineConfig } from "vitest/config";
import { PrimerIntento } from "./test/navegador/primer_intento.ts";

/**
 * Las pruebas que abren un navegador de verdad (`npm run test:navegador`). Van aparte de `npm test`: tardan más y piden
 * tener instalado el navegador de Playwright (`npx playwright install chromium`).
 */
export default defineConfig({
  test: {
    include: ["test/navegador/**/*.navegador.ts"],
    environment: "node",
    testTimeout: 60_000,
    hookTimeout: 60_000,
    fileParallelism: false,
    // Una caída suelta del navegador no debe tumbar el CI; una falla de verdad falla las dos veces.
    retry: process.env.CI ? 1 : 0,
    // Los de siempre, y uno más: si una prueba pasó solo al repetirse, deja escrito el error del primer intento.
    reporters: ["default", ...(process.env.GITHUB_ACTIONS === "true" ? ["github-actions"] : []), new PrimerIntento()],
  },
});
