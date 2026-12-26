'use client';

import { useState } from 'react';
import type { ImprovementReportView } from '@agiworkforce/cloud-contracts/improvement';
import { Button } from '@agiworkforce/ui';

import type { ReportSource } from '@/lib/improvement/console/contract';

import { changeReport, findIssue } from '../lib/api';
import { formatAgo } from '../lib/format';
import {
  ISSUE_KIND_LABEL,
  REPORT_QUESTION,
  REPORT_STATE_LABEL,
  SEVERITY_LABEL,
  SURFACE_LABEL,
  VERDICT_LABEL,
} from '../lib/labels';
import type { ConsoleAction } from '../lib/useConsoleAction';
import { mayLeave, type ImprovementViewer } from '../lib/viewer';
import { FIELD_CLASS, IssueLink, LabelledField, Mark, Prose } from './ConsoleParts';

function MoveForm({
  report,
  viewer,
  action,
  onDone,
}: {
  report: ImprovementReportView;
  viewer: ImprovementViewer;
  action: ConsoleAction;
  onDone: () => void;
}) {
  const [reference, setReference] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);
  const submit = async () => {
    setLooking(true);
    setProblem(null);
    try {
      const target = await findIssue(reference);
      if (!target) {
        setProblem('No problem has that number.');
        return;
      }
      if (
        !mayLeave(viewer, report.issueKind, target.kind) ||
        !mayLeave(viewer, report.kind, target.kind)
      ) {
        setProblem(
          'Only the CEO can move a security or billing report to a problem of another kind.',
        );
        return;
      }
      const moved = await action.run(
        `${report.id}:move`,
        `The report is part of ${target.ref} now.`,
        () => changeReport(report.id, { action: 'move', issueId: target.id }),
      );
      if (moved) onDone();
    } catch {
      setProblem('That problem could not be looked up. Try again.');
    } finally {
      setLooking(false);
    }
  };
  return (
    <form
      className="flex max-w-md flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (reference.trim()) void submit();
      }}
    >
      <LabelledField label="The problem it belongs to">
        {(id) => (
          <input
            id={id}
            value={reference}
            placeholder="AGI-12"
            maxLength={20}
            onChange={(event) => setReference(event.target.value)}
            className={FIELD_CLASS}
          />
        )}
      </LabelledField>
      {problem ? (
        <p role="alert" className="text-sm text-destructive-text">
          {problem}
        </p>
      ) : null}
      <div>
        <Button
          type="submit"
          size="sm"
          disabled={!reference.trim() || looking || action.busy !== null}
          isLoading={looking}
        >
          Move the report
        </Button>
      </div>
    </form>
  );
}

function verdictTone(report: ImprovementReportView) {
  if (report.state === 'failed') return 'warning';
  return report.verdict === 'regression' ? 'warning' : 'plain';
}

