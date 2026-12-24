import { buildMetadata } from '@/lib/seo/metadata';
import { Header } from '@shared/components/layout/Header';
import { PageHero } from '@/features/marketing/components/pages/surfaces/Shared';
import {
  Button,
  ButtonRow,
  Ledger,
  MarketingFooter,
  Prose,
} from '@/features/marketing/components/system';
import {
  BROWSER_BRIDGE_DEFAULT_PORT,
  CONNECTORS_COMING_SOON_DETAIL,
  connectorsAvailabilityNote,
  connectorsReleased,
} from '@agiworkforce/types';
import { byokProviderLabels } from '@/app/byok/byok-providers';
import {
  BYOK_SURFACES,
  CLI_AVAILABILITY_NOTE,
  CLI_LOCAL_RUNTIMES,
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

const PATTERNS = [
  {
    title: 'MCP plugins',
    body: `The CLI can mount stdio, SSE, and streamable HTTP Model Context Protocol servers. ${CLI_AVAILABILITY_NOTE}${CONNECTORS_NOTE}`,
  },
  {
    title: 'Native messaging bridge',
    body: `The Chrome side panel pairs with Desktop over loopback on localhost:${BROWSER_BRIDGE_DEFAULT_PORT}, then hands it selections, captures, and queued messages through native messaging. Panel chat remains Cloud. ${BRIDGE_SURFACE_STATES}`,
  },
  {
    title: 'Provider BYOK',
    body: `The CLI takes a key for ${BYOK_PROVIDER_LIST}, or an OpenAI-compatible endpoint you configure. ${BYOK_SURFACES.availability}`,
  },
] as const;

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
    <div data-design="agi" className="agi-ds-page">
      <Header />
      <main id="main-content">
        <PageHero
          id="agi-integrations-title"
          title="Connect AI to your apps and tools"
          lede="Sign in to an app from the chat, mount an MCP server in the command line, or work from the page or editor you are in. Each connection asks for its own permission."
          ctas={[]}
          visual={
            <div className="agi-lp-console" role="group" aria-label="What is built">
              <div className="agi-lp-console-body">
                <Ledger
                  caption="Integration inventory preview"
                  rows={[
                    {
                      label: 'Providers',
                      value: `Your own provider keys, in the CLI. ${BYOK_SURFACES.availability}`,
                    },
                    {
                      label: 'Local runtimes',
                      value: `${CLI_LOCAL_RUNTIMES.label} in the CLI`,
                    },
                    { label: 'MCP transports', value: 'stdio, SSE, streamable HTTP in the CLI' },
                  ]}
                />
              </div>
            </div>
          }
        >
          <ButtonRow>
            {HERO_CTAS.map(({ href, label, variant }) => (
              <Button key={href} href={href} variant={variant}>
                {label}
              </Button>
            ))}
          </ButtonRow>
        </PageHero>

        <section className="agi-lp-section" aria-labelledby="agi-integrations-patterns-title">
          <div className="agi-ds-container">
            <div className="agi-lp-heading">
              <h2 className="agi-ds-h2" id="agi-integrations-patterns-title">
                How the pieces connect.
              </h2>
              <Prose>Every connection runs behind explicit, visible permissions.</Prose>
            </div>
            <div className="agi-ds-grid-2">
              {PATTERNS.map((item) => (
                <div className="agi-ds-card" style={{ padding: '1.5rem' }} key={item.title}>
                  <h3 className="agi-ds-h3">{item.title}</h3>
                  <Prose size="sm">{item.body}</Prose>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="agi-lp-section" aria-labelledby="agi-integrations-wired-title">
          <div className="agi-ds-container">
            <div className="agi-lp-heading">
              <h2 className="agi-ds-h2" id="agi-integrations-wired-title">
                What connects today.
              </h2>
            </div>
            <Ledger
              caption="Integration inventory"
              rows={[
                {
                  label: 'Providers',
                  value: `The CLI takes a key for its built-in providers and for OpenAI-compatible endpoints you configure, and each provider bills you directly. ${BYOK_SURFACES.availability}`,
                },
                {
                  label: 'Local runtimes',
                  value: `${CLI_LOCAL_RUNTIMES.label} in the CLI. Free, offline-capable after setup, no account required. Desktop chat is cloud only; Desktop local coding sessions reach them through the CLI. ${CLI_AVAILABILITY_NOTE}`,
                },
                {
                  label: 'MCP transports',
                  value: `stdio, SSE, and streamable HTTP, mounted from the CLI. ${CLI_AVAILABILITY_NOTE}`,
                },
                {
                  label: 'Native messaging',
                  value: `Chrome MV3 extension to Desktop, paired over loopback on localhost:${BROWSER_BRIDGE_DEFAULT_PORT}. ${BRIDGE_SURFACE_STATES}`,
                },
                {
                  label: 'Editor',
                  value: `VS Code extension with the @agi chat participant. VS Code is ${SURFACE_STATUS.vscode.toLowerCase()}.`,
                },
                ...(CONNECTORS_RELEASED
                  ? []
                  : [{ label: 'Connected apps', value: CONNECTORS_COMING_SOON_DETAIL }]),
              ]}
            />
          </div>
        </section>

        <section
          className="agi-lp-close agi-ds-slab"
          aria-labelledby="agi-integrations-close-title"
        >
          <div className="agi-ds-container">
            <div className="agi-lp-close-inner">
              <h2 className="agi-ds-h2" id="agi-integrations-close-title">
                One connection at a time, each one visible.
              </h2>
              <Prose size="lg">
                The CLI starts from a provider key or a local runtime, and MCP servers are added as
                the work demands, with every permission visible. {CLI_AVAILABILITY_NOTE}
                {CONNECTORS_NOTE}
              </Prose>
              <ButtonRow>
                <Button href="/providers">See providers</Button>
                <Button href="/api-docs" variant="secondary">
                  Read API docs
                </Button>
              </ButtonRow>
            </div>
          </div>
        </section>
      </main>
      <MarketingFooter />
    </div>
  );
}
