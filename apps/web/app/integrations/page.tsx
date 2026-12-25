import Link from 'next/link';
import { buildMetadata } from '@/lib/seo/metadata';
import { ChromeAppPreview } from '@/features/marketing/components/app-preview/AppPreviews';
import { Action } from '@/features/site/components/Action';
import { Reveal } from '@/features/site/components/Reveal';
import { SitePage } from '@/features/site/components/SitePage';
import { Slate } from '@/features/site/components/Slate';
import { Window } from '@/features/site/components/Window';
import { ConnectBoard, type Connection } from '@/features/site/organisations/ConnectBoard';
import styles from '@/features/site/organisations/integrations.module.css';
import { CLI_KEY_PROVIDERS } from '@/lib/byok-providers';
import {
  BROWSER_BRIDGE_DEFAULT_PORT,
  PRODUCT_NAMES,
  CONNECTORS_COMING_SOON_DETAIL,
  connectorsAvailabilityNote,
  connectorsReleased,
} from '@agiworkforce/types';
import { byokProviderLabels } from '@/app/byok/byok-providers';
import {
  BYOK_SURFACES,
  CLI_AVAILABILITY_NOTE,
  CLI_LOCAL_RUNTIMES,
  CLI_LOCAL_RUNTIME_IDS,
  SURFACE_STATUS,
} from '@/lib/marketing-constants';

const BYOK_PROVIDER_LIST = new Intl.ListFormat('en', { type: 'conjunction' }).format(
  byokProviderLabels(),
);

const CONNECTORS_RELEASED = connectorsReleased();
const CONNECTORS_NOTE = CONNECTORS_RELEASED ? '' : ` ${connectorsAvailabilityNote()}`;

const BRIDGE_SURFACE_STATES = `Chrome is ${SURFACE_STATUS.chrome.toLowerCase()}. Desktop is ${SURFACE_STATUS.desktop.toLowerCase()}.`;

export const metadata = buildMetadata({
  title: 'AI integrations: apps, MCP servers, extensions',
  description:
    'Connect AI chat to your apps, mount MCP servers in the command line, use the Chrome and VS Code extensions, and bring provider keys. What works today.',
  path: '/integrations',
});

const LABELS = byokProviderLabels();

const CONNECTIONS: readonly Connection[] = [
  ...CLI_KEY_PROVIDERS.map((provider, index) => ({
    id: provider.id,
    name: LABELS[index] ?? provider.label,
    mark: provider.catalogId ?? 'ollama',
    kind: 'key' as const,
    wire: 'your key, billed to you by the provider',
    command: `agi login ${provider.id}`,
  })),
  ...CLI_LOCAL_RUNTIME_IDS.map((id, index) => ({
    id,
    name: CLI_LOCAL_RUNTIMES.names[index] ?? id,
    mark: id,
    kind: 'local' as const,
    wire: 'on this computer, no account required',
    command: `agi --provider ${id} --model <model>`,
  })),
  {
    id: 'mcp',
    name: 'MCP server',
    mark: 'mcp',
    kind: 'server' as const,
    wire: 'stdio, SSE, or streamable HTTP',
    command: 'agi mcp add',
  },
];

const CONNECTION_NOTES = {
  key: `The CLI takes a key for ${BYOK_PROVIDER_LIST}, or an OpenAI-compatible endpoint you configure. ${BYOK_SURFACES.availability}`,
  local: `${CLI_LOCAL_RUNTIMES.label} in the CLI. Free, offline-capable after setup, no account required. Desktop chat is cloud only; Desktop local coding sessions reach them through the CLI. ${CLI_AVAILABILITY_NOTE}`,
  server: `The CLI can mount stdio, SSE, and streamable HTTP Model Context Protocol servers. ${CLI_AVAILABILITY_NOTE}${CONNECTORS_NOTE}`,
} as const;

const INVENTORY = [
  {
    name: 'Providers',
    by: 'your own key',
    detail: `The CLI takes a key for its built-in providers and for OpenAI-compatible endpoints you configure. ${BYOK_SURFACES.availability}`,
  },
  {
    name: 'Local runtimes',
    by: CLI_LOCAL_RUNTIMES.label,
    detail: 'In the CLI, with no account.',
  },
  {
    name: 'MCP servers',
    by: 'stdio, SSE, streamable HTTP',
    detail: `Mounted from the CLI. ${CLI_AVAILABILITY_NOTE}`,
  },
  {
    name: 'Chrome to Desktop',
    by: `localhost:${BROWSER_BRIDGE_DEFAULT_PORT}`,
    detail: `Chrome MV3 extension to Desktop over native messaging, paired over loopback. ${BRIDGE_SURFACE_STATES}`,
  },
  {
    name: 'Editor',
    by: '@agi',
    detail: `VS Code extension with the @agi chat participant. VS Code is ${SURFACE_STATUS.vscode.toLowerCase()}.`,
  },
  ...(CONNECTORS_RELEASED
    ? []
    : [{ name: 'Connected apps', by: 'your sign-in', detail: CONNECTORS_COMING_SOON_DETAIL }]),
];

