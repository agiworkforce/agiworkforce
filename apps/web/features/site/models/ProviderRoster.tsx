import { Plus } from 'lucide-react';
import { CompanyMark } from '@/features/site/components/CompanyMark';
import { CopyLine } from '@/features/site/components/CopyLine';
import styles from './providers.module.css';

export interface RosterProvider {
  id: string;
  label: string;
  kind: 'cloud' | 'gateway' | 'local';
  billing: string;
  defaultModel: string;
  models: readonly string[];
  command: string;
  envVar?: string;
}

const KIND_LABEL: Record<RosterProvider['kind'], string> = {
  cloud: 'Your key',
  gateway: 'Gateway',
  local: 'Local runtime',
};

const NAMES_PER_SCROLL = 24;

/**
 * Who takes a key, one to a line. A line opens onto the models that key reaches and the command
 * that uses it. The lines share a name, so the browser keeps one open at a time.
 */
export function ProviderRoster({
  label,
  providers,
  group,
  open,
}: {
  label: string;
  providers: readonly RosterProvider[];
  group: string;
  /** The provider whose line starts open. */
  open?: string;
}) {
  return (
    <ul className={styles['roster']} role="list" aria-label={label}>
      {providers.map((provider) => (
        <li key={provider.id} data-kind={provider.kind}>
          <details name={group} open={provider.id === open}>
            <summary>
              <CompanyMark company={provider.id} size={24} />
              <span className={styles['name']} data-part="name">
                {provider.label}
              </span>
              <span className={styles['facts']}>
                <span data-part="kind">{KIND_LABEL[provider.kind]}</span>
                <span data-part="count">
                  {provider.models.length > 0
                    ? `${provider.models.length} ${provider.models.length === 1 ? 'model' : 'models'}`
                    : 'Lists its own models'}
                </span>
              </span>
              <Plus aria-hidden="true" strokeWidth={1.5} />
            </summary>
            <div className={styles['open']}>
              <CopyLine command={provider.command} />
              <dl className={styles['use']}>
                <div>
                  <dt>Billing</dt>
                  <dd data-part="billing">{provider.billing}</dd>
                </div>
                {provider.defaultModel ? (
                  <div>
                    <dt>Default model</dt>
                    <dd>
                      <code data-part="default">{provider.defaultModel}</code>
                    </dd>
                  </div>
                ) : null}
                {provider.envVar ? (
                  <div>
                    <dt>Key</dt>
                    <dd>
                      <code>{provider.envVar}</code>
                    </dd>
                  </div>
                ) : null}
              </dl>
              {provider.models.length > 0 ? (
                <div
                  className={styles['models']}
                  {...(provider.models.length > NAMES_PER_SCROLL
                    ? {
                        role: 'region',
                        tabIndex: 0,
                        'data-long': '',
                        'aria-label': `Every model under ${provider.label}`,
                      }
                    : null)}
                >
                  <ul role="list" aria-label={`Models under ${provider.label}`}>
                    {provider.models.map((model) => (
                      <li key={model}>{model}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
}
