/**
 * ¿Chatman conoce el commit que alguien cita como prueba? No entra a los repositorios, pero sí guarda el commit de
 * cada ficha que recibió: si el citado es uno de esos, se puede decir «lo vi, y es de tal sistema». Si no, NO quiere
 * decir que no exista (una ficha trae solo el último commit de cada envío): quiere decir «compruébalo tú».
 */
export interface CommitConocido {
  sistema: string;
  commit_sha: string;
  recibida: string;
}

export type JuicioDeCommit =
  | { estado: "visto"; sistema: string; recibida: string }
  | { estado: "de_otro"; sistema: string; recibida: string }
  | { estado: "no_visto" };

/** `sistemaDelAutor` vacío = lo citó una persona desde el panel: vale el de cualquier sistema. */
export function juzgarCommit(ref: string, sistemaDelAutor: string, conocidos: readonly CommitConocido[]): JuicioDeCommit {
  const corto = ref.toLowerCase();
  if (corto.length < 7) return { estado: "no_visto" };
  const iguales = conocidos.filter((c) => c.commit_sha.startsWith(corto));
  const propio = iguales.find((c) => !sistemaDelAutor || c.sistema === sistemaDelAutor);
  if (propio) return { estado: "visto", sistema: propio.sistema, recibida: propio.recibida };
  return iguales.length ? { estado: "de_otro", sistema: iguales[0].sistema, recibida: iguales[0].recibida } : { estado: "no_visto" };
}

/** La frase para un agente. */
export function fraseDeCommit(j: JuicioDeCommit, sistemaDelAutor: string): string {
  if (j.estado === "visto") return `Chatman SÍ vio ese commit: llegó en una ficha de «${j.sistema}» el ${j.recibida.slice(0, 10)}. Eso prueba que existe, no que arregle lo que dice.`;
  if (j.estado === "de_otro") return `OJO: ese commit llegó en una ficha de «${j.sistema}», no de «${sistemaDelAutor}». Puede ser un error al citarlo: compruébalo.`;
  return "Chatman no vio ese commit. No quiere decir que no exista (solo conoce el último de cada envío de ficha): míralo tú en el repositorio de ese sistema antes de darlo por bueno.";
}

/** La marca corta para el panel: [clase de estilo, texto]. */
export function marcaDeCommit(j: JuicioDeCommit, nombreDe: (id: string) => string): [string, string] {
  if (j.estado === "visto") return ["bien", `visto en una ficha de ${nombreDe(j.sistema)}`];
  if (j.estado === "de_otro") return ["alerta", `ojo: es de ${nombreDe(j.sistema)}, otro sistema`];
  return ["tenue", "Chatman no lo ha visto"];
}
