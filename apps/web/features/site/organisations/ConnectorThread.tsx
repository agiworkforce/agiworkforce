'use client';

import { useState } from 'react';
import { AlertCircle, CheckCircle2, ChevronDown, PauseCircle, Play } from 'lucide-react';
import { TOOL_APPROVAL_ACTION_LABELS } from '@agiworkforce/types';
import { siLinear } from 'simple-icons';
import { AppMark } from '@/features/site/components/AppMark';
import styles from './connector-thread.module.css';

type Choice = 'allow' | 'allowForChat' | 'deny';

const APP = 'Linear';
const REQUEST = { title: 'Export stops after the first page', priority: 'High' } as const;
const CHOICES: readonly Choice[] = ['allow', 'allowForChat', 'deny'];
const ENDINGS: Record<Choice, string> = {
  allow: `The issue is in ${APP}.`,
  allowForChat: `The issue is in ${APP}. The next one in this chat will not wait for you.`,
  deny: `Nothing was changed in ${APP}.`,
};

/** A chat that has read from an app and wants to write to it. It waits for whoever is reading. */
export function ConnectorThread() {
  const [choice, setChoice] = useState<Choice | null>(null);

  return (
    <>
      <p className="agi-app-user">File the export bug in {APP}, high priority.</p>
      <div className={`agi-app-reply ${styles['reply']}`}>
        <div className="agi-scene-tool">
          <div className="agi-scene-tool-bar">
            <span className={styles['logo']}>
              <AppMark mark={siLinear} />
            </span>
            <span className="agi-scene-tool-name">{APP}: search issues</span>
            <CheckCircle2 className="agi-scene-icon agi-app-end" aria-label="Done" />
          </div>
        </div>
        <p>There is no issue for it yet. I will create one once you approve the step below.</p>
        <div className="agi-scene-tool">
          <div className="agi-scene-tool-bar">
            <span className={styles['logo']}>
              <AppMark mark={siLinear} />
            </span>
            <span className="agi-scene-tool-name">{APP}: create issue</span>
            <span className="agi-scene-tool-status agi-app-end" role="status">
              {choice === null ? 'Waiting for your approval' : null}
              {choice === 'deny' ? 'You denied this tool.' : null}
              {choice === 'allow' || choice === 'allowForChat' ? 'Done' : null}
            </span>
            {choice === null ? (
              <PauseCircle className="agi-scene-icon" aria-hidden="true" />
            ) : choice === 'deny' ? (
              <AlertCircle className="agi-scene-icon" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="agi-scene-icon" aria-hidden="true" />
            )}
            <ChevronDown className="agi-scene-icon agi-app-quiet" aria-hidden="true" />
          </div>
          <div className="agi-scene-tool-body">
            {choice === null ? (
              <div className={`agi-scene-tool-banner ${styles['banner']}`}>
                <AlertCircle className="agi-scene-icon" aria-hidden="true" />
                <span>This tool requires approval before execution.</span>
                <span className="agi-scene-tool-actions">
                  {CHOICES.map((option, index) => (
                    <button
                      key={option}
                      type="button"
                      className={`agi-scene-btn ${styles['press']}`}
                      data-size="xs"
                      data-ink={index === 0 || undefined}
                      onClick={() => setChoice(option)}
                    >
                      {index === 0 ? (
                        <Play className="agi-scene-tool-play" aria-hidden="true" />
                      ) : null}
                      {TOOL_APPROVAL_ACTION_LABELS[option]}
                    </button>
                  ))}
                </span>
              </div>
            ) : null}
            <div>
              <span className="agi-scene-tool-label">Request</span>
              <pre className={`agi-scene-tool-request ${styles['request']}`}>
                {JSON.stringify(REQUEST, null, 2)}
              </pre>
            </div>
          </div>
        </div>
        {choice === null ? null : (
          <p className={styles['ending']} key={choice}>
            {ENDINGS[choice]}{' '}
            <button type="button" className={styles['again']} onClick={() => setChoice(null)}>
              Ask me again
            </button>
          </p>
        )}
      </div>
    </>
  );
}
