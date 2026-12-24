import { buildMetadata } from '@/lib/seo/metadata';
import { Header } from '@shared/components/layout/Header';
import Link from 'next/link';
import {
  Ledger,
  MarketingFooter,
  Prose,
  Section,
  Stack,
} from '@/features/marketing/components/system';
import { PageHero } from '@/features/marketing/components/pages/surfaces/Shared';
import { LinkGrid } from '@/features/marketing/components/pages/features/Shared';
import { loadPluginCatalog } from '@/features/plugins/server/registry-source';
import {
  pluginAvailabilityClaim,
  pluginConnectorWiringNote,
  pluginModelHeading,
  pluginStatusLabel,
  pluginStatusMeaningNote,
} from '@/features/plugins/availability';
import { CLI_AVAILABILITY_NOTE } from '@/lib/surface-status';
import { PRODUCT_NAMES, type PluginRegistryEntry } from '@agiworkforce/types';
import { PluginsCta } from './PluginsCta';

export const metadata = buildMetadata({
  title: 'AI plugins: packs of skills and connectors',
  description:
    'Packs of skills, commands and connector wiring you can install. What a plugin can contain, how an install is checked, and which packs are ready to use.',
  path: '/plugins',
});

export const dynamic = 'force-dynamic';

const PLUGIN_CONTENTS = [
  {
    label: 'Commands, agents and skills',
    value:
      'Markdown files. Slash commands wait until you use them; skills join the skill list as soon as the plugin loads.',
  },
  {
    label: 'Hooks',
    value:
      'Shell commands that run on session events. They load only from plugins in your home directory, never from a repository you cloned.',
  },
  {
    label: 'MCP servers',
    value:
      'A server the plugin starts or connects to. By default it runs as a process on your computer; it can also name a web address.',
  },
] as const;

const INSTALL_CHECKS = [
  {
    label: 'Checksum',
    value:
      'The command line hashes every file with SHA-256 and compares it with the value you pass. A mismatch deletes the download.',
  },
  { label: 'Manifest', value: 'A folder with no recognized manifest is deleted after the copy.' },
  {
    label: 'Paths',
    value: 'An entry that points outside the plugin folder is refused when it loads.',
  },
] as const;

function sourceLabel(source: PluginRegistryEntry['source']): string {
  if (source === 'builtin') return 'Built-in';
  if (source === 'marketplace') return 'Marketplace';
  return 'Custom';
}

export default async function PluginsPage() {
  const catalog = await loadPluginCatalog();
  const entries = catalog.status === 'ok' ? catalog.entries : [];

  return (
    <div data-design="agi" className="agi-ds-page">
      <Header />
      <main id="main-content">
        <PageHero
          id="agi-plugins-title"
          title="Plugins add skills, commands and connections in one install"
          lede={pluginAvailabilityClaim(catalog)}
          ctas={[
            { href: '#catalogue', label: 'See the packs' },
            { href: '/skills', label: 'How skills work', variant: 'secondary' },
          ]}
        />

        <section className="agi-lp-section" aria-labelledby="agi-plugins-model-title">
          <div className="agi-ds-container">
            <div className="agi-lp-heading">
              <h2 className="agi-ds-h2" id="agi-plugins-model-title">
                {pluginModelHeading()}
              </h2>
            </div>
            <div className="agi-ds-grid-2">
              {[
                {
                  title: 'Bundled skills',
                  body: 'Each pack ships skill prompts written for one workflow.',
                },
                {
                  title: 'Connector wiring',
                  body: pluginConnectorWiringNote(),
                },
                {
                  title: 'What a status means',
                  body: pluginStatusMeaningNote(),
                },
              ].map((item) => (
                <div className="agi-ds-card" style={{ padding: '1.5rem' }} key={item.title}>
                  <h3 className="agi-ds-h3">{item.title}</h3>
                  <Prose size="sm">{item.body}</Prose>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section
          className="agi-lp-section"
          id="catalogue"
          aria-labelledby="agi-plugins-catalog-title"
        >
          <div className="agi-ds-container">
            <div className="agi-lp-heading">
              <h2 className="agi-ds-h2" id="agi-plugins-catalog-title">
                Packs in the catalogue
              </h2>
            </div>

            {catalog.status !== 'ok' ? (
              <p className="agi-ds-prose" role="status">
                The plugin registry is temporarily unreachable, so the catalogue cannot be shown
                right now. Nothing is wrong with your account. Reload in a moment.
              </p>
            ) : entries.length === 0 ? (
              <Prose>
                No packs are published to the registry yet. This page will list them as soon as the
                first one lands.
              </Prose>
            ) : (
              <LinkGrid
                items={entries.map((entry) => ({
                  meta: `${entry.category} · ${sourceLabel(entry.source)} · ${pluginStatusLabel(entry)}`,
                  title: entry.name,
                  href: `/plugins/${entry.id}`,
                  body:
                    entry.declaredSkills.length > 0 ? (
                      <>
                        {entry.description}{' '}
                        <code>{entry.declaredSkills.slice(0, 3).join(', ')}</code>
                      </>
                    ) : (
                      entry.description
                    ),
                }))}
              />
            )}
          </div>
        </section>

        <Section id="inside" labelledBy="agi-plugins-inside-title" rule>
          <Stack gap="loose">
            <Stack gap="tight">
              <h2 className="agi-ds-h2" id="agi-plugins-inside-title">
                What a command line plugin can contain
              </h2>
              <Prose>
                In the {PRODUCT_NAMES.cli} a plugin is a folder with a manifest. Some of it is text
                and some of it runs on your computer, so read a plugin before you trust it.
              </Prose>
            </Stack>
            <Ledger caption="What a plugin can contain" rows={PLUGIN_CONTENTS} />
          </Stack>
        </Section>

        <Section id="checks" labelledBy="agi-plugins-checks-title" rule ground="2">
          <Stack gap="loose">
            <h2 className="agi-ds-h2" id="agi-plugins-checks-title">
              How an install is checked
            </h2>
            <Ledger caption="Plugin install checks" rows={INSTALL_CHECKS} />
            <Prose>
              Once loaded, a plugin&rsquo;s tools follow the same{' '}
              <Link href="/features/tools" className="agi-ds-link">
                tool permissions
              </Link>{' '}
              as every other tool.
            </Prose>
          </Stack>
        </Section>

        <section
          className="agi-lp-close agi-ds-slab"
          id="install"
          aria-labelledby="agi-plugins-cta-title"
        >
          <div className="agi-ds-container">
            <div className="agi-lp-close-inner">
              <h2 className="agi-ds-h2" id="agi-plugins-cta-title">
                Install a pack from the catalogue.
              </h2>
              <Prose size="lg">
                A pack marked Available on Web installs into your account from the plugins section
                of Settings, and its skills join the assistant on your next message. A pack that has
                published an integrity-pinned artifact prints its {PRODUCT_NAMES.cli} install
                command on its own page. {CLI_AVAILABILITY_NOTE} A pack still marked declared prints
                none, because there is nothing published to install yet.
              </Prose>
              <PluginsCta />
            </div>
          </div>
        </section>
      </main>
      <MarketingFooter />
    </div>
  );
}
