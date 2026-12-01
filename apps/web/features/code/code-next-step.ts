import type { CloudCodeSession } from '@agiworkforce/types';
import type { CodeTranscriptItem } from '@agiworkforce/cloud-contracts';

export const CODE_NEXT_STEP_COPY = Object.freeze({
  commit: 'Commit these changes',
  fix: 'Fix the error and run it again',
  explain: 'Explain what you changed',
});

const COMMIT_COMMAND = /\bgit\s+commit\b/;
const FAILED_EXIT_MARKER = /\[exit (?!0\])(?:-?\d+|unknown)\]\s*$/;

/**
 * What the composer can offer as the next move, read from how the last turn
 * ended and never from a model call. Null when nothing follows from it, so an
 * unfinished or empty session offers nothing rather than a guess.
 *
 * The commit suggestion needs a repository to commit to and no `git commit`
 * already run in the turn; a change in a session with no repository gets an
 * explanation instead, because there is nothing to commit it to.
 */
export function codeNextStepSuggestion(
  items: readonly CodeTranscriptItem[],
  session: Pick<CloudCodeSession, 'repositoryUrl'> | null,
  working: boolean,
): string | null {
  if (working || session === null) return null;
  let lastTask = -1;
  items.forEach((item, index) => {
    if (item.kind === 'task') lastTask = index;
  });
  const turn = items.slice(lastTask + 1);
  const reply = turn.find((item) => item.kind === 'reply');
  if (reply?.kind !== 'reply' || reply.stopReason !== 'done') return null;

  const steps = turn.flatMap((item) => (item.kind === 'steps' ? item.steps : []));
  const last = steps[steps.length - 1];
  if (last && last.isError && FAILED_EXIT_MARKER.test(last.output.trimEnd())) {
    return CODE_NEXT_STEP_COPY.fix;
  }
  const changed = steps.some((step) => step.change);
  if (!changed) return null;
  const committed = steps.some(
    (step) => !step.isError && step.label !== null && COMMIT_COMMAND.test(step.label),
  );
  if (committed) return null;
  return session.repositoryUrl ? CODE_NEXT_STEP_COPY.commit : CODE_NEXT_STEP_COPY.explain;
}
