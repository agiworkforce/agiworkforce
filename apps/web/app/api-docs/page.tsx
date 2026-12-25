import Link from 'next/link';

import { billingPlanCapabilityPlanLabels } from '@agiworkforce/types';
import { Action } from '@/features/site/components/Action';
import { CopyLine } from '@/features/site/components/CopyLine';
import { SitePage } from '@/features/site/components/SitePage';
import { CodeChoice, CodePanel } from '@/features/site/developers/docs/CodePanel';
import { Contents } from '@/features/site/developers/docs/Contents';
import styles from '@/features/site/developers/docs/docs.module.css';
import { EndpointIndex } from '@/features/site/developers/docs/EndpointIndex';
import { endpointGroups } from '@/features/site/developers/docs/endpoints';
import { BYOK_SURFACES } from '@/lib/marketing-constants';
import { listScheduledModelRetirements } from '@/lib/developer-api/model-retirements';
import {
  DEVELOPER_WEBHOOK_EVENTS,
  DEVELOPER_WEBHOOK_TEST_EVENT,
  DEVELOPER_WEBHOOK_TIMEOUT_SECONDS,
  developerWebhookRetryDays,
} from '@/lib/developer-api/webhook-events';
import { buildMetadata } from '@/lib/seo/metadata';
import {
  CODE_SAMPLES,
  GATEWAY_BASE_URL,
  fillApiSample as fillSample,
} from '@/lib/developer-api/code-samples';

export const metadata = buildMetadata({
  title: 'OpenAI-compatible API for many AI models',
  description:
    'Call models from several developers through one OpenAI-compatible API. Base URL, authentication, scopes, endpoints, errors and a downloadable OpenAPI file.',
  path: '/api-docs',
});

export const revalidate = 3600;

