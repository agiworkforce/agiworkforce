const NUMBERED = /^\s*(\d{1,2})\b/;
const HEADING_NUMBER = /^\s*(\d{1,2})\s·\s([\s\S]*)$/;
const ID_LIMIT = 48;

export type PaperSection = string | { readonly label: string; readonly id: string };

/** The address of a section: its number when it has one, so a new title keeps old links working. */
export function policySectionId(title: string): string {
  const numbered = NUMBERED.exec(title);
  if (numbered) return `s-${numbered[1]}`;
  return `s-${title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, ID_LIMIT)}`;
}

export function sectionLabel(section: PaperSection): string {
  return typeof section === 'string' ? section : section.label;
}

export function sectionId(section: PaperSection): string {
  return typeof section === 'string' ? policySectionId(section) : section.id;
}

export function splitNumber(title: string): { number: string | null; rest: string } {
  const match = HEADING_NUMBER.exec(title);
  return match?.[1] ? { number: match[1], rest: match[2] ?? '' } : { number: null, rest: title };
}
