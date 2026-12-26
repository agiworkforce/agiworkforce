// Reads a docs/qa spec into its flows and says what is wrong with its form. The
// form is described for people in docs/qa/TEMPLATE.md.
import fs from 'node:fs';
import path from 'node:path';

import { normalizeLabel } from './source-controls.mjs';

export const SPEC_ROOT = 'docs/qa';
export const MAX_LINES = 490;
const NOT_SPECS = new Set(['README.md', 'TEMPLATE.md', 'INDEX.md']);

export const FLOW_PARTS = [
  'Preconditions and visual anchors',
  'Steps',
  'Edge cases',
  'Pass',
  'Fail',
  'Reset',
];

export const EDGE_CASES = [
  'Loading',
  'Repeated press',
  'Session ends while idle',
  'Session ends mid-action',
  'Input limits',
  'Empty',
  'Error',
  'Offline',
  'Refresh',
];

/** One word, one physical action. docs/qa/README.md gives each its meaning, and the test keeps the two the same. */
export const ACTIONS = [
  'Open',
  'Click',
  'Double-click',
  'Triple-click',
  'Right-click',
  'Rapid-click',
  'Tap',
  'Double-tap',
  'Triple-tap',
  'Rapid-tap',
  'Long-press',
  'Swipe',
  'Pinch',
  'Type',
  'Paste',
  'Clear',
  'Press',
  'Hold',
  'Choose',
  'Hover',
  'Drag',
  'Scroll',
  'Resize',
  'Rotate',
  'Reload',
  'Go back',
  'Switch to',
  'Close',
  'Quit',
  'Run',
  'Set up',
  'Say',
  'Look',
  'Wait',
];

