'use client';

import { useState } from 'react';
import type {
  QuickWriteContextRule,
  QuickWritePreferences,
} from '@agiworkforce/local-runtime-contract';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@agiworkforce/ui';
import {
  DESKTOP_SETTINGS_BUTTON_CLASS,
  DesktopSettingsEmpty,
  DesktopSettingsRow,
} from './DesktopSettingsRow';

const OPEN_LABEL = 'Manage';
const OPEN_ARIA = 'Manage answers about reading windows';
const TITLE = 'Reading windows';
const DESCRIPTION =
  'What you answered when Quick Write asked to read a window. Remove an answer and it asks again.';
const NEVER_NOTE = 'Reading windows is set to Never, so these answers are not used.';
const EMPTY = 'None yet. Quick Write asks the first time it needs each app or site.';
const REMOVE_LABEL = 'Remove';
const NEVER_LABEL = 'Change to Never';

const KIND_LABELS: Record<QuickWriteContextRule['kind'], string> = { app: 'App', site: 'Site' };

function sameSubject(left: QuickWriteContextRule, right: QuickWriteContextRule): boolean {
  return left.kind === right.kind && left.subject === right.subject;
}

export function QuickWriteAnswersDialog({
  preferences,
  failure,
  onEdit,
}: {
  preferences: QuickWritePreferences;
  failure: string | null;
  onEdit: (change: (current: QuickWritePreferences) => QuickWritePreferences) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const { contextRules, windowText } = preferences;

  const remove = (rule: QuickWriteContextRule) =>
    void onEdit((current) => ({
      ...current,
      contextRules: current.contextRules.filter((known) => !sameSubject(known, rule)),
    }));
  const refuse = (rule: QuickWriteContextRule) =>
    void onEdit((current) => ({
      ...current,
      contextRules: current.contextRules.map((known) =>
        sameSubject(known, rule) ? { ...known, allow: false } : known,
      ),
    }));

  return (
    <>
      <button
        type="button"
        className={DESKTOP_SETTINGS_BUTTON_CLASS}
        aria-label={OPEN_ARIA}
        onClick={() => setOpen(true)}
      >
        {OPEN_LABEL}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{TITLE}</DialogTitle>
            <DialogDescription>{DESCRIPTION}</DialogDescription>
          </DialogHeader>
          {windowText === 'never' && contextRules.length > 0 && (
            <p className="text-sm text-[var(--text-3)]">{NEVER_NOTE}</p>
          )}
          {failure !== null && (
            <p className="text-sm text-[var(--settings-destructive-text)]" role="alert">
              {failure}
            </p>
          )}
          <div className="flex flex-col">
            {contextRules.length === 0 ? (
              <DesktopSettingsEmpty>{EMPTY}</DesktopSettingsEmpty>
            ) : (
              contextRules.map((rule) => (
                <DesktopSettingsRow
                  key={`${rule.kind}:${rule.subject}`}
                  label={rule.label}
                  hint={`${KIND_LABELS[rule.kind]}, ${rule.allow ? 'always read' : 'never read'}`}
                >
                  <span className="flex shrink-0 gap-2">
                    {rule.allow && (
                      <button
                        type="button"
                        className={DESKTOP_SETTINGS_BUTTON_CLASS}
                        aria-label={`${NEVER_LABEL}: ${rule.label}`}
                        onClick={() => refuse(rule)}
                      >
                        {NEVER_LABEL}
                      </button>
                    )}
                    <button
                      type="button"
                      className={DESKTOP_SETTINGS_BUTTON_CLASS}
                      aria-label={`${REMOVE_LABEL}: ${rule.label}`}
                      onClick={() => remove(rule)}
                    >
                      {REMOVE_LABEL}
                    </button>
                  </span>
                </DesktopSettingsRow>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
