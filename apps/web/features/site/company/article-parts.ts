export interface ArticlePart {
  id: string;
  title: string;
}

const SECTION = /^## (.+)$/gmu;
const MARKS = /[*_`]/gu;

/** The address of a heading inside its article, from the words of the heading. */
export function headingId(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-|-$/gu, '');
}

/** The sections of an article written in Markdown, in order. */
export function articleParts(body: string): readonly ArticlePart[] {
  return [...body.matchAll(SECTION)].map((match) => {
    const title = (match[1] ?? '').replace(MARKS, '').trim();
    return { id: headingId(title), title };
  });
}
