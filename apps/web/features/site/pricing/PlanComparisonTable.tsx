'use client';

import Link from 'next/link';
import {
  differsFromPlanBefore,
  type PlanComparisonGroup,
  type PlanComparisonPlan,
} from './plan-comparison-cell';
import { PlanComparisonValue } from './PlanComparisonValue';
import styles from './plan-comparison.module.css';

export interface PlanComparisonTableProps {
  labelledBy: string;
  plans: ReadonlyArray<PlanComparisonPlan>;
  groups: ReadonlyArray<PlanComparisonGroup>;
  /** The plan a phone reads one column of. The first plan until one is picked. */
  pickedPlanId?: string | null;
  onPick: (planId: string) => void;
}

/**
 * Every plan side by side, or on a phone one picked plan read down. Pointing at a plan sets its
 * column off and prints in bold the rows where it differs from the plan before it.
 */
export function PlanComparisonTable({
  labelledBy,
  plans,
  groups,
  pickedPlanId = null,
  onPick,
}: PlanComparisonTableProps) {
  const first = plans[0];
  if (!first) return null;
  const picked = plans.find((plan) => plan.planId === pickedPlanId) ?? first;

  return (
    <>
      <PlanComparisonGrid labelledBy={labelledBy} plans={plans} groups={groups} />
      <PlanComparisonList
        labelledBy={labelledBy}
        plans={plans}
        groups={groups}
        picked={picked}
        onPick={onPick}
      />
    </>
  );
}

type PlanComparisonParts = Pick<PlanComparisonTableProps, 'labelledBy' | 'plans' | 'groups'>;

function PlanComparisonList({
  labelledBy,
  plans,
  groups,
  picked,
  onPick,
}: PlanComparisonParts & {
  picked: PlanComparisonPlan;
  onPick: (planId: string) => void;
}) {
  const pickedIndex = plans.indexOf(picked);
  return (
    <div className={styles['list']} data-testid="plan-comparison-list">
      <div className={styles['picker']}>
        <div className="s-seg" role="group" aria-labelledby={labelledBy}>
          {plans.map((plan) => (
            <button
              key={plan.planId}
              type="button"
              className="s-seg-item"
              aria-pressed={plan.planId === picked.planId}
              onClick={() => onPick(plan.planId)}
            >
              {plan.label}
            </button>
          ))}
        </div>
      </div>
      <div className={styles['listHead']}>
        <p aria-live="polite" data-part="picked-plan">
          <span className={styles['planName']} data-part="compare-plan-name">
            {picked.label}
          </span>{' '}
          <span className={styles['planPrice']} data-part="compare-plan-price">
            {picked.price}
            {picked.billing ? `, ${picked.billing}` : ''}
          </span>
        </p>
        {picked.action ? (
          <Link href={picked.action.href} className={styles['action']}>
            {picked.action.label}
          </Link>
        ) : null}
      </div>
      {groups.map((group) => (
        <section key={group.id} className={styles['listGroup']}>
          <h3 className={styles['listHeading']} data-part="compare-group">
            {group.label}
          </h3>
          <dl className={styles['listRows']} key={picked.planId}>
            {group.rows.map((row) => (
              <div
                key={row.id}
                data-part="compare-row"
                data-differs={differsFromPlanBefore(row, plans, pickedIndex) || undefined}
              >
                <dt>
                  <span className={styles['rowLabel']} data-part="row-label">
                    {row.label}
                  </span>
                  {row.note ? (
                    <span className={styles['rowNote']} data-part="row-note">
                      {row.note}
                    </span>
                  ) : null}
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

function PlanComparisonGrid({ labelledBy, plans, groups }: PlanComparisonParts) {
  return (
    <table aria-labelledby={labelledBy} className={styles['table']} data-plans={plans.length}>
      <thead>
        <tr>
          <td />
          {plans.map((plan, index) => (
            <th key={plan.planId} scope="col" data-column={index}>
              <span className={styles['planName']} data-part="compare-plan-name">
                {plan.label}
              </span>
              <span className={styles['planPrice']} data-part="compare-plan-price">
                {plan.price}
              </span>
              {plan.billing ? (
                <span className={styles['planPrice']} data-part="compare-plan-price">
                  {plan.billing}
                </span>
              ) : null}
              {plan.action ? (
                <Link href={plan.action.href} className={styles['action']}>
                  {plan.action.label}
                </Link>
              ) : null}
            </th>
          ))}
        </tr>
      </thead>
      {groups.map((group) => (
        <tbody key={group.id}>
          <tr data-part="compare-group">
            <th scope="rowgroup" colSpan={plans.length + 1}>
              {group.label}
            </th>
          </tr>
          {group.rows.map((row) => (
            <tr key={row.id}>
              <th scope="row">
                <span className={styles['rowLabel']} data-part="row-label">
                  {row.label}
                </span>
                {row.note ? (
                  <span className={styles['rowNote']} data-part="row-note">
                    {row.note}
                  </span>
                ) : null}
              </th>
              {plans.map((plan, index) => (
                <td
                  key={plan.planId}
                  data-column={index}
                  data-differs={differsFromPlanBefore(row, plans, index) || undefined}
                >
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
