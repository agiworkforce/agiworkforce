import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

/**
 * The live-wait queue that lived here is retired (D-2026-12-13-04): cases wait in the
 * support desk. Old links and bookmarks land there; the desk checks who may open it.
 */
export default function SupportHandoffOperatorPage() {
  redirect('/admin/support');
}