/** One report: what the analyst made of it, the person's own words where they were read, and corrections. */
export function ReportCard({
  report,
  source = null,
  viewer,
  now,
  action,
  namesIssue,
}: {
  report: ImprovementReportView;
  source?: ReportSource | null;
  viewer: ImprovementViewer;
  now: number;
  action: ConsoleAction;
  /** False where the problem is already on screen. */
  namesIssue: boolean;
}) {
  const [moving, setMoving] = useState(false);
  const read = report.state === 'analyzed';
  const busyWith = (name: string) => action.busy === `${report.id}:${name}`;
  const mayTakeOff = mayLeave(viewer, report.issueKind, null);
  const maySplit = report.observed !== null && mayLeave(viewer, report.issueKind, report.kind);
  const change = (name: 'split' | 'retry' | 'skip' | 'leave_as_is', done: string) =>
    action.run(`${report.id}:${name}`, done, () => changeReport(report.id, { action: name }));

  const split = () =>
    action.confirm({
      title: 'Make this report a problem of its own?',
      description:
        'It leaves the problem it is in now and a new one starts with it. Agents may then work on both.',
      confirmLabel: 'Make it its own',
      onConfirm: () => change('split', 'It is a problem of its own now.'),
    });
  const skip = () =>
    action.confirm({
      title: 'Set this report aside?',
      description:
        'The analyst does not read it, it counts for no problem and nobody is told about a fix. You can have it read again later.',
      confirmLabel: 'Set aside',
      onConfirm: () => change('skip', 'Set aside.'),
    });

  const facts = [
    report.origin === 'support_case' ? 'Support case' : 'Feedback',
    `${SURFACE_LABEL[report.surface]}${report.appVersion ? ` ${report.appVersion}` : ''}`,
    ...(report.kind ? [ISSUE_KIND_LABEL[report.kind]] : []),
    ...(report.severity ? [`${SEVERITY_LABEL[report.severity]} severity`] : []),
    formatAgo(report.createdAt, now),
  ];

  return (
    <li className="flex flex-col gap-3 border-t border-border py-4">
      <div className="flex flex-wrap items-center gap-2">
        <Mark tone={verdictTone(report)}>
          {read && report.verdict
            ? VERDICT_LABEL[report.verdict]
            : REPORT_STATE_LABEL[report.state]}
        </Mark>
        {report.suspicious ? <Mark tone="warning">Tries to instruct the analyst</Mark> : null}
        <span className="text-xs text-muted-foreground">{facts.join(', ')}</span>
      </div>
      {source ? (
        <blockquote className="border-l-2 border-border pl-3">
          {source.subject ? (
            <p className="break-words text-sm font-medium">{source.subject}</p>
          ) : null}
          <Prose>{source.message}</Prose>
        </blockquote>
      ) : null}
      {report.observed ? (
        <div>
          <h4 className="text-xs text-muted-foreground">What the analyst understood</h4>
          <Prose>{report.observed}</Prose>
        </div>
      ) : null}
      {report.verdictReason || report.failureReason ? (
        <p className="break-words text-sm text-muted-foreground">
          {report.failureReason ?? report.verdictReason}
        </p>
      ) : null}
      {namesIssue && report.issueId && report.issueRef ? (
        <p className="text-sm">
          Part of{' '}
          <IssueLink
            issue={{ id: report.issueId, ref: report.issueRef, title: report.issueTitle }}
          />
        </p>
      ) : null}
      {report.questions.length > 0 ? (
        <div className="flex max-w-2xl flex-col gap-3 rounded-xl border border-border bg-card p-4 text-sm">
          <p>
            {report.suspicious
              ? 'This report tries to direct an agent, so you decide.'
              : 'Nobody signed in sent this report, so you decide.'}
          </p>
          <ul className="flex flex-col gap-1">
            {report.questions.map((question) => (
              <li key={question}>{REPORT_QUESTION[question]}</li>
            ))}
          </ul>
          {viewer.mayTriage ? (
            <div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={action.busy !== null}
                isLoading={busyWith('leave_as_is')}
                onClick={() => void change('leave_as_is', 'Left as it is.')}
              >
                Leave it as it is
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      {viewer.mayTriage ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-expanded={moving}
              onClick={() => setMoving(!moving)}
            >
              Move to a problem
            </Button>
            {maySplit ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={action.busy !== null}
                isLoading={busyWith('split')}
                onClick={split}
              >
                Make it its own
              </Button>
            ) : null}
            {read || report.state === 'pending' || !mayTakeOff ? null : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={action.busy !== null}
                isLoading={busyWith('retry')}
                onClick={() => void change('retry', 'The analyst reads it again shortly.')}
              >
                Read it again
              </Button>
            )}
            {report.state === 'skipped' || !mayTakeOff ? null : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={action.busy !== null}
                isLoading={busyWith('skip')}
                onClick={skip}
              >
                Set aside
              </Button>
            )}
          </div>
          {mayTakeOff ? null : (
            <p className="text-sm text-muted-foreground">
              Only the CEO can take a report off a security or billing problem.
            </p>
          )}
          {moving ? (
            <MoveForm
              report={report}
              viewer={viewer}
              action={action}
              onDone={() => setMoving(false)}
            />
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
