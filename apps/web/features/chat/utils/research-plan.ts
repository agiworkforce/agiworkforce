import {
  RESEARCH_STATUS_PROGRESS_ID,
  isResearchStep,
  parseResearchStepProgressId,
  type AgentEventEnvelope,
  type AgentEventSource,
  type ClarifyQuestion,
  type ResearchStep,
} from '@agiworkforce/types';
import type { Message, MessageResearchState } from '@shared/stores/web-chat-store';
import type { WebSearchResults } from '../types/message-metadata';

export function parseResearchPlanEvent(payload: unknown): ResearchStep[] | null {
  if (!payload || typeof payload !== 'object') return null;
  const rawSteps = (payload as { steps?: unknown }).steps;
  if (!Array.isArray(rawSteps)) return null;

  const steps: ResearchStep[] = [];
  const seenIds = new Set<string>();
  for (const raw of rawSteps) {
    if (!raw || typeof raw !== 'object') continue;
    const wire = raw as Record<string, unknown>;
    const candidate: Record<string, unknown> = {
      id: wire['id'],
      type: wire['type'],
      description: wire['description'],
      status: wire['status'],
    };
    if (!isResearchStep(candidate)) continue;
    if (seenIds.has(candidate['id'] as string)) continue;
    seenIds.add(candidate['id'] as string);

    const step = candidate as unknown as ResearchStep;
    if (typeof wire['started_at'] === 'string') step.startedAt = wire['started_at'];
    if (typeof wire['completed_at'] === 'string') step.completedAt = wire['completed_at'];
    if (typeof wire['duration_ms'] === 'number' && Number.isFinite(wire['duration_ms'])) {
      step.durationMs = Math.max(0, wire['duration_ms']);
    }
    if (
      typeof wire['sources_consulted'] === 'number' &&
      Number.isFinite(wire['sources_consulted'])
    ) {
      step.sourcesConsulted = Math.max(0, wire['sources_consulted']);
    }
    // The reason a planned query was dropped. Without it the panel shows a
    // dropped step and no explanation, which reads as a bug rather than a call.
    if (typeof wire['note'] === 'string' && wire['note'].trim()) {
      step.note = wire['note'].slice(0, 300);
    }
    if (typeof wire['query'] === 'string' && wire['query'].trim()) {
      step.query = wire['query'].slice(0, 500);
    }
    steps.push(step);
    if (steps.length >= 50) break;
  }

  return steps.length > 0 ? steps : null;
}

export const RESEARCH_PLAN_AUTOSTART_SECONDS = 45;
export const RESEARCH_QUESTIONS_AUTOSKIP_SECONDS = 45;

const MAX_CLARIFY_QUESTIONS = 3;
const MAX_CLARIFY_OPTIONS = 4;
const MAX_PLAN_TITLE_CHARS = 120;

function readClarifyQuestion(raw: unknown): ClarifyQuestion | null {
  if (!raw || typeof raw !== 'object') return null;
  const wire = raw as Record<string, unknown>;
  const options = Array.isArray(wire['options'])
    ? wire['options']
        .filter(
          (option): option is { id: string; label: string; description?: unknown } =>
            Boolean(option) &&
            typeof option === 'object' &&
            typeof (option as { id?: unknown }).id === 'string' &&
            typeof (option as { label?: unknown }).label === 'string',
        )
        .slice(0, MAX_CLARIFY_OPTIONS)
        .map((option) => ({
          id: option.id,
          label: option.label,
          description: typeof option.description === 'string' ? option.description : '',
        }))
    : [];
  const isOther = wire['isOther'] !== false;
  if (
    typeof wire['id'] !== 'string' ||
    typeof wire['question'] !== 'string' ||
    (options.length < 2 && !(options.length === 0 && isOther))
  ) {
    return null;
  }
  return {
    id: wire['id'],
    header: typeof wire['header'] === 'string' ? wire['header'] : '',
    question: wire['question'],
    options,
    multiSelect: wire['multiSelect'] === true,
    isOther,
    isSecret: false,
  };
}

export function parseResearchPlanClarify(payload: unknown): ClarifyQuestion[] {
  const raw = (payload as { clarify?: unknown } | null)?.clarify;
  if (!Array.isArray(raw)) return [];
  return raw
    .map(readClarifyQuestion)
    .filter((question): question is ClarifyQuestion => question !== null)
    .slice(0, MAX_CLARIFY_QUESTIONS);
}

export function parseResearchPlanTitle(payload: unknown): string | undefined {
  const raw = (payload as { title?: unknown } | null)?.title;
  if (typeof raw !== 'string') return undefined;
  const title = raw.trim().slice(0, MAX_PLAN_TITLE_CHARS);
  return title || undefined;
}

