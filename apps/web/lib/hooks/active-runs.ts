'use client';

import { attendServerTurn, leaveServerTurn } from '@shared/lib/server-turns';

/**
 * The server runs one chat hook streams, by conversation. Whatever leaves this
 * map is handed to `server-turns`, because a run goes on without the hook.
 */
export class ActiveRuns<Run extends { runId: string; resumed?: boolean }> extends Map<string, Run> {
  readonly #expected = new Map<string, object>();

  /** A send is on its way, and the server may start a run before it names one. */
  expect(conversationId: string, request: object): void {
    this.#expected.set(conversationId, request);
    attendServerTurn({ kind: 'chat', id: conversationId }, this);
  }

  /** The send ended. A run the server started without naming it is looked for there. */
  giveUp(conversationId: string, request: object): void {
    if (this.#expected.get(conversationId) !== request) return;
    this.#expected.delete(conversationId);
    this.#leave(conversationId, true);
  }

  /** The person stopped a send the server had not answered, and a run may still start for it. */
  abandon(conversationId: string): void {
    if (this.#expected.delete(conversationId)) this.#leave(conversationId, false);
  }

  override set(conversationId: string, run: Run): this {
    this.#expected.delete(conversationId);
    super.set(conversationId, run);
    const { runId, resumed } = run;
    attendServerTurn({ kind: 'chat', id: conversationId, runId, resumed }, this);
    return this;
  }

  override delete(conversationId: string): boolean {
    if (!super.delete(conversationId)) return false;
    this.#leave(conversationId, true);
    return true;
  }

  /** Hands every run on as still going, for when the hook goes and not the runs. */
  override clear(): void {
    const left = [...this.keys(), ...this.#expected.keys()];
    super.clear();
    this.#expected.clear();
    for (const conversationId of left) this.#leave(conversationId, false);
  }

  #leave(id: string, sawEnd: boolean): void {
    leaveServerTurn({ kind: 'chat', id }, this, { sawEnd });
  }
}
