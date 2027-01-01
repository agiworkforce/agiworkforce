import Link from 'next/link';
import {
  BILLING_PLAN_PRICING,
  PRODUCT_NAMES,
  billingPlanCapabilityPlanLabels,
} from '@agiworkforce/types';
import { formatCurrency } from '@agiworkforce/utils';
import { Article, ArticleTable } from '@/features/site/company/Article';
import { SavingsSum } from '@/features/site/company/SavingsSum';
import { SUBSCRIPTION_APPROACHES } from '@/features/site/company/subscription-approaches';
import { WEB_ENTRY_HREF } from '@/features/marketing/components/system/nav';
import { PAID_UPGRADE_ACCESS_NOTE } from '@/lib/billing/paid-upgrade-copy';
import { SUBSCRIPTION_GUIDE } from '@/lib/blog-posts';
import { reviewedYear } from '@/lib/comparisons/reviewed-label';
import { MANAGED_CLOUD_STATUS, LEGAL_ENTITY } from '@/lib/legal-constants';
import { buildMetadata } from '@/lib/seo/metadata';
import { surfaceAvailabilitySummary } from '@/lib/surface-status';
import { RelativeDate } from '@shared/components/RelativeDate';

const { premium, max } = BILLING_PLAN_PRICING;
const usd = (amount: number) => formatCurrency(amount, 'USD', 'en-US');
const hypotheticalSubscriptions = 3;
const hypotheticalOldBill = hypotheticalSubscriptions * premium.monthlyPriceUsd;
const hypotheticalMonthlyDifference = hypotheticalOldBill - premium.monthlyPriceUsd;

const PARTS = [
  { id: 'what-you-buy', title: 'Model access and an app subscription buy different things' },
  { id: 'what-you-pay-for', title: 'Compare what you pay for' },
  {
    id: 'what-changed',
    title: `What changed in the official plans going into ${reviewedYear(SUBSCRIPTION_GUIDE.updated)}`,
  },
  { id: 'where-it-fits', title: `Where ${PRODUCT_NAMES.chat} fits today` },
  { id: 'savings', title: 'Calculate savings using the plans you would actually keep' },
  { id: 'test-first', title: 'Run a small test before switching' },
  { id: 'keep-an-app', title: 'When keeping an official app makes sense' },
  { id: 'questions', title: 'Questions to settle before paying' },
] as const;
const [BUY, PAY, CHANGED, FITS, SAVINGS, TEST, KEEP, QUESTIONS] = PARTS;

export const metadata = buildMetadata({
  ...SUBSCRIPTION_GUIDE,
  ogType: 'article',
});