export interface ClarifyDraftAnswer {
  optionIds: string[];
  otherText: string;
}

export function clarifyAnswersGuidance(
  questions: readonly ClarifyQuestion[],
  answers: Readonly<Record<string, ClarifyDraftAnswer>>,
): string {
  return questions
    .flatMap((question) => {
      const answer = answers[question.id];
      const text = answer?.otherText.trim()
        ? answer.otherText.trim()
        : question.options
            .filter((option) => answer?.optionIds.includes(option.id))
            .map((option) => option.label)
            .join(', ');
      return text ? [`Q: ${question.question}\nA: ${text}`] : [];
    })
    .join('\n\n');
}

export function completedResearchSteps(steps: ResearchStep[] | undefined): ResearchStep[] {
  return (steps ?? []).filter(
    (step) => step.status === 'completed' && (step.type === 'search' || step.type === 'analyze'),
  );
}

export function isResearchGuidanceStep(step: ResearchStep): boolean {
  return step.type === 'analyze';
}

const MAX_CONTEXT_SOURCES = 100;

function searchResultList(
  searchResults: WebSearchResults | undefined,
): Array<{ url: string; title?: string }> {
  return Array.isArray(searchResults) ? searchResults : (searchResults?.results ?? []);
}

export function researchTurnHistoryContent(
  message: Pick<Message, 'role' | 'content' | 'metadata'>,
): string | null {
  const research = message.metadata?.research;
  if (message.role !== 'assistant' || !research || !message.content.trim()) return null;
  const sources = (research.sourcesForRetry ?? searchResultList(message.metadata?.searchResults))
    .filter((source) => source.url)
    .slice(0, MAX_CONTEXT_SOURCES);
  if (sources.length === 0) return null;
  return `${message.content}\n\nSources for the numbered citations above:\n${sources
    .map((source, index) => `[${index + 1}] ${source.title || source.url}, ${source.url}`)
    .join('\n')}`;
}

function isAbsoluteWebUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

type ResumeSource = Omit<AgentEventSource, 'title'> &
  Partial<Pick<AgentEventSource, 'title'>> & { retrievedAt?: string };

export function researchResumeSources(
  sourcesForRetry: ResumeSource[] | undefined,
  searchResults: WebSearchResults | undefined,
): ResumeSource[] {
  const gathered =
    sourcesForRetry ??
    (Array.isArray(searchResults) ? searchResults : (searchResults?.results ?? [])).map(
      (result) => {
        const retrievedAt = result.retrievedAt ?? result.provenance?.retrievedAt;
        return {
          url: result.url,
          title: result.title,
          snippet: result.snippet,
          ...(retrievedAt ? { retrievedAt } : {}),
        };
      },
    );
  return gathered.filter((source) => isAbsoluteWebUrl(source.url));
}

/** The plan steps a paused run is offering: what pressing Start commits to. */
export function approvedResearchSteps(steps: ResearchStep[] | undefined): ResearchStep[] {
  return (steps ?? []).filter((step) => step.status === 'pending' && step.type === 'search');
}

export function messagesAfterCount(messages: readonly { id: string }[], messageId: string): number {
  const index = messages.findIndex((message) => message.id === messageId);
  return index < 0 ? 0 : messages.length - index - 1;
}

export interface ResearchReplayConfirmation {
  title: string;
  description: string;
  confirmLabel: string;
}

export function researchReplayConfirmation(
  messages: readonly { id: string }[],
  messageId: string,
): ResearchReplayConfirmation | null {
  const later = messagesAfterCount(messages, messageId);
  if (later === 0) return null;
  return {
    title: 'Run this research again here?',
    description:
      later === 1
        ? 'This removes the message after it in this chat. It cannot be recovered.'
        : `This removes the ${later} messages after it in this chat. They cannot be recovered.`,
    confirmLabel: 'Remove and run',
  };
}

const TRANSCRIPT_SUMMARY_MAX_CHARS = 280;

