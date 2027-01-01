import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { buildMetadata } from '@/lib/seo/metadata';
import { Action } from '@/features/site/components/Action';
import { SitePage } from '@/features/site/components/SitePage';
import { CopyCommand } from '@/features/site/library/CopyCommand';
import styles from '@/features/site/library/plugins.module.css';
import {
  detailInstallCommand,
  loadPluginEntry,
  loadPluginReleaseHistory,
} from '@/features/plugins/server/registry-source';
import type { PluginVersionRecord } from '@/lib/services/plugin-lifecycle';
import {
  isPluginEntryInstallable,
  isPluginEntryWebInstallable,
  type PluginRegistryEntry,
} from '@agiworkforce/types';
import {
  pluginCliInstallNote,
  pluginRequiredConnectorsHeading,
  pluginStatusLabel,
} from '@/features/plugins/availability';
import { CLI_AVAILABILITY_NOTE } from '@/lib/surface-status';
import { ConnectorChecklist } from './ConnectorChecklist';

interface Props {
  params: Promise<{ id: string }>;
}

export const dynamic = 'force-dynamic';

const UNBREAKABLE_TEXT = { overflowWrap: 'anywhere' } as const;
const INSTALL_PINNED_TITLE = 'Install from the CLI, with the checksum pinned.';
const INSTALL_CLI_TITLE = 'Install from the CLI.';
const UNAVAILABLE_TITLE = 'Registry unreachable';

function sourceLabel(source: PluginRegistryEntry['source']): string {
  if (source === 'builtin') return 'Built-in';
  if (source === 'marketplace') return 'Marketplace';
  return 'Custom';
}

const RELEASE_STATUS_LABELS: Readonly<Record<PluginVersionRecord['status'], string>> = {
  draft: 'Draft, not offered',
  in_review: 'In review',
  published: 'Published',
  deprecated: 'Deprecated, do not install',
  suspended: 'Suspended, installs stopped',
};

function releaseRowValue(release: PluginVersionRecord, currentVersion: string): string {
  const label = RELEASE_STATUS_LABELS[release.status];
  const state = release.version === currentVersion ? `${label}, current` : label;
  const note = release.lifecycleReason || release.changelog;
  return note ? `${state}. ${note}` : state;
}

function Facts({
  caption,
  rows,
}: {
  caption: string;
  rows: readonly { label: string; value: string }[];
}) {
  return (
    <ul className={styles['record']} role="list" aria-label={caption}>
      {rows.map((row) => (
        <li key={row.label}>
          <span>{row.label}</span>
          <span>{row.value}</span>
        </li>
      ))}
    </ul>
  );
}

