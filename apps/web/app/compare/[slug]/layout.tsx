import type { ReactNode } from 'react';

import { comparisonPath, findComparison } from '@/lib/comparisons/comparisons';
import { breadcrumbSchema } from '@/lib/seo/structured-data';
import { JsonLd } from '@shared/components/seo/JsonLd';

type ComparisonLayoutProps = {
  children: ReactNode;
  params: Promise<{ slug: string }>;
};

export default async function ComparisonLayout({ children, params }: ComparisonLayoutProps) {
  const comparison = findComparison((await params).slug);
  if (!comparison) return children;

  return (
    <>
      <JsonLd
        data={breadcrumbSchema([
          { name: 'Home', path: '/' },
          { name: 'Compare AI apps', path: '/compare' },
          { name: comparison.product.name, path: comparisonPath(comparison) },
        ])}
      />
      {children}
    </>
  );
}
