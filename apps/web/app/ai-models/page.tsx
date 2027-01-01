import Link from 'next/link';

import { COMPANY_SITE_NAME } from '@agiworkforce/types';
import { WEB_ENTRY_HREF } from '@/features/marketing/components/system/nav';
import { Action } from '@/features/site/components/Action';
import { CompanyMark } from '@/features/site/components/CompanyMark';
import { SitePage } from '@/features/site/components/SitePage';
import { ModelTable, type ListedGroup } from '@/features/site/models/ModelTable';
import styles from '@/features/site/models/ai-models.module.css';
import { CATALOG_AS_OF } from '@/lib/marketing-constants';
import { reviewedLabel, reviewedYear } from '@/lib/comparisons/reviewed-label';
import { PUBLIC_MODEL_PRICES_READ, publicModelGroups } from '@/lib/models/public-models';
import { buildMetadata } from '@/lib/seo/metadata';

const GROUPS = publicModelGroups().filter((group) => group.models.length > 0);
const MODEL_COUNT = GROUPS.reduce((total, group) => total + group.models.length, 0);
const DEVELOPERS = [
  ...new Map(
    GROUPS.flatMap((group) =>
      group.models.map((model) => [model.developerId, model.developer] as const),
    ),
  ),
].map(([id, name]) => ({ id, name }));
const LIST = new Intl.ListFormat('en', { type: 'conjunction' });
const TOKENS = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 2 });

const LISTED: readonly ListedGroup[] = GROUPS.map((group) => ({
  id: group.id,
  label: group.label,
  summary: group.summary,
  plans: `Included in: ${group.plans}.`,
  models: group.models.map((model) => ({
    id: model.id,
    name: model.name,
    developer: model.developer,
    developerId: model.developerId,
    openWeight: model.openWeight,
    context: TOKENS.format(model.contextWindow),
    reads: LIST.format(model.inputs),
    input: model.price.inputCost,
    output: model.price.outputCost,
  })),
}));

export const metadata = buildMetadata({
  title: `AI models list ${reviewedYear(PUBLIC_MODEL_PRICES_READ)}: prices, context and plans`,
  description: `The ${MODEL_COUNT} chat models in ${COMPANY_SITE_NAME} from ${DEVELOPERS.length} developers, with the plans that include each one, its context window and its published API price.`,
  path: '/ai-models',
});

export default function AiModelsPage() {
  return (
    <SitePage>
      <section className={`s-wrap ${styles['head']}`} aria-labelledby="ai-models-title">
        <h1 className="s-hero" id="ai-models-title">
          The AI models you can use
        </h1>
        <div className={styles['lead']}>
          <p className="s-lead">
            {COMPANY_SITE_NAME} includes {MODEL_COUNT} chat models from {DEVELOPERS.length}{' '}
            developers. Pick one for each chat, or leave the choice on Auto. In the web app, each
            reply names the model that wrote it, except in Research.
          </p>
          <div className="s-actions">
            <Action href={WEB_ENTRY_HREF}>Try it free</Action>
            <Action href="/pricing" kind="line">
              Compare plans
            </Action>
          </div>
        </div>
        <ul className={`s-chips ${styles['developers']}`} aria-label="Developers">
          {DEVELOPERS.map((developer) => (
            <li key={developer.id} className="s-chip">
              <CompanyMark company={developer.id} />
              {developer.name}
            </li>
          ))}
        </ul>
      </section>

      <div className="s-wrap">
        <ModelTable groups={LISTED} />
      </div>

      <section className="s-mist" id="reading" aria-labelledby="ai-models-reading">
        <div className={`s-wrap ${styles['reading']}`}>
          <h2 className="s-h3" id="ai-models-reading">
            How to read this list
          </h2>
          <p>
            The prices are what each developer charges for its API, in US dollars per million
            tokens. The dark rule under a row is its output price, all rows to one scale. Prices
            matter if you use your own key. On a plan you pay the plan&rsquo;s price and your use is
            held to a daily, weekly or monthly allowance instead.
          </p>
          <p>
            The context window is the model&rsquo;s own limit. A plan can hold a chat to less, and{' '}
            <Link href="/pricing" className="s-link">
              the plan table
            </Link>{' '}
            shows how much. Some developers charge more once a prompt passes a set length, which the
            calculator takes into account.
          </p>
          <p>
            From the model catalog the product runs on, dated {reviewedLabel(CATALOG_AS_OF)}. The
            prices were last read on the developers&rsquo; own pages on{' '}
            {reviewedLabel(PUBLIC_MODEL_PRICES_READ)}. The{' '}
            <Link href="/model-licenses" className="s-link">
              model licenses page
            </Link>{' '}
            has each model&rsquo;s terms.
          </p>
          <p id="next">
            Put your own token counts into the{' '}
            <Link href="/ai-models/cost-calculator" className="s-link">
              LLM API cost calculator
            </Link>{' '}
            to see every model on this page ranked by monthly cost. If you already hold an API key,
            read{' '}
            <Link href="/byok" className="s-link">
              how to use your own key
            </Link>
            . To run a model on your own computer, read{' '}
            <Link href="/local" className="s-link">
              how local models work
            </Link>
            .
          </p>
        </div>
      </section>
    </SitePage>
  );
}