export function researchTranscriptSummary(report: string): string {
  const paragraph = report
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .find((block) => block.length > 0 && !/^(#|[-*]\s|\d+\.\s|\||```)/.test(block));
  if (!paragraph) return '';
  const plain = paragraph
    .replace(/\s*\[\d+(?:\s*,\s*\d+)*\]/g, '')
    .replace(/[*_`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (plain.length <= TRANSCRIPT_SUMMARY_MAX_CHARS) return plain;
  const cut = plain.slice(0, TRANSCRIPT_SUMMARY_MAX_CHARS);
  const sentenceEnd = cut.lastIndexOf('. ');
  return sentenceEnd > 80 ? cut.slice(0, sentenceEnd + 1) : `${cut.trimEnd()}…`;
}

export const RESEARCH_STOPPED_STEP_NOTE = 'Stopped before it ran';

export function stoppedResearchSteps(
  steps: ResearchStep[] | undefined,
  note: string,
): ResearchStep[] | undefined {
  if (!steps) return steps;
  return steps.map((step) =>
    step.status === 'running' || step.status === 'pending'
      ? { ...step, status: 'dropped', note: step.note ?? note }
      : step,
  );
}

export function elapsedAtStop(
  research: { startedAt?: string; elapsedMs?: number },
  nowMs: number,
): number | undefined {
  const started = research.startedAt ? Date.parse(research.startedAt) : NaN;
  const live = Number.isFinite(started) ? Math.max(0, nowMs - started) : 0;
  const elapsed = Math.max(research.elapsedMs ?? 0, live);
  return elapsed > 0 ? elapsed : research.elapsedMs;
}

/** A paused run streams its plan and no prose; the plan is the turn's output, not an empty reply. */
export function rendersResearchPlan(
  research: { phase?: string; steps?: ResearchStep[] } | undefined,
): boolean {
  if (!research) return false;
  return research.phase === 'awaiting_approval' || (research.steps?.length ?? 0) > 0;
}

const RUNNING_PHASES: ReadonlySet<MessageResearchState['phase']> = new Set([
  'planning',
  'searching',
  'synthesizing',
]);

function phaseWhileRunning(steps: readonly ResearchStep[]): MessageResearchState['phase'] {
  if (steps.some((step) => step.type === 'synthesize')) return 'synthesizing';
  return steps.some((step) => step.status !== 'pending') ? 'searching' : 'planning';
}

/** The state of a run that ended before its report, for any end that says no more than that. */
export function interruptedResearch(
  current: MessageResearchState,
  elapsedMs: number | undefined,
): MessageResearchState {
  return {
    ...current,
    label: undefined,
    elapsedMs,
    phase: 'interrupted',
    steps: stoppedResearchSteps(current.steps, RESEARCH_STOPPED_STEP_NOTE),
  };
}

/** A run that is over and still shows as working is one that stopped. */
export function researchAfterRunEnded(
  current: MessageResearchState | undefined,
): MessageResearchState | undefined {
  if (!current || !RUNNING_PHASES.has(current.phase)) return current;
  return interruptedResearch(current, current.elapsedMs);
}

/**
 * A run followed from its journal, after a reload or a lost connection, sends no research frames:
 * its progress events are all there is to draw the run from. Returns `current` for any other event.
 */
export function researchFromRunEvent(
  current: MessageResearchState | undefined,
  { event, emittedAtMs }: Pick<AgentEventEnvelope, 'event' | 'emittedAtMs'>,
): MessageResearchState | undefined {
  const startedAt = current?.startedAt ?? new Date(emittedAtMs).toISOString();
  const elapsedMs = Math.max(0, emittedAtMs - Date.parse(startedAt));
  const steps = current?.steps ?? [];

  if (event.type === 'progress-update') {
    if (event.progressId === RESEARCH_STATUS_PROGRESS_ID) {
      return {
        ...current,
        startedAt,
        elapsedMs,
        label: event.summary,
        phase:
          event.status === 'failed'
            ? 'error'
            : event.status === 'completed'
              ? 'complete'
              : phaseWhileRunning(steps),
        ...(event.status === 'failed' ? { error: event.summary } : {}),
      };
    }
    const reference = parseResearchStepProgressId(event.progressId);
    if (!reference) return current;
    const step: ResearchStep = {
      ...steps.find((candidate) => candidate.id === reference.id),
      ...reference,
      description: event.summary,
      status: event.status,
      ...(event.detail ? { note: event.detail } : {}),
    };
    const next = steps.some((candidate) => candidate.id === step.id)
      ? steps.map((candidate) => (candidate.id === step.id ? step : candidate))
      : [...steps, step];
    return {
      ...current,
      startedAt,
      steps: next,
      phase:
        current && !RUNNING_PHASES.has(current.phase) ? current.phase : phaseWhileRunning(next),
    };
  }

  if (!current || !RUNNING_PHASES.has(current.phase)) return current;
  if (event.type === 'lifecycle' && event.phase === 'paused' && steps.length > 0) {
    const started = steps.some((step) => step.status !== 'pending');
    return { ...current, elapsedMs, phase: started ? 'paused' : 'awaiting_approval' };
  }
  // The journal never holds a plan that waits for approval, so a pause with no step names nothing
  // that could be reviewed here. The plan itself comes with the saved reply.
  if (event.type === 'stop' || (event.type === 'lifecycle' && event.phase === 'paused')) {
    return interruptedResearch(current, elapsedMs);
  }
  return current;
}
