'use client';

import { useState } from 'react';
import { Check } from 'lucide-react';
import { Spinner, useConfirmAction } from '@agiworkforce/ui';
import type {
  SupportActionFact,
  SupportActionOutcome,
  SupportActionProposal,
  SupportOfferedAction,
} from '@agiworkforce/cloud-contracts/support';
import { describeSupportFailure, issueSupportAction } from '../lib/conversation-client';
import { confirmAction, runPostFollowUp, type SupportStepUpRunner } from '../lib/support-client';
import { supportSignInHref } from '../lib/sign-in-return';
import styles from './Messenger.module.css';

type CardState =
  | { phase: 'offered' }
  | { phase: 'opening' }
  | { phase: 'confirming'; proposal: SupportActionProposal }
  | { phase: 'running'; proposal: SupportActionProposal }
  | { phase: 'done'; outcome: SupportActionOutcome }
  | {
      phase: 'unavailable';
      message: string;
      control: { label: string; href: string } | null;
      signIn: boolean;
    };

function Facts({ facts }: { facts: readonly SupportActionFact[] }) {
  if (facts.length === 0) return null;
  return (
    <dl className={styles['facts']}>
      {facts.map((fact) => (
        <div key={fact.label} className={styles['factRow']}>
          <dt>{fact.label}</dt>
          <dd>{fact.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Outcome({
  outcome,
  onAskAgain,
}: {
  outcome: SupportActionOutcome;
  onAskAgain: () => void;
}) {
  const [followUpError, setFollowUpError] = useState<string | null>(null);
  if (outcome.kind !== 'ok') {
    return (
      <div role="alert" className={styles['field']}>
        <p className={styles['errorText']}>{outcome.message}</p>
        <div className={styles['actionsRow']}>
          <button type="button" className={styles['secondaryButton']} onClick={onAskAgain}>
            Ask again
          </button>
        </div>
      </div>
    );
  }
  const { followUp, secret } = outcome;
  // The thread's own event (refund_update, action_completed) records what
  // happened; the card only settles, so the outcome is said once.
  return (
    <div role="status" className={styles['field']}>
      <p className={styles['settled']}>
        <Check aria-hidden="true" width={16} height={16} />
        Done
      </p>
      {secret ? (
        <div className={styles['field']}>
          <span className={styles['fieldLabel']}>{secret.label}</span>
          <code className={styles['secret']}>{secret.value}</code>
        </div>
      ) : null}
      {followUp?.mode === 'link' ? (
        <a className={styles['textButton']} href={followUp.href}>
          {followUp.label}
        </a>
      ) : null}
      {followUp?.mode === 'post' ? (
        <button
          type="button"
          className={styles['secondaryButton']}
          onClick={() => {
            void runPostFollowUp(followUp.path).then((result) => {
              if ('url' in result) window.location.assign(result.url);
              else setFollowUpError(result.error);
            });
          }}
        >
          {followUp.label}
        </button>
      ) : null}
      {followUpError ? <p className={styles['errorText']}>{followUpError}</p> : null}
    </div>
  );
}

function isExpired(expiresAt: string | null): boolean {
  if (!expiresAt) return false;
  const at = Date.parse(expiresAt);
  return Number.isFinite(at) && at <= Date.now();
}

/**
 * An action or refund the assistant prepared. Nothing runs from the stored
 * card: opening it asks the server for a fresh, single-use confirmation with
 * the consequences recomputed, and only that confirmation can be executed.
 */
export function MessengerActionCard({
  action,
  conversationId,
  signedIn,
  withStepUp,
  onAskAgain,
}: {
  action: SupportOfferedAction;
  conversationId: string | null;
  signedIn: boolean;
  withStepUp: SupportStepUpRunner | null;
  onAskAgain: (title: string) => void;
}) {
  const [state, setState] = useState<CardState>({ phase: 'offered' });
  const { confirm: confirmIrreversible, dialog: confirmDialog } = useConfirmAction();
  const expired = isExpired(action.expiresAt);

  const open = () => {
    if (!conversationId) return;
    setState({ phase: 'opening' });
    void issueSupportAction(conversationId, action.proposalId).then((result) => {
      if (result.ok && result.data.proposal.confirmationToken) {
        setState({ phase: 'confirming', proposal: result.data.proposal });
        return;
      }
      if (result.ok) {
        setState({
          phase: 'unavailable',
          message: 'This can no longer be done from here.',
          control: null,
          signIn: false,
        });
        return;
      }
      const { failure } = result;
      setState({
        phase: 'unavailable',
        message:
          failure.kind === 'unauthorized'
            ? 'Sign in to do this from your account.'
            : failure.kind === 'rate_limited'
              ? 'Too many attempts just now. Try again shortly.'
              : describeSupportFailure(failure),
        control: failure.kind === 'conflict' ? (failure.control ?? null) : null,
        signIn: failure.kind === 'unauthorized',
      });
    });
  };

  const execute = (proposal: SupportActionProposal) => {
    const token = proposal.confirmationToken;
    if (!token) return;
    setState({ phase: 'running', proposal });
    return confirmAction(proposal.proposalId, token, withStepUp).then((outcome) => {
      setState({ phase: 'done', outcome });
    });
  };

  // A change that cannot be undone asks once more, naming what it does.
  const confirm = (proposal: SupportActionProposal) => {
    if (proposal.reversible) {
      void execute(proposal);
      return;
    }
    confirmIrreversible({
      title: proposal.title,
      description: [proposal.summary, ...proposal.effects].join(' '),
      confirmLabel: proposal.title,
      destructive: true,
      onConfirm: () => execute(proposal),
    });
  };

  const proposal =
    state.phase === 'confirming' || state.phase === 'running' ? state.proposal : null;
  const title = proposal?.title ?? action.title;
  const summary = proposal?.summary ?? action.summary;
  const effects = proposal?.effects ?? action.effects;
  const facts = proposal?.facts ?? action.facts;
  const reversible = proposal?.reversible ?? action.reversible;

  return (
    <section
      className={styles['actionCard']}
      aria-label={title}
      data-support-action={action.actionId}
    >
      <h3>{title}</h3>
      <p>{summary}</p>
      {effects.length > 0 ? (
        <ul className={styles['effects']}>
          {effects.map((effect) => (
            <li key={effect}>{effect}</li>
          ))}
        </ul>
      ) : null}
      <Facts facts={facts} />
      {proposal && !reversible ? (
        <p className={styles['caseLabel']}>This cannot be undone once it runs.</p>
      ) : null}

      {state.phase === 'offered' ? (
        expired ? (
          <p>This offer has expired. Ask the assistant again for a new one.</p>
        ) : signedIn ? (
          <div className={styles['actionsRow']}>
            <button type="button" className={styles['primaryButton']} onClick={open}>
              Review and confirm
            </button>
          </div>
        ) : (
          <p>
            <a className={styles['textButton']} href={supportSignInHref(conversationId)}>
              Sign in
            </a>{' '}
            to do this from your account.
          </p>
        )
      ) : null}

      {state.phase === 'opening' ? (
        <div className={styles['handledBy']} role="status">
          <Spinner size="sm" aria-hidden="true" />
          Checking it against your account
        </div>
      ) : null}

      {state.phase === 'confirming' || state.phase === 'running' ? (
        <div className={styles['actionsRow']}>
          <button
            type="button"
            className={styles['primaryButton']}
            disabled={state.phase === 'running'}
            onClick={() => {
              if (state.phase === 'confirming') confirm(state.proposal);
            }}
          >
            {state.phase === 'running' ? <Spinner size="sm" aria-hidden="true" /> : null}
            {state.phase === 'running' ? 'Working on it' : `Confirm: ${title}`}
          </button>
          <button
            type="button"
            className={styles['secondaryButton']}
            disabled={state.phase === 'running'}
            onClick={() => {
              setState({ phase: 'offered' });
            }}
          >
            Not now
          </button>
        </div>
      ) : null}

      {state.phase === 'done' ? (
        <Outcome
          outcome={state.outcome}
          onAskAgain={() => {
            onAskAgain(action.title);
          }}
        />
      ) : null}
      {state.phase === 'unavailable' ? (
        <div role="alert" className={styles['field']}>
          <p className={styles['errorText']}>{state.message}</p>
          <div className={styles['actionsRow']}>
            {state.signIn ? (
              <a className={styles['secondaryButton']} href={supportSignInHref(conversationId)}>
                Sign in
              </a>
            ) : (
              <button
                type="button"
                className={styles['secondaryButton']}
                onClick={() => {
                  onAskAgain(action.title);
                }}
              >
                Ask again
              </button>
            )}
            {state.control ? (
              <a className={styles['textButton']} href={state.control.href}>
                {state.control.label}
              </a>
            ) : null}
          </div>
        </div>
      ) : null}
      {confirmDialog}
    </section>
  );
}
