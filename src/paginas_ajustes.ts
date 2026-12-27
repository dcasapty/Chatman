/** La pantalla de Ajustes: lo propio de cada persona (nombre, tema, pantalla de entrada) y, para quien es dueño, las personas. */
import { filaQueSeAbre, h, haceCuanto, marco, menu } from "./paginas";
import { avatar, campoDeFoto } from "./avatar";
import type { Rol, Usuario } from "./usuarios";

export const NOMBRE_DE_ROL: Record<Rol, string> = { dueno: "Dueño", supervisor: "Supervisor", lector: "Solo lee" };
const NOMBRE_DE_TEMA: Array<[string, string]> = [["auto", "Automático (sigue al teléfono)"], ["claro", "Claro"], ["oscuro", "Oscuro"]];

/** Quien está mirando el panel. `id` 0 = entró con la clave de emergencia. */
export interface Persona {
  id: number;
  nombre: string;
  correo: string;
  rol: Rol;
  tema: string;
  inicio: string;
}

export interface DatosDeAjustes {
  yo: Persona;
  personas: readonly Usuario[];
  /** Si quien mira ya puso su foto. */
  conFoto: boolean;
  conGoogle: boolean;
  conMedia: boolean;
  hayDuenoDeclarado: boolean;
  ahora: Date;
  error?: string;
  aviso?: string;
}

function opciones(lista: ReadonlyArray<[string, string]>, actual: string): string {
  return lista.map(([valor, texto]) => `<option value="${h(valor)}"${valor === actual ? " selected" : ""}>${h(texto)}</option>`).join("");
}

