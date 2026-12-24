import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { AgiCodeHarness } from './AgiCodeHarness';

export default function AgiCodeHarnessPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return (
    <Suspense fallback={null}>
      <AgiCodeHarness />
    </Suspense>
  );
}
