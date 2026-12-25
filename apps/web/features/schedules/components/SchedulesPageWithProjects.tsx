'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Skeleton } from '@agiworkforce/ui';
import { useManagedCloudProjects } from '@/features/projects';
import { useBillingStore } from '@/shared/stores/web-auth-store';
import { LocalRoutinesSection } from './LocalRoutinesSection';
import { SchedulesPage } from './SchedulesPage';
import { useAgentOptions } from '@/features/agents/hooks/use-agent-options';
import { SCHEDULE_DRAFT_QUERY_PARAM, takeScheduleDraftPrompt } from './schedule-from-turn';
import { SCHEDULE_FOCUS_QUERY_PARAM, SCHEDULES_PATH } from '../lib/schedule-links';
import { conversationHref } from '@shared/components/layout/sidebar-session-actions';

export const SCHEDULE_SHARE_QUERY_PARAM = 'fromShare';
export const SCHEDULE_AGENT_QUERY_PARAM = 'agent';

export function SchedulesEntitlementLoading({ embedded = false }: { embedded?: boolean } = {}) {
  return (
    <section
      role="status"
      aria-label="Loading schedule access"
      className={embedded ? 'space-y-4' : 'mx-auto w-full max-w-6xl space-y-4 px-4 py-6 sm:px-6'}
    >
      <Skeleton className="h-9 w-52" />
      <Skeleton className="h-20 w-full rounded-xl" />
      <Skeleton className="h-52 w-full rounded-2xl" />
      <span className="sr-only">Loading schedule access…</span>
    </section>
  );
}

export function SchedulesPageWithProjects() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const focusScheduleId = searchParams?.get(SCHEDULE_FOCUS_QUERY_PARAM) ?? null;
  const sharedScheduleToken = searchParams?.get(SCHEDULE_SHARE_QUERY_PARAM) ?? null;
  const draftKey = searchParams?.get(SCHEDULE_DRAFT_QUERY_PARAM) ?? null;
  const [handoff, setHandoff] = useState<{ key: string; prompt: string } | null>(null);
  useEffect(() => {
    const prompt = takeScheduleDraftPrompt(draftKey);
    if (draftKey && prompt !== null) setHandoff({ key: draftKey, prompt });
  }, [draftKey]);
  const draftPrompt = handoff && handoff.key === draftKey ? handoff.prompt : null;
  const clearDraftPrompt = useCallback(() => setHandoff(null), []);
  const draftAgentId = searchParams?.get(SCHEDULE_AGENT_QUERY_PARAM) ?? null;
  const forgetSharedSchedule = useCallback(() => {
    const rest = new URLSearchParams(searchParams?.toString() ?? '');
    rest.delete(SCHEDULE_SHARE_QUERY_PARAM);
    const query = rest.toString();
    router.replace(query ? `${SCHEDULES_PATH}?${query}` : SCHEDULES_PATH, { scroll: false });
  }, [router, searchParams]);
  const agents = useAgentOptions();
  const { projects } = useManagedCloudProjects();
  const subscriptionTier = useBillingStore((state) => state.subscription?.tier ?? 'free');
  const billingIsLoading = useBillingStore((state) => state.isLoading);
  const billingInitialized = useBillingStore((state) => state.initialized);

  return (
    <div className="min-h-full bg-background text-foreground">
      <div className="mx-auto flex w-full max-w-[68rem] flex-col gap-8 px-8 py-12 max-md:px-4 max-md:pt-6">
        <LocalRoutinesSection />
        {billingIsLoading || !billingInitialized ? (
          <SchedulesEntitlementLoading embedded />
        ) : (
          <SchedulesPage
            focusScheduleId={focusScheduleId}
            sharedScheduleToken={sharedScheduleToken}
            draftPrompt={draftPrompt}
            onDraftPromptSeeded={clearDraftPrompt}
            draftAgentId={draftAgentId}
            onSharedScheduleAdded={forgetSharedSchedule}
            agents={agents}
            projects={projects.map((project) => ({ id: project.id, name: project.name }))}
            subscriptionTier={subscriptionTier}
            onOpenChat={(conversationId) => router.push(conversationHref(conversationId))}
          />
        )}
      </div>
    </div>
  );
}

export default SchedulesPageWithProjects;
