'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Plus, X } from 'lucide-react';
import {
  DEFAULT_RESEARCH_DELIVERABLE,
  RESEARCH_DELIVERABLE_DEPTHS,
  RESEARCH_DELIVERABLE_FORMATS,
  RESEARCH_MAX_MIN_SOURCES,
  isResearchGap,
  type ResearchDeliverableDepth,
  type ResearchDeliverableFormat,
  type ResearchDeliverableSpec,
  type ResearchGap,
  type ResearchStep,
} from '@agiworkforce/types';
import { cn } from '@shared/lib/utils';
import {
  RESEARCH_CARD_CLASS,
  RESEARCH_FILLED_PILL_CLASS,
  RESEARCH_OUTLINE_PILL_CLASS,
} from './ResearchAskingCard';
import { ResearchCostEstimate, type ResearchCostEstimateProps } from './ResearchCostEstimate';
import { useAutoProceed } from './useAutoProceed';

const MAX_PLAN_STEPS = 6;
const MAX_STEP_CHARS = 300;

const HEADING = 'Research plan';
const EXPLANATION =
  'Edit any step before it runs. What you start here is exactly what gets searched, and it spends your budget.';
const ADD_STEP_LABEL = 'Add a step';
const REMOVE_STEP_LABEL = 'Remove this step';
const START_LABEL = 'Start research';
const START_TEXT = 'Start';
const EDIT_LABEL = 'Edit';
const CANCEL_LABEL = 'Cancel';
const EMPTY_PLAN_COPY = 'Add at least one step, or cancel.';
const GAPS_HEADING = 'Gaps';
const GAPS_EXPLANATION =
  'What the plan asked for that the report does not answer. Derived from the plan against the finished report.';

const DEPTH_LABEL: Record<ResearchDeliverableDepth, string> = {
  'executive-summary': 'Executive summary',
  'full-report': 'Full report',
};

const DEPTH_HINT: Record<ResearchDeliverableDepth, string> = {
  'executive-summary': 'The answer in a page, only what changes a decision.',
  'full-report': 'Sections, with the reasoning and the evidence behind each.',
};

const FORMAT_LABEL: Record<ResearchDeliverableFormat, string> = {
  prose: 'Prose',
  'prose-with-tables': 'Prose with comparison tables',
  'bullet-brief': 'Bullet brief',
};

const MIN_SOURCE_CHOICES = [0, 5, 10, 20] as const;

export interface ResearchPlanSubmission {
  steps: ResearchStep[];
  deliverable: ResearchDeliverableSpec;
}

export interface ResearchPlanProps {
  steps: readonly ResearchStep[];
  gaps?: readonly ResearchGap[];
  title?: string;
  editable: boolean;
  busy?: boolean;
  onStart?: (submission: ResearchPlanSubmission) => void;
  onCancel?: () => void;
  costEstimate?: Omit<ResearchCostEstimateProps, 'className'>;
  autoStartSeconds?: number;
  autoStart?: boolean;
  sourcesEditor?: ReactNode;
  className?: string;
}

/** Parse the additive `x_research_gaps` SSE payload. Unknown shapes yield null. */
export function parseResearchGapsEvent(payload: unknown): ResearchGap[] | null {
  if (!payload || typeof payload !== 'object') return null;
  const raw = (payload as { gaps?: unknown }).gaps;
  if (!Array.isArray(raw)) return null;
  const gaps = raw.filter(isResearchGap).slice(0, 50);
  return gaps.length > 0 ? gaps : null;
}

function withoutQuery(step: ResearchStep): ResearchStep {
  const { query: _query, ...rest } = step;
  return rest;
}

function editableSteps(steps: readonly ResearchStep[]): ResearchStep[] {
  return steps
    .filter((step) => step.type === 'search' && step.status === 'pending')
    .map((step) => ({ ...step }));
}

const BODY_TEXT_CLASS =
  'text-[length:var(--chat-type-body-size)] leading-[var(--chat-type-body-height)] text-[var(--chat-text-primary)]';
const FIELD_CLASS =
  'min-h-10 rounded-xl border border-[var(--chat-border-subtle)] bg-transparent px-3 py-1.5 text-sm text-[var(--chat-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]';

