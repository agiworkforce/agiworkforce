export interface SalesAnswers {
  size: string;
  surfaces: readonly string[];
  residency: string;
  controls: readonly string[];
  live: string;
  blockers: string;
}

export const EMPTY_ANSWERS: SalesAnswers = {
  size: '',
  surfaces: [],
  residency: '',
  controls: [],
  live: '',
  blockers: '',
};

const list = (items: readonly string[]) => items.join(', ');

/** The message as it will be sent: every question on its own line, answered or left to fill in. */
export function salesLetter(answers: SalesAnswers): string {
  return [
    ['Team size', answers.size.trim()],
    ['Surfaces', list(answers.surfaces)],
    ['Data residency requirements', answers.residency.trim()],
    ['Controls that matter first', list(answers.controls)],
    ['When we want to be live', answers.live.trim()],
    ['Blockers we expect from procurement or compliance', answers.blockers.trim()],
  ]
    .map(([question, answer]) => `${question}: ${answer}`.trimEnd())
    .join('\n');
}
