'use client';

import { useState } from 'react';
import {
  IMPROVEMENT_ISSUE_KINDS,
  IMPROVEMENT_SEVERITIES,
  isActiveImprovementTask,
  type ImprovementIssueChange,
  type ImprovementIssueStatus,
  type ImprovementTaskKind,
} from '@agiworkforce/cloud-contracts/improvement';
import { Button } from '@agiworkforce/ui';

import { endsWork, type ConsoleIssueDetail } from '@/lib/improvement/console/contract';

import { changeIssue, findIssue } from '../lib/api';
import { ISSUE_KIND_LABEL, ISSUE_STATUS_LABEL, SEVERITY_LABEL } from '../lib/labels';
import type { ConsoleAction } from '../lib/useConsoleAction';
import type { ImprovementViewer } from '../lib/viewer';
import { FIELD_CLASS, LabelledField } from './ConsoleParts';

type Panel = 'status' | 'edit' | 'join' | 'note';

const PANEL_LABEL: Readonly<Record<Panel, string>> = {
  status: 'Change status',
  edit: 'Edit details',
  join: 'Join with another',
  note: 'Add a note',
};

const PANELS = Object.keys(PANEL_LABEL) as Panel[];

type Send = (label: string, done: string, change: ImprovementIssueChange) => Promise<boolean>;

interface FormProps {
  issue: ConsoleIssueDetail;
  action: ConsoleAction;
  send: Send;
  onDone: () => void;
}

const closeOn = (onDone: () => void) => (saved: boolean) => {
  if (saved) onDone();
};

function StatusForm({ issue, action, send, onDone }: FormProps) {
  const [status, setStatus] = useState<ImprovementIssueStatus | ''>('');
  const [note, setNote] = useState('');
  const ready = status !== '' && note.trim().length >= 3;

  const submit = () => {
    if (status === '') return;
    const save = () =>
      send('status', `Status is now “${ISSUE_STATUS_LABEL[status]}”.`, {
        action: 'set_status',
        expectedVersion: issue.version,
        status,
        note: note.trim(),
      }).then(closeOn(onDone));
    if (!endsWork(status)) {
      void save();
      return;
    }
    action.confirm({
      title: `Close ${issue.ref} as “${ISSUE_STATUS_LABEL[status]}”?`,
      description:
        'Agents stop working on it, and the people who reported it see that status. A new report can bring it back.',
      confirmLabel: 'Close it',
      destructive: true,
      onConfirm: save,
    });
  };

  if (issue.allowedStatuses.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        The work moves this problem on from here. Nobody sets the next status by hand.
      </p>
    );
  }
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) submit();
      }}
    >
      <LabelledField label="New status">
        {(id) => (
          <select
            id={id}
            value={status}
            onChange={(event) => setStatus(event.target.value as ImprovementIssueStatus | '')}
            className={FIELD_CLASS}
          >
            <option value="">Choose</option>
            {issue.allowedStatuses.map((value) => (
              <option key={value} value={value}>
                {ISSUE_STATUS_LABEL[value]}
              </option>
            ))}
          </select>
        )}
      </LabelledField>
      <LabelledField label="Why, for the history">
        {(id) => (
          <textarea
            id={id}
            rows={2}
            value={note}
            maxLength={1_000}
            onChange={(event) => setNote(event.target.value)}
            className={FIELD_CLASS}
          />
        )}
      </LabelledField>
      <div>
        <Button
          type="submit"
          size="sm"
          disabled={!ready || action.busy !== null}
          isLoading={action.busy === 'status'}
        >
          Save status
        </Button>
      </div>
    </form>
  );
}

function EditForm({ issue, action, send, onDone }: FormProps) {
  const [title, setTitle] = useState(issue.title);
  const [kind, setKind] = useState(issue.kind);
  const [severity, setSeverity] = useState(issue.severity);
  const [parts, setParts] = useState(issue.components.join(', '));
  const components = parts
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '');
  const ready = title.trim().length >= 3;
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        void send('edit', 'Details saved.', {
          action: 'edit',
          expectedVersion: issue.version,
          title: title.trim(),
          kind,
          severity,
          components,
        }).then(closeOn(onDone));
      }}
    >
      <LabelledField label="Title">
        {(id) => (
          <input
            id={id}
            value={title}
            maxLength={160}
            onChange={(event) => setTitle(event.target.value)}
            className={FIELD_CLASS}
          />
        )}
      </LabelledField>
      <div className="grid gap-3 sm:grid-cols-2">
        <LabelledField label="Kind">
          {(id) => (
            <select
              id={id}
              value={kind}
              onChange={(event) => setKind(event.target.value as typeof kind)}
              className={FIELD_CLASS}
            >
              {IMPROVEMENT_ISSUE_KINDS.map((value) => (
                <option key={value} value={value}>
                  {ISSUE_KIND_LABEL[value]}
                </option>
              ))}
            </select>
          )}
        </LabelledField>
        <LabelledField label="Severity">
          {(id) => (
            <select
              id={id}
              value={severity}
              onChange={(event) => setSeverity(event.target.value as typeof severity)}
              className={FIELD_CLASS}
            >
              {IMPROVEMENT_SEVERITIES.map((value) => (
                <option key={value} value={value}>
                  {SEVERITY_LABEL[value]}
                </option>
              ))}
            </select>
          )}
        </LabelledField>
      </div>
      <LabelledField
        label="Parts of the product"
        hint="Separated by commas. Agents are stopped by part when a fix there fails."
      >
        {(id) => (
          <input
            id={id}
            value={parts}
            onChange={(event) => setParts(event.target.value)}
            className={FIELD_CLASS}
          />
        )}
      </LabelledField>
      <div>
        <Button
          type="submit"
          size="sm"
          disabled={!ready || action.busy !== null}
          isLoading={action.busy === 'edit'}
        >
          Save details
        </Button>
      </div>
    </form>
  );
}

