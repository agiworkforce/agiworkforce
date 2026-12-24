import Link from 'next/link';
import type { ReactNode } from 'react';
import { connectorsAvailabilityNote } from '@agiworkforce/types';
import { ApprovalScenePreview } from '@/features/marketing/components/app-preview/ScenePreviews';
import { CONNECTED_APPS } from '@/features/site/components/AppMark';
import { Reveal } from '@/features/site/components/Reveal';
import { SitePage } from '@/features/site/components/SitePage';
import { Slate } from '@/features/site/components/Slate';
import { Window } from '@/features/site/components/Window';
import { ConnectorThread } from '@/features/site/organisations/ConnectorThread';
import { OfferedApps } from '@/features/site/organisations/OfferedApps';
import thread from '@/features/site/organisations/connector-thread.module.css';
import styles from '@/features/site/organisations/connectors.module.css';

const STEPS = [
  {
    label: 'You sign in to the app',
    value:
      'Connecting opens the app’s own sign-in page. Your password for it never reaches us, and you can disconnect at any time.',
  },
  {
    label: 'It reads when a chat needs it',
    value:
      'The assistant calls the app’s tools to find a file, a message or a record, and shows which tool it used in the reply.',
  },
  {
    label: 'It asks before it changes things',
    value:
      'Sending a message, editing a record or deleting something in the app waits for your approval unless you have allowed that tool.',
    now: true,
  },
  {
    label: 'Your admin can limit it',
    value: 'In a team workspace, an owner or admin decides which connectors members may use.',
  },
] as const;

export function ConnectorsOverview({
  heading,
  names,
  actions,
  children,
}: {
  heading: string;
  names: readonly string[];
  actions: ReactNode;
  children: ReactNode;
}) {
  return (
    <SitePage>
      <div className={`s-wrap ${styles.hero}`}>
        <section className={styles.words} aria-labelledby="agi-signed-out-title">
          <h1 className="s-hero" id="agi-signed-out-title">
            {heading}
          </h1>
          <p className="s-lead">{children}</p>
          <div className="s-actions">{actions}</div>
        </section>
        <section
          id="available"
          className={styles.available}
          aria-labelledby="agi-connectors-available"
        >
          <h2 className="s-h3" id="agi-connectors-available">
            {names.length > 0 ? 'Apps you can connect today' : 'Connectors released so far'}
          </h2>
          <OfferedApps names={names.length > 0 ? names : CONNECTED_APPS.map((app) => app.name)} />
          <p className="s-small">{connectorsAvailabilityNote()}</p>
        </section>
      </div>

      <section id="how" className="s-mist s-chapter" aria-labelledby="agi-connectors-how">
        <div className="s-wrap">
          <h2 className="s-h1" id="agi-connectors-how">
            What a connected app can do. <span className="s-tone">Only after you connect it.</span>
          </h2>
          <ol className={styles.steps} role="list">
            {STEPS.map((step) => (
              <li key={step.label} data-now={'now' in step || undefined}>
                <h3 className="s-h3">{step.label}</h3>
                <p>{step.value}</p>
              </li>
            ))}
          </ol>
          <Reveal>
            <Window shared className={thread.window}>
              <ApprovalScenePreview>
                <ConnectorThread />
              </ApprovalScenePreview>
            </Window>
            <Slate>
              An example chat. The buttons are the real ones; nothing is sent to any app.
            </Slate>
          </Reveal>
        </div>
      </section>

      <section id="more" className="s-chapter" aria-labelledby="agi-connectors-more">
        <div className={`s-wrap ${styles.more}`}>
          <div className={styles.moreWords}>
            <h2 className="s-h2" id="agi-connectors-more">
              If your app is not listed
            </h2>
            <p className="s-copy">
              Search the{' '}
              <Link href="/connectors/mcp-directory" className="s-link">
                MCP server directory
              </Link>{' '}
              for a server that covers it. The command line can also mount any MCP server you run
              yourself. The{' '}
              <Link href="/integrations" className="s-link">
                integrations page
              </Link>{' '}
              compares the ways to connect, and{' '}
              <Link href="/features/tools" className="s-link">
                tool permissions
              </Link>{' '}
              explains every approval setting.
            </p>
          </div>
          <form className={styles.search} action="/connectors/mcp-directory" role="search">
            <label className="s-label" htmlFor="connectors-find">
              Search the directory
            </label>
            <input
              id="connectors-find"
              className="s-input"
              type="search"
              name="q"
              placeholder="Name, publisher or tool"
              enterKeyHint="search"
            />
            <button type="submit" className="s-btn" data-kind="dark">
              Search
            </button>
          </form>
        </div>
      </section>
    </SitePage>
  );
}
