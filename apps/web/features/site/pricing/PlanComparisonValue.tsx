'use client';

import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { EXCLUDED_CELL, type PlanComparisonCell } from './plan-comparison-cell';
import styles from './plan-comparison.module.css';

export function PlanComparisonValue({ cell = EXCLUDED_CELL }: { cell?: PlanComparisonCell }) {
  const { t } = useTranslation('pricing');
  if (cell.kind === 'text') {
    return (
      <span className={styles['value']} data-value="text">
        {cell.lines.map((line) => (
          <span key={line}>{line}</span>
        ))}
      </span>
    );
  }
  const included = cell.kind === 'included';
  return (
    <span className={styles['value']} data-value={cell.kind}>
      {included ? <Check aria-hidden="true" strokeWidth={2} /> : <span aria-hidden="true">–</span>}
      <span className="sr-only">{t(included ? 'included' : 'notIncluded')}</span>
    </span>
  );
}
