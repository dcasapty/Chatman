import { defineConfig } from "vitest/config";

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
  },
});
