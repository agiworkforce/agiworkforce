#!/usr/bin/env node

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { scannedFiles, withoutComments } from './check-provider-call-reservation.mjs';

export const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));

export const SCANNED_DIRS = ['apps/web/app', 'apps/web/lib'];

/**
 * Every managed model call reaches a provider through one of two factories. A
 * module that uses either has to be admitted first: the route it dispatches on
 * must come from managed admission, which applies the workspace's model and
 * provider policy, zero data retention, the legal exclusion, a region pin,
 * qualification, the cost guard and the operator kill switches. A module that
 * picks its own provider skips all of that, which is how the credit downgrade,
 * the Code agent and the E2B provider proxy dispatched outside policy until
 * 2026-11-29.
 */
export const PROVIDER_FACTORY =
  /\b(?:buildServerProviderAdapter|resolveServerProviderCredentials)\b/;

export const ADMISSION_ENTRY_POINTS = Object.freeze([
  'admitManagedCloudRoute',
  'buildWebCloudAutoRoutingRequest',
  'resolveWebCloudModelRoute',
]);

/**
 * Modules that use a provider factory without calling an admission entry point
 * themselves, each with why. The guard fails on anything outside this map and
 * on any entry that no longer uses a factory or now admits, so it only shrinks.
 */
export const KNOWN_UNADMITTED = Object.freeze({
  'apps/web/lib/services/provider-adapter-service.ts':
    'Defines both factories; it dispatches nothing itself.',
  'apps/web/app/api/llm/v1/chat/completions/lib/adapter-factory.ts':
    'Builds the adapter for the route request-processor.ts admitted; every failover hop is re-admitted in managed-failover.ts.',
  'apps/web/app/api/llm/v1/chat/completions/lib/context-compaction.ts':
    'Dispatches the route its caller admitted through admitManagedCloudRoute and hands in as resolveEconomyRoute.',
  'apps/web/lib/services/model-rollout/shadow-dispatch-service.ts':
    'Mirrors the shadow candidate the chat turn admission resolved; never served to the user.',
  'apps/web/lib/e2b/runtime.ts':
    'Reads a managed harness credential for the sandbox; no model call is made here.',
  'apps/web/lib/guest-chat/guest-chat-service.ts':
    'Visitor chat with no account: no workspace policy exists, and the guest router and caps admit it.',
  'apps/web/lib/moderation/output-moderation.ts':
    'Platform safety classifier on generated output; owed admission under WEB-KILL-SWITCH-NON-CHAT-PATHS-01.',
  'apps/web/app/api/llm/v1/embeddings/route.ts':
    'Embeddings API; owed admission under WEB-KILL-SWITCH-NON-CHAT-PATHS-01 (policy plan phase 3).',
  'apps/web/lib/services/retrieval-embedding-service.ts':
    'Retrieval embeddings; owed admission under WEB-KILL-SWITCH-NON-CHAT-PATHS-01 (policy plan phase 3).',
  'apps/web/app/api/media/image/lib/image-generation-provider.ts':
    'Image generation; owed admission under WEB-KILL-SWITCH-NON-CHAT-PATHS-01 (policy plan phase 3).',
  'apps/web/app/api/media/video/generate/route.ts':
    'Video generation; owed admission under WEB-KILL-SWITCH-NON-CHAT-PATHS-01 (policy plan phase 3).',
  'apps/web/lib/services/model-rollout/semantic-response-assessment-service.ts':
    'Response-budget decision call; owed admission under WEB-KILL-SWITCH-NON-CHAT-PATHS-01.',
  'apps/web/lib/services/cloud-code-agent-service.ts':
    'Cloud Code agent; owed admission under policy plan phase 1f.',
  'apps/web/app/api/code/sessions/[sessionId]/provider-proxy/[...path]/route.ts':
    'Code session provider proxy; owed admission under policy plan phase 1f.',
});

function withoutImports(code) {
  return code.replace(/^\s*import\b[\s\S]*?\bfrom\s*['"][^'"]+['"];?/gm, '');
}

export function usesProviderFactory(source) {
  return PROVIDER_FACTORY.test(withoutImports(withoutComments(source)));
}

export function admitsBeforeDispatch(source) {
  const code = withoutComments(source);
  return ADMISSION_ENTRY_POINTS.some((name) => new RegExp(`\\b${name}\\s*\\(`).test(code));
}

export function checkInferenceAdmission(
  repoRoot = REPO_ROOT,
  dirs = SCANNED_DIRS,
  known = KNOWN_UNADMITTED,
) {
  const dispatching = [];
  const unadmitted = [];
  for (const file of scannedFiles(repoRoot, dirs)) {
    const source = readFileSync(path.join(repoRoot, file), 'utf8');
    if (!usesProviderFactory(source)) continue;
    dispatching.push(file);
    if (!admitsBeforeDispatch(source)) unadmitted.push(file);
  }
  const unexpected = unadmitted.filter((file) => !(file in known));
  const stale = Object.keys(known).filter((file) => !unadmitted.includes(file));
  return { dispatching, unadmitted, unexpected, stale };
}

function main() {
  const result = checkInferenceAdmission();
  if (result.unexpected.length > 0) {
    console.error(
      'A module reaches a provider factory without managed admission.\n' +
        'Admit the call first (admitManagedCloudRoute for a utility, background,\n' +
        'unattended or platform call) and dispatch on the route it returns, or, if\n' +
        'the call is admitted by its caller, add the file to KNOWN_UNADMITTED with why.\n',
    );
    for (const file of result.unexpected) console.error(`  ${file}`);
    process.exitCode = 1;
    return;
  }
  if (result.stale.length > 0) {
    console.error(
      'These files no longer reach a provider factory unadmitted and must leave KNOWN_UNADMITTED:\n' +
        result.stale.map((file) => `  ${file}`).join('\n'),
    );
    process.exitCode = 1;
    return;
  }
  console.log(
    `check-inference-admission: ${result.dispatching.length} modules reach a provider factory, ` +
      `${result.unadmitted.length} known unadmitted, none new`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
