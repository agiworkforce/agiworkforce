import Link from 'next/link';
import type { CSSProperties } from 'react';
import { Plus } from 'lucide-react';
import {
  ARTIFACT_EXAMPLES,
  ARTIFACT_SCENE_MESSAGES,
  ArtifactScenePreview,
} from '@/features/marketing/components/app-preview/ScenePreviews';
import { Action } from '@/features/site/components/Action';
import { Reveal } from '@/features/site/components/Reveal';
import { Slate } from '@/features/site/components/Slate';
import { Window } from '@/features/site/components/Window';
import { Act } from './Act';
import { Ask, Crumbs, type PageAction } from './kit';
import { SourceSplit } from './SourceSplit';
import { VersionDesk, type VersionRule } from './VersionDesk';
import styles from './artifacts.module.css';

const order = (index: number) => ({ '--s-i': index }) as CSSProperties;
const EXAMPLE = ARTIFACT_EXAMPLES.checklist;
const PAGE = EXAMPLE.pages[0];
const SOURCE = ARTIFACT_SCENE_MESSAGES.checklist
  .split('\n')
  .filter((line) => !line.startsWith('```') && !line.startsWith('<!--'));

function Preview() {
  return (
    <article className={styles['paper']}>
      <h3>{PAGE.title}</h3>
      <p>{PAGE.body}</p>
      {PAGE.sections?.map((section) => (
        <div key={section.heading}>
          <h4>{section.heading}</h4>
          <ul>
            {section.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ))}
    </article>
  );
}

function Source() {
  return (
    <pre className={styles['code']}>
      {SOURCE.map((line, index) => (
        <span key={index}>
          <i>{index + 1}</i>
          {line
            .split(/(<[^>]+>)/u)
            .map((part, place) => (part.startsWith('<') ? <b key={place}>{part}</b> : part))}
        </span>
      ))}
    </pre>
  );
}

export function Artifacts({
  ids,
  crumbs,
  title,
  lead,
  slate,
  actions,
  renderers,
  isolation,
  versions,
  exports: ways,
  gallery,
  close,
}: {
  ids: Record<
    'hero' | 'renderers' | 'isolation' | 'versions' | 'exports' | 'gallery' | 'close',
    string
  >;
  crumbs: readonly { label: string; href?: string }[];
  title: string;
  lead: string;
  slate: string;
  actions: readonly [PageAction, PageAction];
  renderers: {
    title: string;
    body: string;
    slider: string;
    types: readonly { label: string; body: string }[];
  };
  isolation: { title: string; body: string };
  versions: { title: string; body: string; rules: readonly VersionRule[] };
  exports: {
    title: string;
    body: string;
    items: readonly { meta: string; title: string; body: string }[];
  };
  gallery: { title: string; body: readonly string[] };
  close: { title: string; body: string; field: string; open: PageAction };
}) {
  const [browse, how] = actions;
  return (
    <>
      <section className={styles['hero']} aria-labelledby={ids.hero}>
        <div className="s-wrap">
          <Crumbs items={crumbs} />
          <h1 id={ids.hero} className={`s-hero s-arrive ${styles['title']}`}>
            {title}
          </h1>
          <div className={`s-arrive ${styles['under']}`} style={order(1)}>
            <p className="s-lead">{lead}</p>
            <div className="s-actions">
              <Action href={browse.href}>{browse.label}</Action>
              <Action href={how.href} kind="line">
                {how.label}
              </Action>
            </div>
          </div>
        </div>
        <div className="s-wrap s-wrap--full s-arrive" style={order(2)}>
          <Act className={styles['opening']}>
            <Window shared>
              <ArtifactScenePreview />
            </Window>
          </Act>
          <Slate>{slate}</Slate>
        </div>
      </section>

      <section id="renderers" className="s-wrap s-chapter" aria-labelledby={ids.renderers}>
        <div className={styles['renderHead']}>
          <h2 className="s-h1" id={ids.renderers}>
            {renderers.title}
          </h2>
          <p className="s-copy">{renderers.body}</p>
        </div>
        <Reveal>
          <SourceSplit label={renderers.slider} preview={<Preview />} source={<Source />} />
        </Reveal>
        <div className={styles['try']}>
          <h2 className="s-h3" id={ids.close}>
            {close.title}
          </h2>
          <Ask id="artifact-ask" label={close.field} value={EXAMPLE.request} />
          <p>
            {close.body}{' '}
            <Link href={close.open.href} className="s-link">
              {close.open.label}
            </Link>
          </p>
        </div>
        <ul className={styles['types']} aria-label="How each artifact type renders">
          {renderers.types.map((type) => (
            <li key={type.label}>
              <b className="s-mono">{type.label}</b>
              <span>{type.body}</span>
            </li>
          ))}
        </ul>
        <div className={styles['isolation']}>
          <h2 className="s-h3" id={ids.isolation}>
            {isolation.title}
          </h2>
          <p>{isolation.body}</p>
        </div>
      </section>

      <section id="versions" className="s-mist s-chapter" aria-labelledby={ids.versions}>
        <div className="s-wrap">
          <div className={styles['versionHead']}>
            <h2 className="s-h1" id={ids.versions}>
              {versions.title}
            </h2>
            <p className="s-lead">{versions.body}</p>
          </div>
          <VersionDesk
            title={PAGE.title}
            drafts={[
              ['Freeze the release branch', 'Run the full test pass'],
              ['Freeze the release branch', 'Run the full test pass', 'Update the help articles'],
              [
                'Freeze the release branch and tag the build',
                'Run the full test pass on staging',
                'Update the help articles that changed',
              ],
              [
                'Freeze the release branch and tag the build',
                'Run the full test pass on staging',
                'Update the help articles that changed',
                'Publish the release notes',
              ],
              ['Tag the build', 'Run the full test pass on staging', 'Publish the release notes'],
            ]}
            rules={versions.rules}
            labels={{
              group: 'Versions of the example page',
              previous: 'Previous',
              next: 'Next',
              unchanged: 'The text is the same, so no version was added.',
              added: 'Added',
            }}
          />
        </div>
      </section>

      <section id="exports" className="s-wrap s-chapter" aria-labelledby={ids.exports}>
        <div className={styles['exports']}>
          <div className={styles['exportHead']}>
            <h2 className="s-h1" id={ids.exports}>
              {ways.title}
            </h2>
            <p>{ways.body}</p>
          </div>
          <div>
            {ways.items.map((item, index) => (
              <details
                key={item.meta}
                name="artifact-export"
                className={`s-fold ${styles['way']}`}
                open={index === 0}
              >
                <summary>
                  <span className={styles['meta']}>{item.meta}</span>
                  <h3>{item.title}</h3>
                  <Plus aria-hidden="true" strokeWidth={1.5} />
                </summary>
                <p>{item.body}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section id="gallery" className={`s-wrap ${styles['gallery']}`} aria-labelledby={ids.gallery}>
        <h2 className="s-h2" id={ids.gallery}>
          {gallery.title}
        </h2>
        <div>
          {gallery.body.map((text) => (
            <p key={text}>{text}</p>
          ))}
        </div>
      </section>
    </>
  );
}
