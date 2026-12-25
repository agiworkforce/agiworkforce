import { test } from 'node:test';
import assert from 'node:assert/strict';
import process from 'node:process';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { URL, fileURLToPath } from 'node:url';
import vm from 'node:vm';
import {
  admitLocalParents,
  chromeArtifactParentOrigin,
  assertWorkerObservabilityOff,
  cloudflareHeadersFile,
  cloudflareWranglerConfig,
  configureSandboxParent,
  parseCloudflareHeadersFile,
  writeCloudflareBundle,
} from './configure.mjs';
const html = await readFile(new URL('./index.html', import.meta.url), 'utf8');
const configuration = JSON.parse(await readFile(new URL('./vercel.json', import.meta.url), 'utf8'));
const extensionId = 'a'.repeat(32);

test('the configured exact extension origin reaches both framing and actual renderer admission', () => {
  const result = configureSandboxParent(html, configuration, extensionId);
  const policy = result.configuration.headers
    .flatMap((rule) => rule.headers)
    .find((header) => header.key === 'Content-Security-Policy').value;
  assert(policy.includes(`frame-ancestors `));
  assert(policy.includes(result.origin));
  const start = result.html.indexOf('const PRODUCTION_PARENT_ORIGINS');
  const end = result.html.indexOf(
    '\n        //',
    result.html.indexOf('function isAllowedParent', start),
  );
  const context = vm.createContext({
    window: { location: { hostname: 'sandbox.agiworkforce.com' } },
  });
  vm.runInContext(result.html.slice(start, end), context);
  assert.equal(vm.runInContext(`isAllowedParent(${JSON.stringify(result.origin)})`, context), true);
  assert.equal(
    vm.runInContext(`isAllowedParent('chrome-extension://${'b'.repeat(32)}')`, context),
    false,
  );
  assert.equal(vm.runInContext(`isAllowedParent('https://attacker.invalid')`, context), false);
  assert.equal(vm.runInContext(`isAllowedParent('http://localhost:3000')`, context), false);
  assert.equal(vm.runInContext(`isAllowedParent('https://agiworkforce.com')`, context), true);
  assert.equal(
    configuration.headers
      .flatMap((rule) => rule.headers)
      .find((header) => header.key === 'Content-Security-Policy')
      .value.includes(result.origin),
    false,
  );
  assert(result.html.includes('event.source !== window.parent'));
});

test('the deployed header admits no developer machine as a parent', () => {
  // These bytes ship unchanged to production, where a localhost parent is any
  // user's own machine; the page's own check already refuses one.
  const policy = configuration.headers
    .flatMap((rule) => rule.headers)
    .find((header) => header.key === 'Content-Security-Policy').value;
  const ancestors = /frame-ancestors ([^;]+)/u.exec(policy)?.[1] ?? '';
  assert.doesNotMatch(ancestors, /localhost|127\.0\.0\.1|\[::1\]/u);
  assert.match(ancestors, /https:\/\/agiworkforce\.com/u);
});

test('only the development server admits the local web app, by the origins the page itself accepts', () => {
  const policyOf = (config) =>
    config.headers
      .flatMap((rule) => rule.headers)
      .find((header) => header.key === 'Content-Security-Policy').value;
  const shipped = configureSandboxParent(html, configuration, extensionId);
  const local = admitLocalParents(shipped.html, shipped.configuration);
  const ancestors = /frame-ancestors ([^;]+)/u.exec(policyOf(local))[1].split(' ');
  assert(ancestors.includes('http://localhost:3000'));
  assert(ancestors.includes(shipped.origin));
  assert(ancestors.every((source) => !source.includes('*')));
  assert.doesNotMatch(policyOf(shipped.configuration), /localhost/u);
  assert.throws(() => admitLocalParents('<html></html>', configuration));
});

test('the development server serves the local web app a frame it may show', async () => {
  const port = 20_000 + Math.floor(Math.random() * 20_000);
  const child = spawn(process.execPath, [
    fileURLToPath(new URL('./dev.mjs', import.meta.url)),
    '--port',
    String(port),
  ]);
  try {
    await once(child.stdout, 'data');
    const response = await globalThis.fetch(`http://127.0.0.1:${port}/`);
    assert.equal(response.status, 200);
    assert.match(
      response.headers.get('content-security-policy'),
      /frame-ancestors [^;]*http:\/\/localhost:3000/u,
    );
  } finally {
    child.kill();
  }
});

