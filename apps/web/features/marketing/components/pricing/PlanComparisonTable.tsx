'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  PlanComparisonValue,
  type PlanComparisonGroup,
  type PlanComparisonPlan,
} from './PlanComparisonValue';

export interface PlanComparisonTableProps {
  labelledBy: string;
  plans: ReadonlyArray<PlanComparisonPlan>;
  groups: ReadonlyArray<PlanComparisonGroup>;
}

export function PlanComparisonTable({ labelledBy, plans, groups }: PlanComparisonTableProps) {
  const [pickedPlanId, setPickedPlanId] = useState<string | null>(null);
  if (plans.length === 0) return null;
  const picked = plans.find((plan) => plan.planId === pickedPlanId) ?? plans[0]!;

  return (
    <>
      <PlanComparisonGrid labelledBy={labelledBy} plans={plans} groups={groups} />
      <PlanComparisonList
        labelledBy={labelledBy}
        plans={plans}
        groups={groups}
        picked={picked}
        onPick={setPickedPlanId}
      />
    </>
  );
}

interface PlanComparisonListProps extends PlanComparisonTableProps {
  picked: PlanComparisonPlan;
  onPick: (planId: string) => void;
}

function PlanComparisonList({
  labelledBy,
  plans,
  groups,
  picked,
  onPick,
}: PlanComparisonListProps) {
  return (
    <div className="agi-compare-list" data-testid="plan-comparison-list">
      <div className="agi-tier-toggle agi-compare-picker" role="group" aria-labelledby={labelledBy}>
        {plans.map((plan) => (
          <button
            key={plan.planId}
            type="button"
            aria-pressed={plan.planId === picked.planId}
            onClick={() => onPick(plan.planId)}
            className={`agi-tier-toggle-btn${plan.planId === picked.planId ? ' agi-tier-toggle-btn--active' : ''}`}
          >
            {plan.label}
          </button>
        ))}
      </div>
      <p className="agi-compare-list-price" aria-live="polite">
        <span className="agi-compare-plan-name">{picked.label}</span>{' '}
        <span className="agi-compare-plan-price">
          {picked.price}
          {picked.billing ? `, ${picked.billing}` : ''}
        </span>
      </p>
      {picked.action ? (
        <Link href={picked.action.href} className="agi-compare-action">
          {picked.action.label}
        </Link>
      ) : null}
      {groups.map((group) => (
        <section key={group.id} className="agi-compare-list-group">
          <h3 className="agi-compare-list-heading">{group.label}</h3>
          <dl className="agi-compare-list-rows">
            {group.rows.map((row) => (
              <div key={row.id} className="agi-compare-list-row">
                <dt>
                  <span className="agi-compare-row-label">{row.label}</span>
                  {row.note ? <span className="agi-compare-row-note">{row.note}</span> : null}
                </dt>
                <dd>
                  <PlanComparisonValue cell={row.cells[picked.planId]} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}

function PlanComparisonGrid({ labelledBy, plans, groups }: PlanComparisonTableProps) {
  return (
    <table aria-labelledby={labelledBy} className="agi-compare-table">
      <thead>
        <tr>
          <td />
          {plans.map((plan) => (
            <th key={plan.planId} scope="col">
              <span className="agi-compare-plan-name">{plan.label}</span>
              <span className="agi-compare-plan-price">{plan.price}</span>
              {plan.billing ? <span className="agi-compare-plan-price">{plan.billing}</span> : null}
              {plan.action ? (
                <Link href={plan.action.href} className="agi-compare-action">
                  {plan.action.label}
                </Link>
              ) : null}
            </th>
          ))}
        </tr>
      </thead>
      {groups.map((group) => (
        <tbody key={group.id}>
          <tr className="agi-compare-group">
            <th scope="rowgroup" colSpan={plans.length + 1}>
              {group.label}
            </th>
          </tr>
          {group.rows.map((row) => (
            <tr key={row.id}>
              <th scope="row">
                <span className="agi-compare-row-label">{row.label}</span>
                {row.note ? <span className="agi-compare-row-note">{row.note}</span> : null}
              </th>
              {plans.map((plan) => (
                <td key={plan.planId}>
                  <PlanComparisonValue cell={row.cells[plan.planId]} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      ))}
    </table>
  );
}
