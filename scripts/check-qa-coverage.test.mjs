import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';

import { REPO_ROOT, judge } from './check-qa-coverage.mjs';
import { readSnapshot } from './qa/lib/agi-code.mjs';
import { collectCli } from './qa/lib/cli.mjs';
import { assignIds, componentKind } from './qa/lib/components.mjs';
import { collectChrome, collectVsCode } from './qa/lib/extensions.mjs';
import { createGraph } from './qa/lib/imports.mjs';
import { CUES, replyTo } from './qa/lib/model-replies.mjs';
import { calledPaths, matchesRoute, namedPaths } from './qa/lib/routes.mjs';
import { readControls, sharedConstants } from './qa/lib/source-controls.mjs';
import { collectService } from './qa/lib/service.mjs';
import { ACTIONS, EDGE_CASES, FLOW_PARTS, namesLabel, parseSpec } from './qa/lib/specs.mjs';
import { createModelServer, webEnvironment } from './qa/model-server.mjs';
import { MODES, createGate } from './qa/network-gate.mjs';
import { lookOf, pathsOf, sheet, verdict } from './qa/every-page.mjs';
import { runLog } from './qa/new-run.mjs';

const read = (file) => fs.readFileSync(path.join(REPO_ROOT, file), 'utf8');

const edgeRows = (first) =>
  EDGE_CASES.map(
    (name, index) =>
      `| ${first + index} | ${name} | Reload | The list "Things" is still there | 5 s |`,
  ).join('\n');

const spec = ({
  covers = '- `dialog:web/thing`',
  flow = 'THING-01',
  step = '| 1 | Click "Save" | A dialog titled "Thing" | 2 s |',
  edge = edgeRows(2),
  fail = 'Take a screenshot and write the step.',
} = {}) => `# Things

## Covers

${covers}

## Flow ${flow}: Save a thing

Covers: \`dialog:web/thing\`

First run: to confirm

### Preconditions and visual anchors

- Start at http://localhost:3000/things, signed in as free, 1280 by 800, "Save" at the top right of the page.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
${step}

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
${edge}

### Pass

The thing was saved once and is still there after a reload.

### Fail

${fail}

### Reset

Delete the thing you made in this flow.
`;

const part = {
  id: 'dialog:web/thing',
  surface: 'web',
  kind: 'dialog',
  source: 'a.tsx',
  controls: 1,
  unlabelled: [],
  labels: ['Save'],
};
const modules = { modules: [{ file: 'things.md', parts: ['dialog:web/thing'] }] };
const judged = (text, entries = [part], table = modules) =>
  judge({ entries, modules: table, specs: new Map(text ? [['things.md', parseSpec(text)]] : []) })
    .problems;

test('a complete spec for the whole product has no problem', () => {
  assert.deepEqual(judged(spec()), []);
});

