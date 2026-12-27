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

const WORD_CHARACTER = /\w/;
const SCRIPT_END_TAG = /<\/script(?=[\s/>])/gi;
const TYPE_ATTRIBUTE = /\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i;
const SRC_ATTRIBUTE = /\bsrc\s*=/i;
const STACK_LINE = new RegExp(`^${CHECK_FILENAME.replace('.', '\\.')}:(\\d+)`);

function isClassicInlineScript(attributes: string): boolean {
  if (SRC_ATTRIBUTE.test(attributes)) return false;
  const match = TYPE_ATTRIBUTE.exec(attributes);
  const type = (match?.[1] ?? match?.[2] ?? match?.[3] ?? '').trim().toLowerCase();
  return CLASSIC_SCRIPT_TYPES.has(type);
}

function isWordCharacter(character: string | undefined): boolean {
  return character !== undefined && WORD_CHARACTER.test(character);
}

/** `indexOf` that remembers its answer, so a scan that only moves forward reads the page once. */
function forwardSearch(text: string, needle: string): (from: number) => number {
  let found = -2;
  return (from) => {
    if (found === -1) return -1;
    if (found < from) found = text.indexOf(needle, from);
    return found;
  };
}

interface InlineScript {
  readonly attributes: string;
  readonly source: string;
  /** Offset of the first character of `source` in the page. */
  readonly sourceStart: number;
}

/**
 * The inline scripts of `html` in page order, found the way the browser's tokenizer
 * delimits them: a comment ends at `-->` or `--!>` (or is empty as `<!-->` / `<!--->`),
 * and an end tag may carry whitespace or attributes (`</script >`, `</script x>`). Every
 * search moves forward and is remembered, so unterminated markup cannot make it quadratic.
 */
function* inlineScripts(html: string): Generator<InlineScript> {
  const nextGreaterThan = forwardSearch(html, '>');
  const nextCommentEnd = forwardSearch(html, '-->');
  const nextBangCommentEnd = forwardSearch(html, '--!>');
  let at = html.indexOf('<');
  while (at !== -1) {
    let resume = at + 1;
    if (html.startsWith('<!--', at)) {
      const body = at + 4;
      if (html.startsWith('>', body)) resume = body + 1;
      else if (html.startsWith('->', body)) resume = body + 2;
      else {
        const plain = nextCommentEnd(body);
        const bang = nextBangCommentEnd(body);
        if (plain !== -1 && (bang === -1 || plain < bang)) resume = plain + 3;
        else if (bang !== -1) resume = bang + 4;
      }
    } else if (
      html.slice(at + 1, at + 7).toLowerCase() === 'script' &&
      !isWordCharacter(html[at + 7])
    ) {
      const openEnd = nextGreaterThan(at + 7);
      if (openEnd === -1) return;
      SCRIPT_END_TAG.lastIndex = openEnd + 1;
      const closeStart = SCRIPT_END_TAG.exec(html)?.index;
      if (closeStart === undefined) return;
      const closeEnd = nextGreaterThan(closeStart + 8);
      if (closeEnd === -1) return;
      yield {
        attributes: html.slice(at + 7, openEnd),
        source: html.slice(openEnd + 1, closeStart),
        sourceStart: openEnd + 1,
      };
      resume = closeEnd + 1;
    }
    at = html.indexOf('<', resume);
  }
}

/** The first inline script in `html` that does not parse, or null when all do. */
export function firstScriptSyntaxError(html: string): { line: number; message: string } | null {
  if (html.length > MAX_CHECKED_ARTIFACT_CHARS) return null;
  let lineOffset = 0;
  let countedTo = 0;
  for (const { attributes, source, sourceStart } of inlineScripts(html)) {
    if (!isClassicInlineScript(attributes) || !source.trim()) continue;
    for (; countedTo < sourceStart; countedTo += 1) {
      if (html.charCodeAt(countedTo) === 10) lineOffset += 1;
    }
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

/** What closes the code block an interrupted text ends in, so a notice after it is not read as code. */
export function openFenceClosing(text: string): string {
  let open: string | null = null;
  for (const line of text.split('\n')) {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (!marker) continue;
    if (open === null) open = marker;
    else if (marker.startsWith(open) && line.trim() === marker) open = null;
  }
  return open === null ? '' : `\n${open}\n\n`;
}

export function artifactCheckProgressId(turnId: string): string {
  return `artifact-check:${turnId}`;
}
