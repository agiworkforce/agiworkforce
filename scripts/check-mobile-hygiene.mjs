#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { outboundFetchCalls } from './lib/url-fetch-egress.mjs';

const sourceExtensions = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']);
const ignoredParts = new Set([
  'node_modules',
  'dist',
  'build',
  'coverage',
  '.cache',
  '.expo',
  'ios',
  'android',
]);

const mobileRoot = 'apps/mobile';
const featureRoot = `${mobileRoot}/src/features`;

const allowedRootHooks = new Set(['useNetworkStatus.ts']);
const allowedRootLibModules = new Set([
  'abortSignal',
  'biometricFlagStore',
  'clipboard',
  'constants',
  'contentFilter',
  'deviceId',
  'dispatchAgentValidator',
  'dispatchHmac',
  'egressGuard',
  'markdown',
  'mmkv',
  'models',
  'pinning',
  'safeOpenURL',
  'sendQueue',
  'tagUtils',
  'v1FeatureFlags',
]);

const forbiddenMovedImports = [
  '@/hooks/useTheme',
  '@/hooks/useVoicePlayback',
  '@/lib/theme',
  '@/lib/voicePresets',
  '../hooks/useTheme',
  '../hooks/useVoicePlayback',
  '../lib/theme',
  '../lib/voicePresets',
];

const uiDirectIoBaseline = new Set([
  'apps/mobile/app/_layout.tsx',
  'apps/mobile/app/(auth)/reset-password.tsx',
  'apps/mobile/app/(app)/profile/index.tsx',
  'apps/mobile/app/(app)/companion/index.tsx',
  'apps/mobile/app/(app)/(tabs)/chat.tsx',
  'apps/mobile/app/(app)/chat/[id].tsx',
  'apps/mobile/src/features/feedback/index.tsx',
]);

const serviceStoreImportBaseline = new Set([
  'apps/mobile/lib/dispatchAgentValidator.ts',
  'apps/mobile/services/backgroundFetch.ts',
  'apps/mobile/services/cloudSyncEngine.ts',
  'apps/mobile/services/cloudSettingsMapping.ts',
  'apps/mobile/services/companion.ts',
  'apps/mobile/services/companionNotifications.ts',
  'apps/mobile/services/notificationGate.ts',
  'apps/mobile/services/pushPreferenceSync.ts',
]);

function walk(root, relativeDir, files = []) {
  const absoluteDir = path.join(root, relativeDir);
  if (!fs.existsSync(absoluteDir)) return files;

  for (const entry of fs.readdirSync(absoluteDir, { withFileTypes: true })) {
    if (ignoredParts.has(entry.name)) continue;
    const relativePath = path.posix.join(relativeDir, entry.name);
    if (entry.isDirectory()) {
      walk(root, relativePath, files);
      continue;
    }
    files.push(relativePath);
  }

  return files;
}

function importSpecifiers(source) {
  const specifiers = [];
  const patterns = [
    /\bimport\s+(?:type\s+)?(?:[^'"]+?\s+from\s+)?['"]([^'"]+)['"]/g,
    /\bexport\s+[^'"]+?\s+from\s+['"]([^'"]+)['"]/g,
    /\brequire\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];

  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(source)) !== null) {
      specifiers.push(match[1]);
    }
  }

  return specifiers;
}

function isKebabCase(value) {
  return /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(value);
}

function isUiFile(relativePath) {
  if (!sourceExtensions.has(path.extname(relativePath))) return false;
  if (relativePath.startsWith('apps/mobile/app/')) return true;
  if (relativePath.startsWith('apps/mobile/src/shared/components/')) return true;
  if (relativePath.startsWith('apps/mobile/src/ui/')) return true;
  if (relativePath.startsWith('apps/mobile/components/ui/')) return true;
  if (/^apps\/mobile\/src\/features\/[^/]+\/index\.tsx$/.test(relativePath)) return true;
  return /^apps\/mobile\/src\/features\/[^/]+\/components\/.+\.tsx$/.test(relativePath);
}

