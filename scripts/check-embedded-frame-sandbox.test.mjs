import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  escapesItsSandbox,
  findCreatedFrames,
  findEmbeddedFrames,
} from './lib/embedded-frames.mjs';
import { makeTempDir } from './lib/test-temp-dir.mjs';

const script = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'check-embedded-frame-sandbox.mjs',
);

const OWED = 'apps/web/features/chat/components/artifacts/ArtifactPreview.tsx';
const DEDICATED = 'apps/web/features/chat/components/SandboxedIframe.tsx';

const SAFE_FRAME = `
export function Preview({ doc }) {
  return <iframe title="preview" sandbox="" srcDoc={doc} />;
}
`;

const DEDICATED_RENDERER = `
import { getSandboxOrigin } from '@/lib/artifact-sandbox';

export function SandboxedIframe() {
  const sandboxOrigin = getSandboxOrigin();
  return <iframe title="artifact" src={\`\${sandboxOrigin}/\`} sandbox="allow-scripts allow-same-origin" />;
}
`;

const OWED_FRAME = `
export function ArtifactPreview({ pdfSrc }) {
  return <iframe title="PDF Preview" src={pdfSrc} className="h-full w-full" />;
}
`;

function fixture(files) {
  const root = makeTempDir('frames-');
  for (const [relative, source] of Object.entries(files)) {
    const full = path.join(root, relative);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, source);
  }
  return root;
}

function run(root) {
  try {
    return {
      code: 0,
      output: execFileSync('node', [script, '--root', root], { encoding: 'utf8' }),
    };
  } catch (error) {
    return { code: error.status ?? 1, output: `${error.stdout ?? ''}${error.stderr ?? ''}` };
  }
}

const BASELINE = {
  'apps/web/features/chat/components/Preview.tsx': SAFE_FRAME,
  [DEDICATED]: DEDICATED_RENDERER,
  [OWED]: OWED_FRAME,
};

test('passes when every frame but the one it owes declares a sandbox', () => {
  const result = run(fixture(BASELINE));
  assert.equal(result.code, 0);
  assert.match(result.output, /3 embedded frames, 2 declaring a sandbox, 1 owed/);
});

test('fails on a new frame that embeds a document with no sandbox', () => {
  const result = run(
    fixture({
      ...BASELINE,
      'apps/web/app/gallery/Thumb.tsx': '<iframe title="thumb" srcDoc={html} />',
    }),
  );
  assert.equal(result.code, 1);
  assert.match(result.output, /apps\/web\/app\/gallery\/Thumb\.tsx:1 embeds a document with no/);
});

test('fails when a frame outside the dedicated renderer takes both escape tokens', () => {
  const result = run(
    fixture({
      ...BASELINE,
      'apps/web/features/projects/Doc.tsx':
        '<iframe title="doc" src={uri} sandbox="allow-same-origin allow-scripts" />',
    }),
  );
  assert.equal(result.code, 1);
  assert.match(result.output, /combines allow-scripts with allow-same-origin/);
});

test('fails when the dedicated renderer stops pointing at its own origin', () => {
  const result = run(
    fixture({
      ...BASELINE,
      [DEDICATED]: DEDICATED_RENDERER.replace('src={`${sandboxOrigin}/`}', 'srcDoc={doc}'),
    }),
  );
  assert.equal(result.code, 1);
  assert.match(result.output, /combines allow-scripts with allow-same-origin/);
});

test('fails when the owed frame is fixed but its entry stays', () => {
  const result = run(
    fixture({ ...BASELINE, [OWED]: OWED_FRAME.replace('className=', 'sandbox="" className=') }),
  );
  assert.equal(result.code, 1);
  assert.match(result.output, /declares every frame now; remove its entry/);
});

test('fails when an entry names a file that is gone', () => {
  const { [OWED]: _dropped, ...rest } = BASELINE;
  const result = run(fixture(rest));
  assert.equal(result.code, 1);
  assert.match(result.output, /stale entry/);
});

test('counts a sandbox assigned on the ref before the src, and not after it', () => {
  const before = `
    const iframeRef = useRef(null);
    iframeRef.current.setAttribute('sandbox', 'allow-scripts');
    iframeRef.current.src = url;
    export const Card = () => <iframe ref={iframeRef} title="app" />;
  `;
  const after = before
    .replace("iframeRef.current.setAttribute('sandbox', 'allow-scripts');\n", '')
    .replace(
      'iframeRef.current.src = url;',
      "iframeRef.current.src = url;\n    iframeRef.current.setAttribute('sandbox', 'allow-scripts');",
    );

  assert.equal(findEmbeddedFrames(before)[0].declared, true);
  assert.equal(findEmbeddedFrames(after)[0].declared, false);
});

