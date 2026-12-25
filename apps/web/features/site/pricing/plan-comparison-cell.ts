export type PlanComparisonCell =
  { kind: 'included' } | { kind: 'excluded' } | { kind: 'text'; lines: readonly string[] };

export interface PlanComparisonPlan {
  planId: string;
  label: string;
  price: string;
  billing?: string;
  action?: { href: string; label: string };
}

export interface PlanComparisonRow {
  id: string;
  label: string;
  note?: string;
  cells: Readonly<Record<string, PlanComparisonCell>>;
}

export interface PlanComparisonGroup {
  id: string;
  label: string;
  rows: ReadonlyArray<PlanComparisonRow>;
}

export const INCLUDED_CELL: PlanComparisonCell = { kind: 'included' };
export const EXCLUDED_CELL: PlanComparisonCell = { kind: 'excluded' };

export function textCell(...lines: string[]): PlanComparisonCell {
  return { kind: 'text', lines };
}

function cellKey(cell: PlanComparisonCell = EXCLUDED_CELL): string {
  return cell.kind === 'text' ? `text ${cell.lines.join('\n')}` : cell.kind;
}

/** Whether a plan's answer to a row is not the answer of the plan listed before it. */
export function differsFromPlanBefore(
  row: PlanComparisonRow,
  plans: ReadonlyArray<PlanComparisonPlan>,
  index: number,
): boolean {
  const plan = plans[index];
  const before = plans[index - 1];
  if (!plan || !before) return false;
  return cellKey(row.cells[plan.planId]) !== cellKey(row.cells[before.planId]);
}
