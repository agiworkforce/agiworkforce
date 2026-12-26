'use client';

import { startTransition, useEffect, useId, useRef, useState } from 'react';
import { ViewTransition } from '@/features/site/components/view-transition';
import {
  ArrowUp,
  AudioLines,
  Check,
  ChevronDown,
  Mic,
  Palette,
  Plus,
  RotateCcw,
} from 'lucide-react';
import {
  AppSidebar,
  NewChatGreeting,
  PreviewRoot,
  TrafficLights,
  WEB_CHATS,
  WebThread,
} from '@/features/marketing/components/app-preview/AppPreviews';
import { CompanyMark } from '@/features/site/components/CompanyMark';
import styles from './live-window.module.css';

export interface LiveModel {
  id: string;
  name: string;
  developer: string;
  developerId: string;
  context: string;
  price: string;
  plans: string;
}

/** The choice that leaves the model to the router. The authored answer only ever runs on it. */
export const AUTO_ID = 'auto';

export interface LiveModelGroup {
  id: string;
  label: string;
  models: readonly LiveModel[];
}

const TOUR_START_MS = 1900;
const TOUR_STEP_MS = 1100;

function reducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * The product window on the home page, working in miniature. The question and the answer are an
 * authored example, so sending it always returns to Auto: no answer is credited to a named model
 * that did not write it. The models, their limits, prices and plans are the catalog's.
 */
