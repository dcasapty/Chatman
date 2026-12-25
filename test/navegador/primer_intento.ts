import type { Reporter, TestCase } from "vitest/node";

type Escribir = (linea: string) => void;

/**
 * En GitHub una prueba de navegador que falla se repite una vez. Si a la segunda pasa, la corrida sale en verde y el
 * error del primer intento no quedaba en ninguna parte: así una prueba puede fallar casi siempre sin que nadie sepa por
 * qué. Esto lo deja escrito en el registro y como aviso de la corrida. No cambia el resultado de nada.
 */
export class PrimerIntento implements Reporter {
  constructor(
    private readonly escribir: Escribir = (linea) => console.log(linea),
    private readonly enGithub = process.env.GITHUB_ACTIONS === "true",
  ) {}

  onTestCaseResult(prueba: Pick<TestCase, "fullName" | "result" | "diagnostic">): void {
    if (!prueba.diagnostic()?.flaky) return;
    const errores = prueba.result().errors ?? [];
    const lineas = errores.length ? errores.map((e) => e.message.trim()) : ["(vitest no guardó el error)"];
    const texto = `Pasó solo al repetirse: ${prueba.fullName}\n${lineas.map((l) => `Falló antes con: ${l}`).join("\n")}`;
    this.escribir(texto);
    // Un aviso de GitHub va en una sola línea: los saltos y el % se escriben así.
    if (this.enGithub) this.escribir(`::warning title=Prueba que pasó al repetirse::${texto.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A")}`);
  }
}