function JoinForm({ issue, action, send, onDone }: FormProps) {
  const [reference, setReference] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);

  const submit = async () => {
    setLooking(true);
    setProblem(null);
    try {
      const target = await findIssue(reference);
      if (!target || target.id === issue.id) {
        setProblem(target ? 'That is this problem.' : 'No problem has that number.');
        return;
      }
      action.confirm({
        title: `Join ${issue.ref} into ${target.ref}?`,
        description: `Every report moves to “${target.title}” and ${issue.ref} closes. Reopening it later does not bring the reports back.`,
        confirmLabel: 'Join them',
        destructive: true,
        onConfirm: () =>
          send('join', `${issue.ref} is part of ${target.ref} now.`, {
            action: 'merge_into',
            expectedVersion: issue.version,
            targetIssueId: target.id,
          }).then(closeOn(onDone)),
      });
    } catch {
      setProblem('That problem could not be looked up. Try again.');
    } finally {
      setLooking(false);
    }
  };

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (reference.trim()) void submit();
      }}
    >
      <LabelledField label="The problem it is the same as">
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
          disabled={!reference.trim() || action.busy !== null || looking}
          isLoading={looking || action.busy === 'join'}
        >
          Join
        </Button>
      </div>
    </form>
  );
}

function NoteForm({ issue, action, send, onDone }: FormProps) {
  const [note, setNote] = useState('');
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!note.trim()) return;
        void send('note', 'Note added.', {
          action: 'note',
          expectedVersion: issue.version,
          note: note.trim(),
        }).then(closeOn(onDone));
      }}
    >
      <LabelledField label="Note, for staff only">
        {(id) => (
          <textarea
            id={id}
            rows={3}
            value={note}
            maxLength={2_000}
            onChange={(event) => setNote(event.target.value)}
            className={FIELD_CLASS}
          />
        )}
      </LabelledField>
      <div>
        <Button
          type="submit"
          size="sm"
          disabled={!note.trim() || action.busy !== null}
          isLoading={action.busy === 'note'}
        >
          Add note
        </Button>
      </div>
    </form>
  );
}

const FORMS: Readonly<Record<Panel, (props: FormProps) => React.ReactElement>> = {
  status: StatusForm,
  edit: EditForm,
  join: JoinForm,
  note: NoteForm,
};

const STARTABLE: ReadonlySet<ImprovementIssueStatus> = new Set([
  'new',
  'awaiting_investigation',
  'investigating',
  'confirmed',
  'awaiting_reproduction',
  'ready_for_engineering',
  'reopened',
]);

/** Everything a person may do to one problem. The outcome and the questions stay beside the buttons. */
export function ProblemActions({
  issue,
  viewer,
  action,
}: {
  issue: ConsoleIssueDetail;
  viewer: ImprovementViewer;
  action: ConsoleAction;
}) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const send: Send = (label, done, change) =>
    action.run(label, done, () => changeIssue(issue.id, change));

  const start = (task: ImprovementTaskKind) =>
    send(
      `start:${task}`,
      task === 'fix'
        ? 'A fix is queued. A high-risk one waits for the CEO first.'
        : 'An agent looks for the cause as soon as a runner takes it.',
      { action: 'start_task', expectedVersion: issue.version, task },
    );
  const askToFix = () =>
    action.confirm({
      title: `Start a fix for ${issue.ref}?`,
      description:
        'An agent writes the change and opens a pull request, within the spending limit of one task. Merging it is a separate decision.',
      confirmLabel: 'Start the fix',
      onConfirm: () => start('fix'),
    });

  const working = issue.tasks.some((task) => isActiveImprovementTask(task.state));
  const startable = viewer.mayEngineer && !working && STARTABLE.has(issue.status);
  const mine = issue.assigneeUserId === viewer.userId;
  const Form = panel ? FORMS[panel] : null;
  const idle = action.busy === null;

  if (!viewer.mayTriage) return action.outlet;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {startable ? (
          <>
            <Button
              type="button"
              size="sm"
              disabled={!idle}
              isLoading={action.busy === 'start:investigate'}
              onClick={() => void start('investigate')}
            >
              Find the cause
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!idle}
              isLoading={action.busy === 'start:fix'}
              onClick={askToFix}
            >
              Write a fix
            </Button>
          </>
        ) : null}
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!idle}
          isLoading={action.busy === 'assign'}
          onClick={() =>
            void send('assign', mine ? 'It is no longer with you.' : 'It is with you now.', {
              action: 'assign',
              expectedVersion: issue.version,
              assigneeUserId: mine ? null : viewer.userId,
            })
          }
        >
          {mine ? 'Hand it back' : 'Take it'}
        </Button>
        {PANELS.map((name) => (
          <Button
            key={name}
            type="button"
            size="sm"
            variant="outline"
            aria-expanded={panel === name}
            onClick={() => setPanel(panel === name ? null : name)}
          >
            {PANEL_LABEL[name]}
          </Button>
        ))}
      </div>
      {action.outlet}
      {Form ? (
        <div className="max-w-2xl rounded-xl border border-border bg-card p-4">
          <Form
            key={panel}
            issue={issue}
            action={action}
            send={send}
            onDone={() => setPanel(null)}
          />
        </div>
      ) : null}
    </div>
  );
}