const HOLE = '{…}';
const REASON = /^Not applicable: .{20,}/;
const SELECTOR =
  /data-testid|getByRole|querySelector|aria-[a-z]+=|\[role=|xpath|nth-child|(?:^|[\s(`"'])(?:div|span|button|input|a|li|ul|form|section)?[.#][a-z][\w-]*[_-][\w-]*(?=[\s)`"',.]|$)/i;

const SECOND_ACTION = new RegExp(
  `(?:[,;]| and| then)\\s+(?:then\\s+)?(?:${[
    ...ACTIONS,
    'Approve',
    'Submit',
    'Decline',
    'Confirm',
    'Send',
    'Select',
    'Switch',
  ]
    .map((word) => word.toLowerCase())
    .join('|')})\\b`,
  'i',
);
const HIDDEN_ACTION =
  /(?:^|[;.:]) *(?:then )?(?:click|tap|press|type|double-click|choose|reload|open) (?:it\b|the\b|“”|again\b)/i;
const TWO_TARGETS =
  /^(?:Click|Double-click|Rapid-click|Tap|Double-tap|Rapid-tap|Choose|Press) “”(?:,| and|, then| then) (?:the )?“”/i;

/** A step is one physical action, so a tester never has to guess which half of it failed. */
export function secondAction(action) {
  const bare = action.replace(/`[^`]*`|"[^"]*"/g, '“”');
  return SECOND_ACTION.test(bare) || TWO_TARGETS.test(bare);
}

export function listSpecs(root) {
  const found = [];
  const walk = (folder) => {
    if (!fs.existsSync(folder)) return;
    for (const item of fs.readdirSync(folder, { withFileTypes: true })) {
      const full = path.join(folder, item.name);
      if (item.isDirectory()) walk(full);
      else if (item.name.endsWith('.md') && !NOT_SPECS.has(item.name)) found.push(full);
    }
  };
  walk(path.join(root, SPEC_ROOT));
  return found
    .sort()
    .map((file) => path.relative(path.join(root, SPEC_ROOT), file).split(path.sep).join('/'));
}

const codes = (text) => [...text.matchAll(/`([^`]+)`/g)].map(([, code]) => code);

/** Splits a table row at its bars, leaving `\|` inside a cell. */
function cells(line) {
  return line
    .trim()
    .replace(/^\||\|$/g, '')
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replaceAll('\\|', '|'));
}

function tableRows(lines) {
  const rows = lines.filter((line) => /^\s*\|/.test(line)).map(cells);
  if (rows.length < 2) return { head: [], rows: [] };
  return { head: rows[0], rows: rows.slice(2) };
}

function sections(lines, mark) {
  const found = [];
  for (const line of lines) {
    if (line.startsWith(`${mark} `))
      found.push({ title: line.slice(mark.length + 1).trim(), lines: [] });
    else found.at(-1)?.lines.push(line);
  }
  return found;
}

function checkRow({ id, step, action, see, wait }, problems) {
  if (
    !ACTIONS.some(
      (word) => action === word || action.startsWith(`${word} `) || action.startsWith(`${word}:`),
    )
  ) {
    problems.push(`${id}: "${action.slice(0, 40)}" does not start with an action from the README`);
  }
  if (secondAction(action))
    problems.push(
      `${id}: "${action.slice(0, 60)}" is more than one action; give each its own step`,
    );
  if (HIDDEN_ACTION.test(see.replace(/`[^`]*`|"[^"]*"/g, '“”')))
    problems.push(`${id}: the expected result asks for an action; give it its own step`);
  if (see.length < 8) problems.push(`${id}: the expected result is missing or too short to judge`);
  if (!/^\d+(\.\d+)? s$/.test(wait))
    problems.push(`${id}: the wait must be a number of seconds, such as "5 s", not "${wait}"`);
  const selector = `${action} ${see}`.match(SELECTOR);
  if (selector)
    problems.push(`${id}: "${selector[0].trim()}" is a code selector; name what is on screen`);
  if (!step) problems.push(`${id}: a row has no step number`);
}

function parseFlow(section, problems) {
  const match = section.title.match(/^Flow ([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*-\d{2}): (.+)$/);
  const name = match?.[1] ?? section.title;
  if (!match)
    problems.push(`"${section.title}" must read "Flow AREA-NAME-01: what the person does"`);
  const intro = [];
  for (const line of section.lines) {
    if (line.startsWith('### ')) break;
    intro.push(line);
  }
  const text = intro.join(' ');
  const covers = codes(text.match(/Covers: ([\s\S]*?)(?=First run:|$)/)?.[1] ?? '');
  if (covers.length === 0)
    problems.push(`${name}: the line "Covers:" with at least one id is missing`);
  const firstRun = text.match(/First run: (to confirm|confirmed \d{4}-\d{2}-\d{2})/);
  if (!firstRun)
    problems.push(
      `${name}: the line "First run: to confirm" or "First run: confirmed 2027-01-05" is missing`,
    );

  const parts = sections(section.lines, '###');
  const titles = parts.map((part) => part.title);
  if (titles.join('|') !== FLOW_PARTS.join('|')) {
    problems.push(
      `${name}: the parts must be, in this order: ${FLOW_PARTS.join(', ')}. Found: ${titles.join(', ') || 'none'}`,
    );
  }
  const part = (title) => parts.find((item) => item.title === title)?.lines ?? [];
  const words = (title) => part(title).join(' ').trim();
  if (words(FLOW_PARTS[0]).length < 80)
    problems.push(`${name}: the preconditions are missing or too short`);

  const ids = [];
  const steps = tableRows(part('Steps'));
  if (steps.head.join('|') !== 'Step|Do|See|Wait')
    problems.push(`${name}: the Steps table needs the columns Step, Do, See, Wait`);
  if (steps.rows.length === 0) problems.push(`${name}: there are no steps`);
  for (const [step, action = '', see = '', wait = ''] of steps.rows) {
    const id = `${name}.${step}`;
    ids.push({ id, step, action, see, wait });
    checkRow({ id, step, action, see, wait }, problems);
  }

  const edge = tableRows(part('Edge cases'));
  if (edge.head.join('|') !== 'Step|Case|Do|See|Wait') {
    problems.push(`${name}: the Edge cases table needs the columns Step, Case, Do, See, Wait`);
  }
  const seen = new Set();
  for (const [step, edgeCase = '', action = '', see = '', wait = ''] of edge.rows) {
    const id = `${name}.${step}`;
    if (!EDGE_CASES.includes(edgeCase)) {
      problems.push(`${id}: "${edgeCase}" is not one of the edge cases: ${EDGE_CASES.join(', ')}`);
    }
    seen.add(edgeCase);
    ids.push({ id, step, action, see, wait, edgeCase });
    if (REASON.test(action)) continue;
    if (/^Not applicable/i.test(action))
      problems.push(`${id}: say why it does not apply, in a sentence after "Not applicable: "`);
    else checkRow({ id, step, action, see, wait }, problems);
  }
  for (const edgeCase of EDGE_CASES)
    if (!seen.has(edgeCase)) problems.push(`${name}: the edge case "${edgeCase}" is missing`);

  ids.forEach(({ id, step }, index) => {
    if (step !== String(index + 1))
      problems.push(`${id}: steps are numbered 1, 2, 3 through both tables; expected ${index + 1}`);
  });
  if (words('Pass').length < 40) problems.push(`${name}: Pass must say what makes the flow pass`);
  if (!/screenshot/i.test(words('Fail')))
    problems.push(`${name}: Fail must tell the tester to take a screenshot and log the step`);
  if (words('Reset').length < 20)
    problems.push(`${name}: Reset must say how to put everything back`);
  return {
    name,
    title: match?.[2] ?? '',
    covers,
    confirmed: firstRun?.[1].startsWith('confirmed') ?? false,
    steps: ids,
  };
}

export function parseSpec(text) {
  const problems = [];
  const lines = text.split('\n');
  if (lines.length > MAX_LINES + 1)
    problems.push(
      `the file has ${lines.length - 1} lines; split it, ${MAX_LINES} is the most a tester can follow`,
    );
  const all = sections(lines, '##');
  if (all[0]?.title !== 'Covers') problems.push('the first section must be "## Covers"');
  const covers = codes((all.find((section) => section.title === 'Covers')?.lines ?? []).join('\n'));
  if (covers.length === 0) problems.push('the Covers section lists no id');
  const flows = all
    .filter((section) => section.title.startsWith('Flow'))
    .map((section) => parseFlow(section, problems));
  if (flows.length === 0) problems.push('the file has no flow');
  const inFlows = new Set(flows.flatMap((flow) => flow.covers));
  for (const id of covers)
    if (!inFlows.has(id)) problems.push(`${id} is in Covers but no flow names it`);
  for (const id of inFlows)
    if (!covers.includes(id)) problems.push(`${id} is named by a flow but not in Covers`);
  return { covers, flows, problems, words: searchable(text) };
}

/** The text a control may be named in: everything but the headings, whose words describe and do not instruct. */
function searchable(text) {
  return normalizeLabel(
    text.replace(/^#.*$/gm, '').replaceAll('\\|', '|').replace(/[*_`]/g, ''),
  ).replaceAll('’', "'");
}

/**
 * Whether a spec names a control, letter for letter. A run-time value in the
 * label stands for any words, so "Remove {…}" is named by "Remove notes.pdf". Only a word has to
 * stand alone: a sign may touch what follows it, so "+{…}" is named by "+2".
 */
export function namesLabel(words, label) {
  const pieces = label
    .replaceAll('’', "'")
    .replace(/[*_`]/g, '')
    .replace(/\s+/g, ' ')
    .split(HOLE)
    .map((piece) =>
      piece
        .replace(/^[\s.,:;·()[\]-]+|[\s.,:;·()[\]-]+$/g, '')
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    )
    .filter(Boolean);
  if (pieces.length === 0) return true;
  const edge = /[\p{L}\p{N}]/u;
  const whole = (piece) =>
    `${edge.test(piece[0]) ? '(?<![\\p{L}\\p{N}])' : ''}${piece}${edge.test(piece.at(-1)) ? '(?![\\p{L}\\p{N}])' : ''}`;
  return new RegExp(pieces.map(whole).join('.{0,80}?'), 'u').test(words);
}
