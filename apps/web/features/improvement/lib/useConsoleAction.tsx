'use client';

import { useCallback, useState, type ReactElement } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useConfirmAction, type ConfirmActionRequest } from '@agiworkforce/ui';

import { isStepUpCancelled } from '@/features/auth/step-up-fetch';
import { useStepUp, type UseStepUp } from '@/features/settings/hooks/useStepUp';
import { toUserMessage } from '@/lib/user-error-message';

import { IMPROVEMENT_KEY } from './queries';

export interface ConsoleAction {
  /** The label of the action under way, or null. */
  busy: string | null;
  /** Runs one write, then reads everything again: a refusal usually means the page was old. */
  run: (
    label: string,
    done: string,
    write: (withStepUp: UseStepUp['withStepUp']) => Promise<unknown>,
  ) => Promise<boolean>;
  confirm: (request: ConfirmActionRequest) => void;
  /** The dialogs and the outcome line. Rendered beside the controls that use the action. */
  outlet: ReactElement;
}

/** One write at a time from one part of the console, with its question, its proof and its outcome. */
export function useConsoleAction(): ConsoleAction {
  const client = useQueryClient();
  const { confirm, dialog } = useConfirmAction();
  const { withStepUp, dialog: stepUpDialog } = useStepUp();
  const [busy, setBusy] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<{ failed: boolean; text: string } | null>(null);

  const run = useCallback<ConsoleAction['run']>(
    async (label, done, write) => {
      setBusy(label);
      setOutcome(null);
      try {
        await write(withStepUp);
        setOutcome({ failed: false, text: done });
        return true;
      } catch (error) {
        setOutcome(
          isStepUpCancelled(error)
            ? { failed: false, text: 'Nothing was changed: the identity check was closed.' }
            : { failed: true, text: toUserMessage(error, 'Nothing was changed. Try again.') },
        );
        return false;
      } finally {
        setBusy(null);
        await client.invalidateQueries({ queryKey: IMPROVEMENT_KEY });
      }
    },
    [client, withStepUp],
  );

  return {
    busy,
    run,
    confirm,
    outlet: (
      <>
        {dialog}
        {stepUpDialog}
        {outcome ? (
          <p
            role={outcome.failed ? 'alert' : 'status'}
            className={`text-sm ${outcome.failed ? 'text-destructive-text' : 'text-muted-foreground'}`}
          >
            {outcome.text}
          </p>
        ) : null}
      </>
    ),
  };
}