test('each missing thing is named', () => {
  const cases = [
    [undefined, /things\.md is not written yet/],
    [
      spec({ covers: '- `dialog:web/thing`\n- `dialog:web/gone`' }),
      /dialog:web\/gone does not exist/,
    ],
    [
      spec({ step: '| 1 | Save it | A dialog titled "Thing" | 2 s |' }),
      /does not start with an action/,
    ],
    [spec({ step: '| 1 | Click "Save" | A dialog titled "Thing" | soon |' }), /number of seconds/],
    [spec({ step: '| 1 | Click .save-button | A dialog titled "Thing" | 2 s |' }), /code selector/],
    [spec({ step: '| 2 | Click "Save" | A dialog titled "Thing" | 2 s |' }), /expected 1/],
    [spec({ edge: edgeRows(2).split('\n').slice(1).join('\n') }), /edge case "Loading" is missing/],
    [
      spec({ edge: edgeRows(2).replace('Reload', 'Not applicable: no') }),
      /say why it does not apply/,
    ],
    [spec({ fail: 'Write it down.' }), /screenshot/],
    [spec().replace('### Pass', '### Reset first'), /the parts must be, in this order/],
    [spec().replace('First run: to confirm', ''), /First run/],
    [spec({ flow: 'thing one' }), /must read "Flow AREA-NAME-01/],
    [
      spec({ step: '| 1 | Click the button | A dialog titled "Thing" | 2 s |' }).replaceAll(
        '"Save"',
        'it',
      ),
      /controls no step names: "Save"/,
    ],
  ];
  for (const [text, expected] of cases) assert.match(judged(text).join('\n'), expected);
});

test('a step is one action', () => {
  for (const two of [
    'Type `QA short` and press Return',
    'Click "Trust this folder" and "Submit"',
    'Set up GATE-SLOW, then reload',
    'Type `x`, press Return, then rapid-click "Approve"',
  ])
    assert.match(
      judged(spec({ step: `| 1 | ${two} | A dialog titled "Thing" | 2 s |` })).join('\n'),
      /more than one action/,
      two,
    );
  for (const one of [
    'Type `click and press`',
    'Click "Open and close" in the dialog "Save, then send"',
    'Drag `notes.txt` onto the message box',
    'Press Command Shift Return',
    'Scroll until "Terms and conditions" is visible',
  ])
    assert.doesNotMatch(
      judged(spec({ step: `| 1 | ${one} | A dialog titled "Thing" | 2 s |` })).join('\n'),
      /more than one action/,
      one,
    );
});

test('a result holds no action', () => {
  const hidden = spec({ step: '| 1 | Wait 5 s | A dialog titled "Thing"; click it | 2 s |' });
  assert.match(judged(hidden).join('\n'), /asks for an action/);
  const plain = spec({ step: '| 1 | Wait 5 s | A dialog titled "Thing" with "Click it" | 2 s |' });
  assert.doesNotMatch(judged(plain).join('\n'), /asks for an action/);
});

test('a reason in a sentence settles an edge case that cannot happen', () => {
  const edge = edgeRows(2).replace(
    'Reload | The list "Things" is still there | 5 s',
    'Not applicable: this page is plain text without a request | - | -',
  );
  assert.deepEqual(judged(spec({ edge })), []);
});

test('a new part must be placed, and a stale pattern and a second module of the same flow name are reported', () => {
  assert.match(
    judged(spec(), [part, { ...part, id: 'menu:web/new', source: 'b.tsx' }]).join('\n'),
    /menu:web\/new is in no module/,
  );
  const stale = { modules: [{ file: 'things.md', parts: ['dialog:web/thing', 'menu:web/old'] }] };
  assert.match(judged(spec(), [part], stale).join('\n'), /fits nothing: things\.md: menu:web\/old/);
  const two = judge({
    entries: [part, { ...part, id: 'dialog:web/other' }],
    modules: {
      modules: [
        { file: 'things.md', parts: ['dialog:web/thing'] },
        { file: 'others.md', parts: ['dialog:web/other'] },
      ],
    },
    specs: new Map([
      ['things.md', parseSpec(spec())],
      ['others.md', parseSpec(spec().replaceAll('dialog:web/thing', 'dialog:web/other'))],
    ]),
  }).problems;
  assert.match(two.join('\n'), /THING-01 names a flow in both/);
});

test('a label with a run-time value is named by the words around it', () => {
  assert.ok(namesLabel('click the x ("Remove notes.txt")', 'Remove {…}'));
  assert.ok(!namesLabel('remove the card, which is Removed', 'Remove {…}'));
  assert.ok(namesLabel("You'll be signed out", 'You’ll be signed out'));
  assert.ok(namesLabel('click "+2 −1, show change"', '+{…} −{…}, show change'));
  assert.ok(!namesLabel('click "+2 −1, show changes"', '+{…} −{…}, show change'));
});

test('the README explains exactly the actions the guard accepts and the cues the test model knows', () => {
  // The formatter pads table cells.
  const readme = read('docs/qa/README.md').replace(/ {2,}/g, ' ');
  const table = readme.slice(readme.indexOf('| Word | Do this |'), readme.indexOf('**Waiting.**'));
  const explained = [...table.matchAll(/^\| ([A-Z][^|]+?) \|/gm)]
    .flatMap(([, words]) => words.split(', '))
    .filter((word) => word !== 'Word');
  assert.deepEqual(explained.toSorted(), ACTIONS.toSorted());
  const cues = [...readme.matchAll(/^\| `QA (\w+)`[^|]*\| ([^|]+) \|$/gm)].map(
    ([, name, shows]) => [name, shows.replaceAll('`', '')],
  );
  assert.deepEqual(
    cues,
    Object.entries(CUES).map(([name, cue]) => [name, cue.shows]),
  );
  const template = read('docs/qa/TEMPLATE.md').replace(/ {2,}/g, ' ');
  for (const heading of FLOW_PARTS) assert.ok(template.includes(`### ${heading}`), heading);
  for (const name of EDGE_CASES) assert.ok(template.includes(`| ${name} |`), name);
});

test('the example is a complete spec', () => {
  const { problems, flows } = parseSpec(read('docs/qa/chat/composer-new-chat.md'));
  assert.deepEqual(problems, []);
  assert.ok(flows.length >= 4);
});

test('controls are read with the words a person sees', () => {
  const text = `
    const COPY = { open: 'Open it', drop: (name: string) => \`Remove \${name}\` };
    const OPTIONS = [{ value: 'a', label: 'First choice' }];
    const TONES = { quiet: { label: 'text-primary hover:text-foreground/80' } };
    export function Thing({ busy, name }) {
      const save = useAtomCommand(command, { label: 'thing upsert' });
      return (
        <>
          <button aria-label={COPY.drop(name)} onClick={go} />
          <Button onClick={go}>{busy ? 'Saving…' : t('thing.save')}</Button>
          <label htmlFor="title">Title</label><input id="title" />
          <input type="hidden" />
          {OPTIONS.map((option) => <button key={option.value}>{option.label}</button>)}
          <DropdownMenuItem onSelect={go}>{t('thing.gone', 'Delete')}</DropdownMenuItem>
          <button onClick={go}>&larr; Back</button>
          <button onClick={go}>Create &quot;{name}&quot;</button>
          <OtherPanel onChange={go} />
        </>
      );
    }`;
  const { units, choices } = readControls('Thing.tsx', text, {
    resolveMessage: (key) => ({ 'thing.save': 'Save' })[key],
  });
  const labels = units.get('Thing').map((control) => control.labels);
  assert.deepEqual(labels, [
    ['Remove {…}'],
    ['Saving…', 'Save'],
    ['Title'],
    [],
    ['Delete'],
    ['Back'],
    ['Create "{…}'],
  ]);
  assert.deepEqual(
    [...choices].map(([unit, words]) => [unit, ...words]),
    [['OPTIONS', 'First choice']],
  );
});

test('plain DOM and HTML strings are read too, and a copy constant of another file', () => {
  const shared = sharedConstants(
    new Map([['copy.ts', "export const PANE_COPY = { close: 'Close pane' };"]]),
    () => undefined,
  );
  const dom =
    "import { PANE_COPY as COPY } from './copy';\nfunction build() { const go = el('button', {}); go.textContent = t('go'); const x = document.createElement('button'); x.title = COPY.close; }";
  const drawn = readControls('panel.ts', dom, {
    shared,
    resolveMessage: (key) => ({ go: 'Go' })[key],
    nested: true,
  });
  assert.deepEqual(
    drawn.units.get('build').map(({ labels }) => labels),
    [['Go'], ['Close pane']],
  );
  const html =
    'export const page = () => `<button title="${escapeHtml(t(\'more\'))}"><svg></svg><span>More</span></button><input type="hidden">`;';
  const [control] = [
    ...readControls('page.ts', html, { resolveMessage: () => 'More actions' }).units.values(),
  ][0];
  assert.deepEqual(control.labels, ['More actions', 'More']);
});

test('a component is on screen when a page draws it, not when an index file names it', (t) => {
  const folder = fs.mkdtempSync(path.join(process.env.TMPDIR ?? '/tmp', 'qa-imports-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const write = (name, text) => fs.writeFileSync(path.join(folder, name), text);
  write('index.ts', "export { Used } from './Used';\nexport * from './rest';\n");
  write('rest.ts', "export { Unused } from './Unused';\n");
  write('Used.tsx', 'export function Used() {}');
  write('Unused.tsx', 'export function Unused() {}');
  write('page.tsx', "import { Used } from './index';\nimport type { Unused } from './index';");
  const dependencies = createGraph((specifier) => {
    const base = path.join(folder, specifier.replace('./', ''));
    return [`${base}.ts`, `${base}.tsx`].find((file) => fs.existsSync(file)) ?? null;
  });
  assert.deepEqual(dependencies(path.join(folder, 'page.tsx')), [path.join(folder, 'Used.tsx')]);
});

test('a mail the server sends counts, and the question that shows somebody their own mail does not', (t) => {
  const folder = fs.mkdtempSync(path.join(process.env.TMPDIR ?? '/tmp', 'qa-service-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const lib = path.join(folder, 'apps/web/lib');
  fs.mkdirSync(lib, { recursive: true });
  fs.mkdirSync(path.join(folder, 'apps/web/app/api'), { recursive: true });
  fs.writeFileSync(
    path.join(lib, 'mail.ts'),
    `export function readyEmail() { return { subject: 'Ready', text: 'It is ready' }; }
     export function shown(): ToolApprovalMail { return { subject: 'Yours', text: 'Your words' }; }`,
  );
  assert.deepEqual(
    collectService(folder).entries.map(({ id }) => id),
    ['email:web/mail-ready-email'],
  );
});

test('the index is written only when it is asked for without options', () => {
  const writeIndex = (option) =>
    spawnSync(process.execPath, ['scripts/qa/write-index.mjs', option], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
  const help = writeIndex('--help');
  assert.equal(help.status, 0);
  assert.doesNotMatch(help.stdout, /written/);
  for (const wrong of ['--nope', 'extra']) {
    const refused = writeIndex(wrong);
    assert.notEqual(refused.status, 0, wrong);
    assert.doesNotMatch(refused.stdout, /written/);
  }
});

test('ids stay readable and apart', () => {
  assert.equal(componentKind('ShareDialog', []), 'dialog');
  assert.equal(componentKind('Thing', ['DropdownMenuContent']), 'menu');
  const entries = assignIds([
    { id: 'menu:web/style', source: 'apps/web/features/chat/StyleMenu.tsx' },
    { id: 'menu:web/style', source: 'apps/web/features/projects/StyleMenu.tsx' },
  ]);
  assert.deepEqual(
    entries.map(({ id }) => id),
    ['menu:web/chat-style', 'menu:web/projects-style'],
  );
});

test('the manifests and registries are read, and an empty list is an error and not a pass', () => {
  assert.ok(collectVsCode(REPO_ROOT).entries.some(({ id }) => id === 'command:vscode/chat'));
  assert.ok(
    collectChrome(REPO_ROOT).entries.some(({ id }) => id === 'context-menu:chrome/ask-page'),
  );
  const cli = collectCli(REPO_ROOT).entries;
  assert.deepEqual(cli.find(({ id }) => id === 'command:cli/mcp-list')?.typed, 'agi mcp list');
  assert.ok(cli.some(({ id }) => id === 'slash:cli/model'));
  assert.throws(() => collectCli('/nonexistent'));
});

test('a server address is matched to the code that calls it', () => {
  const names = namedPaths(
    "export const THING_PATH = '/api/things';\nexport function thingPath(id: string): string {\n  return `${THING_PATH}/${encodeURIComponent(id)}`;\n}",
  );
  const called = calledPaths('fetch(`${thingPath(row.id)}/runs`); fetch(THING_PATH);', names);
  assert.ok([...called].some((item) => matchesRoute(item, '/api/things/[id]/runs')));
  assert.ok([...called].some((item) => matchesRoute(item, '/api/things')));
  assert.ok(![...called].some((item) => matchesRoute(item, '/api/things/[id]/files')));
  assert.ok(matchesRoute('/api/docs/a/b', '/api/docs/[...slug]'));
});

test('the AGI Code snapshot stands in for a checkout that is not here', () => {
  const { commit, entries } = readSnapshot(REPO_ROOT);
  assert.match(commit, /^[0-9a-f]{40}$/);
  assert.ok(entries.length > 400);
  assert.equal(new Set(entries.map(({ id }) => id)).size, entries.length);
});

test('the test model tells the words of a tester from the work behind a chat', () => {
  assert.equal(
    replyTo({
      ask: '<message>QA error now</message>',
      system: 'Write a short title (6 words or fewer)',
    }).text,
    'Test chat QA error now',
  );
  assert.equal(replyTo({ ask: 'QA error' }).status, 500);
  assert.equal(
    replyTo({ ask: 'context QA short here\nQA echo last one wins' }).text,
    'last one wins',
  );
  assert.equal(replyTo({ ask: 'hello there' }).text, 'Test model answer to: hello there');
  assert.match(
    replyTo({ ask: 'QA tool nothing {}', tools: ['read'] }).text,
    /was not offered\. Offered: read/,
  );
  assert.deepEqual(replyTo({ ask: 'QA tool read {"a":1}', tools: ['read'] }).tool, {
    name: 'read',
    input: { a: 1 },
  });
  assert.equal(
    replyTo({ ask: 'QA tool read {"a":1}', tools: ['read'], called: ['read'] }).tool,
    undefined,
  );
});

test('the test model looks for a tool the agent keeps behind its search, once', () => {
  const offered = ['read', 'tool_search'];
  assert.deepEqual(replyTo({ ask: 'QA plan', tools: offered }).tool, {
    name: 'tool_search',
    input: { query: 'select:update_plan,todo_write' },
  });
  const found = { tools: [...offered, 'update_plan'], called: ['tool_search'] };
  assert.equal(replyTo({ ask: 'QA plan', ...found }).tool.name, 'update_plan');
  assert.match(
    replyTo({ ask: 'QA plan', tools: offered, called: ['tool_search'] }).text,
    /was not offered/,
  );
});

const listen = (server) =>
  new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));

test('the settings it prints name this machine only and leave no way to send mail', () => {
  const lines = webEnvironment(4321);
  assert.ok(lines.includes('RESEND_API_KEY='));
  const addresses = lines.filter((line) => line.includes('_BASE_URL='));
  assert.ok(addresses.length >= 5);
  for (const line of addresses) assert.match(line, /=http:\/\/127\.0\.0\.1:4321/);
  assert.ok(
    !lines.some((line) => /DEEPSEEK|MOONSHOT|ZHIPU/.test(line)),
    'these have a route with a fixed public address',
  );
});

test('the test model answers each app in its own form, breaks off when asked, and prints one line for a request', async (t) => {
  const seen = [];
  const server = createModelServer({ log: (line) => seen.push(line), wordMs: 0 });
  const port = await listen(server);
  t.after(() => server.closeAllConnections() ?? server.close());
  const post = (address, body) =>
    fetch(`http://127.0.0.1:${port}${address}`, { method: 'POST', body: JSON.stringify(body) });
  const user = [{ role: 'user', content: 'QA short' }];
  const whole = 'Short answer from the test model.';
  assert.equal(
    (await (await post('/v1/chat/completions', { messages: user })).json()).choices[0].message
      .content,
    whole,
  );
  assert.equal(
    (await (await post('/v1/messages', { messages: user })).json()).content[0].text,
    whole,
  );
  const gemini = { contents: [{ role: 'user', parts: [{ text: 'QA short' }] }] };
  assert.equal(
    (await (await post('/v1beta/models/x:generateContent', gemini)).json()).candidates[0].content
      .parts[0].text,
    whole,
  );
  assert.equal(seen.length, 3);
  const refused = await post('/v1/chat/completions', {
    messages: [{ role: 'user', content: 'QA limit' }],
  });
  assert.equal(refused.status, 429);
  assert.equal(refused.headers.get('retry-after'), '30');
  await assert.rejects(async () =>
    (
      await post('/v1/chat/completions', {
        stream: true,
        messages: [{ role: 'user', content: 'QA cut' }],
      })
    ).text(),
  );
  const [model] = (await (await fetch(`http://127.0.0.1:${port}/api/v0/models`)).json()).data;
  assert.deepEqual([model.type, model.state], ['llm', 'loaded']);
  const picture = (await (await post('/v1/images/generations', { prompt: 'x' })).json()).data[0]
    .b64_json;
  assert.equal(Buffer.from(picture, 'base64').subarray(1, 4).toString(), 'PNG');
});

test('the network gate passes, fails once, drops and counts', async (t) => {
  const origin = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end(`${req.method} ${req.url}`);
  });
  const originPort = await listen(origin);
  const { server, control } = createGate({
    target: { hostname: '127.0.0.1', port: originPort },
    slowMs: 50,
  });
  const [port, buttons] = [await listen(server), await listen(control)];
  t.after(() =>
    [origin, server, control].forEach((item) => (item.closeAllConnections(), item.close())),
  );
  const ask = (method = 'GET', url = '/api/x') =>
    fetch(`http://127.0.0.1:${port}${url}`, { method });
  const press = (mode) => fetch(`http://127.0.0.1:${buttons}/${mode}`, { method: 'POST' });
  assert.equal(await (await ask()).text(), 'GET /api/x');
  await press('fail-once');
  assert.equal((await ask()).status, 200, 'reading is not what fails once');
  assert.equal((await ask('POST')).status, 503);
  assert.equal((await ask('POST')).status, 200);
  assert.match(await (await fetch(`http://127.0.0.1:${buttons}/`)).text(), /<strong>2<\/strong>/);
  await press('failing');
  assert.equal((await ask()).status, 503);
  assert.equal((await ask('GET', '/page')).status, 200);
  await press('offline');
  await assert.rejects(ask());
  await press('slow');
  const start = performance.now();
  await ask();
  assert.ok(performance.now() - start >= 45);
  const readme = read('docs/qa/README.md');
  for (const { label } of Object.values(MODES)) assert.ok(readme.includes(`"${label}"`), label);
});

test('a run log holds every step once and refuses a spec that is not ready', () => {
  const facts = {
    file: 'docs/qa/things.md',
    tester: 'Asha',
    commit: 'abc',
    changed: false,
    date: '2027-01-02',
  };
  const log = runLog({ ...facts, text: spec() });
  assert.equal([...log.matchAll(/^\| THING-01\.\d+ \|/gm)].length, 1 + EDGE_CASES.length);
  assert.throws(() => runLog({ ...facts, text: spec({ fail: 'Nothing.' }) }), /not ready to run/);
});

const goodPage = {
  status: 200,
  title: 'A page',
  headings: 1,
  words: 900,
  over: 0,
  cut: [],
  spilled: [],
  broken: [],
  dark: false,
  problems: [],
};

test('the run over every page says nothing about a good page and names each fault', () => {
  assert.deepEqual(verdict('/pricing', 'light', goodPage), []);
  assert.deepEqual(
    verdict('/pricing', 'dark', {
      status: 500,
      title: '',
      headings: 2,
      words: 12,
      over: 14,
      cut: ['A window', 'A table'],
      spilled: ['A label'],
      broken: ['/a.png'],
      dark: false,
      problems: ['script error x', 'script error x'],
    }),
    [
      'status 500',
      '2 main headings',
      'no title',
      'nearly empty',
      'wider than the window by 14',
      'cut off at the edge: A window, A table',
      'words wider than their place: A label',
      'broken pictures /a.png',
      'wrong theme',
      'script error x',
    ],
  );
});

test('an address that does not exist must say so', () => {
  const address = '/a-page-that-does-not-exist';
  assert.deepEqual(verdict(address, 'light', { ...goodPage, status: 404, words: 40 }), []);
  assert.deepEqual(verdict(address, 'light', goodPage), ['status 200']);
});

test('the addresses of a sitemap lose the live site’s name', () => {
  const xml =
    '<urlset><url><loc>https://example.com/</loc></url><url><loc>https://example.com/a</loc></url></urlset>';
  assert.deepEqual(pathsOf(xml), ['/', '/a']);
  assert.throws(() => lookOf('blue-1280'), /not a look/);
  assert.match(
    sheet([{ number: 1, address: '/a?<b>', picture: 'x.jpg', found: [] }]),
    /\/a\?&lt;b&gt;/,
  );
});
