import Link from 'next/link';
import { buildMetadata } from '@/lib/seo/metadata';
import { modelsCatalog } from '@agiworkforce/types';
import { Action, Arrow } from '@/features/site/components/Action';
import { CompanyMark } from '@/features/site/components/CompanyMark';
import { SitePage } from '@/features/site/components/SitePage';
import { CodeDeck } from '@/features/site/models/CodeDeck';
import { ProviderRoster, type RosterProvider } from '@/features/site/models/ProviderRoster';
import styles from '@/features/site/models/providers.module.css';
import { BYOK_PROVIDER_IDS } from '@/app/byok/byok-providers';
import {
  CLI_KEY_PROVIDERS,
  CLI_KEY_PROVIDERS_OUTSIDE_CATALOG,
  CLI_SEARCH_KEYS,
} from '@/lib/byok-providers';
import { CATALOG_SCOPES, CATALOG_SCOPE_ORDER, GATEWAY_PROVIDER_IDS } from '@/lib/catalog-scopes';
import {
  CATALOG_AS_OF,
  CLI_AVAILABILITY_NOTE,
  CLI_LOCAL_RUNTIME_IDS,
  CLI_LOCAL_RUNTIMES,
  SURFACE_STATUS,
} from '@/lib/marketing-constants';

const CATALOG_MODELS = Object.values(modelsCatalog.models);
const MODEL_PLACEHOLDER = '<model>';
const commandFor = (provider: string, model: string) =>
  `agi --provider ${provider} --model ${model || MODEL_PLACEHOLDER}`;

const KEY_PROVIDERS: readonly RosterProvider[] = BYOK_PROVIDER_IDS.flatMap((id) => {
  const entry = modelsCatalog.providers[id];
  const cli = CLI_KEY_PROVIDERS.find((provider) => provider.catalogId === id);
  if (!entry || !cli) return [];
  const defaultModel = entry.defaultModel ?? '';
  return [
    {
      id,
      label: entry.label,
      kind: GATEWAY_PROVIDER_IDS.has(id) ? 'gateway' : 'cloud',
      billing: 'Billed by provider',
      defaultModel,
      models: CATALOG_MODELS.filter((model) => model.provider === id).map((model) => model.name),
      command: commandFor(cli.id, defaultModel),
      envVar: cli.envVar,
    },
  ];
});

const LOCAL_RUNTIMES: readonly RosterProvider[] = CLI_LOCAL_RUNTIMES.names.map((name, index) => ({
  id: CLI_LOCAL_RUNTIME_IDS[index] ?? name.toLowerCase(),
  label: name,
  kind: 'local',
  billing: 'No key, no meter',
  defaultModel: '',
  models: [],
  command: commandFor(CLI_LOCAL_RUNTIME_IDS[index] ?? name.toLowerCase(), ''),
}));

const LIST = new Intl.ListFormat('en', { type: 'conjunction' });
const OUTSIDE_CATALOG_NOTE =
  CLI_KEY_PROVIDERS_OUTSIDE_CATALOG.length > 0
    ? `Outside the catalogue, so in none of these counts and without a line above, the CLI also takes a key for ${LIST.format(CLI_KEY_PROVIDERS_OUTSIDE_CATALOG.map((provider) => provider.label))}.`
    : '';
const SEARCH_KEY_LABELS = LIST.format(CLI_SEARCH_KEYS.map((key) => key.label));

export const metadata = buildMetadata({
  title: 'AI providers that work with your own API key',
  description: `Every model provider the agi command line takes an API key for, and the local runtimes it finds on your computer. Catalog dated ${CATALOG_AS_OF}.`,
  path: '/providers',
});

const SCAN_SAMPLE =
  '$ agi models scan\nLocal model servers\n\nollama  running  http://localhost:11434\n  models:\n    - <model>\n\n$ agi --provider ollama --model <model>';

const SOURCE_TABS = [
  {
    label: 'Rust',
    code: 'pub const SHARED_MODELS_JSON: &str = include_str!(\n    "../../../packages/contracts/types/src/models.json"\n);',
    note: 'The CLI embeds the file at compile time.',
  },
  {
    label: 'TypeScript',
    code: "import { modelsCatalog } from '@agiworkforce/types';\n\nconst provider = modelsCatalog.providers[id];\nconst models = Object.values(modelsCatalog.models)\n  .filter((m) => m.provider === id);",
    note: 'The web app and this page import the same module.',
  },
  {
    label: 'CLI',
    code: SCAN_SAMPLE,
    note: 'Local runtimes are discovered on loopback, never assumed.',
  },
] as const;