const HERO_CTAS = [
  {
    href: '/connectors/mcp-directory',
    label: 'Browse the connector directory',
    variant: 'primary' as const,
  },
  { href: '/providers', label: 'See providers', variant: 'secondary' as const },
] as const;

export default function IntegrationsPage() {
  return (
    <SitePage>
      <section className={`s-wrap ${styles['hero']}`} aria-labelledby="agi-integrations-title">
        <h1 className="s-hero" id="agi-integrations-title">
          Connect AI to your apps and tools
        </h1>
        <div className={styles['heroWords']}>
          <p className="s-lead">
            Sign in to an app from the chat, mount an MCP server in the command line, or work from
            the page or editor you are in. Each connection asks for its own permission.
          </p>
          <div className="s-actions">
            {HERO_CTAS.map(({ href, label, variant }) => (
              <Action key={href} href={href} kind={variant === 'primary' ? 'solid' : 'line'}>
                {label}
              </Action>
            ))}
          </div>
        </div>
      </section>

      <section
        className={`s-wrap ${styles['plug']}`}
        aria-labelledby="agi-integrations-patterns-title"
      >
        <div className={styles['plugHead']}>
          <h2 className="s-h2" id="agi-integrations-patterns-title">
            How the pieces connect. <span className="s-tone">Pick one and copy the command.</span>
          </h2>
          <p className="s-small">Every connection runs behind explicit, visible permissions.</p>
        </div>
        <ConnectBoard
          legend="What to connect"
          target={PRODUCT_NAMES.cli}
          connections={CONNECTIONS}
          notes={CONNECTION_NOTES}
        />
      </section>

      <section className="s-mist s-chapter" aria-labelledby="agi-integrations-bridge-title">
        <div className={`s-wrap ${styles['bridge']}`}>
          <div className={styles['bridgeHead']}>
            <h2 className="s-h1" id="agi-integrations-bridge-title">
              The page you are on, handed to Desktop
            </h2>
            <p>
              The Chrome side panel pairs with Desktop over loopback, then hands it selections,
              captures, and queued messages through native messaging. Panel chat remains Cloud.
            </p>
          </div>
          <Reveal>
            <Window shared>
              <ChromeAppPreview />
            </Window>
            <Slate>{BRIDGE_SURFACE_STATES}</Slate>
          </Reveal>
          <ol className={styles['road']} role="list" aria-label="How Chrome reaches Desktop">
            <li>
              <strong>{PRODUCT_NAMES.extension}</strong>
              <span className="s-small">Reads the page when you ask, and answers from Cloud.</span>
            </li>
            <li>
              <strong className="s-mono">localhost:{BROWSER_BRIDGE_DEFAULT_PORT}</strong>
              <span className="s-small">Paired once, on this computer, over loopback.</span>
            </li>
            <li>
              <strong>{PRODUCT_NAMES.desktop}</strong>
              <span className="s-small">Receives the selections and captures you send.</span>
            </li>
          </ol>
        </div>
      </section>

      <section
        className={`s-wrap s-chapter ${styles['inventory']}`}
        aria-labelledby="agi-integrations-wired-title"
      >
        <div className={styles['bridgeHead']}>
          <h2 className="s-h1" id="agi-integrations-wired-title">
            What connects today.{' '}
            <span className="s-tone">One connection at a time, each one visible.</span>
          </h2>
          <p>
            The CLI starts from a provider key or a local runtime, and MCP servers are added as the
            work demands, with every permission visible. {CLI_AVAILABILITY_NOTE}
            {CONNECTORS_NOTE}{' '}
            <Link href="/api-docs" className="s-link">
              Read API docs
            </Link>
          </p>
        </div>
        <table>
          <caption className="sr-only">Integration inventory</caption>
          <thead>
            <tr>
              <th scope="col">Connection</th>
              <th scope="col">Goes over</th>
              <th scope="col">Where it works</th>
            </tr>
          </thead>
          <tbody>
            {INVENTORY.map((row) => (
              <tr key={row.name}>
                <th scope="row">{row.name}</th>
                <td className={styles['by']}>{row.by}</td>
                <td>{row.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </SitePage>
  );
}
