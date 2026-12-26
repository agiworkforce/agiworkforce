/**
 * Next.js Instrumentation File
 *
 * This file runs once when the Node.js server starts.
 * Perfect for environment validation and initialization tasks.
 *
 * @see https://nextjs.org/docs/app/building-your-application/optimizing/instrumentation
 */

import * as Sentry from '@sentry/nextjs';

import {
  commonInitOptions,
  isSentryConfigured,
  type CommonInitOptions,
  type TenantTaggedEvent,
} from './lib/sentry-shared';
import { eventTenant, ORGANIZATION_TRACE_ATTRIBUTE } from './lib/observability/trace-context';
import { resolveOtelExportConfig, sentryTracesSampleRate } from './lib/observability/otel-config';
import type { SentryTracingClient } from './lib/observability/otel-sdk';

const NODE_RUNTIME = 'nodejs';
const EDGE_RUNTIME = 'edge';

export function tagRequestOrganization(event: TenantTaggedEvent): void {
  const { organizationId } = eventTenant(event);
  if (typeof organizationId !== 'string' || organizationId.length === 0) {
    if (event.tags) delete event.tags[ORGANIZATION_TRACE_ATTRIBUTE];
    return;
  }
  event.tags = { ...event.tags, [ORGANIZATION_TRACE_ATTRIBUTE]: organizationId };
}

export async function register() {
  if (process.env['NEXT_RUNTIME'] === NODE_RUNTIME) {
    await import('./lib/observability/trace-storage.node');
    const { installWebProviderTracer } = await import('./lib/observability/provider-tracer');
    installWebProviderTracer();
    try {
      const { validateEnvironment, logValidationResults } = await import('./lib/validate-env');
      const result = validateEnvironment();
      logValidationResults(result);

      const { assertPooledDatabaseEndpoint } = await import('./lib/server/db-pool-tuning');
      assertPooledDatabaseEndpoint();

      const { recordConfigurationState } = await import('./lib/observability/metrics');
      recordConfigurationState({
        component: 'environment',
        state: result.valid ? 'ok' : 'invalid',
      });

      if (result.valid) {
        console.debug('✅ Server initialization complete - environment validated');
      } else {
        const message =
          `Environment validation failed with ${result.errors.length} error(s):\n` +
          result.errors.map((e) => `  - ${e}`).join('\n');

        const allowInvalid = process.env['AGI_ALLOW_INVALID_ENV'] === '1';
        if (process.env['NODE_ENV'] === 'production' && !allowInvalid) {
          console.error(`❌ ${message}`);
          throw new Error(`${message}\nSet AGI_ALLOW_INVALID_ENV=1 to boot anyway (degraded).`);
        }

        console.error(
          `⚠️ ${message}\nContinuing, some features will not work until these are configured.`,
        );
      }
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('Environment validation failed')) {
        throw error;
      }
      console.error('⚠️ Environment validation could not run:', error);
    }

    // Outside the block above on purpose: a platform key that will not unseal
    // must reach the caller, not the catch that excuses a validation misfire.
    const { preloadPlatformKeys } = await import('./lib/crypto/platform-keys');
    const { recordConfigurationState } = await import('./lib/observability/metrics');
    try {
      const posture = await preloadPlatformKeys(async () => {
        const { buildCmekProviderRegistry } =
          await import('./lib/server/organization-encryption-keys');
        return buildCmekProviderRegistry();
      });
      recordConfigurationState({
        component: 'platform-keys',
        state: posture.ready ? 'ok' : 'unavailable',
      });
    } catch (error) {
      recordConfigurationState({ component: 'platform-keys', state: 'invalid' });
      throw error;
    }

    // Not waited for: the first request does not depend on it. In low power the health probe asks
    // instead, because a visit that starts a server must not wake the database.
    const { dbLowPowerEnabled } = await import('./lib/server/cron-low-power');
    if (!dbLowPowerEnabled()) {
      const { reportMissingMigrations } = await import('./lib/server/schema-version');
      void reportMissingMigrations();
    }

    void (async () => {
      const { freeCreditCallsOfThisServer } = await import('./lib/services/credit-call-life');
      const { getNeonDb } = await import('./lib/server/neon-db');
      await freeCreditCallsOfThisServer(getNeonDb());
    })().catch((error: unknown) =>
      console.error('Places of turns lost in the restart could not be given back:', error),
    );

    const { resumeLocalWorkflows } = await import('./lib/server/local-workflow-recovery');
    await resumeLocalWorkflows();
  }

  const runtime = process.env['NEXT_RUNTIME'];
  const otelConfig = runtime === NODE_RUNTIME ? resolveOtelExportConfig(process.env) : null;

  let sentryClient: SentryTracingClient | undefined;
  if (isSentryConfigured() && (runtime === NODE_RUNTIME || runtime === EDGE_RUNTIME)) {
    const options: CommonInitOptions = { tenantTagHook: tagRequestOrganization };
    if (otelConfig) {
      options.enableOpenTelemetrySetup = true;
      options.tracesSampleRate = sentryTracesSampleRate(otelConfig);
    }
    sentryClient = Sentry.init({
      ...commonInitOptions(options),
    }) as SentryTracingClient | undefined;
  }

  if (otelConfig) {
    const { startOtelSdk } = await import('./lib/observability/otel-sdk');
    startOtelSdk(otelConfig, sentryClient);

    const { recordConfigurationState } = await import('./lib/observability/metrics');
    recordConfigurationState({
      component: 'error-tracking',
      state: sentryClient ? 'ok' : 'unavailable',
    });
  }
}

export const onRequestError = Sentry.captureRequestError;