/**
 * A UI file that reaches the network itself. Beside any `fetch(` spelling, the
 * shared fetch census reads `globalThis.fetch(...)` and `const send = fetch;
 * send(...)` as the same direct call.
 */
export function hasDirectIo(source, fileName = 'screen.tsx') {
  const retiredDbClient = 'supa' + 'base';
  return (
    /\bfetch\s*\(/.test(source) ||
    (source.includes('fetch') && outboundFetchCalls(source, fileName).length > 0) ||
    /\bsecureFetch\s*\(/.test(source) ||
    new RegExp(`\\b${retiredDbClient}\\.`).test(source) ||
    /\bapi\./.test(source) ||
    new RegExp(`from\\s+['"]@/services/(?:api|${retiredDbClient}|secureFetch)['"]`).test(source) ||
    new RegExp(`from\\s+['"]@${retiredDbClient}/${retiredDbClient}-js['"]`).test(source)
  );
}

export function checkMobileHygiene(root = process.cwd()) {
  const errors = [];

  if (!fs.existsSync(path.join(root, featureRoot))) {
    errors.push(`Missing Mobile feature root: ${featureRoot}`);
  } else {
    for (const entry of fs.readdirSync(path.join(root, featureRoot), { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;

      const featureName = entry.name;
      const featureDir = `${featureRoot}/${featureName}`;
      if (!isKebabCase(featureName)) {
        errors.push(`Mobile feature directory must be kebab-case: ${featureDir}`);
      }
    }
  }

  for (const file of walk(root, `${mobileRoot}/hooks`)) {
    const fileName = path.posix.basename(file);
    if (!allowedRootHooks.has(fileName)) {
      errors.push(
        `Mobile root hooks are frozen; move ${file} to src/features/<domain>/hooks or add an explicit hygiene exception.`,
      );
    }
  }

  for (const file of walk(root, mobileRoot)) {
    if (!sourceExtensions.has(path.extname(file))) continue;

    const body = fs.readFileSync(path.join(root, file), 'utf8');
    const specifiers = importSpecifiers(body);

    for (const forbiddenImport of forbiddenMovedImports) {
      if (specifiers.includes(forbiddenImport)) {
        errors.push(`${file} imports retired Mobile path ${forbiddenImport}`);
      }
    }

    for (const specifier of specifiers) {
      if (!specifier.startsWith('@/lib/')) continue;

      const moduleName = specifier.slice('@/lib/'.length).split('/')[0];
      if (!allowedRootLibModules.has(moduleName)) {
        errors.push(
          `${file} imports @/lib/${moduleName}; Mobile root lib is frozen, so move new utility ownership under src/features, src/platform, src/storage, or src/integrations.`,
        );
      }
    }

    if (isUiFile(file) && hasDirectIo(body, file) && !uiDirectIoBaseline.has(file)) {
      errors.push(
        `${file} performs direct network/auth/client I/O in a UI file; move mechanics into a feature service or src/integrations and keep UI orchestration-only.`,
      );
    }

    const scansServiceOrLib =
      file.startsWith('apps/mobile/services/') || file.startsWith('apps/mobile/lib/');
    const importsRootStore = specifiers.some(
      (specifier) => specifier.startsWith('@/stores/') || specifier === '@/stores',
    );
    if (scansServiceOrLib && importsRootStore && !serviceStoreImportBaseline.has(file)) {
      errors.push(
        `${file} imports root stores from service/lib code; keep service mechanics independent from Zustand stores or add an explicit migration baseline.`,
      );
    }
  }

  return errors;
}

function main() {
  const errors = checkMobileHygiene();
  if (errors.length > 0) {
    console.error('Mobile hygiene check failed:');
    for (const error of errors) {
      console.error(`- ${error}`);
    }
    process.exit(1);
  }

  console.log('Mobile hygiene check passed.');
}

if (path.resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  main();
}
