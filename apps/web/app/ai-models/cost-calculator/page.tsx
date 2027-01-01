import Link from 'next/link';

import { BILLING_PLAN_PRICING, COMPANY_SITE_NAME } from '@agiworkforce/types';
import { SitePage } from '@/features/site/components/SitePage';
import { CostCalculator, type CalculatorModel } from '@/features/site/models/CostCalculator';
import styles from '@/features/site/models/cost-calculator.module.css';
import { CATALOG_AS_OF } from '@/lib/marketing-constants';
import { reviewedLabel, reviewedYear } from '@/lib/comparisons/reviewed-label';
import { PUBLIC_MODEL_PRICES_READ, publicModelGroups } from '@/lib/models/public-models';
import { buildMetadata } from '@/lib/seo/metadata';

const MODELS: readonly CalculatorModel[] = publicModelGroups().flatMap((group) =>
  group.models.map(
    ({ id, name, developer, developerId, price, longPromptTiers, contextWindow }) => ({
      id,
      name,
      developer,
      developerId,
      price,
      longPromptTiers,
      contextWindow,
    }),
  ),
);

const { premium } = BILLING_PLAN_PRICING;

export const metadata = buildMetadata({
  title: `LLM API cost calculator ${reviewedYear(PUBLIC_MODEL_PRICES_READ)}: cost by model`,
  description: `Enter your tokens and requests to see what ${MODELS.length} current AI models would cost per month at published API prices, with cached input and long prompts counted.`,
  path: '/ai-models/cost-calculator',
});

export default function CostCalculatorPage() {
  return (
    <SitePage>
      <section id="calculator" aria-labelledby="calculator-title">
        <div className={`s-wrap ${styles['instrument']}`}>
          <div className={styles['head']}>
            <h1 className="s-h1" id="calculator-title">
              LLM API cost calculator
            </h1>
            <p>
              Enter how much you send, how much comes back and how often. The table ranks{' '}
              {MODELS.length} models by what they would cost you each month at the prices their
              developers publish. No account needed.
            </p>
          </div>
          <h2 className="sr-only">Your workload</h2>
          <CostCalculator
            models={MODELS}
            plan={{ label: premium.label, monthlyUsd: premium.monthlyPriceUsd }}
          />
        </div>
      </section>

      <section
        className={`s-wrap s-chapter ${styles['method']}`}
        id="method"
        aria-labelledby="calculator-method"
      >
        <h2 className="s-h2" id="calculator-method">
          How the cost is worked out
        </h2>
        <div>
          <p>
            Each request costs its input tokens times the input price, plus its output tokens times
            the output price. Tokens you mark as cached use the cached price where the developer
            publishes one. If one request is longer than a developer&rsquo;s long-prompt threshold,
            the whole request uses the higher rate.
          </p>
          <p>
            Not counted: cache writes, batch discounts, tool calls such as web search, images, audio
            and tax. Models also split text into tokens differently, so the same page can be a few
            percent more on one model than another. Treat the result as an estimate.
          </p>
          <p>
            Prices come from the model catalog that runs {COMPANY_SITE_NAME}, dated{' '}
            {reviewedLabel(CATALOG_AS_OF)}. They were last checked against each developer&rsquo;s
            own page on {reviewedLabel(PUBLIC_MODEL_PRICES_READ)}. The{' '}
            <Link href="/ai-models" className="s-link">
              AI models page
            </Link>{' '}
            lists the rate for each one.
          </p>
        </div>
      </section>

      <section className="s-wrap" id="plan-or-key" aria-labelledby="calculator-plan">
        <div className={styles['choice']}>
          <h2 className="s-h2" id="calculator-plan">
            A plan or your own API key?
          </h2>
          <p>
            If your total here is well under ${premium.monthlyPriceUsd} a month, paying a provider
            per request may cost you less than a {premium.label} plan, and you can{' '}
            <Link href="/byok" className="s-link">
              use your own key in the command line
            </Link>
            . If it is higher or changes a lot, a{' '}
            <Link href="/pricing" className="s-link">
              monthly plan
            </Link>{' '}
            gives you a fixed bill with a usage allowance. A chat subscription such as ChatGPT Plus
            does not include API use, so the two are always billed apart.
          </p>
        </div>
      </section>
    </SitePage>
  );
}