function Names({ caption, names }: { caption: string; names: readonly string[] }) {
  return (
    <ul className="s-chips" role="list" aria-label={caption}>
      {names.map((name) => (
        <li className="s-chip" key={name}>
          {name}
        </li>
      ))}
    </ul>
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const result = await loadPluginEntry(id);
  if (result.status === 'missing') notFound();
  if (result.status !== 'ok') {
    return { title: UNAVAILABLE_TITLE, robots: { index: false, follow: true } };
  }
  return buildMetadata({
    title: `${result.entry.name} plugin`,
    description: result.entry.description,
    path: `/plugins/${result.entry.id}`,
  });
}

export default async function PluginDetailPage({ params }: Props) {
  const { id } = await params;
  const result = await loadPluginEntry(id);

  if (result.status === 'missing') {
    notFound();
  }

  if (result.status === 'unavailable') {
    return (
      <SitePage>
        <section
          className={`s-wrap ${styles['packHead']}`}
          aria-labelledby="agi-plugin-unavailable-title"
        >
          <h1 className="s-hero" id="agi-plugin-unavailable-title">
            {UNAVAILABLE_TITLE}.
          </h1>
          <p className="s-lead">
            The plugin registry is temporarily unavailable, so this pack cannot be shown right now.
            Reload in a moment.
          </p>
          <div className="s-actions">
            <Action href="/plugins" kind="line">
              Back to plugins
            </Action>
          </div>
        </section>
      </SitePage>
    );
  }

  const { entry, manifestPublished } = result;
  const releases = await loadPluginReleaseHistory(entry.id);
  const installable = isPluginEntryInstallable(entry);
  const webInstallable = isPluginEntryWebInstallable(entry);
  const installCommand =
    installable && entry.distribution
      ? `agi plugin install ${entry.distribution.manifestUrl}${
          entry.distribution.sha256 ? ` --integrity sha256:${entry.distribution.sha256}` : ''
        }`
      : detailInstallCommand(entry);

  return (
    <SitePage>
      <section className={`s-wrap ${styles['packHead']}`} aria-labelledby="agi-plugin-title">
        <h1 className="s-hero" id="agi-plugin-title">
          {entry.name}
        </h1>
        <p className="s-lead">
          {entry.description}{' '}
          {webInstallable ? (
            <strong>Managed in Website Settings.</strong>
          ) : installable ? (
            <strong>Published. {pluginCliInstallNote()}</strong>
          ) : entry.status === 'deprecated' ? (
            <strong>Deprecated. This pack should no longer be installed.</strong>
          ) : installCommand !== null ? (
            <strong>The web app cannot run this one. {pluginCliInstallNote()}</strong>
          ) : (
            <strong>
              Listed in the registry, with no published artifact yet. There is nothing to install so
              far.
            </strong>
          )}
        </p>
        <div className="s-actions">
          {webInstallable ? (
            <Action href="/apps">Open Plugin settings</Action>
          ) : installCommand === null ? (
            <Action href="/plugins#install">How installation works</Action>
          ) : null}
          <Action href="/plugins" kind="line">
            Back to plugins
          </Action>
        </div>
      </section>

      <div className="s-wrap">
        <div className={styles['manifest']}>
          <div className={styles['manifestBar']}>
            <span>{entry.id}</span>
          </div>

          <section aria-labelledby="agi-plugin-contents-title">
            <h2 id="agi-plugin-contents-title">Contents</h2>
            <Facts
              caption={`What ${entry.name} contains`}
              rows={[
                {
                  label: 'Skills',
                  value:
                    entry.declaredSkills.length === 0
                      ? 'None declared'
                      : `${entry.declaredSkills.length} declared`,
                },
                {
                  label: 'Capabilities',
                  value:
                    entry.capabilities.length === 0
                      ? 'None declared'
                      : `${entry.capabilities.length} declared`,
                },
                {
                  label: 'Status',
                  value: pluginStatusLabel(entry, { cliCommand: installCommand }),
                },
              ]}
            />
          </section>

          {installCommand ? (
            <section aria-labelledby="agi-plugin-install-title">
              <h2 id="agi-plugin-install-title">
                {entry.distribution ? INSTALL_PINNED_TITLE : INSTALL_CLI_TITLE}
              </h2>
              <div>
                <div className={styles['command']}>
                  <code data-testid="plugin-install-command" style={UNBREAKABLE_TEXT}>
                    {installCommand}
                  </code>
                  <CopyCommand command={installCommand} />
                </div>
                {CLI_AVAILABILITY_NOTE ? <p>{CLI_AVAILABILITY_NOTE}</p> : null}
              </div>
            </section>
          ) : null}

          <section aria-labelledby="agi-plugin-skills-title">
            <h2 id="agi-plugin-skills-title">Declared skills</h2>
            <div>
              {entry.declaredSkills.length === 0 ? (
                <p>No skills declared for this plugin.</p>
              ) : (
                <Names caption={`Skills in ${entry.name}`} names={entry.declaredSkills} />
              )}
              {!manifestPublished ? (
                <p>
                  These are the pack&apos;s declared contents. No manifest has been published yet,
                  so the exact commands, agents, and MCP servers are not final.
                </p>
              ) : null}
            </div>
          </section>

          {entry.capabilities.length > 0 ? (
            <section aria-labelledby="agi-plugin-capabilities-title">
              <h2 id="agi-plugin-capabilities-title">Declared capabilities</h2>
              <div>
                <Names caption={`Capabilities for ${entry.name}`} names={entry.capabilities} />
                <p>
                  These are declarations shown for review. They are not enforced by a sandbox today,
                  so treat them as what the author says the pack does, not as a guarantee.
                </p>
              </div>
            </section>
          ) : null}

          <section aria-labelledby="agi-plugin-connectors-title">
            <h2 id="agi-plugin-connectors-title">{pluginRequiredConnectorsHeading()}</h2>
            <div>
              <ConnectorChecklist connectorIds={entry.requiredConnectors} />
            </div>
          </section>

          <section aria-labelledby="agi-plugin-facts-title">
            <h2 id="agi-plugin-facts-title">Details</h2>
            <Facts
              caption={`${entry.name} record`}
              rows={[
                {
                  label: 'Publisher',
                  value: `${entry.publisher.name}${entry.publisher.kind === 'first-party' ? ' (first-party)' : ' (third-party)'}`,
                },
                { label: 'Version', value: `v${entry.version}` },
                { label: 'Category', value: entry.category },
                { label: 'Source', value: sourceLabel(entry.source) },
                {
                  label: 'Integrity',
                  value: entry.integrity.sha256
                    ? `sha256:${entry.integrity.sha256.slice(0, 16)}…, unsigned`
                    : 'No published checksum, unsigned',
                },
              ]}
            />
          </section>

          {releases.length > 0 ? (
            <section aria-labelledby="agi-plugin-releases-title">
              <h2 id="agi-plugin-releases-title">Release history</h2>
              <div>
                <Facts
                  caption={`${entry.name} release history`}
                  rows={releases.map((release) => ({
                    label: `v${release.version}`,
                    value: releaseRowValue(release, entry.version),
                  }))}
                />
                <p>
                  Updating to a newer version re-checks what it asks for. A version that adds a
                  permission the installed one did not have is held for your review before it runs.
                </p>
              </div>
            </section>
          ) : null}
        </div>
      </div>
    </SitePage>
  );
}
