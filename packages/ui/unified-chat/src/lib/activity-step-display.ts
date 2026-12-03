import type {
  AgentActivityEntry,
  AgentActivityState,
  AgentActivityToolEntry,
} from '@agiworkforce/client-runtime';
import {
  isGenerationProgressEntry,
  isLocalPlaceholderActivityEntry,
  isNarrationProgressEntry,
  isToolDraftActivityEntry,
} from '@agiworkforce/client-runtime';
import { translateUiPlural } from '@agiworkforce/ui';

import { stepLabelForPhase } from './step-label-tense';

export const STEP_THUMBNAIL_LIMIT = 2;

const CODE_RUN_CATEGORIES: ReadonlySet<string> = new Set(['code-execution', 'shell']);
const SKILL_OBJECT_MARKER = ' skill ';
const FILE_OBJECT = /\s(\S+\.[A-Za-z0-9]{1,8})$/u;
const CREATED_FILE_LABEL = /^Created\s\S+\.[A-Za-z0-9]{1,8}$/u;
const SUMMARY_LIST_LOCALE = 'en';

export interface StepImage {
  readonly src: string;
  readonly alt: string;
}

export function isNarrationEntry(entry: AgentActivityEntry): boolean {
  return isNarrationProgressEntry(entry);
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

export function codeRunDescription(entry: AgentActivityToolEntry): string | undefined {
  if (!CODE_RUN_CATEGORIES.has(entry.category)) return undefined;
  const description = record(entry.input)?.['description'];
  if (typeof description !== 'string') return undefined;
  const trimmed = description.trim();
  return trimmed || undefined;
}

export type StepImagesFor = (entry: AgentActivityEntry) => readonly StepImage[];

export function latestStepImages(
  entries: readonly AgentActivityEntry[],
  imagesFor: StepImagesFor | undefined,
): readonly StepImage[] {
  if (!imagesFor) return [];
  const latest: StepImage[] = [];
  for (
    let index = entries.length - 1;
    index >= 0 && latest.length < STEP_THUMBNAIL_LIMIT;
    index -= 1
  ) {
    const entry = entries[index];
    if (!entry) continue;
    const images = imagesFor(entry);
    for (let at = images.length - 1; at >= 0 && latest.length < STEP_THUMBNAIL_LIMIT; at -= 1) {
      const image = images[at];
      if (image) latest.unshift(image);
    }
  }
  return latest;
}

export function stepLabelObject(entry: AgentActivityToolEntry, label: string): string | undefined {
  if (entry.category === 'skill') {
    const marker = label.indexOf(SKILL_OBJECT_MARKER);
    const title = marker >= 0 ? label.slice(marker + SKILL_OBJECT_MARKER.length).trim() : '';
    return title || undefined;
  }
  return FILE_OBJECT.exec(label)?.[1];
}

function isCountedStep(entry: AgentActivityEntry): boolean {
  if (entry.kind === 'tool') return entry.status === 'completed';
  if (entry.kind !== 'progress') return false;
  return (
    entry.status === 'completed' &&
    !isNarrationEntry(entry) &&
    !isGenerationProgressEntry(entry) &&
    !isToolDraftActivityEntry(entry) &&
    !isLocalPlaceholderActivityEntry(entry)
  );
}

export function fileTaskSummary(activity: AgentActivityState): string | undefined {
  let created = 0;
  let shared = 0;
  let other = 0;
  for (const entry of activity.entries) {
    if (entry.kind === 'artifact') {
      shared += 1;
      continue;
    }
    if (!isCountedStep(entry)) continue;
    if (
      entry.kind === 'tool' &&
      CREATED_FILE_LABEL.test(stepLabelForPhase(entry.summary, 'done'))
    ) {
      created += 1;
    } else {
      other += 1;
    }
  }
  if (created + shared === 0) return undefined;
  const parts: string[] = [];
  if (created > 0) {
    parts.push(
      translateUiPlural('chat', 'counts.createdFiles', created, {
        one: 'created a file',
        other: 'created {{count}} files',
      }),
    );
  }
  if (shared > 0) {
    parts.push(
      translateUiPlural('chat', 'counts.sharedFiles', shared, {
        one: 'shared a file',
        other: 'shared {{count}} files',
      }),
    );
  }
  if (other > 0) {
    parts.push(
      translateUiPlural('chat', 'counts.moreSteps', other, {
        one: '{{count}} more step',
        other: '{{count}} more steps',
      }),
    );
  }
  const sentence = new Intl.ListFormat(SUMMARY_LIST_LOCALE, { type: 'conjunction' }).format(parts);
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}