test('reads frames out of the source and ignores a regex that names the tag', () => {
  assert.deepEqual(findEmbeddedFrames('const BLOCKED = [/<iframe/i, /<object/i];'), []);
  assert.equal(findEmbeddedFrames('<iframe sandbox="" srcDoc={x} />')[0].tokens.length, 0);
  assert.equal(findCreatedFrames("const f = document.createElement('iframe');").length, 1);
  assert.equal(escapesItsSandbox(['allow-scripts', 'allow-same-origin']), true);
  assert.equal(escapesItsSandbox(['allow-scripts']), false);
});

test('a sandbox the check cannot read is refused, not credited (AUDIT-FRAME-DYNAMIC-SANDBOX-CREDIT-01)', () => {
  const result = run(
    fixture({
      ...BASELINE,
      'apps/web/features/projects/Doc.tsx':
        'const tokens = ["allow-scripts", "allow-same-origin"].join(" ");\nexport const Doc = () => <iframe title="doc" src={uri} sandbox={tokens} />;',
    }),
  );
  assert.equal(result.code, 1);
  assert.match(result.output, /Doc\.tsx:2 sets its sandbox from a value this check cannot read/);
});

test('a sandbox value written as an expression is read for every token any branch grants', () => {
  assert.deepEqual(
    findEmbeddedFrames('<iframe sandbox={"allow-scripts"} srcDoc={x} />')[0].tokens,
    ['allow-scripts'],
  );
  const branches = findEmbeddedFrames(
    '<iframe sandbox={wide ? "allow-scripts allow-same-origin" : "allow-scripts"} srcDoc={x} />',
  )[0];
  assert.equal(branches.dynamicSandbox, false);
  assert.equal(escapesItsSandbox(branches.tokens), true);
  const bound = findEmbeddedFrames(
    'const SANDBOX = "allow-scripts allow-same-origin";\nconst F = () => <iframe sandbox={SANDBOX} srcDoc={x} />;',
  )[0];
  assert.equal(escapesItsSandbox(bound.tokens), true);
});

test('a sandbox assigned imperatively is judged by the tokens it writes', () => {
  const [frame] = findCreatedFrames(
    "const f = document.createElement('iframe');\nf.setAttribute(\n  'sandbox',\n  wide ? 'allow-scripts allow-same-origin' : 'allow-scripts',\n);",
  );
  assert.equal(frame.declared, true);
  assert.equal(escapesItsSandbox(frame.tokens), true);
});

test('a title that names the sandbox origin does not move the frame onto it (AUDIT-FRAME-CROSS-ORIGIN-TEXT-CREDIT-01)', () => {
  const result = run(
    fixture({
      ...BASELINE,
      [DEDICATED]: DEDICATED_RENDERER.replace(
        'title="artifact" src={`${sandboxOrigin}/`}',
        'title="sandboxOrigin" src="/same-origin"',
      ),
    }),
  );
  assert.equal(result.code, 1);
  assert.match(result.output, /combines allow-scripts with allow-same-origin/);
});

test('an attribute name inside another attribute value is not an attribute', () => {
  const [frame] = findEmbeddedFrames('<iframe title="sandbox=\'\'" srcDoc={x} />');
  assert.equal(frame.declared, false);
});

test('the origin exception needs the src bound to the configured sandbox origin', () => {
  for (const renderer of [
    DEDICATED_RENDERER.replace(
      'const sandboxOrigin = getSandboxOrigin();',
      'const sandboxOrigin = location.origin;',
    ),
    DEDICATED_RENDERER.replace(
      'export function SandboxedIframe() {\n  const sandboxOrigin = getSandboxOrigin();',
      'export function SandboxedIframe({ sandboxOrigin }) {',
    ),
  ]) {
    const result = run(fixture({ ...BASELINE, [DEDICATED]: renderer }));
    assert.equal(result.code, 1, renderer);
    assert.match(result.output, /combines allow-scripts with allow-same-origin/);
  }
});

test('a binding written only in a comment or a string is no binding for the sandbox (AUDIT-FRAME-DYNAMIC-SANDBOX-CREDIT-01)', () => {
  for (const decoy of [
    '// const tokens = "allow-scripts";',
    '/* const tokens = "allow-scripts"; */',
    'const note = \'const tokens = "allow-scripts";\';',
  ]) {
    const [frame] = findEmbeddedFrames(
      `${decoy}\nexport const Doc = ({ tokens }) => <iframe title="doc" sandbox={tokens} srcDoc={x} />;`,
    );
    assert.equal(frame.dynamicSandbox, true, decoy);
    assert.equal(frame.tokens, null, decoy);
  }
});

