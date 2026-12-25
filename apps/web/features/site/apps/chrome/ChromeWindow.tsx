'use client';

import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  Clock,
  FilePen,
  Globe,
  Lock,
  MoreVertical,
  PanelRight,
  Pin,
  Plus,
  Puzzle,
  RotateCw,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { AgiMark } from '@shared/components/agi/AgiMark';
import {
  PreviewRoot,
  TrafficLights,
} from '@/features/marketing/components/app-preview/AppPreviews';
import { useSeen } from '@/features/site/components/useSeen';
import styles from './chrome-window.module.css';

const PAGE = {
  title: 'Travel and expense policy',
  address: 'handbook.example.com/travel-expenses',
  site: 'Employee handbook',
  nav: ['Policies', 'Benefits', 'IT help', 'People'],
  facts: [
    { figure: '14 days', text: 'Book flights and hotels in the travel portal this far ahead.' },
    { figure: '$220', text: 'For a hotel night in a major city. Up to $160 elsewhere.' },
    { figure: '$70', text: 'For meals on each day of travel. Alcohol is not reimbursed.' },
    { figure: '30 days', text: 'To send your claim, with a receipt for anything over $25.' },
  ],
} as const;

interface Answer {
  ask: string;
  lines: readonly { lead: string; text: string }[];
}

/** Both answers restate the example page beside them and nothing else. */
const ANSWERS: readonly [Answer, Answer] = [
  {
    ask: 'Summarize this page',
    lines: [
      {
        lead: 'Booking:',
        text: 'Use the travel portal at least 14 days ahead. Economy for flights under 6 hours, premium economy for longer ones.',
      },
      { lead: 'Hotels:', text: 'Up to $220 a night in major cities and $160 elsewhere.' },
      { lead: 'Meals:', text: 'Up to $70 a day while travelling. Alcohol is not reimbursed.' },
      { lead: 'Claims:', text: 'Submit within 30 days, with a receipt for anything over $25.' },
    ],
  },
  {
    ask: 'What do I need to know before booking a flight for a work trip?',
    lines: [
      { lead: 'Book early.', text: 'Use the travel portal at least 14 days before departure.' },
      {
        lead: 'Pick the right cabin.',
        text: 'Fly economy on flights under six hours. Premium economy is allowed on longer flights.',
      },
      { lead: 'Check exceptions first.', text: 'Anything outside these rules needs your manager.' },
    ],
  },
];

function Handbook() {
  return (
    <div className={styles['page']} aria-hidden="true">
      <div className={styles['site']}>
        <b>{PAGE.site}</b>
        {PAGE.nav.map((item) => (
          <span key={item}>{item}</span>
        ))}
      </div>
      <div className={styles['article']}>
        <strong>{PAGE.title}</strong>
        <p className={styles['intro']}>
          What the company pays for on a work trip, and how to claim it.
        </p>
        <ul className={styles['facts']}>
          {PAGE.facts.map((fact) => (
            <li key={fact.figure}>
              <b>{fact.figure}</b>
              {fact.text}
            </li>
          ))}
        </ul>
        <div className={styles['rules']}>
          <p>
            <b>Flights</b>
            Economy on flights shorter than 6 hours. Premium economy is allowed on longer ones.
          </p>
          <p>
            <b>Exceptions</b>
            If you need something outside these rules, ask your manager before you book.
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * Chrome with a page open and the side panel beside it. The toolbar button opens and closes the
 * panel, and a question reads the page only once it is asked, the way the extension does.
 */
export function ChromeWindow({ label }: { label: string }) {
  const [ref, seen] = useSeen<HTMLDivElement>(0.3);
  const [choice, setChoice] = useState<boolean | null>(null);
  const [asked, setAsked] = useState<Answer | null>(null);
  const open = choice ?? seen;

  return (
    <div ref={ref} className={styles['chrome']} data-open={open || undefined}>
      <PreviewRoot kind="chrome" label={label} operable>
        <div className="agi-app-tabstrip" aria-hidden="true">
          <TrafficLights />
          <span className="agi-app-tab">
            <Globe className="agi-app-icon agi-app-icon--sm" />
            <span className={styles['tabName']}>{PAGE.title}</span>
          </span>
          <Plus className="agi-app-icon agi-app-quiet" />
        </div>
        <div className="agi-app-toolbar">
          <ArrowLeft className="agi-app-icon" aria-hidden="true" />
          <ArrowRight className="agi-app-icon agi-app-quiet" aria-hidden="true" />
          <RotateCw className="agi-app-icon" aria-hidden="true" />
          <span className="agi-app-omnibox" aria-hidden="true">
            <Lock className="agi-app-icon agi-app-icon--sm" />
            <span className={styles['tabName']}>{PAGE.address}</span>
            <Star className="agi-app-icon agi-app-icon--sm agi-app-end" />
          </span>
          <button
            type="button"
            className={styles['pinned']}
            aria-expanded={open}
            aria-label={`${PRODUCT_NAMES.extension}, side panel`}
            onClick={() => setChoice(!open)}
          >
            <AgiMark className="agi-app-mark" />
          </button>
          <Puzzle className="agi-app-icon" aria-hidden="true" />
          <PanelRight className={`agi-app-icon ${styles['wide']}`} aria-hidden="true" />
        </div>
        <div className={styles['browser']}>
          <Handbook />
          {open ? (
            <div
              className={styles['panel']}
              role="group"
              aria-label={`${PRODUCT_NAMES.extension} side panel`}
            >
              <div className={styles['panelName']}>
                <AgiMark className="agi-app-mark agi-app-mark--sm" />
                <span>{PRODUCT_NAMES.extension}</span>
                <Pin className="agi-app-icon agi-app-icon--sm agi-app-end" aria-hidden="true" />
                <button type="button" aria-label="Close the panel" onClick={() => setChoice(false)}>
                  <X className="agi-app-icon" aria-hidden="true" />
                </button>
              </div>
              <div className={styles['panelTools']} aria-hidden="true">
                <Clock className="agi-app-icon" />
                <FilePen className="agi-app-icon" />
                <MoreVertical className="agi-app-icon" />
              </div>
              <div className={styles['talk']} aria-live="polite">
                {asked ? (
                  <div key={asked.ask} className={styles['turn']}>
                    <span className={styles['read']}>
                      <Globe className="agi-app-icon agi-app-icon--sm" aria-hidden="true" />
                      {PAGE.title}
                    </span>
                    <p className={styles['ask']}>{asked.ask}</p>
                    <ul className={styles['answer']}>
                      {asked.lines.map((line) => (
                        <li key={line.lead}>
                          <b>{line.lead}</b> {line.text}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <AgiMark className={styles['resting']} />
                )}
              </div>
              <div className={styles['asks']}>
                {ANSWERS.filter((answer) => answer !== asked).map((answer) => (
                  <button key={answer.ask} type="button" onClick={() => setAsked(answer)}>
                    {answer.ask}
                  </button>
                ))}
              </div>
              <div className="agi-app-panel-composer" aria-hidden="true">
                <span className="agi-app-panel-placeholder">How can I help you today?</span>
                <div className="agi-app-panel-bar">
                  <Plus className="agi-app-icon agi-app-icon--lg" />
                  <Sparkles className="agi-app-icon" />
                  <span className="agi-app-panel-model agi-app-end">
                    <AgiMark className="agi-app-mark agi-app-mark--sm" />
                    Auto
                    <ChevronDown className="agi-app-icon agi-app-icon--sm" />
                  </span>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </PreviewRoot>
    </div>
  );
}
