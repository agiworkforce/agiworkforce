const MAX_SUMMARY_CHARS = 160;

const ROUTING_OPENINGS: ReadonlyArray<[RegExp, string]> = [
  [/^when the user wants help with\s+/i, 'Helps you with '],
  [/^when the user wants help\s+/i, 'Helps with '],
  [/^when the user (?:wants|asks|needs) to\s+/i, 'Helps you '],
  [/^when the user (?:wants|needs|asks for)\s+/i, 'For when you want '],
];
const ROUTING_TAIL =
  /\s*(?:Also use (?:this )?when|Use (?:this(?: skill)?|it) (?:whenever|when|for)|Use when|Load (?:this skill|always)|Triggers? on)\b[\s\S]*$/i;

function firstSentence(text: string): string {
  const match = /^[\s\S]*?[.!?](?=\s|$)/.exec(text);
  return (match ? match[0] : text).trim();
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * A skill's description is written for the model that decides when to load it
 * ("When the user wants to…, also use when they mention…"). A buyer needs one
 * line saying what it helps with, so the trigger phrasing is dropped.
 */
export function publicSkillSummary(description: string): string {
  const withoutTriggers = description.replace(ROUTING_TAIL, '').trim();
  const sentence = firstSentence(withoutTriggers || description);
  const opening = ROUTING_OPENINGS.find(([pattern]) => pattern.test(sentence));
  const routed = opening ? sentence.replace(opening[0], opening[1]) : sentence;
  const summary = capitalize(routed.replace(/\s+/g, ' ').trim());
  if (summary.length <= MAX_SUMMARY_CHARS) return summary;
  const cut = summary.slice(0, MAX_SUMMARY_CHARS);
  return `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:]$/, '')}…`;
}

const COMMAND_PREFIX = /^\/?([a-z0-9][\w.-]*)\s+--\s+(\S[\s\S]*)$/i;
const COMMAND_ONLY = /^\/[\w.-]+$/;

/**
 * A slug read as words: split on hyphens and underscores, first word
 * capitalised. A slug carries no casing, so an acronym cannot be recovered.
 */
export function readableSkillName(name: string): string {
  const words = name
    .replace(/^\/+/, '')
    .split(/[-_]+/)
    .filter((word) => word.length > 0)
    .join(' ');
  return words.length > 0 ? `${words.charAt(0).toUpperCase()}${words.slice(1)}` : name;
}

/**
 * A skill's first heading is often written as its command and its title, such
 * as "/review-contract -- Contract Review Against Playbook". The part after the
 * double hyphen is the title, kept exactly as the skill wrote it; a heading that
 * is only a command names nothing a person would read, so it counts as no title.
 */
function readTitle(raw: string | undefined): { title: string | null; command: string | null } {
  const text = raw?.trim();
  if (!text || COMMAND_ONLY.test(text)) return { title: null, command: null };
  const parts = COMMAND_PREFIX.exec(text);
  if (parts) return { title: parts[2]?.trim() ?? null, command: parts[1] ?? null };
  return { title: text, command: null };
}

/**
 * How a skill is named and described to a person: the title its text gives,
 * otherwise its slug read as words, with the description the model reads boiled
 * down to one line. Every web card, row and detail header that presents a skill
 * goes through this, so none of them prints a slash name as a title or the
 * model-facing instruction. The composer's pickers show the command name on
 * purpose, since choosing one inserts it. AGI Mobile keeps its own skill lists
 * and still shows the slug; the difference is recorded in the decision record.
 * `command` is the name it is invoked by, for secondary text.
 */
export function skillCard(skill: {
  name: string;
  title?: string | undefined;
  description: string;
}): {
  title: string;
  summary: string;
  command: string;
  hasTitle: boolean;
} {
  const read = readTitle(skill.title);
  return {
    title: read.title ?? readableSkillName(skill.name),
    summary: publicSkillSummary(skill.description),
    command: read.command ?? skill.name,
    hasTitle: read.title !== null,
  };
}
