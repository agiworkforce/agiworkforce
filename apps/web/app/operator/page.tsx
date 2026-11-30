import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

/**
 * The operator dashboard is now the founder console at /admin, which gates
 * itself and its API to platform administrators. The browser keeps the hash
 * across the redirect, and the console maps the old tab names to its sections.
 */
export default function OperatorPage(): never {
  redirect('/admin');
}
