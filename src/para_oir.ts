/**
 * Un mensaje como se DICE, no como se escribe. Lo que se ve en pantalla no cambia: esto es solo lo que se manda a la voz.
 * Pedido de la persona dueña: que no se oigan códigos. Un identificador de commit, el nombre de una rama, una ruta o una dirección no
 * dicen nada al oído; un «PR10» es «el cambio diez» y un `#tema30`, «el tema treinta».
 * Es texto puro: no conoce la base ni Cloudflare. El audio se guarda por la huella de lo que sale de aquí (`src/voz.ts`), así que un
 * cambio en estas reglas no sirve un audio viejo.
 */

const UNIDADES = ["cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez", "once", "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve", "veinte", "veintiuno", "veintidós", "veintitrés", "veinticuatro", "veinticinco", "veintiséis", "veintisiete", "veintiocho", "veintinueve"];
const DECENAS = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
const CENTENAS = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos", "ochocientos", "novecientos"];

function hastaMil(n: number): string {
  if (n === 100) return "cien";
  const [c, resto] = [Math.floor(n / 100), n % 100];
  const bajo = resto < 30 ? (resto || !c ? UNIDADES[resto] : "") : DECENAS[Math.floor(resto / 10)] + (resto % 10 ? ` y ${UNIDADES[resto % 10]}` : "");
  return [CENTENAS[c], bajo].filter(Boolean).join(" ");
}

/** Un número en palabras, hasta 999.999. Más allá (o si no es un entero), como venga. */
export function enPalabras(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > 999_999) return String(n);
  if (n < 1000) return hastaMil(n);
  const [miles, resto] = [Math.floor(n / 1000), n % 1000];
  // «veintiún mil», «treinta y un mil»: el uno se acorta antes de «mil».
  const cuantos = miles === 1 ? "" : hastaMil(miles).replace(/veintiuno$/, "veintiún").replace(/uno$/, "un");
  return [cuantos, "mil", resto ? hastaMil(resto) : ""].filter(Boolean).join(" ");
}

/** Tres palabras seguidas o más en mayúsculas son un grito escrito, no siglas: la voz las deletrearía. */
const sinGritos = (t: string): string => t.replace(/(?<!\p{L})\p{Lu}+(?:[\s,]+\p{Lu}+){2,}(?!\p{L})/gu, (p) => p[0] + p.slice(1).toLowerCase());
const hablado = (t: string): string => sinGritos(t).replace(/D´CASA/gi, "De Casa").replace(/C´BRIAN/gi, "Claude Brian").replace(/\p{Lu}{4,}/gu, (p) => p[0] + p.slice(1).toLowerCase());

/** Marcas de paso (letras de uso privado, que nadie escribe): lo que va en su lugar se decide al final, cuando ya se ve qué quedó alrededor. */
const [ARCHIVO, CODIGO, COMMIT] = ["\uE000", "\uE001", "\uE002"];
const MARCAS = /[\uE000-\uE002]/g;

/** Siete a cuarenta hexadecimales con al menos una cifra y una letra: así no se come «decada», un año ni «100.000». */
const HEX = "(?=[0-9a-f]*\\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}";
/** Un nombre con guiones que lleva una huella dentro (`copia-de-trabajo-a8ca005bbd54`): no se deletrea ni se deja a medias. */
const CON_HUELLA = `(?<![\\w-])(?:[A-Za-z][\\w]*-)+${HEX}(?:-\\w+)*(?![\\w-])`;
const ES_COMMIT = new RegExp(`^${HEX}$`);
const EXTENSIONES = "tsx?|jsx?|mjs|cjs|jsonc?|md|py|sql|sh|ya?ml|toml|html?|s?css|xml|txt|csv|env|lock|log|png|jpe?g|webp|svg|mp3|mp4|pdf|zip";
const RAMA_CONOCIDA = /^(?:claude|codex|feature|feat|fix|hotfix|bugfix|release|dependabot|chore|docs|test|worktree)\//i;
/** Algo con barras: `claude/alegre-rama-x1`, `src/voz.ts`, `/chat/hilo`. */
const CON_BARRAS = /(?<![\p{L}\d_./-])\/?[\p{L}_](?:[\p{L}\d_.-]*[\p{L}\d_])?(?:\/[\p{L}\d_](?:[\p{L}\d_.-]*[\p{L}\d_])?)+\/?(?![\p{L}\d_/-])/gu;

