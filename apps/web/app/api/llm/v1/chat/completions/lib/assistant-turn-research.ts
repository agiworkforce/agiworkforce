/**
 * @file The research activity a finished Deep Research turn has to keep.
 *
 * The run's report is already durable in `research_reports`, keyed by the same
 * `request_id` the assistant turn's metadata carries, so the row and the report
 * are two halves of one turn. The state the activity header renders from
 * cannot rely on the client save: a research turn's metadata is the largest of
 * any turn (plan steps, sources and reasoning together), so that save is the
 * one most likely to trip the metadata size limit and answer 400.
 *
 * So the state is projected here from the stored report rather than re-derived
 * from the wire: the report is what the loop persisted, and a second derivation
 * would be free to disagree with it. Only the fields the header actually reads
 * are projected. The phase label is not, because `ResearchActivity` already
 * owns a label per phase and a copy here would drift from it.
 *
 * @module chat/completions/assistant-turn-research
 */

import 'server-only';

import {
  isPausedResearchReport,
  type ClarifyQuestion,
  type ResearchRunConfig,
  type ResearchStep,
} from '@agiworkforce/types';
import type { PersistedResearchReport } from '@/lib/services/research-report-service';
import type { ProposedResearchPlan } from './research-loop';

/** The `MessageResearchState` fields a reloaded run can be rebuilt from. */
export interface PersistedTurnResearch {
  phase: 'complete' | 'error' | 'interrupted' | 'paused' | 'awaiting_approval';
  sources: number;
  steps?: ResearchStep[];
  elapsedMs?: number;
  /** Only on turns stored before the plan's cost stopped being kept here; never read. */
  credits?: number;
  error?: string;
  runConfig?: ResearchRunConfig;
  /** Only on a turn that stopped on its plan. */
  questions?: readonly string[];
  clarify?: readonly ClarifyQuestion[];
  planTitle?: string;
  runId?: string;
}

/** Well past the step count a bounded run plans, and still a bound on the row. */
export const MAX_PERSISTED_TURN_RESEARCH_STEPS = 50;

/**
 * A run that stopped before its report was written is `interrupted`, a run that
 * wrote one is `complete`, and every remaining status reached the row by way of
 * a failure the header must show as one.
 */
function phaseOf(report: PersistedResearchReport): PersistedTurnResearch['phase'] {
  if (report.status === 'completed') return 'complete';
  if (isPausedResearchReport(report)) return 'paused';
  if (report.status === 'interrupted') return 'interrupted';
  return 'error';
}

export function buildPersistedTurnResearch(report: PersistedResearchReport): PersistedTurnResearch {
  const research: PersistedTurnResearch = {
    phase: phaseOf(report),
    sources: Math.max(0, Math.trunc(report.sourcesConsulted)),
  };
  const steps = (report.steps ?? []).slice(0, MAX_PERSISTED_TURN_RESEARCH_STEPS);
  if (steps.length > 0) research.steps = steps;
  if (typeof report.totalDurationMs === 'number' && Number.isFinite(report.totalDurationMs)) {
    research.elapsedMs = Math.max(0, Math.trunc(report.totalDurationMs));
  }
  // The settled cost is read back from /api/research/reports, which states it in
  // credits only for a run that credits paid for; a plan's cost is never stored
  // here, where it would reach every client that reloads the turn.
  if (report.error) research.error = report.error;
  if (report.deliverable && report.sourceSelection) {
    research.runConfig = { sources: report.sourceSelection, deliverable: report.deliverable };
  }
  return research;
}

/** A run that stopped on its plan has no report; the plan is what a reload has to bring back. */
export function buildProposedTurnResearch(plan: ProposedResearchPlan): PersistedTurnResearch {
  return {
    phase: 'awaiting_approval',
    sources: 0,
    steps: plan.steps.slice(0, MAX_PERSISTED_TURN_RESEARCH_STEPS),
    runConfig: plan.runConfig,
    ...(plan.questions.length > 0 ? { questions: plan.questions } : {}),
    ...(plan.clarify.length > 0 ? { clarify: plan.clarify } : {}),
    ...(plan.title ? { planTitle: plan.title } : {}),
    ...(plan.runId ? { runId: plan.runId } : {}),
  };
}
