import process from 'node:process';
import console from 'node:console';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { URL, fileURLToPath } from 'node:url';

export function chromeArtifactParentOrigin(extensionId) {
  if (typeof extensionId !== 'string' || !/^[a-p]{32}$/u.test(extensionId)) {
    throw new Error('CWS_EXTENSION_ID must be the exact 32-letter Chrome extension ID.');
  }
  return `chrome-extension://${extensionId}`;
}

export function configureSandboxParent(html, configuration, extensionId) {
  const origin = chromeArtifactParentOrigin(extensionId);
  const declaration = /const CONFIGURED_EXTENSION_ORIGINS = \[[^\]]*\];/gu;
  if ([...html.matchAll(declaration)].length !== 1) {
    throw new Error('The artifact renderer extension-parent declaration is missing or ambiguous.');
  }
  const configuredHtml = html.replace(
    declaration,
    `const CONFIGURED_EXTENSION_ORIGINS = ${JSON.stringify([origin])};`,
  );
  const configured = globalThis.structuredClone(configuration);
  const policies = configured.headers
    .flatMap((rule) => rule.headers)
    .filter((header) => header.key.toLowerCase() === 'content-security-policy');
  if (policies.length !== 1 || !/frame-ancestors [^;]+/u.test(policies[0].value)) {
    throw new Error('The artifact renderer must declare exactly one frame-ancestors policy.');
  }
  policies[0].value = policies[0].value.replace(/frame-ancestors ([^;]+)/u, (_match, sources) => {
    const parents = sources
      .split(/\s+/u)
      .filter((source) => !source.startsWith('chrome-extension:'));
    return `frame-ancestors ${[...parents, origin].join(' ')}`;
  });
  return { html: configuredHtml, configuration: configured, origin };
}

/**
 * Lets the web app of this machine frame the renderer. Only dev.mjs calls it: the deployed files
 * must never admit a parent on a visitor's own localhost, as their own check in index.html says.
 */
export function admitLocalParents(html, configuration) {
  const declared = /const DEVELOPER_PARENT_ORIGINS = \[([^\]]*)\];/u.exec(html)?.[1] ?? '';
  const origins = [...declared.matchAll(/'(http:\/\/(?:localhost|127\.0\.0\.1):\d+)'/gu)].map(
    ([, origin]) => origin,
  );
  if (origins.length === 0) {
    throw new Error('The artifact renderer names no developer parent origins.');
  }
  const local = globalThis.structuredClone(configuration);
  for (const header of local.headers.flatMap((rule) => rule.headers)) {
    if (header.key.toLowerCase() !== 'content-security-policy') continue;
    header.value = header.value.replace(
      /frame-ancestors [^;]+/u,
      (directive) => `${directive} ${origins.join(' ')}`,
    );
  }
  return local;
}

export async function readConfiguredSandbox(directory, extensionId) {
  const html = await readFile(resolve(directory, 'index.html'), 'utf8');
  const configuration = JSON.parse(await readFile(resolve(directory, 'vercel.json'), 'utf8'));
  return configureSandboxParent(html, configuration, extensionId);
}

// vercel.json is the one definition of the isolation headers. Cloudflare reads
// the same set from a `_headers` file, rendered here so the two hosts cannot
// drift. Only the single catch-all rule is translated; any other source, or a
// header that could not be written back unchanged, throws rather than being
// served differently from what vercel.json says.
const VERCEL_CATCH_ALL = '/(.*)';
const CLOUDFLARE_CATCH_ALL = '/*';
const CLOUDFLARE_MAX_LINE = 2000;

export function cloudflareHeadersFile(configuration) {
  const rules = configuration.headers ?? [];
  if (rules.length !== 1 || rules[0].source !== VERCEL_CATCH_ALL) {
    throw new Error(`Only one ${VERCEL_CATCH_ALL} header rule can be rendered for Cloudflare.`);
  }
  const seen = new Set();
  const lines = [CLOUDFLARE_CATCH_ALL];
  for (const { key, value } of rules[0].headers) {
    const name = key.toLowerCase();
    if (!/^[a-z0-9-]+$/u.test(name) || seen.has(name)) {
      throw new Error(
        `Header ${key} is invalid or repeated, so Cloudflare would not serve it as is.`,
      );
    }
    if (/[\r\n]/u.test(value) || value !== value.trim() || value === '') {
      throw new Error(`Header ${key} has a value that a _headers file cannot carry unchanged.`);
    }
    seen.add(name);
    const line = `  ${key}: ${value}`;
    if (line.length > CLOUDFLARE_MAX_LINE) {
      throw new Error(
        `Header ${key} exceeds Cloudflare's ${CLOUDFLARE_MAX_LINE} character line limit.`,
      );
    }
    lines.push(line);
  }
  return `${lines.join('\n')}\n`;
}

