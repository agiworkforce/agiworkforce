'use client';

import { useState } from 'react';
import Image from 'next/image';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  ChevronDown,
  Ellipsis,
  Globe,
  Heart,
  History,
  Languages,
  Lightbulb,
  ListChecks,
  Lock,
  MapPin,
  PanelRight,
  Pin,
  Plus,
  Puzzle,
  RotateCw,
  Shield,
  SquarePen,
  Star,
  TextAlignStart,
  UserRound,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import garden from '@agiworkforce/design-tokens/example-stays/garden.webp';
import loft from '@agiworkforce/design-tokens/example-stays/loft.webp';
import river from '@agiworkforce/design-tokens/example-stays/river.webp';
import terrace from '@agiworkforce/design-tokens/example-stays/terrace.webp';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { AgiMark } from '@shared/components/agi/AgiMark';
import {
  PreviewRoot,
  TrafficLights,
} from '@/features/marketing/components/app-preview/AppPreviews';
import { useSeen } from '@/features/site/components/useSeen';
import styles from './chrome-window.module.css';

const PAGE = {
  title: 'Stays in Lisbon, March 12 to 16',
  host: 'stays.example.com',
  address: 'stays.example.com/lisbon',
  site: 'Lisbon Stays',
  nav: ['Places', 'Map', 'Trips'],
  stays: [
    {
      picture: river,
      name: 'Casa do Rio',
      price: 164,
      place: 'Cais do Sodré, on the river',
      facts: 'Breakfast included, balcony',
    },
    {
      picture: garden,
      name: 'Jardim House',
      price: 189,
      place: 'Príncipe Real, by the park',
      facts: 'Pool, breakfast $14',
    },
    {
      picture: terrace,
      name: 'Alfama Terrace',
      price: 128,
      place: 'Alfama, on the hill',
      facts: 'Roof terrace, no lift',
    },
    {
      picture: loft,
      name: 'Loft Belém',
      price: 142,
      place: 'Belém, by the sea',
      facts: 'Kitchen, 12 min by tram',
    },
  ],
} as const;

interface Answer {
  title: string;
  hint: string;
  /** What is sent, and shown as the person's own words. */
  ask: string;
  icon: LucideIcon;
  lead: string;
  lines: readonly { lead: string; text: string }[];
}

/** What the panel offers for an open page. Every answer restates the page beside it, nothing else. */
const ANSWERS: readonly Answer[] = [
  {
    title: 'Summarize',
    hint: 'Key points in a few lines',
    ask: 'Summarize this page',
    icon: TextAlignStart,
    lead: 'Four places in Lisbon for two adults, March 12 to 16:',
    lines: [
      { lead: 'Casa do Rio,', text: '$164. On the river, with a balcony and breakfast.' },
      { lead: 'Jardim House,', text: '$189. A pool by the park; breakfast is extra.' },
      { lead: 'Alfama Terrace,', text: '$128. The cheapest, on the hill, without a lift.' },
      { lead: 'Loft Belém,', text: '$142. By the sea, with a kitchen.' },
    ],
  },
  {
    title: 'Find the facts',
    hint: 'Names, dates, numbers',
    ask: 'Find the facts on this page',
    icon: ListChecks,
    lead: 'What the page says in numbers:',
    lines: [
      { lead: 'March 12 to 16,', text: 'four nights for two adults' },
      { lead: '$128 to $189', text: 'a night, across four stays' },
      { lead: '$14', text: 'for breakfast at Jardim House' },
      { lead: '12 minutes', text: 'by tram from Loft Belém' },
    ],
  },
  {
    title: 'Explain',
    hint: 'In simple words',
    ask: 'Explain this page in simple words',
    icon: Lightbulb,
    lead: 'It is a list of places to sleep in Lisbon. You trade one thing for another:',
    lines: [
      { lead: 'Breakfast and a view:', text: 'Casa do Rio.' },
      { lead: 'The lowest price:', text: 'Alfama Terrace, but you climb the stairs.' },
      { lead: 'Your own kitchen:', text: 'Loft Belém, a tram ride away.' },
    ],
  },
  {
    title: 'Translate',
    hint: 'Into another language',
    ask: 'Translate this page',
    icon: Languages,
    lead: 'Alojamientos en Lisboa, del 12 al 16 de marzo:',
    lines: [
      { lead: 'Casa do Rio,', text: '164 $. Junto al río, con balcón y desayuno.' },
      { lead: 'Jardim House,', text: '189 $. Piscina junto al parque.' },
      { lead: 'Alfama Terrace,', text: '128 $. En la colina, sin ascensor.' },
      { lead: 'Loft Belém,', text: '142 $. Junto al mar, con cocina.' },
    ],
  },
];

