'use client';

import { useId, useState, type ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { PhoneAppPreview } from '@/features/marketing/components/app-preview/AppPreviews';
import { Window } from '@/features/site/components/Window';
import styles from './phone-tour.module.css';

type Screen = 'local' | 'asks' | 'drawer' | 'cloud';

export interface PhoneStory {
  screen: Exclude<Screen, 'cloud'>;
  name: string;
  tagline: string;
  body: string;
  capabilities: readonly string[];
  status: string;
}

/** What the app asks before a file leaves the phone, in its own words. */
const UPLOAD_QUESTION = {
  title: 'Send files to AGI Cloud?',
  body: '"trip-notes.pdf" will be uploaded to AGI Cloud to process your message. Files leave this device.',
  no: 'Cancel',
  yes: 'Upload & Send',
} as const;

/**
 * The phone in the middle of its page. A story opened beside it changes what the phone shows, and
 * the phone's own menu and its Local and Cloud switch work.
 */
export function PhoneTour({
  words,
  phoneLabel,
  title,
  lead,
  stories,
}: {
  words: ReactNode;
  phoneLabel: string;
  title: string;
  lead: string;
  stories: readonly PhoneStory[];
}) {
  const id = useId();
  const [screen, setScreen] = useState<Screen>(stories[0]?.screen ?? 'local');
  const [opened, setOpened] = useState<string | null>(stories[0]?.name ?? null);

  const answer = (next: Screen) => {
    setScreen(next);
    setOpened(stories.find((story) => story.screen === next)?.name ?? null);
  };

  return (
    <div className={styles['tour']}>
      <div className={styles['words']}>{words}</div>

      <div className={styles['phone']} data-screen={screen}>
        <Window kind="phone" shared>
          <PhoneAppPreview
            label={phoneLabel}
            mode={screen === 'cloud' ? 'cloud' : 'local'}
            drawerOpen={screen === 'drawer'}
          >
            {screen === 'asks' ? (
              <div className={styles['question']}>
                <div>
                  <b>{UPLOAD_QUESTION.title}</b>
                  <p>{UPLOAD_QUESTION.body}</p>
                  <span>
                    <span>{UPLOAD_QUESTION.no}</span>
                    <span>{UPLOAD_QUESTION.yes}</span>
                  </span>
                </div>
              </div>
            ) : null}
          </PhoneAppPreview>
        </Window>
        {screen === 'asks' ? (
          <div className={styles['answers']}>
            <button type="button" onClick={() => answer('local')}>
              <span className="sr-only">{UPLOAD_QUESTION.no}</span>
            </button>
            <button type="button" onClick={() => answer('cloud')}>
              <span className="sr-only">{UPLOAD_QUESTION.yes}</span>
            </button>
          </div>
        ) : screen === 'drawer' ? (
          <button type="button" className={styles['scrim']} onClick={() => answer('local')}>
            <span className="sr-only">Close the menu on the phone</span>
          </button>
        ) : (
          <>
            <button type="button" className={styles['menu']} onClick={() => answer('drawer')}>
              <span className="sr-only">Open the menu on the phone</span>
            </button>
            <fieldset className={styles['mode']}>
              <legend className="sr-only">Where the phone answers</legend>
              {(['local', 'cloud'] as const).map((mode) => (
                <label key={mode}>
                  <input
                    type="radio"
                    name={`${id}-mode`}
                    checked={screen === mode}
                    onChange={() => answer(mode)}
                  />
                  <span className="sr-only">{mode === 'local' ? 'Local' : 'Cloud'}</span>
                </label>
              ))}
            </fieldset>
          </>
        )}
      </div>

      <section className={styles['stories']} aria-labelledby={`${id}-title`}>
        <h2 className="s-h3" id={`${id}-title`}>
          {title}
        </h2>
        <p className="s-small">{lead}</p>
        <div className={styles['list']}>
          {stories.map((story) => (
            <details
              key={story.name}
              name={`${id}-story`}
              open={opened === story.name}
              onToggle={(event) => {
                if (!event.currentTarget.open || opened === story.name) return;
                setOpened(story.name);
                setScreen(story.screen);
              }}
            >
              <summary>
                <h3>{story.name}</h3>
                <Plus aria-hidden="true" strokeWidth={1.75} />
              </summary>
              <div>
                <p>
                  <b>{story.tagline}</b> {story.body}
                </p>
                <ul>
                  {story.capabilities.map((capability) => (
                    <li key={capability}>{capability}</li>
                  ))}
                </ul>
                <p className="s-chip">{story.status}</p>
              </div>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
