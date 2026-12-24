import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';

import { buildMetadata } from '@/lib/seo/metadata';
import { getSnapshotRecords, getSnapshotView } from '@/lib/connectors/directory/memory-cache';
import { isConnectableNow, networkRemoteUrl } from '@/lib/connectors/directory/snapshot-view';
import type { DirectoryRecord } from '@/lib/connectors/directory/types';
import { Action } from '@/features/site/components/Action';
import { SitePage } from '@/features/site/components/SitePage';
import { Facts, type Fact } from '@/features/site/organisations/Facts';
import styles from '@/features/site/organisations/directory.module.css';
import { DirectoryCardIcon, DirectoryMonogram } from '../DirectoryCardIcon';
import {
  AUTH_MODE_LABELS,
  BADGE_LABELS,
  BADGE_NOTE,
  BASE_PATH,
  CONNECTORS_RELEASE_NOTE,
  CONNECTORS_RELEASED,
  NOT_PROVIDED,
  connectCta,
  directoryIconHref,
  SOURCE_LABELS,
  directoryRecordIdCandidates,
  directoryRecordPath,
  isIndexableDirectoryRecord,
  safeExternalUrl,
} from '../directory-public';
import { isDirectoryVisitorSignedIn } from '../directory-visitor';

export const dynamic = 'force-dynamic';

const CONNECT_STEPS = CONNECTORS_RELEASED
  ? 'After you sign in and choose Connect, the provider asks for its own sign-in or key where it needs one, and every tool stays behind your per-tool permission.'
  : `${CONNECTORS_RELEASE_NOTE} Where a connector is open, you sign in and choose Connect, the provider asks for its own sign-in or key where it needs one, and every tool stays behind your per-tool permission.`;

interface PageProps {
  params: Promise<{ id: string[] }>;
}

function findRecord(records: readonly DirectoryRecord[], segments: readonly string[]) {
  for (const id of directoryRecordIdCandidates(segments)) {
    const record = records.find((entry) => entry.id === id && isConnectableNow(entry));
    if (record) return record;
  }
  return undefined;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const record = findRecord(await getSnapshotRecords(), id);
  if (!record) return { robots: { index: false, follow: false } };

  return buildMetadata({
    title: `${record.name} MCP connector`,
    description:
      record.description.trim().slice(0, 155) ||
      `Publisher, sign-in requirement and listed tools for ${record.name}.`,
    path: directoryRecordPath(record.id),
    robots: isIndexableDirectoryRecord(record) ? undefined : { index: false, follow: true },
  });
}

function publisherLink(value: string | null, label: string) {
  const href = safeExternalUrl(value);
  return href ? (
    <a href={href} className="s-link" rel="nofollow noopener noreferrer">
      {label}
    </a>
  ) : (
    NOT_PROVIDED
  );
}

function endpointHost(record: DirectoryRecord): string {
  const href = safeExternalUrl(networkRemoteUrl(record));
  return href ? new URL(href).host : NOT_PROVIDED;
}

function refreshLabel(value: string | null): string {
  if (!value) return NOT_PROVIDED;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? NOT_PROVIDED : date.toISOString();
}

export default async function ConnectorDetailPage({ params }: PageProps) {
  const { id } = await params;
  const snapshot = await getSnapshotView();
  const record = findRecord(snapshot.records, id);
  if (!record) notFound();
  // Read after the record is found: an address no record answers, such as an
  // image path the proxy skips, is a 404 and has no session to read.
  const cta = connectCta(
    await isDirectoryVisitorSignedIn(BASE_PATH, directoryRecordPath(record.id)),
  );

  const authorHref = safeExternalUrl(record.authorUrl);
  const author = record.authorName?.trim();
  const rows: Fact[] = [
    { label: 'Publisher', value: record.publisher || NOT_PROVIDED },
    {
      label: 'Author',
      value: author && authorHref ? publisherLink(authorHref, author) : author || NOT_PROVIDED,
    },
    { label: 'Listed from', value: SOURCE_LABELS[record.sourceRegistry] },
    { label: 'Sign-in at the provider', value: AUTH_MODE_LABELS[record.authMode] },
    { label: 'Endpoint host', value: endpointHost(record) },
    { label: 'Version', value: record.version || NOT_PROVIDED },
    { label: 'Documentation', value: publisherLink(record.documentationUrl, 'Documentation') },
    { label: 'Website', value: publisherLink(record.websiteUrl, 'Website') },
    { label: 'Source', value: publisherLink(record.repositoryUrl, 'Source repository') },
    { label: 'Support', value: publisherLink(record.supportUrl, 'Support') },
    { label: 'Privacy policy', value: publisherLink(record.privacyPolicyUrl, 'Privacy policy') },
    {
      label: 'Index refreshed',
      value: `${refreshLabel(snapshot.lastSyncAt)}. This is not a review of this connector.`,
    },
  ];

  const icon = directoryIconHref(record);

  return (
    <SitePage>
      <section className={`s-wrap ${styles.recordHero}`} aria-labelledby="agi-connector-title">
        <div className={styles.recordName}>
          {icon ? (
            <DirectoryCardIcon src={icon} monogram={record.monogram} />
          ) : (
            <DirectoryMonogram>{record.monogram}</DirectoryMonogram>
          )}
          <h1 className="s-hero" id="agi-connector-title">
            {record.name}
          </h1>
        </div>
        <p className="s-lead">
          {record.description.trim() || 'The publisher has not provided a description.'}
        </p>
        <div className="s-actions">
          <Action href={cta.href}>{cta.label}</Action>
          <Action href={BASE_PATH} kind="line">
            Back to the directory
          </Action>
        </div>
      </section>

      <div className={`s-wrap ${styles.sheet}`}>
        <section className={styles.about} aria-labelledby="agi-connector-record-title">
          <h2 id="agi-connector-record-title" className="s-h2">
            About this connector.
          </h2>
          <p>
            <strong>{BADGE_LABELS[record.badge]}.</strong> {BADGE_NOTE}
          </p>
          <p>Reading this page connects nothing. {CONNECT_STEPS}</p>
        </section>
        <Facts caption="The record" rows={rows} dense />
        <section className={styles.toolsPart} aria-labelledby="agi-connector-tools-title">
          <div className={styles.about}>
            <h2 id="agi-connector-tools-title" className="s-h2">
              Listed tools.
            </h2>
            {record.toolNames.length === 0 ? (
              <p>Tool list not published.</p>
            ) : (
              <p>
                {record.toolNames.length.toLocaleString()} listed{' '}
                {record.toolNames.length === 1 ? 'tool' : 'tools'}. Names as the server lists them;
                AGI has not grouped or reviewed them.
              </p>
            )}
          </div>
          {record.toolNames.length === 0 ? null : (
            <ul className="s-chips" role="list" aria-label="Listed tools">
              {record.toolNames.map((name, index) => (
                <li key={`${index}:${name}`} className={`s-chip ${styles.tool}`}>
                  <code>{name}</code>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </SitePage>
  );
}
