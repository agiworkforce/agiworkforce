import type { ReactNode } from 'react';
import { buildMetadata } from '@/lib/seo/metadata';
import ProductRuntimeProviders from '../ProductRuntimeProviders';

export const metadata = buildMetadata({
  title: 'AI skills: reusable instructions for a task',
  description:
    'Skills are saved instructions the assistant loads when a task needs them, such as a house style or a review checklist. See the built-in ones and how to add your own.',
  path: '/skills',
});

export default function SkillsLayout({ children }: { children: ReactNode }) {
  return <ProductRuntimeProviders>{children}</ProductRuntimeProviders>;
}