test('a real binding is still read when a comment above it names another value', () => {
  const [frame] = findEmbeddedFrames(
    '// const tokens = "allow-forms";\nconst tokens = "allow-scripts allow-same-origin";\nexport const Doc = () => <iframe title="doc" sandbox={tokens} srcDoc={x} />;',
  );
  assert.equal(frame.dynamicSandbox, false);
  assert.deepEqual(frame.tokens, ['allow-scripts', 'allow-same-origin']);
});

test('a commented sandbox write above the real one does not stand in for it (AUDIT-FRAME-DYNAMIC-SANDBOX-CREDIT-01)', () => {
  const [created] = findCreatedFrames(
    "const f = document.createElement('iframe');\n// f.setAttribute('sandbox', 'allow-scripts');\nf.setAttribute('sandbox', 'allow-scripts allow-same-origin');",
  );
  assert.equal(escapesItsSandbox(created.tokens), true);

  const [referenced] = findEmbeddedFrames(
    "const frameRef = useRef(null);\n/* frameRef.current.setAttribute('sandbox', 'allow-scripts'); */\nframeRef.current.setAttribute('sandbox', 'allow-scripts allow-same-origin');\nexport const Card = () => <iframe ref={frameRef} title=\"app\" />;",
  );
  assert.equal(referenced.declared, true);
  assert.equal(escapesItsSandbox(referenced.tokens), true);
});

test('a sandbox write that exists only in a comment declares nothing', () => {
  const [frame] = findEmbeddedFrames(
    "const frameRef = useRef(null);\n// frameRef.current.setAttribute('sandbox', '');\nexport const Card = () => <iframe ref={frameRef} title=\"app\" />;",
  );
  assert.equal(frame.declared, false);
});

test('a frame written only in a comment is not a frame', () => {
  assert.deepEqual(findEmbeddedFrames('// <iframe src={url} />\nexport const x = 1;'), []);
  assert.deepEqual(
    findCreatedFrames("// document.createElement('iframe');\nexport const x = 1;"),
    [],
  );
});

test('a name that is also written elsewhere is not a fixed sandbox (AUDIT-FRAME-DYNAMIC-SANDBOX-CREDIT-01)', () => {
  for (const source of [
    'let tokens = "allow-scripts";\ntokens = "allow-scripts allow-same-origin";\nexport const Doc = () => <iframe title="doc" sandbox={tokens} srcDoc={x} />;',
    'var tokens = "allow-scripts";\nexport const Doc = () => <iframe title="doc" sandbox={tokens} srcDoc={x} />;',
    'const { tokens } = props;\nexport const Doc = () => <iframe title="doc" sandbox={tokens} srcDoc={x} />;',
    'const tokens = "allow-scripts";\nexport const Doc = ({ tokens }) => <iframe title="doc" sandbox={tokens} srcDoc={x} />;',
  ]) {
    const [frame] = findEmbeddedFrames(source);
    assert.equal(frame.dynamicSandbox, true, source);
    assert.equal(frame.tokens, null, source);
  }
});

test('a comment before a closing brace, parenthesis or tag end, or after a statement on its line, declares nothing (AUDIT-FRAME-DYNAMIC-SANDBOX-CREDIT-01)', () => {
  for (const source of [
    "function open() {\n  const f = document.createElement('iframe');\n  f.src = url;\n  // f.setAttribute('sandbox', '')\n}",
    "function open() {\n  const f = document.createElement('iframe'); // f.setAttribute('sandbox', '')\n}",
    "function open() {\n  const f = document.createElement('iframe');\n  /* f.setAttribute('sandbox', '') */}",
  ]) {
    const [frame] = findCreatedFrames(source);
    assert.equal(frame.declared, false, source);
  }
  for (const source of [
    'export const Doc = () => <iframe src={url} // sandbox=""\n />;',
    'export const Doc = () => <iframe src={url} /* sandbox="" */ />;',
    'export const Doc = () => (\n  <iframe src={url} sandbox={undefined} /> // sandbox=""\n);',
  ]) {
    const [frame] = findEmbeddedFrames(source);
    assert.notDeepEqual(frame.tokens, [], source);
  }
});

test('a double slash in JSX text is text, not a comment', () => {
  const [frame] = findEmbeddedFrames(
    'export const Doc = () => <p>see http://a.example <iframe title="d" srcDoc={x} /></p>;',
  );
  assert.equal(frame.declared, false);
});