const SWAP_SAMPLE = '› /model <model>\nSwitched to <model> (<provider>)';
const BLOCKED_SAMPLE =
  '› /model <model>\nSwitched to <model> (<provider>)\n\n› <your next message>\nPrivacy boundary blocked: this session is Local, but\nmodel `<model>` routes to <Provider> (selected context\nmay be sent with your key to its provider, or to the\naddress you set for that provider) through Your key mode.\nUse `/continue-with-your-key` to create a reviewable,\nredacted continuation before anything leaves Local mode.';

const WAYS: readonly {
  title: string;
  body: string;
  points: readonly string[];
  scan?: string;
  cta: { href: string; label: string };
}[] = [
  {
    title: 'Use your own provider key',
    body: `The CLI keeps one credential per provider, in the operating system keyring or in owner-only files on Linux or when the keyring is turned off, and calls that provider directly. ${CLI_AVAILABILITY_NOTE}`,
    points: [
      'Keys saved on your own machine',
      'Traffic goes straight to the provider',
      'The status bar names the route in use',
    ],
    cta: { href: '/docs/byok-env', label: 'Read the provider-key guide' },
  },
  {
    title: 'The same catalog in the terminal',
    scan: SCAN_SAMPLE,
    body: `The CLI compiles the same catalog and is ${SURFACE_STATUS.cli.toLowerCase()}.`,
    points: [
      'agi models scan finds local servers',
      'Every turn prints its tokens and cost',
      'Works offline with a local model',
    ],
    cta: { href: '/download', label: 'Check surface availability' },
  },
];