export default function SubscriptionGuidePage() {
  return (
    <Article
      titleId="subscription-guide-title"
      title={SUBSCRIPTION_GUIDE.title}
      category="Buying guide"
      summary={SUBSCRIPTION_GUIDE.summary}
      about={
        <>
          Published by the team behind this workspace, operated by {LEGAL_ENTITY}. Facts checked{' '}
          <RelativeDate date={SUBSCRIPTION_GUIDE.updated} inline />. This comparison describes
          documented workflows, without a hands-on quality benchmark.
        </>
      }
      parts={PARTS}
    >
      <h2 id={BUY.id}>{BUY.title}</h2>
      <p>
        An AI model generates an answer. The application around it supplies project organization,
        memory, search tools, file handling, permissions and billing rules. Two applications using a
        model from the same provider can behave differently.
      </p>
      <p>
        Access to an Anthropic model inside another workspace does not purchase a subscription to
        the official Claude app. The same distinction applies to GPT models and ChatGPT, or Gemini
        models and Google’s subscription benefits.
      </p>
      <p>
        There are exceptions to check. OpenAI documents optional ChatGPT plan usage in participating
        third-party apps through an explicit sign-in and authorization flow. Eligibility matters,
        and the connection does not by itself share your memories or conversations. Do not assume
        your existing ChatGPT allowance works in any particular app. Read{' '}
        <a href="https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites">
          OpenAI’s current guidance
        </a>
        .
      </p>

      <h2 id={PAY.id}>{PAY.title}</h2>
      <ArticleTable caption="AI purchasing approaches, costs and practical fit">
        <thead>
          <tr>
            <th scope="col">Approach</th>
            <th scope="col">What you pay for</th>
            <th scope="col">When it fits</th>
          </tr>
        </thead>
        <tbody>
          {SUBSCRIPTION_APPROACHES.map((row) => (
            <tr key={row.approach}>
              <th scope="row">{row.approach}</th>
              <td>{row.pays}</td>
              <td>{row.fits}</td>
            </tr>
          ))}
        </tbody>
      </ArticleTable>
      <p>
        Poe documents a shared points pool, official provider bots and user-created bots. It is
        relevant when exploring that bot ecosystem is the main job. Check each bot’s cost, including
        how conversation history affects it.{' '}
        <a href="https://help.poe.com/hc/en-us/articles/19944206309524-Poe-FAQs">
          Poe’s official FAQ
        </a>{' '}
        explains the rules.
      </p>
      <p>
        TypingMind sells an interface license. Its pricing page excludes API usage and additional
        cloud storage from the license price. It is relevant when you want to supply provider keys
        and manage those costs separately. Check{' '}
        <a href="https://www.typingmind.com/buy">TypingMind pricing</a>.
      </p>
      <p>
        A smaller monthly headline price alone does not establish which approach is cheaper for your
        workload.
      </p>

      <h2 id={CHANGED.id}>{CHANGED.title}</h2>
      <p>
        The price of a plan says less than it used to, because the limits behind it changed. These
        are the points to check before you renew one.
      </p>
      <ul>
        <li>
          <strong>ChatGPT:</strong> since December 2026, Plus, Pro and Business have one allowance
          for ChatGPT and Codex. Text chats on Instant do not count toward it. Plus has a 5-hour and
          a weekly limit.{' '}
          <a href="https://help.openai.com/en/articles/20001625">OpenAI on shared limits</a>
        </li>
        <li>
          <strong>Claude:</strong> Pro and Max have a 5-hour and a weekly limit. Ultra has no 5-hour
          limit for verified accounts, and Pro pays for the Fable model with usage credits.{' '}
          <a href="https://claude.com/pricing">Claude pricing</a>
        </li>
        <li>
          <strong>Gemini:</strong> the limit refreshes every 5 hours until a weekly limit is
          reached. AI Plus has twice the standard limit and AI Pro four times. Google gives no
          number of messages.{' '}
          <a href="https://support.google.com/gemini/answer/16275805">Google on Gemini limits</a>
        </li>
      </ul>
      <p>
        If you code with an AI tool and chat in the same plan, heavy coding can now use up the
        stronger chat models too. Count both when you work out what you need.
      </p>

      <h2 id={FITS.id}>{FITS.title}</h2>
      <p>
        {PRODUCT_NAMES.chat} is a browser workspace using Cloud ({MANAGED_CLOUD_STATUS}). Its public
        pages document projects, editable memory, artifacts and web search, with model and feature
        access controlled by your plan and available routes. Deep Research asks you to review a plan
        before gathering sources. See the <Link href="/web">web product</Link> and{' '}
        <Link href="/features/deep-research">research workflow</Link>.
      </p>
      <p>
        Current USD monthly prices include {premium.label} at {usd(premium.monthlyPriceUsd)} and{' '}
        {max.label} at {usd(max.monthlyPriceUsd)}. Deep Research is included on{' '}
        {billingPlanCapabilityPlanLabels('deep_research')} plans, subject to account and workspace
        access. Prices exclude applicable tax. <Link href="/pricing">Compare current plans</Link>.
      </p>
      <p>{PAID_UPGRADE_ACCESS_NOTE}</p>
      <p>
        The provider catalog is not the list of models included in every Cloud plan. It counts
        routes, which can include the same underlying model more than once. Use the pricing table
        and your account’s model picker to check eligibility.{' '}
        <Link href="/providers">How the catalog is counted</Link> explains the difference.
      </p>
      <p>
        {surfaceAvailabilitySummary()} The web app uses Cloud; local models and your own key belong
        to the developer surfaces. If you need an installer, provider keys or offline inference,
        check <Link href="/download">current application availability</Link>,{' '}
        <Link href="/byok">where your own key works</Link> and{' '}
        <Link href="/local">Local scope</Link> before choosing.
      </p>

      <h2 id={SAVINGS.id}>{SAVINGS.title}</h2>
      <p>
        <strong>
          Monthly difference = recurring plans you can cancel − replacement subscription −
          additional usage and storage costs.
        </strong>
      </p>
      <p>
        Suppose your own invoices show {hypotheticalSubscriptions} subscriptions costing{' '}
        {usd(premium.monthlyPriceUsd)} each, and you can replace all of them with one subscription
        costing {usd(premium.monthlyPriceUsd)}. The hypothetical difference is{' '}
        {usd(hypotheticalOldBill)} − {usd(premium.monthlyPriceUsd)} ={' '}
        {usd(hypotheticalMonthlyDifference)} a month, or {usd(hypotheticalMonthlyDifference * 12)}{' '}
        over twelve months. These are assumed inputs, not current competitor prices, equal
        allowances or guaranteed savings.
      </p>
      <SavingsSum
        count={hypotheticalSubscriptions}
        price={premium.monthlyPriceUsd}
        replacement={premium.monthlyPriceUsd}
      />
      <p>
        If you replace only one plan with another at the same price, the subscription saving is
        zero. Add back the cost of any original plan you retain. Include tax consistently on both
        sides.
      </p>
      <p>
        For your own key, record input and output tokens for your own tasks, apply the provider’s
        current rates, then add interface, search and storage charges. Do not turn a guessed number
        of messages into a cost estimate: a short question and a long document review can consume
        very different amounts.
      </p>

      <h2 id={TEST.id}>{TEST.title}</h2>
      <p>
        Choose recurring tasks whose results you can check. Use material you are allowed to send to
        the selected service. The following is a method you can reproduce, not a report of tests we
        have already run on these products.
      </p>
      <ol>
        <li>
          <strong>Document task:</strong> ask for a summary with specified facts. Keep a source copy
          so you can identify omissions and invented details.
        </li>
        <li>
          <strong>Writing task:</strong> supply a brief and explicit constraints. Check accuracy,
          tone and how much editing you need.
        </li>
        <li>
          <strong>Current-information task:</strong> ask a dated question with primary-source
          citations. Open every link and check that it supports the associated claim.
        </li>
      </ol>
      <p>
        Run each task twice in new conversations. Keep prompts, files and enabled tools the same.
        Record whether you use memory or project instructions so earlier context does not enter the
        test unnoticed.
      </p>
      <ArticleTable caption="What to record during an AI workspace evaluation">
        <thead>
          <tr>
            <th scope="col">Record</th>
            <th scope="col">Why it matters</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">Date, app, plan, model label and tools</th>
            <td>The conditions make the result reproducible.</td>
          </tr>
          <tr>
            <th scope="row">Correct facts and missed instructions</th>
            <td>Fluency does not establish task completion.</td>
          </tr>
          <tr>
            <th scope="row">Support from each cited page</th>
            <td>A link can exist without supporting a claim.</td>
          </tr>
          <tr>
            <th scope="row">Usage and any limit reached</th>
            <td>The allowance matters alongside the monthly price.</td>
          </tr>
          <tr>
            <th scope="row">Checking and editing time</th>
            <td>Your total cost includes your own work.</td>
          </tr>
        </tbody>
      </ArticleTable>
      <p>
        Agreement between models is not proof that an answer is correct. They can repeat the same
        mistaken premise or weak source. Check the underlying evidence, especially when a decision
        has consequences.
      </p>

      <h2 id={KEEP.id}>{KEEP.title}</h2>
      <p>
        Keep an official app when a feature in it is part of your daily workflow and a replacement
        does not reproduce it. This could be a particular connected application, research workflow
        or native experience. Verify the actual feature and account requirements rather than
        inferring them from a provider’s logo.
      </p>
      <p>
        A mixed setup can also work: keep the app you use heavily and use another workspace for
        occasional access to other models. Remove spending or friction you can identify.
      </p>

      <h2 id={QUESTIONS.id}>{QUESTIONS.title}</h2>
      <h3>Does a plan include official provider subscriptions?</h3>
      <p>
        No. It buys this service and eligible model access under its own allowances. It does not
        purchase ChatGPT, Claude or Google AI app subscriptions, or transfer their chat histories
        and memories.
      </p>
      <h3>Are all catalog models included in every plan?</h3>
      <p>
        No. The catalog, provider routes and Cloud plan roster answer different questions. Check{' '}
        <Link href="/pricing">the pricing table</Link> and your account’s model picker.
      </p>
      <h3>Is Cloud usage unlimited?</h3>
      <p>
        No. Usage is metered over rolling windows without a fixed message promise. Credits, top-ups
        and account settings affect what happens after an allowance runs out. Read{' '}
        <Link href="/help/usage-and-credits">usage limits and credits</Link>.
      </p>
      <h3>What should I try first?</h3>
      <p>
        If you want a cloud workspace for models, projects, memory and artifacts,{' '}
        <Link href={WEB_ENTRY_HREF}>try {PRODUCT_NAMES.chat}</Link> with a task whose answer you can
        verify. Check <Link href="/pricing">current plans</Link> if you need research or more
        models. Keep an existing subscription until a replacement passes the tasks that matter to
        you.
      </p>
      <p>
        To go further, <Link href="/compare">compare five AI apps side by side</Link>, look up{' '}
        <Link href="/ai-models">every model and the plan that includes it</Link>, or work out what
        your own API key would cost with the{' '}
        <Link href="/ai-models/cost-calculator">LLM API cost calculator</Link>.
      </p>
    </Article>
  );
}
