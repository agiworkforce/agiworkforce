'use client';

import { useCallback, useEffect, useState } from 'react';
import type { ReportedProblem } from '@agiworkforce/cloud-contracts/improvement';
import { formatDaysAgo } from '@agiworkforce/utils/format';

import {
  fetchReportedProblems,
  REPORTED_PROBLEM_STATUS_LABEL,
  sayStillHappens,
} from '../lib/reported-problems-client';

const SMALL_BUTTON_CLASS =
  'inline-flex min-h-9 items-center justify-center rounded-md border border-border px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60';

type Answer = 'sending' | 'sent' | 'failed';

function ReportedProblemRow({ reported }: { reported: ReportedProblem }) {
  const [problem, setProblem] = useState(reported);
  const [answer, setAnswer] = useState<Answer | null>(null);

  const say = () => {
    setAnswer('sending');
    void sayStillHappens(problem.reportId).then((result) => {
      setAnswer(result.sent ? 'sent' : 'failed');
      if (result.problem) setProblem(result.problem);
    });
  };

  return (
    <li className="flex flex-col gap-2">
      <div className="min-w-0">
        <p className="truncate text-[13px] font-medium text-foreground">{problem.subject}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {REPORTED_PROBLEM_STATUS_LABEL[problem.status]}
          {problem.releasedVersion ? ` in version ${problem.releasedVersion}` : ''}
          {' · '}
          <time dateTime={problem.reportedAt}>Reported {formatDaysAgo(problem.reportedAt)}</time>
        </p>
        {problem.status === 'closed' ? (
          <p className="mt-0.5 text-xs text-muted-foreground">
            We looked into this. If it still happens, send it again.
          </p>
        ) : null}
      </div>
      {answer === 'sent' ? (
        <p className="text-xs text-muted-foreground" role="status">
          Thank you. The team now knows it still happens.
        </p>
      ) : problem.mayReportStillHappening ? (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            className={SMALL_BUTTON_CLASS}
            aria-label={`It still happens: ${problem.subject}`}
            disabled={answer === 'sending'}
            onClick={say}
          >
            It still happens
          </button>
          {answer === 'failed' ? (
            <p className="text-xs text-danger" role="alert">
              That was not sent. Try again.
            </p>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/**
 * Settings, Help: what the person reported and where each stands. Nothing is shown to someone
 * who never reported a problem, and a list that could not be read says so with a way to retry.
 */
export function ReportedProblems() {
  const [problems, setProblems] = useState<ReportedProblem[] | null>([]);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void fetchReportedProblems(controller.signal).then((next) => {
      if (!controller.signal.aborted) setProblems(next);
    });
    return () => {
      controller.abort();
    };
  }, [attempt]);
  const retry = useCallback(() => {
    setProblems([]);
    setAttempt((count) => count + 1);
  }, []);

  if (problems !== null && problems.length === 0) return null;
  return (
    <section
      aria-labelledby="settings-reported-problems"
      className="rounded-lg border border-border bg-background p-4"
    >
      <h3 id="settings-reported-problems" className="text-sm font-medium text-foreground">
        Problems you reported
      </h3>
      {problems === null ? (
        <div className="mt-3 flex flex-wrap items-center gap-3" role="alert">
          <p className="text-xs text-danger">Your reports could not be loaded.</p>
          <button type="button" className={SMALL_BUTTON_CLASS} onClick={retry}>
            Try again
          </button>
        </div>
      ) : (
        <ul className="mt-3 flex flex-col gap-4">
          {problems.map((problem) => (
            <ReportedProblemRow key={problem.reportId} reported={problem} />
          ))}
        </ul>
      )}
    </section>
  );
}
