import { buildMetadata } from '@/lib/seo/metadata';
import Link from 'next/link';
import { Action, Arrow } from '@/features/site/components/Action';
import { SitePage } from '@/features/site/components/SitePage';
import { Row, Term } from '@/features/site/developers/Term';
import { PackConnectors } from '@/features/site/library/PackConnectors';
import styles from '@/features/site/library/plugins.module.css';
import { loadSkillFirstWords } from '@/features/skills/server/skill-first-words';
import { loadPluginCatalog } from '@/features/plugins/server/registry-source';
import {
  pluginAvailabilityClaim,
  pluginConnectorWiringNote,
  pluginModelHeading,
  pluginStatusLabel,
  pluginStatusMeaningNote,
} from '@/features/plugins/availability';
import { CLI_AVAILABILITY_NOTE } from '@/lib/surface-status';
import {
  isPluginEntryInstallable,
  isPluginEntryWebInstallable,
  PRODUCT_NAMES,
  type PluginRegistryEntry,
} from '@agiworkforce/types';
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

function canInstall(entry: PluginRegistryEntry): boolean {
  return isPluginEntryWebInstallable(entry) || isPluginEntryInstallable(entry);
}

function Pack({
  entry,
  firstWords,
}: {
  entry: PluginRegistryEntry;
  firstWords: ReadonlyMap<string, string>;
}) {
  const front = entry.declaredSkills.at(-1);
  return (
    <li className={`s-box ${styles['pack']}`}>
      <div className={styles['top']}>
        <p>{`${entry.category} · ${sourceLabel(entry.source)} · ${pluginStatusLabel(entry)}`}</p>
        <PackConnectors connectorIds={entry.requiredConnectors} />
      </div>
      <div className={`s-box-show ${styles['face']}`}>
        <ul role="list" aria-label={`Skills in ${entry.name}`}>
          {entry.declaredSkills.map((skill) => (
            <li key={skill}>
              {skill}
              {skill === front && firstWords.has(skill) ? <p>{firstWords.get(skill)}</p> : null}
            </li>
          ))}
        </ul>
      </div>
      <div className="s-box-words">
        <div>
          <h3>
            <Link href={`/plugins/${entry.id}`} className="s-box-name">
              {entry.name}
            </Link>
          </h3>{' '}
          <p>{entry.description}</p>
        </div>
        <span className="s-box-go" aria-hidden="true">
          <Arrow />
        </span>
      </div>
    </li>
  );
}

function Rows({
  caption,
  rows,
  across = false,
}: {
  caption: string;
  rows: readonly { label: string; value: string }[];
  across?: boolean;
}) {
  return (
    <ul className={across ? styles['across'] : styles['rows']} role="list" aria-label={caption}>
      {rows.map((row) => (
        <li key={row.label}>
          <strong>{row.label}</strong>
          <span>{row.value}</span>
        </li>
      ))}
    </ul>
  );
}