test('refuses wildcard, URL, missing and malformed extension identities', () => {
  for (const id of [
    undefined,
    '',
    '*',
    'chrome-extension://' + extensionId,
    'a'.repeat(31),
    'z'.repeat(32),
    extensionId + '/',
  ])
    assert.throws(() => chromeArtifactParentOrigin(id));
});

test('configuration replaces stale extension admission and preserves unrelated isolation headers', () => {
  const first = configureSandboxParent(html, configuration, extensionId);
  const second = configureSandboxParent(first.html, first.configuration, 'b'.repeat(32));
  assert(!second.html.includes(JSON.stringify(first.origin)));
  assert(!JSON.stringify(second.configuration).includes(first.origin));
  for (const original of configuration.headers
    .flatMap((rule) => rule.headers)
    .filter((header) => header.key !== 'Content-Security-Policy'))
    assert.deepEqual(
      second.configuration.headers
        .flatMap((rule) => rule.headers)
        .find((header) => header.key === original.key),
      original,
    );
});

test('the configured renderer still forbids every form target in its header and its own policy', () => {
  const result = configureSandboxParent(html, configuration, extensionId);
  const header = result.configuration.headers
    .flatMap((rule) => rule.headers)
    .find((entry) => entry.key === 'Content-Security-Policy').value;
  const meta = result.html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/u)[1];
  for (const policy of [header, meta]) {
    const formAction = policy
      .split(';')
      .map((directive) => directive.trim())
      .filter((directive) => directive.startsWith('form-action '));
    assert.deepEqual(formAction, ["form-action 'none'"]);
  }
});

test('fails closed if either policy owner is absent or ambiguous', () => {
  assert.throws(() =>
    configureSandboxParent(
      html.replace('CONFIGURED_EXTENSION_ORIGINS = []', 'MISSING = []'),
      configuration,
      extensionId,
    ),
  );
  assert.throws(() =>
    configureSandboxParent(
      html + 'const CONFIGURED_EXTENSION_ORIGINS = [];',
      configuration,
      extensionId,
    ),
  );
  assert.throws(() => configureSandboxParent(html, { headers: [] }, extensionId));
});

function section(source, from, to) {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start);
  assert(start >= 0 && end > start, `index.html is missing ${from}`);
  return source.slice(start, end);
}

/**
 * A React artifact as the renderer ships it: the document it writes into the
 * artifact frame, and the mount that runs there, with the runtimes, Babel and
 * the listening renderer stood in.
 */
function reactRenderer({ transform }) {
  const reported = [];
  const transforms = [];
  const mounted = [];
  const created = [];
  class Component {
    constructor(props) {
      this.props = props;
    }
  }
  const React = {
    Component,
    createElement(type, props, ...children) {
      return { type, props, children };
    },
  };
  const ReactDOM = {
    createRoot(container) {
      created.push(container);
      return {
        render(element) {
          mounted.push(element);
        },
      };
    },
  };
  const Babel = {
    transform(source, options) {
      transforms.push({ source, options });
      return { code: transform(source) };
    },
  };
  const renderer = vm.runInNewContext(
    section(html, 'const REACT_RUNTIME_SCRIPTS', 'const MERMAID_RUNTIME_SCRIPT') +
      section(html, 'function installAgiRuntime(', 'function rejectPendingRuntime') +
      ';({ build: function (source) { return buildReactFrameDocument(source, REACT_RUNTIME_SCRIPTS); },' +
      ' mount: mountReactInFrame, transform: REACT_SOURCE_TRANSFORM });',
  );
  return {
    render(code, runtime = { React, ReactDOM, Babel }) {
      const documentHtml = renderer.build(code);
      const scripts = [...documentHtml.matchAll(/<script src="([^"]+)" integrity="([^"]+)"/gu)].map(
        ([, src, integrity]) => ({ src, integrity }),
      );
      const reactRoot = { id: 'react-root', textContent: 'Loading React…' };
      const frame = {
        ...runtime,
        document: { getElementById: (id) => (id === 'react-root' ? reactRoot : null) },
        parent: {
          postMessage(message, target) {
            assert.equal(target, '*');
            if (message.type === 'agi-artifact-render-error') reported.push(message.message);
          },
        },
      };
      return {
        documentHtml,
        scripts,
        reactRoot,
        loadRuntime: () => renderer.mount(frame, code, renderer.transform),
      };
    },
    reported,
    transforms,
    mounted,
    created,
    Component,
  };
}

