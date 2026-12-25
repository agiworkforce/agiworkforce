import Link from 'next/link';
import { buildMetadata } from '@/lib/seo/metadata';
import { Action } from '@/features/site/components/Action';
import { Reveal } from '@/features/site/components/Reveal';
import { SitePage } from '@/features/site/components/SitePage';
import { Boundary } from '@/features/site/developers/local/Boundary';
import styles from '@/features/site/developers/local/local.module.css';
import { LocalMachine, type LocalRuntime } from '@/features/site/developers/local/LocalMachine';
import {
  CLI_AVAILABILITY_NOTE,
  CLI_LOCAL_RUNTIME_IDS,
  CLI_LOCAL_RUNTIMES,
  SURFACE_STATUS,
  surfaceCta,
} from '@/lib/marketing-constants';

export const metadata = buildMetadata({
  title: 'Run AI models locally with Ollama or LM Studio',
  description:
    'Run open models on your own computer with the agi command line and Ollama or LM Studio. No account, no charge, and it works offline once a model is downloaded.',
  path: '/local',
});

const CLI_CTA = surfaceCta('cli');

/** Default addresses are the ones apps/cli/src/local_models.rs probes on loopback. */
const RUNTIME_FACTS = {
  ollama: {
    url: 'http://localhost:11434',
    fetch: 'ollama pull <model>',
    start: 'agi --provider ollama --model <model>',
    fetchNote: 'Pull a model into a running Ollama server.',
  },
  lmstudio: {
    url: 'http://localhost:1234/v1',
    fetch: null,
    start: 'agi --provider lmstudio --model <model>',
    fetchNote: 'Load a model in LM Studio and start its local server.',
  },
} as const satisfies Record<
  (typeof CLI_LOCAL_RUNTIME_IDS)[number],
  Pick<LocalRuntime, 'url' | 'fetch' | 'fetchNote' | 'start'>
>;

const RUNTIMES: readonly LocalRuntime[] = CLI_LOCAL_RUNTIME_IDS.map((id, index) => ({
  id,
  label: CLI_LOCAL_RUNTIMES.names[index] ?? id,
  ...RUNTIME_FACTS[id],
}));

const SURFACE_FACTS = [
  {
    name: 'CLI',
    status: SURFACE_STATUS.cli,
    title: 'agi models scan',
    body: 'The CLI probes Ollama and LM Studio on loopback, prints every installed model beside its base URL, and blocks any address that is not loopback before a request is built.',
  },
  {
    name: 'Desktop',
    status: SURFACE_STATUS.desktop,
    title: 'Through the CLI',
    body: 'Desktop chat takes no local-inference commands or provider keys. A Desktop local coding session runs the CLI, so it can use Ollama or LM Studio the same way.',
  },
  {
    name: 'Mobile',
    status: SURFACE_STATUS.mobile,
    title: 'Local mode on the phone',
    body: 'Local mode on the phone is built to keep the conversation, memory, and files on the device.',
  },
] as const;

export default function LocalPage() {
  return (
    <SitePage>
      <LocalMachine
        runtimes={RUNTIMES}
        opening={
          <div className={styles['opening']}>
            <h1 className="s-hero s-arrive" id="agi-local-hero-title">
              Run AI on your own computer
            </h1>
            <div
              className={`${styles['pitch']} s-arrive`}
              style={{ '--s-i': 1 } as React.CSSProperties}
            >
              <p className="s-lead">
                The agi command line works with models served by Ollama or LM Studio. It needs no
                account, works offline once a model is downloaded, and refuses to send a local
                session anywhere else.
              </p>
              <div className="s-actions">
                <Action href={CLI_CTA.href} arrow>
                  {CLI_CTA.label}
                </Action>
                <Action href="/desktop" kind="line">
                  See Desktop
                </Action>
              </div>
            </div>
          </div>
        }
        setupTitle={
          <>
            <h2 className="s-h1" id="agi-local-setup-title">
              You point AGI at a server you already run
            </h2>
            <p>
              Nothing is installed on your behalf. Start the runtime, name the model, then name the
              provider explicitly. {CLI_AVAILABILITY_NOTE}
            </p>
          </>
        }
      />

      <section className="s-wrap" aria-labelledby="agi-local-cost-title">
        <h2 className="s-h2" id="agi-local-cost-title">
          What local mode costs you
        </h2>
        <dl className={styles['figures']}>
          <div>
            <dt>Cost</dt>
            <dd>
              <strong>$0.00</strong>
              <span>The model runs on hardware you already own.</span>
            </dd>
          </div>
          <div>
            <dt>Account</dt>
            <dd>
              <strong>None</strong>
              <span>Not required.</span>
            </dd>
          </div>
          <div>
            <dt>Where</dt>
            <dd>
              <strong>The CLI</strong>
              <span>{CLI_AVAILABILITY_NOTE || `${SURFACE_STATUS.cli}.`}</span>
            </dd>
          </div>
        </dl>
      </section>

      <section className={`s-wrap ${styles['leave']}`} aria-labelledby="agi-local-boundary-title">
        <div className={styles['leaveHead']}>
          <Reveal as="h2" className="s-h1" id="agi-local-boundary-title">
            The runtime checks the boundary before every request.{' '}
            <span className="s-tone">Try to leave.</span>
          </Reveal>
        </div>
        <Boundary />
        <div className={styles['leaveText']}>
          <p>
            A session carries its own privacy authority, local, byok, or managed, written down
            beside its transcript, and the runtime re-reads it before each request it builds. When
            the selected model routes somewhere that authority does not cover, the send stops there
            and the error names the one command that would carry the work across properly.
          </p>
          <p>
            That command forks a second session which starts with no history at all. It runs a
            secret scan over the messages you picked, shows you the exact payload with counts of
            what was included, excluded and truncated, and completes only when you send that
            reviewed draft back word for word. The local session it forked from keeps its own
            authority and its own transcript, unchanged.
          </p>
          <p>
            Your own key in the CLI is the reviewed way out on the days a local model is not enough.{' '}
            <Link className="s-link" href="/byok">
              How your own key works
            </Link>
          </p>
        </div>
      </section>

      <section className="s-mist s-chapter" aria-labelledby="agi-local-surfaces-title">
        <div className="s-wrap">
          <h2 className="s-h2" id="agi-local-surfaces-title">
            Each surface reaches local models its own way
          </h2>
          <ul role="list" className={styles['surfaces']}>
            {SURFACE_FACTS.map((item) => (
              <li key={item.name}>
                <h3 className="s-h3">
                  {item.name} <span>{item.status}</span>
                </h3>
                <p>{item.title}</p>
                <p>{item.body}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </SitePage>
  );
}