export default async function PluginsPage() {
  const [catalog, firstWords] = await Promise.all([loadPluginCatalog(), loadSkillFirstWords()]);
  const entries = catalog.status === 'ok' ? catalog.entries : [];
  const ready = entries.filter(canInstall);
  const later = entries.filter((entry) => !canInstall(entry));

  return (
    <SitePage>
      <section className={`s-wrap ${styles['head']}`} aria-labelledby="agi-plugins-title">
        <h1 className="s-hero" id="agi-plugins-title">
          Plugins add skills, commands and connections in one install
        </h1>
        <div>
          <p>{pluginAvailabilityClaim(catalog)}</p>
          <div className="s-actions">
            <Action href="#catalogue">See the packs</Action>
            <Action href="/skills" kind="line">
              How skills work
            </Action>
          </div>
        </div>
      </section>

      <section
        id="catalogue"
        className={`s-wrap ${styles['catalogue']}`}
        aria-labelledby="agi-plugins-catalog-title"
      >
        <h2 className="s-h2" id="agi-plugins-catalog-title">
          Plugin packs
        </h2>
        {catalog.status !== 'ok' ? (
          <p role="status">
            The plugin registry is temporarily unreachable, so the catalogue cannot be shown right
            now. Nothing is wrong with your account. Reload in a moment.
          </p>
        ) : entries.length === 0 ? (
          <p>
            No packs are published to the registry yet. This page will list them as soon as the
            first one lands.
          </p>
        ) : (
          <>
            {ready.length > 0 ? (
              <ul className={styles['packs']} role="list" aria-label="Packs you can install">
                {ready.map((entry) => (
                  <Pack entry={entry} firstWords={firstWords} key={entry.id} />
                ))}
              </ul>
            ) : null}
            {later.length > 0 ? (
              <ul
                className={styles['packs']}
                data-later=""
                role="list"
                aria-label="Packs you cannot install yet"
              >
                {later.map((entry) => (
                  <Pack entry={entry} firstWords={firstWords} key={entry.id} />
                ))}
              </ul>
            ) : null}
          </>
        )}
      </section>

      <section className={`s-wrap ${styles['model']}`} aria-labelledby="agi-plugins-model-title">
        <h2 className="s-h2" id="agi-plugins-model-title">
          {pluginModelHeading()}
        </h2>
        <Rows
          caption="What a pack brings"
          rows={[
            {
              label: 'Bundled skills',
              value: 'Each pack ships skill prompts written for one workflow.',
            },
            { label: 'Connector wiring', value: pluginConnectorWiringNote() },
            { label: 'What a status means', value: pluginStatusMeaningNote() },
          ]}
        />
      </section>

      <section id="inside" className={styles['inside']} aria-labelledby="agi-plugins-inside-title">
        <div className="s-wrap">
          <div className={styles['insideHead']}>
            <h2 className="s-h1" id="agi-plugins-inside-title">
              What a command line plugin can contain
            </h2>
            <p>
              In the {PRODUCT_NAMES.cli} a plugin is a folder with a manifest. Some of it is text
              and some of it runs on your computer, so read a plugin before you trust it.
            </p>
          </div>
          <Rows caption="What a plugin can contain" rows={PLUGIN_CONTENTS} across />
        </div>
      </section>

      <section
        id="checks"
        className={`s-wrap ${styles['checks']}`}
        aria-labelledby="agi-plugins-checks-title"
      >
        <h2 className="s-h1" id="agi-plugins-checks-title">
          How an install is checked
        </h2>
        <Term label={`A plugin install in the ${PRODUCT_NAMES.cli}`}>
          <Row kind="command">{'agi plugin install ./my-plugin --integrity sha256:<hex>'}</Row>
          <Row>Installed to ~/.agiworkforce/plugins/my-plugin (agi manifest), unsigned</Row>
          <Row kind="command">agi plugin install ./other-plugin</Row>
          <Row kind="soft">
            {
              'no integrity claim: an unsigned plugin needs --integrity sha256:<hex> (or --unsafe-no-integrity)'
            }
          </Row>
        </Term>
        <Rows caption="Plugin install checks" rows={INSTALL_CHECKS} across />
        <p>
          Once loaded, a plugin&rsquo;s tools follow the same{' '}
          <Link href="/features/tools">tool permissions</Link> as every other tool.
        </p>
      </section>

      <section
        id="install"
        className={`s-wrap ${styles['install']}`}
        aria-labelledby="agi-plugins-cta-title"
      >
        <h2 className="s-h2" id="agi-plugins-cta-title">
          Install a pack from the catalogue.
        </h2>
        <div>
          <p>
            A pack marked Available on Web installs into your account from the plugins section of
            Settings, and its skills join the assistant on your next message. A pack that has
            published an integrity-pinned artifact prints its {PRODUCT_NAMES.cli} install command on
            its own page. {CLI_AVAILABILITY_NOTE} A pack still marked declared prints none, because
            there is nothing published to install yet.
          </p>
          <PluginsCta />
        </div>
      </section>
    </SitePage>
  );
}