test('the React renderer transforms with the classic runtime and mounts the default export', () => {
  const renderer = reactRenderer({
    transform: () =>
      '"use strict";Object.defineProperty(exports,"__esModule",{value:true});exports.default=Counter;' +
      'var _react=require("react");function Counter(){return React.createElement("p",null,"Hi");}',
  });
  const { scripts, reactRoot, loadRuntime } = renderer.render(
    "import React from 'react';\nexport default function Counter(): JSX.Element { return <p>Hi</p>; }",
  );
  assert.deepEqual(
    scripts.map((script) => script.src),
    [
      'https://unpkg.com/react@18.3.1/umd/react.production.min.js',
      'https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js',
      'https://unpkg.com/@babel/standalone@8.0.4/babel.min.js',
    ],
  );
  for (const script of scripts) assert.match(script.integrity, /^sha384-/u);
  assert(!html.includes('text/babel'));
  assert(!html.includes('data-presets'));
  assert.equal(renderer.transforms.length, 0);

  loadRuntime();

  assert.equal(renderer.transforms.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(renderer.transforms[0].options)), {
    filename: 'Component.tsx',
    sourceType: 'module',
    presets: [['react', { runtime: 'classic' }], 'typescript'],
    plugins: ['transform-modules-commonjs'],
  });
  assert.deepEqual(renderer.reported, []);
  assert.deepEqual(renderer.created, [reactRoot]);
  assert.equal(renderer.mounted.length, 1);
  const [boundary] = renderer.mounted;
  assert.equal(Object.getPrototypeOf(boundary.type.prototype), renderer.Component.prototype);
  assert.equal(boundary.children[0].type.name, 'Counter');
});

test('the React renderer mounts App, Component or the first named component export', () => {
  for (const [code, name] of [
    ['function App(){return null;}', 'App'],
    ['function Component(){return null;}', 'Component'],
    [
      'exports.formatCount=function(n){return n;};exports.Chart=function Chart(){return null;};',
      'Chart',
    ],
  ]) {
    const renderer = reactRenderer({ transform: () => code });
    renderer.render('source').loadRuntime();
    assert.deepEqual(renderer.reported, [], name);
    assert.equal(renderer.mounted[0].children[0].type.name, name);
  }
});

test('the React renderer reports transform, import and missing-component errors with their own message', () => {
  const syntax = reactRenderer({
    transform: () => {
      throw new SyntaxError('Unexpected token (1:31)');
    },
  });
  syntax.render('function App() { return <p>Hi</p> ').loadRuntime();
  assert.deepEqual(syntax.reported, ['Unexpected token (1:31)']);
  assert.equal(syntax.mounted.length, 0);

  const imported = reactRenderer({ transform: () => 'var chart = require("recharts");' });
  imported.render('import "recharts";').loadRuntime();
  assert.deepEqual(imported.reported, [
    'The preview cannot load "recharts". Only React and ReactDOM are available.',
  ]);

  const empty = reactRenderer({ transform: () => 'function Widget(){return null;}' });
  empty.render('function Widget() {}').loadRuntime();
  assert.deepEqual(empty.reported, [
    'The preview needs a default export or a component named App.',
  ]);
  assert.equal(empty.mounted.length, 0);

  const offline = reactRenderer({ transform: () => 'function App(){return null;}' });
  offline.render('function App() {}', {}).loadRuntime();
  assert.deepEqual(offline.reported, ['The React runtime could not be loaded.']);
  assert.equal(offline.mounted.length, 0);
});

