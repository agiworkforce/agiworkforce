import type { Metadata } from 'next';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { SharedCodeSessionPage } from '@/features/code';

export const metadata: Metadata = {
  title: { absolute: 'Shared chat' },
  description: `A chat shared with you from ${PRODUCT_NAMES.code}.`,
  robots: { index: false, follow: false },
};

interface Props {
  params: Promise<{ token: string }>;
}

export default async function SharedCodeSessionRoute({ params }: Props) {
  const { token } = await params;
  return <SharedCodeSessionPage token={token} />;
}