const esRama = (t: string): boolean => !/\.\w{1,5}$/.test(t) && !t.startsWith("/") && (RAMA_CONOCIDA.test(t) || (/-/.test(t) && /^[^/]+\/[^/]+$/.test(t)));

/** Lo que va entre comillas invertidas. Un nombre sencillo se lee; lo demás no se deletrea. */
function codigo(dentro: string): string {
  const c = dentro.trim();
  if (!c) return "";
  if (ES_COMMIT.test(c)) return COMMIT;
  if (/^https?:\/\//i.test(c)) return "un enlace";
  // Una rama o un cambio se dicen igual con comillas que sin ellas: siguen su camino más abajo.
  if (esRama(c)) return c;
  if (/^(?:PRs?|pull requests?) ?#?\d+$/i.test(c) || /^#[a-zñóé]+ ?\d+$/i.test(c)) return c;
  if (/^[\p{L}\d_ -]+$/u.test(c) && /\p{L}/u.test(c)) return c.replace(/[_-]+/g, " ").trim();
  return /^[\w./@~-]+$/.test(c) && (c.includes("/") || new RegExp(`\\.(?:${EXTENSIONES})$`, "i").test(c)) ? ARCHIVO : CODIGO;
}

const ARTICULO: Record<string, string> = { tema: "el tema", mensaje: "el mensaje", captura: "la captura", leccion: "la lección", "lección": "la lección", incidente: "el incidente", mejora: "la mejora", hilo: "el hilo", propuesta: "la propuesta" };

/** Si lo que se reemplaza abría la frase con mayúscula, lo que va en su lugar también. */
const comoEmpezaba = (antes: string, ahora: string): string => (/^\p{Lu}/u.test(antes) ? ahora[0].toUpperCase() + ahora.slice(1) : ahora);

/** «#tema30» → «el tema treinta». Si ya venía con artículo («el #tema30», «del #tema30»), no se repite. */
function referencia(todo: string, antes: string | undefined, que: string, n: string): string {
  const dicho = `${ARTICULO[que.toLowerCase()]} ${enPalabras(Number(n))}`;
  const a = (antes ?? "").trim().toLowerCase();
  if (a === "del" || a === "al") return comoEmpezaba(antes ?? "", `${a === "del" ? "de" : "a"} ${dicho}`.replace(/^(de|a) el /, (_m, p: string) => (p === "de" ? "del " : "al ")));
  return comoEmpezaba(antes ?? "", dicho);
}

/** «el PR10 y el 11» → «los cambios diez y once». */
function cambios(todo: string, antes: string | undefined): string {
  const numeros = [...todo.matchAll(/\d+/g)].map((m) => enPalabras(Number(m[0])));
  const a = (antes ?? "").trim().toLowerCase();
  const de = a === "del" || a === "de" ? "de " : a === "al" || a === "a" ? "a " : "";
  if (numeros.length === 1) return comoEmpezaba(antes ?? "", `${de ? (de === "de " ? "del" : "al") : "el"} cambio ${numeros[0]}`);
  return comoEmpezaba(antes ?? "", `${de}los cambios ${numeros.slice(0, -1).join(", ")} y ${numeros.at(-1)}`);
}
const PR = "(?:PRs?|pull[ -]requests?)";
const UN_PR = new RegExp(
  `(?<![\\p{L}\\d])((?:el|la|los|las|del|al|de|a)\\s+)?${PR}\\s*(?:#|n[.ºo°]+\\s*)?\\d{1,6}(?![\\p{L}\\d])` +
    // Los que siguen: «y el 11», «, #12», «y PR 13»; un número suelto solo si ahí se acaba la lista («PR10, 11 y 12.»), para no comerse «y 3 pruebas».
    `(?:\\s*(?:,\\s*y|,|y|e)\\s*(?:(?:(?:el|la|los|las)\\s+)?(?:${PR}\\s*)?#?\\d{1,6}(?![\\p{L}\\d])(?=\\s*(?:[,.;:)!?]|y\\s|e\\s|$))|(?:(?:el|la)\\s+(?:${PR}\\s*)?#?|${PR}\\s*#?|#)\\d{1,6}(?![\\p{L}\\d])))*`,
  "giu",
);

/** En plural la lista es toda de cambios: «PRs 3 y 4». */
const VARIOS_PR = new RegExp(`(?<![\\p{L}\\d])((?:los|las|de|a)\\s+)?(?:PRs|pull[ -]requests)\\s*#?\\d{1,6}(?:\\s*(?:,\\s*y|,|y|e)\\s*#?\\d{1,6})*(?![\\p{L}\\d])`, "giu");

/** Un mensaje como se dice, no como se escribe: sin códigos, enlaces, rutas ni marcas de formato. Vacío: no hay nada que decir. */
export function paraOir(texto: string): string {
  const original = texto.replace(MARCAS, "");
  const dicho = original
    // 1. Lo que viene marcado como código.
    .replace(/```[\s\S]*?(?:```|$)/g, ` ${CODIGO}. `)
    .replace(/`([^`\n]*)`/g, (_, c: string) => codigo(c))
    .replace(/\*{1,3}(?=\S)|(?<=\S)\*{1,3}/g, "")
    // 2. Enlaces y direcciones.
    .replace(/!?\[([^\]\n]*)\]\((?:https?:\/\/|\/)[^)\s]*\)/g, (_, t: string) => t.trim() || "un enlace")
    .replace(/(?:https?:\/\/|www\.)[^\s<>()«»"'`]+/gi, (d) => `un enlace${/[.,;:!?]+$/.exec(d)?.[0] ?? ""}`)
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "un correo")
    // 3. Ramas, rutas y archivos.
    .replace(new RegExp(`(?:(?<![\\p{L}\\d])(?:la|su|mi|esa|esta|una|tu)\\s+)?(?<![\\p{L}\\d])rama:?\\s+(${CON_BARRAS.source}|${CON_HUELLA})`, "giu"), (todo, r: string) => (/\.\w{1,5}$/.test(r) ? todo : "su rama"))
    .replace(CON_BARRAS, (t) => (esRama(t) ? "su rama" : /\.\w{1,5}$/.test(t) ? ARCHIVO : /^\p{L}+\/\p{L}+$/u.test(t) ? t : t.replace(/\//g, " ").trim()))
    .replace(new RegExp(`(?<![\\p{L}\\d_.-])[\\w-]+(?:\\.[\\w-]+)*\\.(?:${EXTENSIONES})(?![\\p{L}\\d_-])`, "giu"), ARCHIVO)
    // 4. Identificadores de commit.
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, CODIGO)
    .replace(new RegExp(CON_HUELLA, "g"), CODIGO)
    .replace(new RegExp(`\\b${HEX}\\b`, "g"), COMMIT)
    // 5. Cambios (PR) y referencias del chat.
    .replace(VARIOS_PR, cambios)
    .replace(UN_PR, cambios)
    .replace(/(?<![\p{L}\d])pull[ -]requests?(?![\p{L}\d])/giu, (p) => (/s$/i.test(p) ? "cambios" : "cambio"))
    .replace(/(?<![\p{L}\d])PRs?(?![\p{L}\d])/gu, (p) => (p.length > 2 ? "cambios" : "cambio"))
    .replace(/(#[a-zñóé]+ ?\d+)[ \t]+(?=#[a-zñóé]+ ?\d)/gi, "$1, ")
    .replace(/(?:(?<![\p{L}\d])(el|la|del|al)\s+)?#(tema|mensaje|captura|lecci[oó]n|incidente|mejora|hilo|propuesta) ?(\d{1,6})(?!\d)/giu, referencia)
    .split("\n")
    .map(linea)
    .filter(Boolean)
    .join(" ");
  const limpio = ordenado(hablado(marcasDichas(dicho)));
  if (/[\p{L}\d]/u.test(limpio)) return limpio;
  return /[\p{L}\d]/u.test(original) ? "Un mensaje con código." : "";
}

/** Un renglón sin marcas de formato, cerrado con su pausa. */
function linea(cruda: string): string {
  let l = cruda.trim();
  // La raya de un título o de una tabla no dice nada.
  if (/^[\s|:=*_-]*$/.test(l)) return "";
  l = l
    .replace(/^(?:>\s*)+/, "")
    .replace(/^#{1,6}\s+/, "")
    .replace(/^(?:[-•*+]|\d+[.)])\s+(?:\[[ xX]?\]\s*)?/, "");
  if (l.includes("|")) l = l.replace(/^\s*\|/, "").replace(/\|\s*$/, "").replace(/\s*\|\s*/g, ", ");
  l = l
    .replace(/\s*(?:[-=]+>|<[-=]+|[→⇒➜➔←↔])\s*/g, ", ")
    .replace(/@(?=[\p{L}\d])/gu, "")
    .replace(/(?<=[\p{L}\d])_(?=[\p{L}\d])/gu, " ")
    .replace(/[`*_~«»#[\]<>{}|\\^=]/g, " ")
    .trim();
  if (!/[\p{L}\d\uE000-\uE002]/u.test(l)) return "";
  return /[.:;,!?…]$/.test(l) ? l : `${l}.`;
}

/** Las marcas de paso, dichas según lo que quedó alrededor. */
function marcasDichas(t: string): string {
  const enLista = "\\s*(?:,\\s*(?:y|o|e)\\s|,|\\sy\\s|\\so\\s|\\se\\s)\\s*";
  return (
    t
      // Un commit: entre paréntesis o suelto, se quita; tras una preposición hace falta decir algo.
      .replace(new RegExp(`\\(\\s*(?:commits?:?\\s*)?${COMMIT}(?:[\\s,.y]*${COMMIT})*\\s*\\)`, "gi"), "")
      .replace(new RegExp(`(?<![\\p{L}\\d])(commits?)(?::|\\s+ref:?)?\\s*${COMMIT}(?:[\\s,.y]*${COMMIT})*`, "giu"), "$1")
      .replace(new RegExp(`(?<![\\p{L}\\d])(sobre|desde|hasta|contra|tras|con|en|de|a|por|para)\\s+${COMMIT}(?:\\.{2,3}${COMMIT})?`, "giu"), "$1 esa versión")
      .replace(new RegExp(COMMIT, "g"), "")
      // Varios archivos seguidos son «varios archivos»; uno en medio de una lista de otras cosas se salta.
      .replace(new RegExp(`(?:(?<![\\p{L}\\d])(?:el|los|un|unos)\\s+)?(?:(?<![\\p{L}\\d])archivos?\\s+)?${ARCHIVO}(?:${enLista}${ARCHIVO})+`, "giu"), "varios archivos")
      .replace(new RegExp(`[${ARCHIVO}${CODIGO}](?:${enLista}[${ARCHIVO}${CODIGO}])+`, "g"), "varios códigos")
      .replace(new RegExp(`,\\s*[${ARCHIVO}${CODIGO}]\\s*(?=,)`, "g"), "")
      .replace(new RegExp(`(?<![\\p{L}\\d])(el|del|al|este|ese)\\s+(?:archivo\\s+)?${ARCHIVO}`, "giu"), "$1 archivo")
      .replace(new RegExp(`(?<![\\p{L}\\d])(un|otro|cada)\\s+(?:archivo\\s+)?${ARCHIVO}`, "giu"), "$1 archivo")
      .replace(new RegExp(`(?<![\\p{L}\\d])archivo\\s+${ARCHIVO}`, "giu"), "archivo")
      .replace(new RegExp(ARCHIVO, "g"), "un archivo")
      .replace(new RegExp(CODIGO, "g"), "un código")
  );
}

/** Sin paréntesis vacíos, dobles espacios ni signos amontonados. */
function ordenado(t: string): string {
  return t
    .replace(/\.{3,}/g, "…")
    .replace(/\(\s*[,.;:\s]*\)/g, "")
    .replace(/\(\s*[,;:]\s*/g, "(")
    .replace(/\s*[,;:]\s*\)/g, ")")
    .replace(/\s+([.,;:!?…)])/g, "$1")
    .replace(/\(\s+/g, "(")
    // De varios signos seguidos queda uno: el punto si lo hay; si no, el primero.
    .replace(/[.,;:](?:\s*[.,;:])+/g, (s) => (s.includes(".") ? "." : s[0]))
    .replace(/([!?…])\s*[.,;:]+/g, "$1")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s.,;:)]+/, "")
    .trim();
}