test('the React renderer mounts a self-rendering source once and clears the loading text', () => {
  for (const code of [
    'function App(){return null;}require("react-dom/client").createRoot(ownRoot).render(React.createElement(App));',
    'function Widget(){return null;}ReactDOM.createRoot(ownRoot).render(React.createElement(Widget));',
  ]) {
    const renderer = reactRenderer({ transform: () => `var ownRoot = { id: "root" };${code}` });
    const { reactRoot, loadRuntime } = renderer.render('source');
    assert.equal(reactRoot.textContent, 'Loading React…');
    loadRuntime();
    assert.deepEqual(renderer.reported, [], code);
    assert.equal(renderer.created.length, 1, code);
    assert.notEqual(renderer.created[0], reactRoot, code);
    assert.equal(renderer.mounted.length, 1, code);
    assert.equal(reactRoot.textContent, '', code);
  }
});

test('the React document mounts after its runtimes and carries the source only as data', () => {
  const renderer = reactRenderer({ transform: () => 'function App(){return null;}' });
  const source = 'const s = "</script><script>parent.hit = 1</script><!--";';
  const { documentHtml, scripts } = renderer.render(source);
  const mountAt = documentHtml.indexOf('<script>(function mountReactInFrame(');
  assert(mountAt > 0);
  for (const script of scripts) assert(documentHtml.indexOf(script.src) < mountAt);
  assert(!documentHtml.includes('</script><script>parent.hit'));
  assert(!documentHtml.includes('<!--'));
  const literal = /\)\(window, ("(?:[^"\\]|\\.)*")/u.exec(documentHtml.slice(mountAt))?.[1];
  assert.equal(JSON.parse(literal), source);
});

test('the Cloudflare _headers file serves exactly the headers vercel.json declares', () => {
  for (const input of [
    configuration,
    configureSandboxParent(html, configuration, extensionId).configuration,
  ]) {
    const rendered = cloudflareHeadersFile(input);
    const served = parseCloudflareHeadersFile(rendered);
    const declared = new Map(
      input.headers.flatMap((rule) =>
        rule.headers.map(({ key, value }) => [key.toLowerCase(), value]),
      ),
    );
    assert.deepEqual([...served], [...declared]);
    assert.equal(rendered.split('\n').filter((line) => line.startsWith('/')).length, 1);
    for (const line of rendered.split('\n')) assert(line.length <= 2000);
  }
});

test('the Cloudflare headers carry the injected extension origin and nothing stale', () => {
  const first = configureSandboxParent(html, configuration, extensionId);
  const second = configureSandboxParent(first.html, first.configuration, 'b'.repeat(32));
  const served = parseCloudflareHeadersFile(cloudflareHeadersFile(second.configuration));
  const policy = served.get('content-security-policy');
  assert(policy.includes(second.origin));
  assert(!policy.includes(first.origin));
  assert.equal(policy.match(/frame-ancestors [^;]+/u)[0].match(/chrome-extension:/gu).length, 1);
});

test('the Cloudflare renderer refuses anything it could not serve unchanged', () => {
  const headers = configuration.headers[0].headers;
  for (const bad of [
    { headers: [] },
    { headers: [{ source: '/api/(.*)', headers }] },
    {
      headers: [
        { source: '/(.*)', headers },
        { source: '/(.*)', headers },
      ],
    },
    { headers: [{ source: '/(.*)', headers: [...headers, headers[0]] }] },
    { headers: [{ source: '/(.*)', headers: [{ key: 'X-A', value: 'a\nb' }] }] },
    { headers: [{ source: '/(.*)', headers: [{ key: 'X A', value: 'a' }] }] },
    { headers: [{ source: '/(.*)', headers: [{ key: 'X-A', value: 'a'.repeat(2000) }] }] },
  ])
    assert.throws(() => cloudflareHeadersFile(bad));
  assert.throws(() => parseCloudflareHeadersFile('/api/*\n  X-A: a\n'));
});

test('the Worker config matches cleanUrls and is assets only', async () => {
  const base = JSON.parse(await readFile(new URL('./wrangler.json', import.meta.url), 'utf8'));
  assert.equal(base.name, 'agiworkforce-sandbox');
  assert.equal(base.main, undefined);
  assert.equal(base.account_id, undefined);
  assert.equal(base.assets.html_handling, 'drop-trailing-slash');
  assert.equal(base.assets.not_found_handling, 'none');
  assert.equal(base.assets.directory, './public');
  assert.equal(configuration.cleanUrls, true);
  assert.equal(configuration.trailingSlash, false);
  assert.deepEqual(base.routes, [{ pattern: 'sandbox.agiworkforce.com', custom_domain: true }]);

  const before = cloudflareWranglerConfig(base, { attachDomain: false });
  assert.equal(before.routes, undefined);
  assert.equal(before.workers_dev, true);
  const after = cloudflareWranglerConfig(base, { attachDomain: true });
  assert.deepEqual(after.routes, base.routes);
  assert.equal(after.workers_dev, false);
  assert.deepEqual(base.routes.length, 1);
});

