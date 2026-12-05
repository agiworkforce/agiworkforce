import * as Sentry from '@sentry/nextjs';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

import { commonInitOptions } from '../sentry-shared';

type SdkEnvelope = Parameters<NonNullable<ReturnType<typeof Sentry.getClient>>['sendEnvelope']>[0];
const envelopes: SdkEnvelope[] = [];

const PROMPT = 'Summarise the medical letter I pasted about my biopsy results';

beforeAll(() => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('SENTRY_DSN', 'https://publickey@ingest.example.com/1');
  const client = Sentry.init({
    ...commonInitOptions(),
    enableOpenTelemetrySetup: false,
    defaultIntegrations: [],
    // The SDK's own console instrumentation, as the default integrations install it.
    integrations: [Sentry.consoleIntegration()],
    transport: () => ({
      send(envelope: SdkEnvelope) {
        envelopes.push(envelope);
        return Promise.resolve({ statusCode: 200 });
      },
      flush: () => Promise.resolve(true),
    }),
  });
  expect(client).toBeDefined();
});

afterAll(async () => {
  await Sentry.close();
  Sentry.getCurrentScope().setClient(undefined);
  vi.unstubAllEnvs();
});

it('sends an error event without the console line that carried a prompt', async () => {
  console.info('starting turn', PROMPT);
  Sentry.addBreadcrumb({ category: 'navigation', data: { from: '/chat', to: '/chat/abc' } });
  Sentry.captureException(new Error('upstream refused the turn'));

  await expect(Sentry.flush()).resolves.toBe(true);
  const events = envelopes
    .flatMap<SdkEnvelope[1][number]>((envelope) => envelope[1])
    .filter(([header]) => header.type === 'event');

  expect(events).toHaveLength(1);
  const serialized = JSON.stringify(events);
  expect(serialized).toContain('upstream refused the turn');
  expect(serialized).toContain('/chat/abc');
  expect(serialized).not.toContain('biopsy');
});
