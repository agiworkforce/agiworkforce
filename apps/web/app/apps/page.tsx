import Link from 'next/link';
import { SettingsModalRedirect } from '@/features/settings/components/SettingsModalRedirect';
import styles from '@/features/site/library/signed-out.module.css';
import { pluginAvailabilityClaim, pluginStatusLabel } from '@/features/plugins/availability';
import {
  loadPluginCatalog,
  type PluginCatalogResult,
} from '@/features/plugins/server/registry-source';
import { getRequestIdentity } from '@/lib/server/identity';
import { SignedOutSurface } from '@shared/components/marketing/SignedOutSurface';
import { reportUnreadableIdentity } from '@/lib/server/unreadable-identity';
import { CONNECTORS_COMING_SOON_DETAIL, connectorsReleased } from '@agiworkforce/types';

const CATALOGUE_PATH = '/plugins';
const CATALOGUE_TITLE_ID = 'agi-apps-catalogue-title';
const APP_DEFINITION =
  'An app is a pack you install into the assistant. On the web, installing one adds the skills it declares and connects no service by itself.';
const CATALOGUE_ACCESS =
  'The catalogue below is public. Installing an app needs an account, and which apps you can install depends on your workspace.';
const LEDE = [
  APP_DEFINITION,
  ...(connectorsReleased() ? [] : [CONNECTORS_COMING_SOON_DETAIL]),
  CATALOGUE_ACCESS,
].join(' ');

async function isSignedIn(): Promise<boolean> {
  try {
    return (await getRequestIdentity()).isSignedIn;
  } catch (error) {
    reportUnreadableIdentity(error, '/apps');
    return false;
  }
}

function AppsCatalogue({ catalog }: { catalog: PluginCatalogResult }) {
  return (
    <section
      id="apps-catalogue"
      className={`s-wrap ${styles['catalogue']}`}
      aria-labelledby={CATALOGUE_TITLE_ID}
    >
      <div className={styles['catalogueHead']}>
        <h2 className="s-h2" id={CATALOGUE_TITLE_ID}>
          The public catalogue.
        </h2>
        <p role="status">{pluginAvailabilityClaim(catalog)}</p>
      </div>
      {catalog.status === 'ok' && catalog.entries.length > 0 ? (
        <>
          <ul className={styles['packs']} role="list">
            {catalog.entries.map((entry) => (
              <li key={entry.id}>
                <h3>
                  <Link href={`${CATALOGUE_PATH}/${entry.id}`}>{entry.name}</Link>
                </h3>
                <p>{entry.description}</p>
                <p>{pluginStatusLabel(entry)}</p>
              </li>
            ))}
          </ul>
          <p className={styles['note']}>
            Each entry opens its own page, and <Link href={CATALOGUE_PATH}>the plugins page</Link>{' '}
            explains what a status means.
          </p>
        </>
      ) : null}
    </section>
  );
}

export default async function AppsPage() {
  if (await isSignedIn()) {
    return <SettingsModalRedirect section="plugins" />;
  }

  return (
    <SignedOutSurface
      heading="Apps are packs you install into AGI"
      redirectTo="/apps"
      signInLabel="Sign in to install apps"
      secondary={{ href: '/plugins', label: 'How plugins work' }}
      after={<AppsCatalogue catalog={await loadPluginCatalog()} />}
    >
      {LEDE}
    </SignedOutSurface>
  );
}
