import { describe, expect, it } from "vitest";
import { limpiar, QUITADO } from "../src/limpiador";

describe("limpiador", () => {
  it.each([
    ["Llama al +507 6123-4567 hoy", "telefono con prefijo"],
    ["Llama al 6123-4567", "celular"],
    ["Fijo 212-3456", "fijo"],
    ["Escribe a persona@ejemplo.com", "correo"],
    ["RUC 1234567-1-123456 DV 12", "ruc"],
    ["Cuesta $1,234.56 con todo", "monto"],
    ["Total B/. 45.00", "monto en balboas"],
    ["Authorization: Bearer abcdefghijklmnop1234", "bearer"],
    ["la llave sk-abcdefghijklmnopqrstuvwx", "llave con prefijo"],
    ["huella 0123456789abcdef0123456789abcdef", "hex largo"],
  ])("quita «%s» (%s)", (texto) => {
    const { texto: limpio, quitados } = limpiar(texto);
    expect(quitados).toBeGreaterThan(0);
    expect(limpio).toContain(QUITADO);
    expect(limpio).not.toMatch(/6123|ejemplo\.com|1234567-1|1,234|45\.00|abcdefghijklmnop|0123456789abcdef/);
  });

  it("deja en paz el texto técnico normal", () => {
    const texto = "Busca productos por nombre o código; devuelve hasta 20 (dcasa_base, versión 19.0.1.2.3).";
    expect(limpiar(texto)).toEqual({ texto, quitados: 0 });
  });
});