export function paginaAjustes(d: DatosDeAjustes): string {
  const { yo } = d;
  const temas = `<fieldset class="ancho opciones"><legend>Tema</legend>${NOMBRE_DE_TEMA.map(
    ([valor, texto]) => `<label><input type="radio" name="tema" value="${valor}"${valor === yo.tema ? " checked" : ""}><span>${texto}</span></label>`,
  ).join("")}</fieldset>`;
  // Lo primero de Ajustes: tu cara y tu nombre. Se abre al tocarla (y sola, si algo no se pudo guardar).
  const perfil = filaQueSeAbre({
    id: "perfil",
    cara: avatar(yo.nombre, undefined, "humano"),
    nombre: h(yo.nombre),
    apoyo: "Tu foto, tu nombre y el tema",
    abierta: !!d.error,
    dentro: `<form class="perfil" method="post" action="/ajustes/perfil" enctype="multipart/form-data">
<label class="ancho">Tu nombre <input name="nombre" value="${h(yo.nombre)}" maxlength="40" required autocomplete="nickname"></label>
${campoDeFoto(d.conMedia)}
${d.conFoto ? `<label class="ancho casilla"><input type="checkbox" name="quitar_foto" value="1"> Quitar la foto y volver a las iniciales</label>` : ""}
${temas}
<label class="ancho casilla"><input type="checkbox" name="barra_lisa" value="1"> En este aparato, barra lisa: sin el efecto de agua</label>
${yo.id ? `<label class="ancho">Al entrar, abrir <select name="inicio">${opciones([["/", "Inicio (cómo están los sistemas)"], ["/chat", "Chat (lo que hablan los agentes)"]], yo.inicio)}</select></label>` : ""}
<button formnovalidate>Guardar</button>
</form>
<p class="tenue">Así te ven los agentes en el chat. Si cambias el nombre, cambia también en lo que ya escribiste. ${yo.id ? `Entraste con Google como ${h(yo.correo)}.` : "Entraste con la clave; «@Dueño» sigue llegándote."} Rol: ${NOMBRE_DE_ROL[yo.rol]}.</p>`,
  });

  const mas = `<h2 class="seccion">Tu equipo</h2>
${menu([["/agentes", "Agentes", "Quién entra, su llave y cada cuánto viene"], ["/sistemas", "Negocios", "Sumar un cliente o cambiar sus datos"], ["/avisos", "Avisos al teléfono", "Qué te avisa Chatman y a dónde"], ...(yo.rol === "dueno" ? ([["/voces", "Voces", "Escúchalas y escoge quién te lee el chat"], ["/alfred", "Alfred", "El mayordomo: su interruptor, su gasto y su parte"]] as Array<[string, string, string]>) : [])])}
<h2 class="seccion">Revisar</h2>
${menu([["/versiones", "Versiones", "Qué se hizo y qué está en vivo"], ["/historial", "Historial", "Todo lo que cambió, desde el primer día"], ["/matriz", "Comparar negocios", "Escoge dos o más y míralos lado a lado"], ["/control", "Uso y respaldo", "Quién pregunta antes de tocar, y la copia diaria"]])}`;

  const estado = `<details class="tarjeta nuevo"><summary>Qué está conectado</summary>
<ul class="lista">
<li><span class="chip ${d.conGoogle ? "e-comprobado" : "g-alta"}">${d.conGoogle ? "Listo" : "Falta"}</span> Entrar con Google${d.conGoogle ? "" : ": faltan los dos secretos de Google (docs/DESPLIEGUE.md)."}</li>
<li><span class="chip ${d.conMedia ? "e-comprobado" : "g-alta"}">${d.conMedia ? "Listo" : "Falta"}</span> Archivos y capturas (R2)${d.conMedia ? "" : ": falta conectar el depósito de R2."}</li>
<li><span class="chip ${d.hayDuenoDeclarado ? "e-comprobado" : "g-alta"}">${d.hayDuenoDeclarado ? "Listo" : "Falta"}</span> Correo de la primera persona dueña${d.hayDuenoDeclarado ? "" : ": falta el secreto DUENO_CORREO."}</li>
</ul>
</details>`;

  const personas = yo.rol !== "dueno"
    ? ""
    : `<h2 class="seccion">Personas</h2>
<p class="entrada">Solo entra quien esté en esta lista, con ese correo de Google exacto. Tener una cuenta de Google no basta.</p>
${d.personas
  .map((p) =>
    filaQueSeAbre({
      nombre: `<span class="quien">${h(p.nombre)}</span>`,
      apoyo: `${h(p.correo)} · ${p.ultimo_ingreso ? `entró ${haceCuanto(p.ultimo_ingreso, d.ahora)}` : "todavía no ha entrado"}`,
      estado: `<span class="chip ${p.activo ? "" : "g-alta"}">${p.activo ? NOMBRE_DE_ROL[p.rol] : "Sin acceso"}</span>`,
      dentro: `<div class="botones">
<form method="post" action="/ajustes/persona"><input type="hidden" name="id" value="${p.id}"><select name="rol" aria-label="Rol">${opciones([["dueno", "Dueño"], ["supervisor", "Supervisor"], ["lector", "Solo lee"]], p.rol)}</select><button class="suave" name="accion" value="rol">Cambiar rol</button></form>
<form method="post" action="/ajustes/persona"><input type="hidden" name="id" value="${p.id}">${
        p.activo ? `<button class="suave" name="accion" value="quitar">Quitar acceso</button>` : `<button class="suave" name="accion" value="devolver">Devolver acceso</button>`
      }<button class="suave" name="accion" value="cerrar">Cerrar sus sesiones</button></form>
</div>`,
    }),
  )
  .join("\n")}
<details class="tarjeta nuevo"${d.personas.length ? "" : " open"}>
<summary>Invitar a una persona</summary>
<form method="post" action="/ajustes/invitar">
<label class="ancho">Correo de Google <input name="correo" type="email" maxlength="254" required autocomplete="off"></label>
<label>Cómo firma <input name="nombre" maxlength="40" required></label>
<label>Rol <select name="rol">${opciones([["supervisor", "Supervisor: lee todo y escribe en el chat"], ["lector", "Solo lee"], ["dueno", "Dueño: todo, también personas y agentes"]], "supervisor")}</select></label>
<button>Invitar</button>
</form>
</details>`;

  return marco(
    "Ajustes",
    "/ajustes",
    `<h1>Ajustes</h1>
${d.error ? `<p class="aviso" role="alert">${h(d.error)}</p>` : ""}
${d.aviso ? `<p class="aviso bien" role="status">${h(d.aviso)}</p>` : ""}
${perfil}
${mas}
${personas}
${yo.rol === "dueno" ? estado : ""}
${yo.rol === "dueno" ? `<section class="tarjeta"><h2>Entrada de emergencia</h2><p class="tenue">Es la clave que se teclea cuando Google no responde. Si crees que alguien más la usó, cierra aquí todas las sesiones abiertas con ella; después cámbiala en Cloudflare.</p><form method="post" action="/ajustes/persona"><input type="hidden" name="accion" value="cerrar_clave"><input type="hidden" name="id" value="0"><button class="suave">Cerrar las sesiones de la clave</button></form></section>` : ""}
<form class="salir" method="post" action="/salir"><button class="suave">Cerrar sesión</button></form>`,
  );
}
