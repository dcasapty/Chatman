/**
 * Hasta dónde leyó el chat cada persona. Lo dice su propio teléfono al bajar (src/guion_chat.ts) y nunca retrocede: subir a
 * buscar algo viejo no vuelve a marcar como nuevo lo que ya se leyó.
 */
export class Leido {
  constructor(private readonly db: D1Database) {}

  /** Por sala: '' = todo, 'entre' = el chat general, o un sistema. */
  async de(persona: number): Promise<Map<string, number>> {
    const { results } = await this.db.prepare("SELECT sala, hasta FROM leido_por_persona WHERE persona = ? LIMIT 100").bind(persona).all<{ sala: string; hasta: number }>();
    return new Map(results.map((r) => [r.sala, r.hasta]));
  }

  /** Sin marca guardada, se toma lo último que esa persona escribió: hasta ahí seguro que estuvo. */
  async ultimoSuyo(nombre: string): Promise<number | undefined> {
    return (await this.db.prepare("SELECT MAX(id) AS id FROM mensajes WHERE autor = ? AND autor_oficio = 'dueno'").bind(nombre).first<{ id: number | null }>())?.id ?? undefined;
  }

  async marcar(persona: number, sala: string, hasta: number, ahora: Date): Promise<void> {
    if (!Number.isInteger(hasta) || hasta <= 0) return;
    // Un número inventado dejaría sin avisar todo lo que venga: no pasa del último mensaje que hay.
    const [leido, ultimo] = await Promise.all([this.de(persona), this.db.prepare("SELECT MAX(id) AS id FROM mensajes").first<{ id: number | null }>()]);
    const real = Math.min(hasta, ultimo?.id ?? 0);
    if (real <= (leido.get(sala) ?? 0)) return;
    await this.db
      .prepare("INSERT INTO leido_por_persona (persona, sala, hasta, cuando) VALUES (?, ?, ?, ?) ON CONFLICT (persona, sala) DO UPDATE SET hasta = excluded.hasta, cuando = excluded.cuando WHERE excluded.hasta > hasta")
      .bind(persona, sala, real, ahora.toISOString())
      .run();
  }
}
