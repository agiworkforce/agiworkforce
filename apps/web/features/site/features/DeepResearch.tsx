import type { CSSProperties, ReactNode } from 'react';
import { CircleCheck } from 'lucide-react';
import {
  RESEARCH_STEPS_PLAN,
  RESEARCH_STEPS_QUESTION,
  RESEARCH_STEPS_REPORT,
  ResearchScenePreview,
} from '@/features/marketing/components/app-preview/ScenePreviews';
import { Action } from '@/features/site/components/Action';
import { Slate } from '@/features/site/components/Slate';
import { Window } from '@/features/site/components/Window';
import { Act } from './Act';
import { Ask, Crumbs, More, type PageAction } from './kit';
import { PlanDesk, ReportStage, ResearchRun } from './ResearchRun';
import styles from './deep-research.module.css';

const order = (index: number) => ({ '--s-i': index }) as CSSProperties;
const REPORT = RESEARCH_STEPS_REPORT;

interface Stage {
  label: string;
  body: string;
}

function Notes({ stages }: { stages: readonly Stage[] }) {
  return (
    <dl className={styles['notes']}>
      {stages.map((stage) => (
        <div key={stage.label}>
          <dt>{stage.label}</dt>
          <dd>{stage.body}</dd>
        </div>
      ))}
    </dl>
  );
}

export function DeepResearch({
  ids,
  crumbs,
  title,
  lead,
  slate,
  actions,
  question,
  plan,
  run,
  bounds,
  close,
}: {
  ids: Record<'hero' | 'plan' | 'run' | 'bounds' | 'close', string>;
  crumbs: readonly { label: string; href?: string }[];
  title: string;
  lead: string;
  slate: string;
  actions: readonly [PageAction, PageAction];
  question: string;
  plan: { title: string; body: string; label: string; stages: readonly Stage[] };
  run: {
    title: string;
    body: string;
    label: string;
    stages: readonly Stage[];
    sources: readonly string[];
    sourcesTitle: string;
  };
  bounds: { title: string; items: readonly string[] };
  close: { title: string; body: ReactNode; action: PageAction };
}) {
  const [open, plans] = actions;
  return (
    <ResearchRun>
      <section className={styles['hero']} aria-labelledby={ids.hero}>
        <div className={`s-wrap ${styles['titleBlock']}`}>
          <Crumbs items={crumbs} />
          <h1 id={ids.hero} className="s-hero s-arrive">
            {title}
          </h1>
          <p className="s-lead s-arrive" style={order(1)}>
            {lead}
          </p>
          <div className={`s-arrive ${styles['question']}`} style={order(2)}>
            <Ask id="research-question" label={question} value={RESEARCH_STEPS_QUESTION} />
          </div>
          <div className="s-actions s-arrive" style={order(3)}>
            <Action href={open.href} kind="text" arrow>
              {open.label}
            </Action>
            <Action href={plans.href} kind="text">
              {plans.label}
            </Action>
          </div>
        </div>
        <div className="s-wrap s-arrive" style={order(4)}>
          <Act className={styles['planned']}>
            <Window shared>
              <ResearchScenePreview />
            </Window>
          </Act>
          <Slate>{slate}</Slate>
        </div>
      </section>

      <section className={`s-wrap s-chapter ${styles['chapter']}`} aria-labelledby={ids.plan}>
        <div className={styles['head']}>
          <h2 className="s-h1" id={ids.plan}>
            {plan.title}
          </h2>
          <p className="s-copy">{plan.body}</p>
        </div>
        <Notes stages={plan.stages} />
        <PlanDesk
          label={plan.label}
          steps={RESEARCH_STEPS_PLAN.map((step) => step.description)}
          words={{
            title: 'Research plan',
            step: 'Step',
            add: 'Add a step',
            remove: 'Remove step',
            cancel: 'Cancel',
            start: 'Start research',
            running: 'Searching',
            done: 'Research complete',
            fresh: 'Edit the plan again',
          }}
        />
      </section>

      <section
        id="inside-a-run"
        className={`s-wrap ${styles['chapter']} ${styles['run']}`}
        aria-labelledby={ids.run}
      >
        <div className={styles['head']}>
          <h2 className="s-h1" id={ids.run}>
            {run.title}
          </h2>
          <p className="s-copy">{run.body}</p>
        </div>
        <Notes stages={run.stages} />
        <ReportStage>
          <article className={styles['report']} aria-label={run.label}>
            <p className={styles['reportMeta']}>
              <CircleCheck aria-hidden="true" />
              Research complete
              <span>{REPORT.counts.join(' · ')}</span>
            </p>
            <h3>{REPORT.title}</h3>
            <p>{REPORT.summary}</p>
            <ul>
              {REPORT.findings.map(([finding, source]) => (
                <li key={finding}>
                  {finding}{' '}
                  <a href={`#research-source-${source}`} aria-label={`Source ${source}`}>
                    [{source}]
                  </a>
                </li>
              ))}
            </ul>
            <h4>{run.sourcesTitle}</h4>
            <ol>
              {run.sources.map((source, index) => (
                <li key={source} id={`research-source-${index + 1}`} data-source={index + 1}>
                  {source}
                </li>
              ))}
            </ol>
          </article>
        </ReportStage>
        <div className={styles['bounds']}>
          <h2 className="s-h3" id={ids.bounds}>
            {bounds.title}
          </h2>
          <ul>
            {bounds.items.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
          <h2 className="s-h3" id={ids.close}>
            {close.title}
          </h2>
          <div>
            <p>{close.body}</p>
            <More href={close.action.href}>{close.action.label}</More>
          </div>
        </div>
      </section>
    </ResearchRun>
  );
}