export default function ProvidersPage() {
  return (
    <SitePage>
      <section className={`s-wrap ${styles['head']}`} aria-labelledby="providers-title">
        <div className={styles['intro']}>
          <h1 className="s-hero" id="providers-title">
            AI providers you can bring a key for
          </h1>
          <p className="s-lead">
            {`These are the providers that the CLI takes a key for, and the local runtimes it can use without one. ${CLI_AVAILABILITY_NOTE}`.trimEnd()}
          </p>
          <div className="s-actions">
            <Action href="/byok">How your own key works</Action>
            <Action href="/local" kind="line">
              How Local mode works
            </Action>
          </div>
        </div>
        <div className={styles['figures']} id="numbers">
          <h2 className="sr-only">The catalogue in numbers</h2>
          <dl>
            <div>
              <dt>Providers in the catalogue that take your key</dt>
              <dd>{CATALOG_SCOPES.byokProviders.value}</dd>
            </div>
            <div>
              <dt>catalogue entries under those providers</dt>
              <dd>{CATALOG_SCOPES.byokModelEntries.value}</dd>
            </div>
            <div>
              <dt>local runtimes in the CLI</dt>
              <dd>{CATALOG_SCOPES.localRuntimes.value}</dd>
            </div>
            <div>
              <dt>markup on any of them</dt>
              <dd>$0</dd>
            </div>
          </dl>
          <p className={styles['asOf']}>Catalog dated {CATALOG_AS_OF}</p>
        </div>
      </section>

      <section
        className={`s-wrap ${styles['rosterSection']}`}
        id="roster"
        aria-labelledby="providers-roster-title"
      >
        <div className={styles['rosterHead']}>
          <h2 className="s-h1" id="providers-roster-title">
            Open a provider to see what its key reaches
          </h2>
          <div>
            <p className="s-copy">
              The CLI takes a key you hold for each of the {CATALOG_SCOPES.byokProviders.text}{' '}
              below, and each one bills you on your own account at its own rates. AGI adds no markup
              and shows no per-token price. Between them they carry{' '}
              {CATALOG_SCOPES.byokModelEntries.value} catalogue entries.
            </p>
            <p className="s-copy">
              The CLI also keeps web search keys for {SEARCH_KEY_LABELS}, which are not model
              providers.
            </p>
          </div>
        </div>
        <ProviderRoster
          label="Cloud providers and gateways"
          group="provider"
          providers={KEY_PROVIDERS}
          open={KEY_PROVIDERS[0]?.id}
        />
        <div className={styles['runtimes']}>
          <h3 className="s-h2">Local runtimes</h3>
          <p className="s-copy">
            The CLI also talks to {CLI_LOCAL_RUNTIMES.label}. Neither carries catalogued models,
            because AGI asks the server you started what it is holding rather than assuming.
          </p>
        </div>
        <ProviderRoster label="Local runtimes" group="provider" providers={LOCAL_RUNTIMES} />
      </section>

      <section className="s-mist" id="close" aria-labelledby="providers-close-title">
        <div className="s-wrap s-chapter">
          <h2 className="s-h1" id="providers-close-title">
            The catalog is already there.
          </h2>
          <div className={`s-boxes ${styles['ways']}`}>
            {WAYS.map((way) => (
              <div key={way.title} className="s-box">
                <div className="s-box-show" data-whole="" aria-hidden="true">
                  {way.scan ? (
                    <pre className={styles['scan']}>{way.scan}</pre>
                  ) : (
                    <div className={styles['keyed']}>
                      <div className="s-chips">
                        {KEY_PROVIDERS.map((provider) => (
                          <span key={provider.id} className="s-chip" data-raised="">
                            <CompanyMark company={provider.id} />
                            {provider.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                <ul className={styles['points']} role="list">
                  {way.points.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
                <div className="s-box-words">
                  <div>
                    <h3>
                      <Link href={way.cta.href} className="s-box-name">
                        {way.title}.
                      </Link>
                    </h3>{' '}
                    <p>
                      {way.body} {way.cta.label}.
                    </p>
                  </div>
                  <span className="s-box-go" aria-hidden="true">
                    <Arrow />
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="s-wrap s-chapter" id="session" aria-labelledby="providers-session-title">
        <div className={styles['session']}>
          <h2 className="s-h1" id="providers-session-title">
            Swapping a model is not the same as moving a session.
          </h2>
          <p className="s-lead">
            <code>/model</code> resolves the provider for the model you name.
          </p>
          <div className={styles['cases']}>
            <div className={styles['case']}>
              <div>
                <h3 className="s-h3" id="session-on-your-key">
                  In a session on your key
                </h3>
                <p>
                  One cloud provider to another is a swap, and the thread carries on; a model on
                  another route is refused, with a message to start a new session.
                </p>
              </div>
              <div
                className={`s-coal ${styles['pane']}`}
                role="group"
                aria-labelledby="session-on-your-key"
              >
                <pre>
                  <code>{SWAP_SAMPLE}</code>
                </pre>
              </div>
            </div>
            <div className={styles['case']}>
              <div>
                <h3 className="s-h3" id="session-local">
                  In a Local session
                </h3>
                <p>
                  Here naming a cloud model changes the model and the next send stops at the privacy
                  boundary; the error names the command for the reviewed fork described on the Local
                  page.
                </p>
              </div>
              <div
                className={`s-coal ${styles['pane']}`}
                role="group"
                aria-labelledby="session-local"
              >
                <pre>
                  <code>{BLOCKED_SAMPLE}</code>
                </pre>
              </div>
            </div>
          </div>
          <Action href="/local" kind="line">
            How a Local session moves
          </Action>
        </div>
      </section>

      <section className="s-mist" id="source" aria-labelledby="providers-source-title">
        <div className={`s-wrap s-chapter ${styles['source']}`}>
          <div>
            <h2 className="s-h2" id="providers-source-title">
              The CLI compiles this catalog; the web app imports it.
            </h2>
            <p className="s-copy">
              <code>packages/contracts/types/src/models.json</code> is embedded in the CLI, and the
              web app imports the same module. A label, default model, or model entry changed there
              changes both and this page at once. The CLI surface itself is{' '}
              {SURFACE_STATUS.cli.toLowerCase()}.
            </p>
          </div>
          <CodeDeck label="How each surface reads the catalog" sheets={SOURCE_TABS} />
        </div>
      </section>

      <section
        className="s-wrap s-chapter"
        id="definitions"
        aria-labelledby="providers-definitions-title"
      >
        <div className={styles['definitions']}>
          <div className={styles['countsHead']}>
            <h2 className="s-h2" id="providers-definitions-title">
              Each count answers a different question.
            </h2>
            <p className="s-copy">
              These counts come from one catalogue dated {CATALOG_SCOPES.asOf}. They differ because
              each one counts something different, and none of them is a promise about what a plan
              includes.
            </p>
            {OUTSIDE_CATALOG_NOTE ? <p className="s-copy">{OUTSIDE_CATALOG_NOTE}</p> : null}
          </div>
          <CatalogCounts
            rows={CATALOG_SCOPE_ORDER.map((id) => ({
              label: CATALOG_SCOPES[id].text,
              value: CATALOG_SCOPES[id].definition,
            }))}
          />
        </div>
      </section>
    </SitePage>
  );
}

function CatalogCounts({ rows }: { rows: readonly { label: string; value: string }[] }) {
  return (
    <dl className={styles['counts']}>
      {rows.map((row) => (
        <div key={row.label}>
          <dt>{row.label}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}
