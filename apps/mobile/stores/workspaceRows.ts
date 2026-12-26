export interface HeldWorkspaceRow<T> {
  /** Null when the workspace of a saved row was never recorded. */
  workspaceScope: string | null;
  row: T;
}

/**
 * Moves a store's rows to another workspace. The rows of the one left are dropped, since its next
 * pull brings them back, except those with a change still to send: they are held, out of sight,
 * under the workspace they belong to. Before any workspace is known, a row the server has never
 * seen joins the first one named; a saved row stays held, because it may belong to another.
 */
export function moveRowsToWorkspace<T extends { id: string; serverVersion?: string }>(
  state: { rows: T[]; held: HeldWorkspaceRow<T>[]; workspaceScope: string | null },
  scope: string,
  pendingIds: readonly string[],
): { rows: T[]; held: HeldWorkspaceRow<T>[] } {
  const from = state.workspaceScope;
  const pending = state.rows.filter((row) => pendingIds.includes(row.id));
  const joins = (row: T): boolean => from === null && (row.serverVersion ?? '0') === '0';
  const returning = state.held.filter((held) => held.workspaceScope === scope);
  return {
    rows: [...returning.map((held) => held.row), ...pending.filter(joins)],
    held: [
      ...state.held.filter((held) => held.workspaceScope !== scope),
      ...pending.filter((row) => !joins(row)).map((row) => ({ workspaceScope: from, row })),
    ],
  };
}

export function holdRow<T extends { id: string }>(
  held: readonly HeldWorkspaceRow<T>[],
  workspaceScope: string,
  row: T,
): HeldWorkspaceRow<T>[] {
  return [...held.filter((other) => other.row.id !== row.id), { workspaceScope, row }];
}

/** A pull that brings a row held with no workspace shows that it belongs to the one pulled. */
export function joinPulledRows<T extends { id: string }>(
  state: { rows: T[]; held: HeldWorkspaceRow<T>[] },
  pulledIds: readonly string[],
): { rows: T[]; held: HeldWorkspaceRow<T>[] } {
  const joins = ({ workspaceScope, row }: HeldWorkspaceRow<T>): boolean =>
    workspaceScope === null && pulledIds.includes(row.id);
  return {
    rows: [...state.rows, ...state.held.filter(joins).map((held) => held.row)],
    held: state.held.filter((held) => !joins(held)),
  };
}
