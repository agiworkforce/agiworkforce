import Link from 'next/link';

import { BILLING_PLAN_PRICING, COMPANY_SITE_NAME } from '@agiworkforce/types';
import { Header } from '@shared/components/layout/Header';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import { PageHero } from '@/features/marketing/components/pages/surfaces/Shared';
import { Prose, Section, Stack } from '@/features/marketing/components/system';
import { CATALOG_AS_OF } from '@/lib/marketing-constants';
import { reviewedLabel } from '@/lib/comparisons/reviewed-label';
import { publicModelGroups } from '@/lib/models/public-models';
import { buildMetadata } from '@/lib/seo/metadata';

import { CostCalculator, type CalculatorModel } from './CostCalculator';

const MODELS: readonly CalculatorModel[] = publicModelGroups().flatMap((group) =>
  group.models.map(({ id, name, developer, price, longPromptTiers, contextWindow }) => ({
    id,
    name,
    developer,
    price,
    longPromptTiers,
    contextWindow,
  })),
);

const { premium } = BILLING_PLAN_PRICING;

export const metadata = buildMetadata({
  title: 'LLM API cost calculator: monthly cost by model',
  description: `Enter your tokens and requests to see what ${MODELS.length} current AI models would cost per month at published API prices, with cached input and long prompts counted.`,
  path: '/ai-models/cost-calculator',
});

export default function CostCalculatorPage() {
  return (
    <div data-design="agi" className="agi-ds-page">
      <Header />
      <main id="main-content">
        <PageHero
          id="agi-calculator-title"
          title="LLM API cost calculator"
          lede={`Enter how much you send, how much comes back and how often. The table ranks ${MODELS.length} models by what they would cost you each month at the prices their developers publish. No account needed.`}
          ctas={[]}
        />

        <Section id="calculator" size="sm" labelledBy="agi-calculator-inputs">
          <Stack gap="loose">
            <h2 className="agi-ds-h2" id="agi-calculator-inputs">
              Your workload
            </h2>
            <CostCalculator models={MODELS} />
          </Stack>
        </Section>

        <Section id="method" labelledBy="agi-calculator-method" rule>
          <Stack>
            <h2 className="agi-ds-h2" id="agi-calculator-method">
              How the cost is worked out
            </h2>
            <Prose>
              Each request costs its input tokens times the input price, plus its output tokens
              times the output price. Tokens you mark as cached use the cached price where the
              developer publishes one. If one request is longer than a developer&rsquo;s long-prompt
              threshold, the whole request uses the higher rate.
            </Prose>
            <Prose>
              Not counted: cache writes, batch discounts, tool calls such as web search, images,
              audio and tax. Models also split text into tokens differently, so the same page can be
              a few percent more on one model than another. Treat the result as an estimate.
            </Prose>
            <Prose>
              Prices come from the model catalog that runs {COMPANY_SITE_NAME}, dated{' '}
              {reviewedLabel(CATALOG_AS_OF)}, and are checked against each developer&rsquo;s own
              page. The{' '}
              <Link href="/ai-models" className="agi-ds-link">
                AI models page
              </Link>{' '}
              lists the rate for each one.
            </Prose>
          </Stack>
        </Section>

        <Section id="plan-or-key" labelledBy="agi-calculator-plan" rule ground="2">
          <Stack>
            <h2 className="agi-ds-h2" id="agi-calculator-plan">
              A plan or your own API key?
            </h2>
            <Prose>
              If your total here is well under ${premium.monthlyPriceUsd} a month, paying a provider
              per request may cost you less than a {premium.label} plan, and you can{' '}
              <Link href="/byok" className="agi-ds-link">
                use your own key in the command line
              </Link>
              . If it is higher or changes a lot, a{' '}
              <Link href="/pricing" className="agi-ds-link">
                monthly plan
              </Link>{' '}
              gives you a fixed bill with a usage allowance. A chat subscription such as ChatGPT
              Plus does not include API use, so the two are always billed apart.
            </Prose>
          </Stack>
        </Section>
      </main>
      <MarketingFooter />
    </div>
  );
}