const RETIREMENT_DATE = new Intl.DateTimeFormat('en', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

const MANAGED_API_PLANS = billingPlanCapabilityPlanLabels('managed_api');

const HERO_TABS = [
  {
    label: 'curl',
    language: 'shell',
    code: fillSample(CODE_SAMPLES.hero['curl']),
  },
  {
    label: 'Python',
    language: 'python',
    code: fillSample(CODE_SAMPLES.hero['Python']),
    note: "OpenAI's official Python and TypeScript libraries work unchanged once they point at this base URL and carry an AGI API key.",
  },
  {
    label: 'TypeScript',
    language: 'typescript',
    code: fillSample(CODE_SAMPLES.hero['TypeScript']),
  },
] as const;

const SDK_TABS = [
  {
    label: 'Python',
    language: 'python',
    code: fillSample(CODE_SAMPLES.sdk['Python']),
    note: 'The client reads OPENAI_BASE_URL and OPENAI_API_KEY when base_url and api_key are not passed.',
  },
  {
    label: 'TypeScript',
    language: 'typescript',
    code: fillSample(CODE_SAMPLES.sdk['TypeScript']),
    note: 'The client reads OPENAI_BASE_URL and OPENAI_API_KEY when baseURL and apiKey are not passed.',
  },
] as const;

const HTTP_TABS = [
  {
    label: 'Route preview',
    language: 'shell',
    code: fillSample(CODE_SAMPLES.http['Route preview']),
    note: 'The route auto would take for a task, without running it. Needs inference:write.',
  },
  {
    label: 'Credit balance',
    language: 'shell',
    code: fillSample(CODE_SAMPLES.http['Credit balance']),
    note: 'How much of the plan is used and when it resets. Needs usage:read.',
  },
  {
    label: 'Estimate',
    language: 'shell',
    code: fillSample(CODE_SAMPLES.http['Estimate']),
    note: 'The credit range a chat completion body would cost on a named model, with no provider call and no charge. Needs usage:read.',
  },
  {
    label: 'Settled cost',
    language: 'shell',
    code: fillSample(CODE_SAMPLES.http['Settled cost']),
    note: 'The credits a request settled at, looked up by the Idempotency-Key it was sent with. Needs usage:read.',
  },
] as const;

const WEBHOOK_TABS = [
  {
    label: 'Payload',
    language: 'json',
    code: fillSample(CODE_SAMPLES.webhook['Payload']),
    note: 'webhook-id carries the event id, which stays the same when a delivery is retried or resent.',
  },
  {
    label: 'Python',
    language: 'python',
    code: fillSample(CODE_SAMPLES.webhook['Python']),
    note: 'verify raises when the signature does not match or the timestamp is more than five minutes old.',
  },
  {
    label: 'TypeScript',
    language: 'typescript',
    code: fillSample(CODE_SAMPLES.webhook['TypeScript']),
    note: 'Verify the raw body exactly as received; parsing and re-serialising it changes the bytes that were signed.',
  },
] as const;

const CREDENTIAL_TABS = [
  {
    label: 'Session token',
    language: 'shell',
    code: `Authorization: Bearer <session token>

GET  /api/llm/v1/models
POST /api/llm/v1/chat/completions
POST /api/llm/v1/embeddings
POST /api/llm/v1/audio/transcriptions
POST /api/llm/v1/route/preview
GET  /api/llm/v1/credits/balance`,
    note: 'A session bearer token, the same one the apps hold. Every operation accepts it.',
  },
  {
    label: 'API key',
    language: 'shell',
    code: `Authorization: Bearer sk_live_…

models:read      GET  /api/llm/v1/models
inference:write  POST /api/llm/v1/chat/completions
inference:write  POST /api/llm/v1/audio/transcriptions
inference:write  POST /api/llm/v1/route/preview
usage:read       GET  /api/llm/v1/credits/balance`,
    note: 'An AGI API key issued in the developer console. Embeddings refuses it, and a call missing the scope on its left answers 403 insufficient_scope.',
  },
] as const;

const PARTS = [
  { id: 'quickstart', title: 'Credentials' },
  { id: 'sdks', title: 'SDKs' },
  { id: 'webhooks', title: 'Webhooks' },
  { id: 'migrating', title: 'Moving here' },
  { id: 'deprecations', title: 'Deprecations' },
  { id: 'reference', title: 'Reference' },
] as const;

export default function ApiDocsPage() {
  const retirements = listScheduledModelRetirements();
  return (
    <SitePage>
      <CodeChoice>
        <div className={`s-wrap ${styles['docs']}`}>
          <header className={styles['masthead']}>
            <div>
              <h1 className="s-h1" id="agi-api-docs-title">
                One OpenAI-compatible API for many models
              </h1>
              <p className="s-lead">
                Point an OpenAI client at our base URL, use a developer key and call models from
                several developers. Calls use the cloud credits on your account.
              </p>
              <div className={styles['base']}>
                <p className="s-label">Base URL</p>
                <CopyLine command={GATEWAY_BASE_URL} label="Copy the base URL" />
              </div>
              <div className="s-actions">
                <Action href="/openapi.json">OpenAPI bundle</Action>
                <Action href="#quickstart" kind="line">
                  Authentication and scopes
                </Action>
              </div>
            </div>
            <CodePanel tabs={HERO_TABS} title="One chat completion against the gateway" />
          </header>

          <div className={styles['body']}>
            <Contents parts={PARTS} />
            <div>
              <section
                id="quickstart"
                className={styles['part']}
                aria-labelledby="agi-api-docs-quickstart-title"
              >
                <div className={styles['prose']}>
                  <h2 className="s-h2" id="agi-api-docs-quickstart-title">
                    Two credentials, and only one of them is refused anywhere
                  </h2>
                  <dl className={styles['facts']}>
                    <div>
                      <dt>Session token</dt>
                      <dd>The same one the apps hold. It is accepted on every operation.</dd>
                    </div>
                    <div>
                      <dt>
                        AGI API key <code>sk_live_…</code>
                      </dt>
                      <dd>
                        Issued in the{' '}
                        <Link className="s-link" href="/developers">
                          developer console
                        </Link>
                        . It carries the scopes you pick when you create it and reaches everything
                        except embeddings.
                      </dd>
                    </div>
                  </dl>
                  <h3 className="s-h3">Scopes</h3>
                  <dl className={styles['facts']}>
                    <div>
                      <dt>
                        <code>models:read</code>
                      </dt>
                      <dd>The catalog</dd>
                    </div>
                    <div>
                      <dt>
                        <code>inference:write</code>
                      </dt>
                      <dd>Chat completions, audio transcriptions and route preview</dd>
                    </div>
                    <div>
                      <dt>
                        <code>usage:read</code>
                      </dt>
                      <dd>The credit balance</dd>
                    </div>
                  </dl>
                  <p>
                    Every operation in the bundle names the credential and the scope it accepts. API
                    key access is included with {MANAGED_API_PLANS}. On any other plan the developer
                    console issues no keys, and the gateway refuses an existing key with{' '}
                    <code>managed_api_plan_required</code>.
                  </p>
                  <ul className={styles['points']}>
                    <li>
                      Stream tokens back with <code>stream: true</code>
                    </li>
                    <li>
                      <code>model: &quot;auto&quot;</code> routes per request; name a model to pin
                      it
                    </li>
                    <li>
                      Requests on your own key in the {BYOK_SURFACES.label} never touch this gateway
                    </li>
                  </ul>
                </div>
                <div className={styles['examples']}>
                  <CodePanel tabs={CREDENTIAL_TABS} title="Which credential each endpoint takes" />
                </div>
              </section>

              <section
                id="sdks"
                className={styles['part']}
                aria-labelledby="agi-api-docs-sdks-title"
              >
                <div className={styles['prose']}>
                  <h2 className="s-h2" id="agi-api-docs-sdks-title">
                    SDKs
                  </h2>
                  <p>
                    There is no AGI SDK. The gateway speaks the OpenAI chat format, so OpenAI&apos;s
                    official libraries are the client.
                  </p>
                  <p>
                    Install <code>openai</code> from pip or npm, set <code>OPENAI_BASE_URL</code> to{' '}
                    <code>{GATEWAY_BASE_URL}</code> and <code>OPENAI_API_KEY</code> to an AGI API
                    key, or pass the same two values to the client.
                  </p>
                  <p>
                    Through the library you list models, create chat completions, buffered or
                    streamed, and transcribe audio. Embeddings take a session token, not a key.
                  </p>
                  <h3 className="s-h3">Retries that count once</h3>
                  <p>
                    An <code>Idempotency-Key</code> header, sent through <code>extra_headers</code>{' '}
                    in Python or the request options&apos; <code>headers</code> in TypeScript, makes
                    a retry count once and lets you look up what the request cost. Without one the
                    gateway assigns its own to each call.
                  </p>
                </div>
                <div className={styles['examples']}>
                  <CodePanel
                    tabs={SDK_TABS}
                    title="OpenAI's official libraries against the gateway"
                  />
                </div>
              </section>

              <section className={styles['part']} aria-labelledby="agi-api-docs-http-title">
                <div className={styles['prose']}>
                  <h3 className="s-h3" id="agi-api-docs-http-title" style={{ marginBlockStart: 0 }}>
                    Plain HTTP for the rest
                  </h3>
                  <p>
                    Route preview, the credit balance, cost estimates and settled costs are AGI
                    endpoints that the OpenAI libraries have no method for. Call them with any HTTP
                    client, with the same key in the <code>Authorization</code> header.
                  </p>
                </div>
                <div className={styles['examples']}>
                  <CodePanel tabs={HTTP_TABS} title="AGI endpoints over plain HTTP" />
                </div>
              </section>

              <section
                id="webhooks"
                className={styles['part']}
                aria-labelledby="agi-api-docs-webhooks-title"
              >
                <div className={styles['prose']}>
                  <h2 className="s-h2" id="agi-api-docs-webhooks-title">
                    Webhooks
                  </h2>
                  <p>
                    Register an HTTPS endpoint in the{' '}
                    <Link href="/developers">developer console</Link> and choose its events. Each
                    event is a POST with a JSON body carrying <code>object</code>, <code>id</code>,{' '}
                    <code>type</code>, <code>created_at</code> in Unix seconds and <code>data</code>
                    .
                  </p>
                  <h3 className="s-h3">Events an endpoint can receive</h3>
                  <dl className={styles['facts']} data-stacked="">
                    {DEVELOPER_WEBHOOK_EVENTS.map((event) => (
                      <div key={event.type}>
                        <dt>
                          <code>{event.type}</code>
                        </dt>
                        <dd>{event.description}</dd>
                      </div>
                    ))}
                  </dl>
                  <h3 className="s-h3">Signature</h3>
                  <p>Requests follow Standard Webhooks.</p>
                  <dl className={styles['facts']}>
                    <div>
                      <dt>
                        <code>webhook-id</code>
                      </dt>
                      <dd>The event id</dd>
                    </div>
                    <div>
                      <dt>
                        <code>webhook-timestamp</code>
                      </dt>
                      <dd>The send time in Unix seconds</dd>
                    </div>
                    <div>
                      <dt>
                        <code>webhook-signature</code>
                      </dt>
                      <dd>
                        <code>v1,</code> followed by the base64 HMAC-SHA256 of the id, the timestamp
                        and the raw body joined with full stops, keyed with the part of your{' '}
                        <code>whsec_</code> secret after the prefix
                      </dd>
                    </div>
                  </dl>
                  <h3 className="s-h3">Delivery</h3>
                  <p>
                    Answer with a 2xx within {DEVELOPER_WEBHOOK_TIMEOUT_SECONDS} seconds. Any other
                    answer, a redirect or silence is retried with exponential backoff for about{' '}
                    {developerWebhookRetryDays()} days, and the console&apos;s delivery log shows
                    each attempt and resends any delivery. Send test event delivers{' '}
                    <code>{DEVELOPER_WEBHOOK_TEST_EVENT}</code>.
                  </p>
                </div>
                <div className={styles['examples']}>
                  <CodePanel tabs={WEBHOOK_TABS} title="Receiving and verifying an event" />
                </div>
              </section>

              <section
                id="migrating"
                className={styles['part']}
                data-wide=""
                aria-labelledby="agi-api-docs-migrating-title"
              >
                <div className={styles['prose']}>
                  <h2 className="s-h2" id="agi-api-docs-migrating-title">
                    Moving to the gateway
                  </h2>
                  <p>
                    Three moves cover most code: from the OpenAI API, from the Anthropic API, and
                    from one model to another once you are here.
                  </p>

                  <h3 className="s-h3">From the OpenAI API</h3>
                  <p>
                    Point the client at <code>{GATEWAY_BASE_URL}</code> and pass an AGI API key with
                    the <code>inference:write</code> scope. An <code>Idempotency-Key</code> header
                    is optional with a key; reuse one only to retry the same body. Replace model
                    names with an id from <code>GET /models</code>, or send <code>auto</code> to
                    have each request routed.
                  </p>
                  <dl className={styles['facts']}>
                    <div>
                      <dt>Reaches the model</dt>
                      <dd>
                        <code>messages</code>, <code>temperature</code>, <code>max_tokens</code> or{' '}
                        <code>max_completion_tokens</code>, and <code>tools</code> with{' '}
                        <code>tool_choice</code>
                      </dd>
                    </div>
                    <div>
                      <dt>Enforced</dt>
                      <dd>
                        <code>response_format</code> with <code>json_object</code> or{' '}
                        <code>json_schema</code>, when <code>stream</code> is false
                      </dd>
                    </div>
                    <div>
                      <dt>Where a model accepts it</dt>
                      <dd>
                        <code>top_p</code>, <code>stop</code>, <code>seed</code>, the penalties,{' '}
                        <code>logit_bias</code> and <code>user</code>; a model that does not answers
                        400 <code>unsupported_parameter</code>
                      </dd>
                    </div>
                    <div>
                      <dt>Refused</dt>
                      <dd>
                        <code>n</code> above 1
                      </dd>
                    </div>
                    <div>
                      <dt>Not here</dt>
                      <dd>
                        Responses, Assistants, Batch, Files, Images and fine-tuning endpoints. The
                        gateway serves chat completions, models, audio transcriptions, embeddings
                        (session token only), route preview and the credit balance.
                      </dd>
                    </div>
                  </dl>

                  <h3 className="s-h3">From the Anthropic API</h3>
                  <p>Requests use the OpenAI chat format rather than Messages.</p>
                  <dl className={styles['facts']}>
                    <div>
                      <dt>
                        <code>system</code>
                      </dt>
                      <dd>
                        Put the prompt first in <code>messages</code> with the role{' '}
                        <code>system</code>
                      </dd>
                    </div>
                    <div>
                      <dt>A tool</dt>
                      <dd>
                        <code>
                          {'{ "type": "function", "function": { name, description, parameters } }'}
                        </code>
                        , with your <code>input_schema</code> as <code>parameters</code>
                      </dd>
                    </div>
                    <div>
                      <dt>
                        <code>tool_use</code>
                      </dt>
                      <dd>
                        Comes back as an entry in the assistant message&apos;s{' '}
                        <code>tool_calls</code>, its input a JSON string in{' '}
                        <code>function.arguments</code>. Answer it with a message whose role is{' '}
                        <code>tool</code> and whose <code>tool_call_id</code> names the call.
                      </dd>
                    </div>
                    <div>
                      <dt>
                        <code>stream: true</code>
                      </dt>
                      <dd>
                        Sends <code>chat.completion.chunk</code> events ending in{' '}
                        <code>[DONE]</code> instead of message events
                      </dd>
                    </div>
                    <div>
                      <dt>Stop sequences</dt>
                      <dd>Reach models that accept them</dd>
                    </div>
                  </dl>

                  <h3 className="s-h3">Between models</h3>
                  <p>
                    A request that names a model keeps it until you change the id; <code>auto</code>{' '}
                    picks per request under your plan and workspace policy.{' '}
                    <code>POST /route/preview</code> shows the route <code>auto</code> would take
                    for a task without running it, so you can compare before switching. When a model
                    you pin is scheduled to leave, its <code>deprecation_date</code> in{' '}
                    <code>GET /models</code> tells you when to move.
                  </p>
                </div>
              </section>

              <section
                id="deprecations"
                className={styles['part']}
                data-wide=""
                aria-labelledby="agi-api-docs-deprecations-title"
              >
                <div className={styles['prose']}>
                  <h2 className="s-h2" id="agi-api-docs-deprecations-title">
                    Deprecations
                  </h2>
                  <p>
                    A model that is leaving is announced before it goes. Every model in{' '}
                    <code>GET /models</code> carries a <code>deprecation_date</code>,{' '}
                    <code>null</code> until a retirement is scheduled; the Models page in the app
                    marks it Retiring with that date, and as the date nears the model picker says
                    Leaving. From that date the model is no longer listed.
                  </p>
                  {retirements.length > 0 ? (
                    <dl className={styles['facts']} aria-label="Scheduled model retirements">
                      {retirements.map((retirement) => (
                        <div key={retirement.id}>
                          <dt>
                            {RETIREMENT_DATE.format(new Date(`${retirement.retiresOn}T00:00:00Z`))}
                          </dt>
                          <dd>
                            {retirement.name} <code>{retirement.id}</code>
                          </dd>
                        </div>
                      ))}
                    </dl>
                  ) : (
                    <p>No model retirements are scheduled.</p>
                  )}
                </div>
              </section>

              <section
                id="reference"
                className={styles['part']}
                data-wide=""
                aria-labelledby="agi-api-docs-reference-title"
              >
                <div className={styles['prose']}>
                  <h2 className="s-h2" id="agi-api-docs-reference-title">
                    Reference
                  </h2>
                  <p>
                    The OpenAPI 3 bundle is published. It describes every endpoint that ships and
                    the credential each one takes. There is no Postman collection and no AGI SDK:
                    use OpenAI&apos;s libraries for models, chat and transcription, and plain HTTP
                    for the rest.
                  </p>
                  <div className="s-actions">
                    <Action href="/openapi.json">OpenAPI bundle</Action>
                    <Action href="/contact-sales" kind="line">
                      Discuss Enterprise access
                    </Action>
                  </div>
                </div>
                <EndpointIndex groups={endpointGroups()} />
              </section>
            </div>
          </div>
        </div>
      </CodeChoice>
    </SitePage>
  );
}