export function ResearchPlan({
  steps,
  gaps,
  title,
  editable,
  busy = false,
  onStart,
  onCancel,
  costEstimate,
  autoStartSeconds = 0,
  autoStart = false,
  sourcesEditor,
  className,
}: ResearchPlanProps) {
  const cardRef = useRef<HTMLElement>(null);
  const [draft, setDraft] = useState<ResearchStep[]>(() => editableSteps(steps));
  const [deliverable, setDeliverable] = useState<ResearchDeliverableSpec>({
    ...DEFAULT_RESEARCH_DELIVERABLE,
  });
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    setDraft(editableSteps(steps));
  }, [steps]);

  const editStep = useCallback((id: string, description: string) => {
    setDraft((current) =>
      current.map((step) =>
        step.id === id
          ? { ...withoutQuery(step), description: description.slice(0, MAX_STEP_CHARS) }
          : step,
      ),
    );
  }, []);

  const removeStep = useCallback((id: string) => {
    setDraft((current) => current.filter((step) => step.id !== id));
  }, []);

  const addStep = useCallback(() => {
    setDraft((current) =>
      current.length >= MAX_PLAN_STEPS
        ? current
        : [
            ...current,
            {
              id: `draft-${current.length + 1}-${Date.now()}`,
              type: 'search',
              description: '',
              status: 'pending',
            },
          ],
    );
  }, []);

  const ready = draft.some((step) => step.description.trim().length > 0);
  const openGaps = (gaps ?? []).filter((gap) => gap.status === 'open');

  const start = useCallback(() => {
    onStart?.({
      steps: draft
        .filter((step) => step.description.trim().length > 0)
        .map((step) => ({ ...step, description: step.description.trim() })),
      deliverable,
    });
  }, [deliverable, draft, onStart]);

  const countdown = useAutoProceed({
    seconds: autoStartSeconds,
    active: editable && autoStart && !editing && !busy && ready,
    onElapse: start,
    cardRef,
  });

  const openEditor = () => {
    countdown.stop();
    setEditing(true);
  };

  return (
    <section
      ref={cardRef}
      className={cn(RESEARCH_CARD_CLASS, className)}
      aria-labelledby="research-plan-heading"
    >
      <h3 id="research-plan-heading" className={cn(BODY_TEXT_CLASS, 'font-medium')}>
        {title || HEADING}
      </h3>

      {editable && editing ? (
        <div className="mt-3 flex flex-col gap-3">
          <p className="text-sm text-[var(--chat-text-secondary)]">{EXPLANATION}</p>
          <ul className="flex flex-col gap-2">
            {draft.map((step, index) => (
              <li key={step.id} className="flex items-center gap-2">
                <input
                  type="text"
                  value={step.description}
                  onChange={(event) => editStep(step.id, event.target.value)}
                  aria-label={`Research step ${index + 1}`}
                  className={cn(FIELD_CLASS, 'flex-1')}
                />
                <button
                  type="button"
                  onClick={() => removeStep(step.id)}
                  aria-label={`${REMOVE_STEP_LABEL}: ${step.description || index + 1}`}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--chat-text-secondary)] hover:bg-[var(--chat-surface-hover)] hover:text-[var(--chat-text-primary)] pointer-coarse:h-11 pointer-coarse:w-11"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={addStep}
            disabled={draft.length >= MAX_PLAN_STEPS}
            className={cn(RESEARCH_OUTLINE_PILL_CLASS, 'self-start')}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {ADD_STEP_LABEL}
          </button>

          {sourcesEditor}

          <fieldset className="flex flex-col gap-2 text-sm text-[var(--chat-text-primary)]">
            <legend className="mb-1 font-medium">Deliverable</legend>
            <div className="flex flex-wrap gap-3">
              {RESEARCH_DELIVERABLE_DEPTHS.map((depth) => (
                <label key={depth} className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    name="research-deliverable-depth"
                    value={depth}
                    checked={deliverable.depth === depth}
                    onChange={() => setDeliverable((current) => ({ ...current, depth }))}
                  />
                  {DEPTH_LABEL[depth]}
                </label>
              ))}
            </div>
            <p className="text-[var(--chat-text-secondary)]">{DEPTH_HINT[deliverable.depth]}</p>
            <label className="flex flex-wrap items-center gap-2">
              Format
              <select
                value={deliverable.format}
                onChange={(event) =>
                  setDeliverable((current) => ({
                    ...current,
                    format: event.target.value as ResearchDeliverableFormat,
                  }))
                }
                className={FIELD_CLASS}
              >
                {RESEARCH_DELIVERABLE_FORMATS.map((format) => (
                  <option key={format} value={format}>
                    {FORMAT_LABEL[format]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-wrap items-center gap-2">
              Done when it has at least
              <select
                value={deliverable.minSources}
                onChange={(event) =>
                  setDeliverable((current) => ({
                    ...current,
                    minSources: Math.min(RESEARCH_MAX_MIN_SOURCES, Number(event.target.value)),
                  }))
                }
                className={FIELD_CLASS}
              >
                {MIN_SOURCE_CHOICES.map((count) => (
                  <option key={count} value={count}>
                    {count === 0 ? 'no minimum' : `${count} sources`}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={deliverable.stopWhenNoNewSources}
                onChange={(event) =>
                  setDeliverable((current) => ({
                    ...current,
                    stopWhenNoNewSources: event.target.checked,
                  }))
                }
              />
              Stop once a round of searching stops finding anything new
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={deliverable.saveToLibrary}
                onChange={(event) =>
                  setDeliverable((current) => ({ ...current, saveToLibrary: event.target.checked }))
                }
              />
              Save the finished report to my library
            </label>
          </fieldset>
        </div>
      ) : (
        <ol className="mt-3 flex flex-col gap-2.5" aria-label={HEADING}>
          {draft.map((step) => (
            <li
              key={step.id}
              className="flex items-start gap-3"
              data-testid="research-plan-draft-step"
            >
              <span
                aria-hidden="true"
                className="mt-1.5 h-3.5 w-3.5 shrink-0 rounded-full border border-dashed border-[var(--chat-text-secondary)]"
              />
              <span className={BODY_TEXT_CLASS}>{step.description}</span>
            </li>
          ))}
        </ol>
      )}

      {openGaps.length > 0 ? (
        <div className="mt-3 flex flex-col gap-1 text-sm">
          <h4 className="font-medium text-[var(--chat-text-primary)]">
            {GAPS_HEADING} ({openGaps.length})
          </h4>
          <p className="text-[var(--chat-text-secondary)]">{GAPS_EXPLANATION}</p>
          <ul className="flex flex-col gap-1">
            {openGaps.map((gap) => (
              <li key={gap.id} className="text-[var(--chat-text-primary)]">
                <span className="font-medium">{gap.question}</span>
                <span className="text-[var(--chat-text-secondary)]"> {gap.reason}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {editable && costEstimate ? (
        <ResearchCostEstimate {...costEstimate} className="mt-3" />
      ) : null}

      {editable ? (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {!editing ? (
            <button
              type="button"
              disabled={busy}
              onClick={openEditor}
              className={RESEARCH_OUTLINE_PILL_CLASS}
              data-testid="research-plan-edit"
            >
              {EDIT_LABEL}
            </button>
          ) : null}
          {!ready ? (
            <span className="text-sm text-[var(--chat-text-secondary)]">{EMPTY_PLAN_COPY}</span>
          ) : null}
          <div className="ms-auto flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={onCancel}
              className={RESEARCH_OUTLINE_PILL_CLASS}
              data-testid="research-plan-cancel"
            >
              {CANCEL_LABEL}
            </button>
            <button
              type="button"
              disabled={!ready || busy}
              onClick={start}
              aria-label={START_LABEL}
              className={RESEARCH_FILLED_PILL_CLASS}
              data-testid="research-plan-start"
            >
              {START_TEXT}
              {countdown.remaining !== null ? (
                <span
                  aria-hidden="true"
                  className="inline-flex h-6 min-w-6 items-center justify-center rounded-full border border-current px-1 text-sm tabular-nums"
                  data-testid="research-plan-countdown"
                >
                  {countdown.remaining}
                </span>
              ) : null}
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
