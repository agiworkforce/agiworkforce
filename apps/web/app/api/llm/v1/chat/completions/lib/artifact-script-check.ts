import 'server-only';

import { Script } from 'node:vm';

import {
  artifactInclusionForPolicy,
  deriveArtifacts,
  EXPLICIT_ARTIFACT_DERIVATION_POLICY,
} from '@agiworkforce/artifacts';

/**
 * A page artifact is written in one model pass and shown as soon as its fence
 * closes, so a script that does not parse reaches the user as an empty page
 * the answer calls working. This checks each html artifact's inline scripts
 * the way the browser's engine will, before the turn ends.
 *
 * `vm.Script` compiles without running: V8 parses the whole source, lazily
 * compiled function bodies included, and nothing in it executes. Module
 * scripts (`type="module"`) need a module compile Node does not offer without a
 * flag, so they are left unchecked rather than guessed at; scripts with `src`,
 * JSON, import maps and other non-JavaScript types are not JavaScript the page
 * parses inline, and are skipped too.
 */

export interface ArtifactScriptFailure {
  readonly title: string;
  /** Line in the artifact as the model wrote it, counted from 1. */
  readonly line: number;
  readonly message: string;
}

const CLASSIC_SCRIPT_TYPES: ReadonlySet<string> = new Set([
  '',
  'text/javascript',
  'application/javascript',
  'application/ecmascript',
  'text/ecmascript',
  'text/jscript',
]);

/** A page larger than this is not compiled here; its check is skipped, not failed. */
const MAX_CHECKED_ARTIFACT_CHARS = 1_000_000;
const MAX_MESSAGE_CHARS = 200;
const CHECK_FILENAME = 'artifact.html';

const COMMENT_OR_SCRIPT = /<!--[\s\S]*?-->|<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
const TYPE_ATTRIBUTE = /\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i;
const SRC_ATTRIBUTE = /\bsrc\s*=/i;
const STACK_LINE = new RegExp(`^${CHECK_FILENAME.replace('.', '\\.')}:(\\d+)`);

function isClassicInlineScript(attributes: string): boolean {
  if (SRC_ATTRIBUTE.test(attributes)) return false;
  const match = TYPE_ATTRIBUTE.exec(attributes);
  const type = (match?.[1] ?? match?.[2] ?? match?.[3] ?? '').trim().toLowerCase();
  return CLASSIC_SCRIPT_TYPES.has(type);
}

function lineOfOffset(text: string, offset: number): number {
  return text.slice(0, offset).split('\n').length - 1;
}

/** The first inline script in `html` that does not parse, or null when all do. */
export function firstScriptSyntaxError(html: string): { line: number; message: string } | null {
  if (html.length > MAX_CHECKED_ARTIFACT_CHARS) return null;
  for (const match of html.matchAll(COMMENT_OR_SCRIPT)) {
    const attributes = match[1];
    const source = match[2];
    if (attributes === undefined || source === undefined) continue;
    if (!isClassicInlineScript(attributes) || !source.trim()) continue;
    const sourceStart = (match.index ?? 0) + match[0].indexOf('>') + 1;
    const lineOffset = lineOfOffset(html, sourceStart);
    try {
      new Script(source, { filename: CHECK_FILENAME, lineOffset });
    } catch (error) {
      if (!(error instanceof SyntaxError)) continue;
      const stackLine = STACK_LINE.exec(error.stack ?? '')?.[1];
      return {
        line: stackLine ? Number(stackLine) : lineOffset + 1,
        message: error.message.slice(0, MAX_MESSAGE_CHARS),
      };
    }
  }
  return null;
}

export interface ArtifactPageCheck {
  /** Html artifacts the answer holds. */
  readonly checked: number;
  /** Those whose inline script does not parse. */
  readonly failures: readonly ArtifactScriptFailure[];
}

/** Checks every html artifact an answer holds. */
export function checkArtifactPages(answer: string): ArtifactPageCheck {
  let checked = 0;
  const failures: ArtifactScriptFailure[] = [];
  if (!answer.includes('```')) return { checked, failures };
  for (const artifact of deriveArtifacts(answer, {
    include: artifactInclusionForPolicy(EXPLICIT_ARTIFACT_DERIVATION_POLICY),
  })) {
    if (artifact.type !== 'html') continue;
    checked += 1;
    const failure = firstScriptSyntaxError(artifact.content);
    if (failure) failures.push({ title: artifact.title ?? 'the page', ...failure });
  }
  return { checked, failures };
}

/** One repair step per turn: the model gets the error once, then the turn says so. */
export const MAX_ARTIFACT_REPAIRS_PER_TURN = 1;

const REPAIR_DIRECTIVE_LEAD = '[harness] Page check:';

function describeFailure(failure: ArtifactScriptFailure): string {
  return `"${failure.title}" line ${failure.line}: ${failure.message}`;
}

/**
 * Sent as the user turn of the repair step. It names the error and asks for the
 * whole page again under the same title, which the artifact panel shows as the
 * next version of the same page.
 */
export function artifactRepairDirective(failures: readonly ArtifactScriptFailure[]): string {
  return (
    `${REPAIR_DIRECTIVE_LEAD} the page you wrote does not run. Its script fails to parse, so ` +
    `nothing on it works: ${failures.map(describeFailure).join('; ')}. Write the complete ` +
    'corrected page again as one html artifact block with the artifact marker and the same ' +
    'title, then say in one sentence what you fixed. Do not repeat the rest of your answer, ' +
    'and do not say the page works beyond what you changed.'
  );
}

/** Repair steps already taken in the current turn, read from the thread itself. */
export function artifactRepairsInTurn(
  messages: ReadonlyArray<{ role: string; content: unknown }>,
): number {
  let repairs = 0;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.role !== 'user') continue;
    if (typeof message.content !== 'string' || !message.content.startsWith(REPAIR_DIRECTIVE_LEAD)) {
      break;
    }
    repairs += 1;
  }
  return repairs;
}

/** True when the step that just ran was asked to repair a page. */
export function stepWasArtifactRepair(
  messages: ReadonlyArray<{ role: string; content: unknown }>,
): boolean {
  return artifactRepairsInTurn(messages) > 0;
}

/** The one-line notice a turn ends with when a page it made still does not run. */
export function artifactCheckNotice(failures: readonly ArtifactScriptFailure[]): string {
  const first = failures[0];
  if (!first) return '';
  return (
    `Check failed: "${first.title}" will not run as written, because its script does not ` +
    `parse (line ${first.line}: ${first.message}). Ask me to fix it.`
  );
}

/** The notice for a repair step that wrote no page at all. */
export const ARTIFACT_REPAIR_MISSING_NOTICE =
  'Check failed: the page above will not run as written, because its script does not parse, ' +
  'and the corrected version was not written. Ask me to fix it.';

export function artifactCheckProgressId(turnId: string): string {
  return `artifact-check:${turnId}`;
}
