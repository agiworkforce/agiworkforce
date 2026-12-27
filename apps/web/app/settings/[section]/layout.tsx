import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { isSettingsNavKey } from '@agiworkforce/ui/settings-nav';
import { appPageMetadata } from '@/features/chat/lib/conversation-document-title';

interface Props {
  children: ReactNode;
  params: Promise<{ section: string }>;
}

export async function generateMetadata({ params }: Omit<Props, 'children'>): Promise<Metadata> {
  if (!isSettingsNavKey((await params).section)) notFound();
  return appPageMetadata('Settings');
}

export default function SettingsSectionLayout({ children }: Props) {
  return children;
}