/** Reads back what cloudflareHeadersFile wrote: lowercase name to value. */
export function parseCloudflareHeadersFile(text) {
  const [first, ...rest] = text.split('\n').filter((line) => line.trim() !== '');
  if (first !== CLOUDFLARE_CATCH_ALL) {
    throw new Error(`Expected a single ${CLOUDFLARE_CATCH_ALL} rule in the _headers file.`);
  }
  const headers = new Map();
  for (const line of rest) {
    const match = /^ {2}([A-Za-z0-9-]+): (.+)$/u.exec(line);
    if (!match || headers.has(match[1].toLowerCase())) {
      throw new Error(`Unreadable or repeated line in the _headers file: ${line}`);
    }
    headers.set(match[1].toLowerCase(), match[2]);
  }
  return headers;
}

/**
 * The Worker's config. Until the zone is active the custom domain cannot be
 * attached, so it is left out and the Worker answers on workers.dev; once
 * attached, workers.dev is turned off so the page has one origin.
 */
/**
 * The page is static and needs no request logs, and Workers logs, traces and
 * Logpush are billed by volume. Any of them turned on, or a tail consumer
 * attached, is refused rather than deployed.
 */
export function assertWorkerObservabilityOff(config) {
  const enabled = (value) =>
    value !== null && typeof value === 'object'
      ? Object.entries(value).some(
          ([key, inner]) =>
            (key === 'enabled' && inner !== false) ||
            (key === 'invocation_logs' && inner !== false) ||
            (typeof inner === 'object' && enabled(inner)),
        )
      : false;
  if (config.observability?.enabled !== false || enabled(config.observability)) {
    throw new Error('The Worker config must set observability, logs and traces to disabled.');
  }
  if (config.logpush !== false) throw new Error('The Worker config must set logpush to false.');
  if (config.tail_consumers !== undefined) {
    throw new Error('The Worker config must not attach tail consumers.');
  }
}

export function cloudflareWranglerConfig(base, { attachDomain }) {
  assertWorkerObservabilityOff(base);
  const config = globalThis.structuredClone(base);
  if (attachDomain) {
    config.workers_dev = false;
  } else {
    delete config.routes;
    config.workers_dev = true;
  }
  return config;
}

export async function writeCloudflareBundle(
  sourceDirectory,
  outputDirectory,
  extensionId,
  options,
) {
  const existing = await readdir(outputDirectory).catch((error) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  if (existing.length > 0) {
    throw new Error(`${outputDirectory} is not empty; refusing to mix files into a deploy bundle.`);
  }
  const configured = await readConfiguredSandbox(sourceDirectory, extensionId);
  const base = JSON.parse(await readFile(resolve(sourceDirectory, 'wrangler.json'), 'utf8'));
  const publicDirectory = resolve(outputDirectory, 'public');
  await mkdir(publicDirectory, { recursive: true });
  await writeFile(resolve(publicDirectory, 'index.html'), configured.html);
  await writeFile(
    resolve(publicDirectory, '_headers'),
    cloudflareHeadersFile(configured.configuration),
  );
  await writeFile(
    resolve(outputDirectory, 'wrangler.json'),
    `${JSON.stringify(cloudflareWranglerConfig(base, options), null, 2)}\n`,
  );
  return configured;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const here = fileURLToPath(new URL('.', import.meta.url));
  if (process.argv[2] === '--cloudflare') {
    const outputDirectory = process.argv[3];
    if (!outputDirectory)
      throw new Error('Usage: configure.mjs --cloudflare <empty-dir> [--attach-domain]');
    const configured = await writeCloudflareBundle(
      here,
      resolve(outputDirectory),
      process.env.CWS_EXTENSION_ID,
      { attachDomain: process.argv.includes('--attach-domain') },
    );
    console.log(`Cloudflare bundle admits exactly ${configured.origin} in both parent checks.`);
  } else {
    const directory = resolve(process.argv[2] ?? here);
    const configured = await readConfiguredSandbox(directory, process.env.CWS_EXTENSION_ID);
    await writeFile(resolve(directory, 'index.html'), configured.html);
    await writeFile(
      resolve(directory, 'vercel.json'),
      `${JSON.stringify(configured.configuration, null, 2)}\n`,
    );
    console.log(`Artifact renderer admits exactly ${configured.origin} in both parent checks.`);
  }
}
