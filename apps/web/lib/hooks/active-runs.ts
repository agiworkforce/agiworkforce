'use client';

import { attendServerTurn, leaveServerTurn } from '@shared/lib/server-turns';

/**
 * The server runs one chat hook streams, by conversation. Whatever leaves this
 * map is handed to `server-turns`, because a run goes on without the hook.
 */
export class ActiveRuns<Run extends { runId: string; resumed?: boolean }> extends Map<string, Run> {
  readonly #expected = new Map<
    string,
    { request: object; requestId: string; ranNothing: boolean }
  >();

  /** A send is on its way, and the server may start a run for it before it names one. */
  expect(conversationId: string, request: object, requestId: string): void {
    this.#expected.set(conversationId, { request, requestId, ranNothing: false });
    attendServerTurn({ kind: 'chat', id: conversationId, requestId }, this);
  }

  /** The server answered the send and named no run, so nothing goes on there without it. */
  ranNothing(conversationId: string, request: object): void {
    const expected = this.#expected.get(conversationId);
    if (expected?.request === request) expected.ranNothing = true;
  }

  /** The send ended. A run the server started without naming it is looked for there. */
  giveUp(conversationId: string, request: object): void {
    if (this.#expected.get(conversationId)?.request !== request) return;
    this.#leaveExpected(conversationId, true);
  }

  /**
   * The person stopped a send the server had not answered. Gives the request id of a run that may
   * still start for it.
   */
  abandon(conversationId: string): string | null {
    const expected = this.#expected.get(conversationId);
    this.#leaveExpected(conversationId, false);
    return expected && !expected.ranNothing ? expected.requestId : null;
  }

  /** Nothing here follows the run any more, and it goes on. */
  handOver(conversationId: string): void {
    if (super.delete(conversationId)) this.#leave(conversationId, false);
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
    for (const conversationId of [...this.keys()]) this.handOver(conversationId);
    for (const conversationId of [...this.#expected.keys()]) {
      this.#leaveExpected(conversationId, false);
    }
  }

  #leaveExpected(conversationId: string, sawEnd: boolean): void {
    const expected = this.#expected.get(conversationId);
    if (!expected) return;
    this.#expected.delete(conversationId);
    this.#leave(conversationId, sawEnd, expected.ranNothing);
  }

  #leave(id: string, sawEnd: boolean, ranNothing = false): void {
    leaveServerTurn({ kind: 'chat', id }, this, { sawEnd, ranNothing });
  }
}
