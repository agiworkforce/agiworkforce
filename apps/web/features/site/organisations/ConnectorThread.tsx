'use client';

import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { TOOL_APPROVAL_ACTION_LABELS } from '@agiworkforce/types';
import {
  SceneQuestion,
  SceneWaitingStep,
} from '@/features/marketing/components/app-preview/SceneQuestion';
import styles from './connector-thread.module.css';

type Choice = 'deny' | 'allow';

const APP = 'Linear';
const STEP = `Create issue in ${APP}`;
const REQUEST = { title: 'Export stops after the first page', priority: 'High' } as const;
const CHOICES: readonly Choice[] = ['deny', 'allow'];
const ENDINGS: Record<Choice, string> = {
  allow: `The issue is in ${APP}.`,
  deny: `Nothing was changed in ${APP}.`,
};

/** A chat that has read from an app and wants to write to it. It waits for whoever is reading. */
export function ConnectorThread({ reason }: { reason: string }) {
  const [choice, setChoice] = useState<Choice | null>(null);

  return (
    <>
      <div className="agi-app-thread">
        <p className="agi-app-user">File the export bug in {APP}, high priority.</p>
        <div className={`agi-app-reply ${styles['reply']}`}>
          <span className="agi-app-toolline">
            Searched issues in {APP}
            <ChevronRight className="agi-app-icon" />
          </span>
          <p>There is no issue for it yet. I will create one once you approve the step below.</p>
          <div role="status">
            {choice === null ? (
              <SceneWaitingStep label={STEP} />
            ) : (
              <p className={styles['ending']} key={choice}>
                {ENDINGS[choice]}{' '}
                <button type="button" className={styles['again']} onClick={() => setChoice(null)}>
                  Ask me again
                </button>
              </p>
            )}
          </div>
        </div>
      </div>
      {choice === null ? (
        <SceneQuestion
          label={STEP}
          reason={reason}
          change={REQUEST}
          answers={CHOICES.map((option) => (
            <button
              key={option}
              type="button"
              className={`agi-scene-btn ${styles['press']}`}
              data-size="md"
              data-allow={option === 'allow' || undefined}
              onClick={() => setChoice(option)}
            >
              {TOOL_APPROVAL_ACTION_LABELS[option]}
            </button>
          ))}
        />
      ) : null}
    </>
  );
}