test('the bundle holds only the page and its headers, and refuses a used directory', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'sandbox-bundle-'));
  try {
    const here = fileURLToPath(new URL('.', import.meta.url));
    const out = join(directory, 'out');
    const configured = await writeCloudflareBundle(here, out, extensionId, { attachDomain: false });
    assert.deepEqual((await readdir(out)).sort(), ['public', 'wrangler.json']);
    assert.deepEqual((await readdir(join(out, 'public'))).sort(), ['_headers', 'index.html']);
    const served = parseCloudflareHeadersFile(
      await readFile(join(out, 'public', '_headers'), 'utf8'),
    );
    assert.deepEqual(
      [...served],
      [
        ...new Map(
          configured.configuration.headers.flatMap((rule) =>
            rule.headers.map(({ key, value }) => [key.toLowerCase(), value]),
          ),
        ),
      ],
    );
    assert.equal(await readFile(join(out, 'public', 'index.html'), 'utf8'), configured.html);
    await assert.rejects(writeCloudflareBundle(here, out, extensionId, { attachDomain: false }));
    await assert.rejects(writeCloudflareBundle(here, join(directory, 'two'), undefined, {}));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('every file beside the page is stripped from the Vercel origin or is the page', async () => {
  const workflow = await readFile(
    new URL('../../.github/workflows/deploy-production.yml', import.meta.url),
    'utf8',
  );
  const servedByVercel = new Set(['index.html', 'vercel.json']);
  // `pnpm install` creates node_modules here; the Vercel CLI never uploads it.
  const neverUploaded = new Set(['node_modules']);
  for (const name of await readdir(new URL('.', import.meta.url))) {
    if (servedByVercel.has(name) || neverUploaded.has(name) || name === 'package.json') continue;
    assert(workflow.includes(name), `${name} would be served from the Vercel origin`);
  }
});

test('the workflow and the runbook pin the same wrangler', async () => {
  const workflow = await readFile(
    new URL('../../.github/workflows/deploy-production.yml', import.meta.url),
    'utf8',
  );
  const runbook = await readFile(
    new URL('../../docs/runbooks/artifact-sandbox-cloudflare.md', import.meta.url),
    'utf8',
  );
  const pinned = (text) => new Set(text.match(/wrangler@\d+\.\d+\.\d+/gu));
  assert.equal(pinned(workflow).size, 1);
  assert.deepEqual([...pinned(runbook)], [...pinned(workflow)]);
});

test('the Worker never turns on logs, traces, Logpush or a tail consumer', async () => {
  const base = JSON.parse(await readFile(new URL('./wrangler.json', import.meta.url), 'utf8'));
  assert.deepEqual(base.observability, {
    enabled: false,
    logs: { enabled: false, invocation_logs: false },
    traces: { enabled: false },
  });
  assert.equal(base.logpush, false);
  for (const attachDomain of [false, true]) {
    const config = cloudflareWranglerConfig(base, { attachDomain });
    assert.doesNotThrow(() => assertWorkerObservabilityOff(config));
    assert.equal(config.observability.enabled, false);
    assert.equal(config.logpush, false);
  }
  const without = { ...base };
  delete without.observability;
  for (const bad of [
    without,
    { ...base, observability: { ...base.observability, enabled: true } },
    { ...base, observability: { ...base.observability, logs: { enabled: true } } },
    {
      ...base,
      observability: { ...base.observability, logs: { enabled: false, invocation_logs: true } },
    },
    { ...base, observability: { ...base.observability, traces: { enabled: true } } },
    { ...base, logpush: true },
    { ...base, logpush: undefined },
    { ...base, tail_consumers: [{ service: 'collector' }] },
  ]) {
    assert.throws(() => assertWorkerObservabilityOff(bad));
    assert.throws(() => cloudflareWranglerConfig(bad, { attachDomain: true }));
  }
});
