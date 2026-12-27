import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { isProductLinkId, isProductLinkTarget, productLinkPath } from '@agiworkforce/types';
import { WebAppShell } from '@shared/components/layout/WebAppShell';
import { ProductLinkUnavailable } from '@/features/notifications/components/ProductLinkUnavailable';
import { getCurrentUserRlsDb } from '@/lib/server/rls-db';
import { resolveProductLink } from '@/lib/services/product-link-resolver';
import { appPageMetadata } from '@/features/chat/lib/conversation-document-title';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ target: string; id: string }>;
}

function safeDecode(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

async function readLink({ params }: Props) {
  const { target, id: rawId } = await params;
  const id = safeDecode(rawId);
  if (!isProductLinkTarget(target) || id === null || !isProductLinkId(id)) notFound();
  return { target, id };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  await readLink(props);
  return { ...appPageMetadata('Opening link'), robots: { index: false, follow: false } };
}

export default async function ProductLinkRoute(props: Props) {
  const { target, id } = await readLink(props);

  const scoped = await getCurrentUserRlsDb();
  if (!scoped) {
    redirect(`/login?redirectTo=${encodeURIComponent(productLinkPath(target, id))}`);
  }

  // getCurrentUserRlsDb binds no organization, so the database shows this read Personal only.
  const resolution = await resolveProductLink(
    scoped.db,
    { userId: scoped.userId, organizationId: null },
    { target, id },
  );
  if (resolution.status === 'ready') redirect(resolution.href);

  return (
    <WebAppShell>
      <ProductLinkUnavailable target={target} state={resolution.status} />
    </WebAppShell>
  );
}
