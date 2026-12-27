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
    ["la de Meta es LLM_abcdefghijklmnop0000", "llave de los modelos de Meta"],
    ["valor 0123456789abcdef0123456789abcdef", "hex largo"],
    ["postgres://odoo:abcdefghijklmnop1234@localhost/base", "clave dentro de una dirección"],
    ["PASSWORD=abcdefghijklmnop1234", "contraseña en configuración"],
    ["https://sitio.example/x?token=abcdefghijklmnop1234&a=1", "llave en una dirección"],
    ["tarjeta 4111 1111 1111 abcdefghijklmnop".replace("abcdefghijklmnop", "1111"), "tarjeta"],
  ])("quita «%s» (%s)", (texto) => {
    const { texto: limpio, quitados } = limpiar(texto);
    expect(quitados).toBeGreaterThan(0);
    expect(limpio).toContain(QUITADO);
    expect(limpio).not.toMatch(/6123|ejemplo\.com|1234567-1|1,234|45\.00|abcdefghijklmnop|0123456789abcdef/);
  });

  it.each([
    "2026-12-21 10:03:11 [paso 2c] actualizando módulos",
    "commit 0123456789abcdef0123456789abcdef01234567 en main",
    "sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    "corrida 20261221, puertos 8069 y 8072, tardó 25000000 ns",
    "awk '{print $1}' archivo; usa $2 como destino",
    "git clone git@github.com:grupo/repo.git y paquete@1.2.3",
    "versión 19.0.1.4 de mod_adjuntos, líneas 2300-2450",
    "Process completed with exit code 1.",
  ])("no toca lo que es prueba técnica: «%s»", (texto) => {
    expect(limpiar(texto)).toEqual({ texto, quitados: 0 });
  });

  // Auditoría del 2026-12-27: lo que una sesión nueva necesita para continuar (rama, ruta, commit, corrida) no se borra.
  it.each([
    "El arreglo es 0123456789abcdef0123456789abcdef01234567 y ya está en la rama.".replace("El arreglo es", "El commit que lo arregló es"),
    "Ver https://github.com/grupo/repo/commit/0123456789abcdef0123456789abcdef01234567",
    "La rama quedó en 0123456789abcdef0123456789abcdef01234567 después de unir.",
    "Toqué addons/mod_adjuntos/static/src/js/CajaDeTexto2/caja_de_texto.js y nada más.",
    "Sigue en la rama claude/Arreglar-El-Arranque-De-mod_adjuntos-2c9f sin unir.",
    "Falló aquí: https://github.com/grupo/Repo/actions/runs/52064320334/job/14999000111",
    "Se desplegó el 27-12-2026 a las 10:03.",
    "Subí a la versión 19.0-1-23 del módulo.",
    "Mira las líneas 230-2450 de models/adjunto.py.",
    "Devuelve error 500-1234 al subir.",
    "La consulta tardó 61234567 ms en la base de prueba.",
    "La clave: reiniciar el servicio después de migrar.",
    "Corrida 4111111111111112 del despliegue.",
  ])("no toca lo que hace falta para continuar: «%s»", (texto) => {
    expect(limpiar(texto)).toEqual({ texto, quitados: 0 });
  });

  it.each([
    ["clave: abcdefgh1234 en el archivo", "abcdefgh1234"],
    ["PASSWORD: Zx9abcdefgh", "Zx9abcdefgh"],
    ["Llamar al +57 310 555 0199", "310"],
    ["Escribir al +1 (305) 555-0199", "305"],
    ["tarjeta 4111111111111111", "4111111111111111"],
    ["Son 1500 USD por mes", "1500"],
    ["Cobró 45 dólares", "45"],
    ["Una llave en base64: QWxhZGRpbjpvcGVuIHNlc2FtZTEyMzQ1Njc4OTBhYmNkZWY=", "QWxhZGRpbjpv"],
  ])("y atrapa lo que antes pasaba: «%s»", (texto, dato) => {
    const { texto: limpio, quitados } = limpiar(texto);
    expect(quitados).toBeGreaterThan(0);
    expect(limpio).not.toContain(dato);
  });

  it("conserva el nombre del parámetro y quita solo su valor", () => {
    expect(limpiar("ir a /x?token=abcdefghijklmnop1234").texto).toBe(`ir a /x?token=${QUITADO}`);
    expect(limpiar("postgres://odoo:abcdefghijklmnop1234@localhost").texto).toBe(`postgres://odoo:${QUITADO}@localhost`);
  });

  it("deja en paz el texto técnico normal", () => {
    const texto = "Busca productos por nombre o código; devuelve hasta 20 (dcasa_base, versión 19.0.1.2.3).";
    expect(limpiar(texto)).toEqual({ texto, quitados: 0 });
  });
});
