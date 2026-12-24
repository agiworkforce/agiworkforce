import Link from 'next/link';

import { COMPANY_SITE_NAME } from '@agiworkforce/types';
import { Header } from '@shared/components/layout/Header';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import { PageHero } from '@/features/marketing/components/pages/surfaces/Shared';
import {
  DataTable,
  Prose,
  Section,
  Stack,
  WEB_ENTRY_HREF,
} from '@/features/marketing/components/system';
import { CATALOG_AS_OF } from '@/lib/marketing-constants';
import { reviewedLabel } from '@/lib/comparisons/reviewed-label';
import { publicModelGroups } from '@/lib/models/public-models';
import { buildMetadata } from '@/lib/seo/metadata';

const GROUPS = publicModelGroups();
const MODEL_COUNT = GROUPS.reduce((total, group) => total + group.models.length, 0);
const DEVELOPERS = [
  ...new Set(GROUPS.flatMap((group) => group.models.map((model) => model.developer))),
];
const LIST = new Intl.ListFormat('en', { type: 'conjunction' });
const TOKENS = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 2 });
const USD = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 3,
});

export const metadata = buildMetadata({
  title: 'AI models list: prices, context and plans',
  description: `The ${MODEL_COUNT} chat models in ${COMPANY_SITE_NAME} from ${DEVELOPERS.length} developers, with the plans that include each one, its context window and its published API price.`,
  path: '/ai-models',
});

const COLUMNS = [
  { key: 'developer', label: 'Developer' },
  { key: 'context', label: 'Context window', numeric: true },
  { key: 'inputs', label: 'Reads' },
  { key: 'input', label: 'Input per 1M tokens', numeric: true },
  { key: 'output', label: 'Output per 1M tokens', numeric: true },
] as const;

export default function AiModelsPage() {
  return (
    <div data-design="agi" className="agi-ds-page">
      <Header />
      <main id="main-content">
        <PageHero
          id="agi-models-title"
          title="The AI models you can use"
          lede={`${COMPANY_SITE_NAME} includes ${MODEL_COUNT} chat models from ${LIST.format(DEVELOPERS)}. Pick one for each chat, or leave the choice on Auto. Every reply names the model that wrote it.`}
          ctas={[
            { href: WEB_ENTRY_HREF, label: 'Try it free' },
            { href: '/pricing', label: 'Compare plans', variant: 'secondary' },
          ]}
        />

        {GROUPS.filter((group) => group.models.length > 0).map((group) => (
          <Section key={group.id} id={group.id} labelledBy={`agi-models-${group.id}`} rule>
            <Stack gap="loose">
              <Stack gap="tight">
                <h2 className="agi-ds-h2" id={`agi-models-${group.id}`}>
                  {group.label}
                </h2>
                <Prose>
                  {group.summary} Included in: {group.plans}.
                </Prose>
              </Stack>
              <DataTable
                caption={`${group.label}: developer, context window, inputs and API price`}
                rowHeading="Model"
                fixed
                columns={COLUMNS}
                rows={group.models.map((model) => ({
                  id: model.id,
                  heading: model.name,
                  cells: {
                    developer: model.openWeight
                      ? `${model.developer}, open weights`
                      : model.developer,
                    context: TOKENS.format(model.contextWindow),
                    inputs: LIST.format(model.inputs),
                    input: USD.format(model.price.inputCost),
                    output: USD.format(model.price.outputCost),
                  },
                }))}
              />
            </Stack>
          </Section>
        ))}

        <Section id="reading" labelledBy="agi-models-reading" rule ground="2">
          <Stack>
            <h2 className="agi-ds-h2" id="agi-models-reading">
              How to read this list
            </h2>
            <Prose>
              The prices are what each developer charges for its API, in US dollars per million
              tokens. They matter if you use your own key. On a plan you pay the plan&rsquo;s price
              and your use is held to a daily, weekly or monthly allowance instead.
            </Prose>
            <Prose>
              The context window is the model&rsquo;s own limit. A plan can hold a chat to less, and{' '}
              <Link href="/pricing" className="agi-ds-link">
                the plan table
              </Link>{' '}
              shows how much. Some developers charge more once a prompt passes a set length, which
              the calculator below takes into account.
            </Prose>
            <Prose>
              From the model catalog the product runs on, dated {reviewedLabel(CATALOG_AS_OF)}. The{' '}
              <Link href="/model-licenses" className="agi-ds-link">
                model licenses page
              </Link>{' '}
              has each model&rsquo;s terms.
            </Prose>
          </Stack>
        </Section>

        <Section id="next" labelledBy="agi-models-next" rule>
          <Stack>
            <h2 className="agi-ds-h2" id="agi-models-next">
              Work out what a model would cost you
            </h2>
            <Prose>
              Put your own token counts into the{' '}
              <Link href="/ai-models/cost-calculator" className="agi-ds-link">
                LLM API cost calculator
              </Link>{' '}
              to see every model on this page ranked by monthly cost. If you already hold an API
              key, read{' '}
              <Link href="/byok" className="agi-ds-link">
                how to use your own key
              </Link>
              . To run a model on your own computer, read{' '}
              <Link href="/local" className="agi-ds-link">
                how local models work
              </Link>
              .
            </Prose>
          </Stack>
        </Section>
      </main>
      <MarketingFooter />
    </div>
  );
}