export function LiveWindow({
  groups,
  tour,
  question,
  label,
}: {
  groups: readonly LiveModelGroup[];
  /** Models the window steps through once on arrival, ending on the last. */
  tour: readonly string[];
  question: string;
  label: string;
}) {
  const name = useId();
  const models = groups.flatMap((group) => group.models);
  const [selected, setSelected] = useState(tour[0] ?? models[0]?.id ?? '');
  const [menu, setMenu] = useState<'arrival' | 'open' | 'closed'>('arrival');
  const [answered, setAnswered] = useState(false);
  const touched = useRef(false);
  const list = useRef<HTMLDivElement>(null);
  const model = models.find((entry) => entry.id === selected) ?? models[0];

  useEffect(() => {
    if (reducedMotion()) return;
    const timers = tour.slice(1).map((id, index) =>
      window.setTimeout(
        () => {
          if (!touched.current) setSelected(id);
        },
        TOUR_START_MS + index * TOUR_STEP_MS,
      ),
    );
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [tour]);

  useEffect(() => {
    const row = list.current?.querySelector<HTMLElement>('[data-selected]');
    const box = list.current;
    if (!row || !box) return;
    const top = row.offsetTop - box.clientHeight / 2 + row.clientHeight / 2;
    box.scrollTo({ top, behavior: reducedMotion() ? 'auto' : 'smooth' });
  }, [selected]);

  if (!model) return null;

  const pick = (id: string) => {
    touched.current = true;
    startTransition(() => {
      setSelected(id);
      if (id !== AUTO_ID) setAnswered(false);
    });
  };

  const answer = (next: boolean) => {
    touched.current = true;
    startTransition(() => {
      setAnswered(next);
      if (next) setSelected(AUTO_ID);
      setMenu(next ? 'closed' : 'open');
    });
  };

  const picker = (
    <div className={styles['picker']} data-menu={menu}>
      <button
        type="button"
        className={styles['chip']}
        aria-expanded={menu !== 'closed'}
        aria-controls={`${name}-menu`}
        aria-label={`Model: ${model.name}`}
        onClick={() => {
          touched.current = true;
          setMenu(menu === 'closed' ? 'open' : 'closed');
        }}
      >
        <CompanyMark
          key={model.developerId}
          company={model.developerId}
          className={styles['chipMark']}
        />
        <span className={styles['chipName']} key={model.id}>
          {model.name}
        </span>
        <ChevronDown className="agi-app-icon agi-app-icon--sm" aria-hidden="true" />
      </button>
    </div>
  );

  const menuPanel = (
    <div
      id={`${name}-menu`}
      ref={list}
      className={styles['menu']}
      data-menu={menu}
      data-answered={answered || undefined}
      role="radiogroup"
      aria-label="Model"
    >
      {groups.map((group) => (
        <div key={group.id} className={styles['menuGroup']}>
          <p className={styles['menuLabel']}>{group.label}</p>
          {group.models.map((entry) => (
            <label
              key={entry.id}
              className={styles['row']}
              data-selected={entry.id === model.id || undefined}
            >
              <input
                type="radio"
                name={name}
                value={entry.id}
                checked={entry.id === model.id}
                onChange={() => pick(entry.id)}
              />
              <CompanyMark company={entry.developerId} className={styles['rowMark']} />
              <span className={styles['rowName']}>{entry.name}</span>
              <span className={styles['rowBy']}>{entry.developer}</span>
              <span className={styles['rowContext']}>{entry.context}</span>
              <Check className={styles['tick']} aria-hidden="true" />
            </label>
          ))}
        </div>
      ))}
    </div>
  );

  const composer = (
    <ViewTransition name="home-composer" share="home-composer" default="none">
      <div className={`agi-app-composer ${styles['composer']}`}>
        {answered ? (
          <span className="agi-app-placeholder">Ask a follow-up</span>
        ) : (
          <span className={`agi-app-draft ${styles['typed']}`}>{question}</span>
        )}
        <div className="agi-app-composer-row">
          <div className="agi-app-composer-modes" aria-hidden="true">
            <Plus className="agi-app-icon agi-app-icon--lg" />
          </div>
          <div className="agi-app-composer-controls">
            <span className="agi-app-style" aria-hidden="true">
              <Palette className="agi-app-icon" />
              Style
            </span>
            {picker}
            <Mic className={`agi-app-icon agi-app-icon--lg ${styles['mic']}`} aria-hidden="true" />
            {answered ? (
              <span className="agi-app-send" aria-hidden="true">
                <AudioLines className="agi-app-icon" />
              </span>
            ) : (
              <button
                type="button"
                className={styles['send']}
                aria-label="Show the example answer"
                onClick={() => answer(true)}
              >
                <ArrowUp aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>
    </ViewTransition>
  );

  return (
    <div className={styles['live']}>
      <PreviewRoot kind="web" label={label} className={styles['frame']} operable>
        <div className="agi-app-chrome" aria-hidden="true">
          <TrafficLights />
          <span className="agi-app-url">agiworkforce.com/chat</span>
        </div>
        <div className="agi-app-shell">
          <div className={styles['side']} aria-hidden="true">
            <AppSidebar chats={WEB_CHATS} sessionActive={answered} />
          </div>
          <div className={`agi-app-main ${styles['main']}`} data-answered={answered || undefined}>
            {answered ? (
              <div className={styles['thread']}>
                <WebThread />
                <div className={styles['receipt']} aria-live="polite">
                  Sent on <strong>Auto</strong>. In the web app, each answer names the model that
                  wrote it, except in Research.
                  <button type="button" className={styles['again']} onClick={() => answer(false)}>
                    <RotateCcw aria-hidden="true" />
                    Ask again
                  </button>
                </div>
              </div>
            ) : (
              <div className={styles['greeting']} aria-hidden="true">
                <NewChatGreeting />
              </div>
            )}
            {composer}
          </div>
        </div>
      </PreviewRoot>
      {menuPanel}
      <div className={styles['facts']} data-hidden={answered || undefined} aria-live="polite">
        <p key={model.id} className={styles['factsName']}>
          <CompanyMark company={model.developerId} size={20} className={styles['factsMark']} />
          {model.name}
          <span>{model.id === AUTO_ID ? 'Picks a model for each request' : model.developer}</span>
        </p>
        {model.id === AUTO_ID ? null : (
          <dl key={`${model.id}-facts`}>
            <div>
              <dt>Context</dt>
              <dd>{model.context}</dd>
            </div>
            <div>
              <dt>Per 1M tokens</dt>
              <dd>{model.price}</dd>
            </div>
            <div>
              <dt>Included in</dt>
              <dd>{model.plans}</dd>
            </div>
          </dl>
        )}
      </div>
    </div>
  );
}
