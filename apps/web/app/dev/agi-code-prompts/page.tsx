import { notFound } from 'next/navigation';
import { PromptsHarness, type PromptView } from './PromptsHarness';

const VIEWS: readonly PromptView[] = ['question', 'many', 'text', 'approval', 'risk', 'cloud'];

export default async function AgiCodePromptsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  if (process.env.NODE_ENV === 'production') notFound();
  const { view } = await searchParams;
  return <PromptsHarness view={VIEWS.find((candidate) => candidate === view) ?? 'question'} />;
}
