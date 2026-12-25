import { modelsCatalogJson } from '@agiworkforce/types';
import { buildMetadata } from '@/lib/seo/metadata';
import { Action } from '@/features/site/components/Action';
import { CompanyMark } from '@/features/site/components/CompanyMark';
import { CopyLine } from '@/features/site/components/CopyLine';
import { Reveal } from '@/features/site/components/Reveal';
import { SitePage } from '@/features/site/components/SitePage';
import styles from '@/features/site/developers/byok/byok.module.css';
import { KeyDesk, type KeyProvider } from '@/features/site/developers/byok/KeyDesk';
import { CLI_KEY_PROVIDERS } from '@/lib/byok-providers';
import { BYOK_SURFACES } from '@/lib/marketing-constants';
import { SURFACE_STATUS } from '@/lib/surface-status';
import { byokProviderLabels } from './byok-providers';

export const metadata = buildMetadata({
  title: 'BYOK AI: use your own API key',
  description:
    'Use your own OpenAI, Anthropic, Google or other provider API key in the agi command line. Where the key is stored, who bills you and which providers work.',
  path: '/byok',
});

const LABELS = byokProviderLabels();
const CATALOG_IDS = Object.keys(modelsCatalogJson.providers);

const PROVIDERS: readonly KeyProvider[] = CLI_KEY_PROVIDERS.map((provider, index) => ({
  id: provider.id,
  label: LABELS[index] ?? provider.label,
  cliLabel: provider.label,
  envVar: provider.envVar,
  mark: (
    <CompanyMark
      company={
        provider.catalogId && CATALOG_IDS.includes(provider.catalogId)
          ? provider.catalogId
          : provider.label
      }
      size={18}
    />
  ),
}));

const CUSTODY_ROWS = [
  {
    label: 'CLI',
    value: `${SURFACE_STATUS.cli}. Keys saved with provider-key login use the OS credential store except on Linux or when AGIWORKFORCE_NO_KEYRING disables the keyring. In those cases, these saved keys use files in the CLI configuration directory.`,
  },
  {
    label: 'VS Code',
    value: `${SURFACE_STATUS.vscode}. Provider-key management requires a connected local CLI runtime and delegates key storage to that runtime. The CLI storage rules apply.`,
  },
  {
    label: 'AGI account key',
    value:
      'VS Code stores its separate AGI account API key in SecretStorage. This is distinct from provider-key management.',
  },
] as const;

const COMMANDS = [
  { label: 'agi login --help', value: 'Inspect the login command usage.' },
  {
    label: 'agi login <provider>',
    value: 'Paste a supported provider API key when prompted.',
  },
  {
    label: 'agi auth-status',
    value: 'Reports stored credentials; it does not validate the key with the provider.',
  },
] as const;

export default function ByokPage() {
  return (
    <SitePage>
      <section className="s-wrap" aria-labelledby="agi-byok-hero-title">
        <div className={styles['opening']}>
          <h1 className="s-hero s-arrive" id="agi-byok-hero-title">
            Use your own AI API key
          </h1>
          <p className="s-lead s-arrive" style={{ '--s-i': 1 } as React.CSSProperties}>
            Bring a key from OpenAI, Anthropic, Google or another provider to the command line.
            Requests go straight to them, they bill you, and we add no charge.
          </p>
          <div className="s-actions s-arrive" style={{ '--s-i': 2 } as React.CSSProperties}>
            <Action href="/help/byok-provider-keys" arrow>
              Read the provider-key guide
            </Action>
            <Action href="/download" kind="line">
              Check surface availability
            </Action>
          </div>
        </div>
        <div className="s-arrive" style={{ '--s-i': 3 } as React.CSSProperties}>
          <KeyDesk providers={PROVIDERS} />
        </div>
      </section>

      <section className="s-wrap s-chapter" aria-labelledby="agi-byok-custody-title">
        <Reveal as="h2" className="s-h1" id="agi-byok-custody-title">
          Provider keys use the CLI runtime.{' '}
          <span className="s-tone">This is where they stay.</span>
        </Reveal>
        <dl className={styles['table']}>
          {CUSTODY_ROWS.map((row) => (
            <div key={row.label}>
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
          <div>
            <dt>Desktop</dt>
            <dd>
              Desktop runs on your AGI account and takes no provider key. CLI Cloud requests require
              an AGI account token rather than a saved provider API key.
            </dd>
          </div>
        </dl>
      </section>

      <section className={`s-mist ${styles['commands']}`} aria-labelledby="agi-byok-env-title">
        <div className="s-wrap">
          <div className={styles['commandsHead']}>
            <h2 className="s-h1" id="agi-byok-env-title">
              Add and inspect a provider key
            </h2>
            <p>
              Name a supported provider when adding a key: a bare <code>agi login</code> starts AGI
              cloud sign-in instead. The{' '}
              <a href="/help/byok-provider-keys" className="s-link">
                provider-key guide
              </a>{' '}
              has storage rules and custom endpoint configuration.
            </p>
          </div>
          <ul role="list">
            {COMMANDS.map((entry) => (
              <li key={entry.label}>
                <CopyLine command={entry.label} />
                <p>{entry.value}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="s-wrap s-chapter" aria-labelledby="agi-byok-scope-title">
        <div className={styles['scope']}>
          <div className={styles['scopeText']}>
            <h2 className="s-h1" id="agi-byok-scope-title">
              What BYOK covers
            </h2>
            <p>
              Bring your own API keys to AGI {BYOK_SURFACES.label}. {BYOK_SURFACES.exclusion}
            </p>
          </div>
          <div className={styles['scopeText']}>
            <dl className={styles['table']}>
              <div>
                <dt>Surfaces</dt>
                <dd>{BYOK_SURFACES.compact}</dd>
              </div>
              <div>
                <dt>Availability</dt>
                <dd>{BYOK_SURFACES.availability}</dd>
              </div>
              <div>
                <dt>Provider-key storage</dt>
                <dd>CLI runtime</dd>
              </div>
              <div>
                <dt>Account sign-in</dt>
                <dd>Separate from provider-key login</dd>
              </div>
              <div>
                <dt>Moving a thread</dt>
                <dd>
                  Carrying an existing thread across local, BYOK, and managed cloud is a separate
                  question, answered on the{' '}
                  <a href="/faq" className="s-link">
                    FAQ
                  </a>
                  .
                </dd>
              </div>
              <div>
                <dt>Choosing a provider</dt>
                <dd>
                  Use the{' '}
                  <a href="/providers" className="s-link">
                    provider catalog
                  </a>{' '}
                  and the product&rsquo;s model picker. Review your provider&rsquo;s billing and
                  data-use terms before using a key.
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </section>
    </SitePage>
  );
}