function StaysPage() {
  return (
    <div className={styles['page']} aria-hidden="true">
      <div className={styles['site']}>
        <b>
          <i />
          {PAGE.site}
        </b>
        {PAGE.nav.map((item) => (
          <span key={item}>{item}</span>
        ))}
        <UserRound className="agi-app-icon" />
      </div>
      <div className={styles['search']}>
        <span>
          <MapPin className="agi-app-icon" />
          Lisbon
        </span>
        <span>
          <CalendarDays className="agi-app-icon" />
          March 12 to 16
        </span>
        <span>
          <Users className="agi-app-icon" />2 adults
        </span>
        <b>Search</b>
      </div>
      <strong className={styles['heading']}>Stays in Lisbon</strong>
      <div className={styles['stays']}>
        {PAGE.stays.map((stay) => (
          <div key={stay.name}>
            <Image
              src={stay.picture}
              alt=""
              width={1000}
              height={600}
              sizes="(max-width: 700px) 45vw, 330px"
            />
            <Heart className="agi-app-icon" />
            <b>
              {stay.name}
              <span>${stay.price}</span>
            </b>
            <p>{stay.place}</p>
            <p>{stay.facts}</p>
          </div>
        ))}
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
          <StaysPage />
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
              <div className={styles['panelTools']}>
                <AgiMark className="agi-app-mark agi-app-mark--sm" />
                <span>{asked ? asked.title : 'New chat'}</span>
                <History className="agi-app-icon agi-app-end" aria-hidden="true" />
                <button type="button" aria-label="Start a new chat" onClick={() => setAsked(null)}>
                  <SquarePen className="agi-app-icon" aria-hidden="true" />
                </button>
                <Ellipsis className="agi-app-icon" aria-hidden="true" />
              </div>
              <div className={styles['talk']} aria-live="polite">
                {asked ? (
                  <div key={asked.ask} className={styles['turn']}>
                    <span className={styles['read']}>
                      <Globe className="agi-app-icon agi-app-icon--sm" aria-hidden="true" />
                      {PAGE.title}
                    </span>
                    <p className={styles['ask']}>{asked.ask}</p>
                    <div className={styles['answer']}>
                      <AgiMark className="agi-app-mark" />
                      <p>{asked.lead}</p>
                      <ul>
                        {asked.lines.map((line) => (
                          <li key={line.lead}>
                            <b>{line.lead}</b> {line.text}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                ) : (
                  <div className={styles['start']}>
                    <strong>What do you need from this page?</strong>
                    <div className={styles['source']}>
                      <i />
                      {PAGE.title}
                    </div>
                    <div className={styles['actions']}>
                      {ANSWERS.map((answer) => (
                        <button
                          key={answer.ask}
                          type="button"
                          aria-label={answer.ask}
                          onClick={() => setAsked(answer)}
                        >
                          <answer.icon className="agi-app-icon" aria-hidden="true" />
                          <b>{answer.title}</b>
                          <span>{answer.hint}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <div className={styles['composer']} aria-hidden="true">
                <span>How can I help you today?</span>
                <div>
                  <Plus className="agi-app-icon" />
                  <span>
                    <Shield className="agi-app-icon agi-app-icon--sm" />
                    Ask first
                  </span>
                  <b className="agi-app-end">
                    <AgiMark className="agi-app-mark agi-app-mark--sm" />
                    Auto
                    <ChevronDown className="agi-app-icon agi-app-icon--sm" />
                  </b>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </PreviewRoot>
    </div>
  );
}
