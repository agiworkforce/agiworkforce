import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const guard = path.join(repoRoot, 'scripts/check-web-ui-invariants.mjs');
const manifest = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));

const REASON =
  'Grandfathered by the fixture so the ratchet has something to shrink, and owed a token.';

function seedFixture({ source, stylesheet, baselineViolations = [], baselineReasons }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'web-ui-invariants-'));
  fs.mkdirSync(path.join(root, 'apps/web/features'), { recursive: true });
  fs.mkdirSync(path.join(root, 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(root, 'apps/web/features/Fixture.tsx'), source);
  if (stylesheet !== undefined) {
    fs.writeFileSync(path.join(root, 'apps/web/features/fixture.css'), stylesheet);
  }
  const reasons =
    baselineReasons ??
    Object.fromEntries(baselineViolations.map((violation) => [violation.rule, REASON]));
  fs.writeFileSync(
    path.join(root, 'scripts/.web-ui-invariants-baseline.json'),
    JSON.stringify({ _reasons: reasons, violations: baselineViolations }),
  );
  return root;
}

function runGuard(root) {
  const result = spawnSync(process.execPath, [guard], { cwd: root, encoding: 'utf8' });
  fs.rmSync(root, { recursive: true, force: true });
  return { code: result.status, out: `${result.stdout}${result.stderr}` };
}

function check(source) {
  return runGuard(seedFixture({ source }));
}

test('clean source passes', () => {
  const { code } = check(
    `export const A = () => <p className="bg-background text-foreground text-sm">ok</p>;\n`,
  );
  assert.equal(code, 0);
});

test('rejects mixed icon families in one production file', () => {
  const { code, out } = check(
    `import { Plus } from '@agiworkforce/icons';\nimport { X } from 'lucide-react';\nexport const A = () => <><Plus /><X /></>;\n`,
  );
  assert.equal(code, 1);
  assert.match(out, /mixed-icon-families/);

  const singleFamily = check(
    `import { Plus, X } from '@agiworkforce/icons';\nexport const A = () => <><Plus /><X /></>;\n`,
  );
  assert.equal(singleFamily.code, 0);
});

test('requires generated semantic color utilities in production source', () => {
  const verbose = check(
    `export const A = () => <p className="text-[hsl(var(--foreground))]">ok</p>;\n`,
  );
  assert.equal(verbose.code, 1);
  assert.match(verbose.out, /verbose-theme-utility/);

  const semantic = check(`export const A = () => <p className="text-foreground">ok</p>;\n`);
  assert.equal(semantic.code, 0);

  const commented = check(`// text-[hsl(var(--foreground))]\nexport const A = () => null;\n`);
  assert.equal(commented.code, 0);
});

test('flags a raw palette utility', () => {
  const { code, out } = check(`export const A = () => <p className="bg-amber-500">x</p>;\n`);
  assert.equal(code, 1);
  assert.match(out, /raw-palette/);
  assert.match(out, /bg-amber-500/);
});

test('flags text-white and bg-black', () => {
  const { code, out } = check(`export const A = () => <p className="text-white bg-black">x</p>;\n`);
  assert.equal(code, 1);
  assert.match(out, /raw-bw/);
});

test('flags an arbitrary colour literal but not a tokenised arbitrary value', () => {
  const bad = check(`export const A = () => <p className="bg-[#0d0e18]">x</p>;\n`);
  assert.equal(bad.code, 1);
  assert.match(bad.out, /arbitrary-color/);

  const good = check(`export const A = () => <p className="bg-[var(--custom-surface)]">x</p>;\n`);
  assert.equal(good.code, 0, 'token consumption through an arbitrary value is not hardcoding');
});

test('flags an opacity-diluted foreground token', () => {
  const { code, out } = check(
    `export const A = () => <p className="text-muted-foreground/70">x</p>;\n`,
  );
  assert.equal(code, 1);
  assert.match(out, /opacity-diluted-text/);
});

test('flags type below the legibility floor and requires a semantic role at the floor', () => {
  const bad = check(`export const A = () => <p className="text-[11px]">x</p>;\n`);
  assert.equal(bad.code, 1);
  assert.match(bad.out, /tiny-type/);

  const literalFloor = check(`export const A = () => <p className="text-[12px]">x</p>;\n`);
  assert.equal(literalFloor.code, 1);
  assert.match(literalFloor.out, /literal-caption-size/);

  const good = check(`export const A = () => <p className="text-caption">x</p>;\n`);
  assert.equal(good.code, 0);
});

test('flags a stylesheet font-size below the floor, and reads stylesheets for nothing else', () => {
  const bad = runGuard(
    seedFixture({
      source: 'export const A = () => null;\n',
      stylesheet: '.eyebrow { font-size: 11px; color: #ffffff; }\n.body { font-size: 12px; }\n',
    }),
  );
  assert.equal(bad.code, 1);
  assert.match(bad.out, /tiny-type-css/);
  assert.doesNotMatch(bad.out, /raw-bw|arbitrary-color/);

  const good = runGuard(
    seedFixture({
      source: 'export const A = () => null;\n',
      stylesheet: '.body { font-size: 12px; }\n',
    }),
  );
  assert.equal(good.code, 0);
});

test('flags an inline fontSize below the floor', () => {
  const { code, out } = check(`export const A = () => <p style={{ fontSize: 9 }}>x</p>;\n`);
  assert.equal(code, 1);
  assert.match(out, /tiny-type-inline/);
});

test('requires inline spacing to consume the shared spacing ladder', () => {
  const bad = check(
    `export const A = () => <div style={{ padding: '14px 20px', gap: 8 }}>x</div>;\n`,
  );
  assert.equal(bad.code, 1);
  assert.match(bad.out, /inline-spacing-literal/);
  assert.match(bad.out, /padding: '14px 20px'/);
  assert.match(bad.out, /gap: 8/);

  const good = check(
    `const qrOptions = { margin: 1, width: 200 };\nexport const A = () => <div data-margin={qrOptions.margin} style={{ padding: 'var(--space-4) var(--space-5)', gap: 'var(--space-2)' }}>x</div>;\n`,
  );
  assert.equal(good.code, 0);
});

test('requires radii to consume the shared corner ladder', () => {
  const bad = runGuard(
    seedFixture({
      source: `export const A = () => <div className="rounded rounded-[10px]" style={{ borderRadius: 10 }} />;\n`,
      stylesheet: '.card { border-radius: 14px; }\n',
    }),
  );
  assert.equal(bad.code, 1);
  assert.match(bad.out, /bare-radius-utility/);
  assert.match(bad.out, /literal-radius-utility/);
  assert.match(bad.out, /inline-radius-literal/);
  assert.match(bad.out, /literal-radius-css/);

  const good = runGuard(
    seedFixture({
      source: `export const A = () => <div className="rounded-menu" style={{ borderRadius: 'var(--corner-menu)' }} />;\n`,
      stylesheet:
        '.card { border-radius: var(--corner-surface); }\n.circle { border-radius: 50%; }\n.mockup { border-radius: calc(var(--u) * 10); }\n',
    }),
  );
  assert.equal(good.code, 0);
});

test('requires transition utilities to consume the shared motion ladder', () => {
  const bad = check(
    `export const A = () => <div className="transition duration-200 duration-[350ms] ease-in-out" />;\n`,
  );
  assert.equal(bad.code, 1);
  assert.match(bad.out, /raw-duration-utility/);
  assert.match(bad.out, /literal-duration-utility/);
  assert.match(bad.out, /raw-easing-utility/);

  const good = check(
    `export const A = () => <div className="transition duration-quick ease-standard" />;\n`,
  );
  assert.equal(good.code, 0);
});

test('flags an affordance that only appears on hover', () => {
  const { code, out } = check(
    `export const A = () => <button className="opacity-0 group-hover:opacity-100">x</button>;\n`,
  );
  assert.equal(code, 1);
  assert.match(out, /hover-only-affordance/);
});

test('ignores violations inside comments', () => {
  const { code } = check(
    `// bg-amber-500 text-white\n/* text-[9px] */\nexport const A = () => <p className="text-sm">ok</p>;\n`,
  );
  assert.equal(code, 0);
});

test('a baselined violation passes but a second identical one fails', () => {
  const source = `export const A = () => <p className="bg-amber-500">x</p>;\n`;
  const baselined = runGuard(
    seedFixture({
      source,
      baselineViolations: [
        { file: 'apps/web/features/Fixture.tsx', rule: 'raw-palette', literal: 'bg-amber-500' },
      ],
    }),
  );
  assert.equal(baselined.code, 0, 'grandfathered violation should not fail');

  const doubled = runGuard(
    seedFixture({
      source: `export const A = () => <p className="bg-amber-500 bg-amber-500">x</p>;\n`,
      baselineViolations: [
        { file: 'apps/web/features/Fixture.tsx', rule: 'raw-palette', literal: 'bg-amber-500' },
      ],
    }),
  );
  assert.equal(doubled.code, 1, 'a new occurrence beyond the baselined count must fail');
});

test('flags a bare stacking rung and allows a token rung', () => {
  for (const [className, rule] of [
    ['z-50', 'raw-z-index-utility'],
    ['z-[9999]', 'arbitrary-z-index'],
  ]) {
    const bad = check(`export const A = () => <div className="fixed ${className}" />;\n`);
    assert.equal(bad.code, 1);
    assert.match(bad.out, new RegExp(rule));
  }

  const good = check(`export const A = () => <div className="fixed z-[var(--z-modal)]" />;\n`);
  assert.equal(good.code, 0);
});

test('flags a bare z-index in a stylesheet', () => {
  const { code, out } = runGuard(
    seedFixture({
      source: 'export const A = () => null;\n',
      stylesheet: '.overlay { z-index: 70; }\n',
    }),
  );
  assert.equal(code, 1);
  assert.match(out, /arbitrary-z-index-css/);
});

test('flags outline-none with no focus replacement and allows one that has it', () => {
  const bad = check(`export const A = () => <input className="outline-none border" />;\n`);
  assert.equal(bad.code, 1);
  assert.match(bad.out, /outline-none-without-focus-ring/);

  const good = check(
    `export const A = () => (\n  <input\n    className="outline-none focus-visible:ring-2"\n  />\n);\n`,
  );
  assert.equal(good.code, 0, 'a replacement within the element is the whole point of the rule');
});

test('flags a new tab opened without noopener, across the lines of the element', () => {
  const bad = check(
    `export const A = () => (\n  <a\n    href="https://example.com"\n    target="_blank"\n  >\n    x\n  </a>\n);\n`,
  );
  assert.equal(bad.code, 1);
  assert.match(bad.out, /unsafe-blank-target/);

  const good = check(
    `export const A = () => (\n  <a\n    href="https://example.com"\n    target="_blank"\n    rel="noopener noreferrer"\n  >\n    x\n  </a>\n);\n`,
  );
  assert.equal(good.code, 0);
});

test('flags a click handler on a non-interactive element unless it carries semantics', () => {
  const bad = check(`export const A = () => <div onClick={() => undefined}>x</div>;\n`);
  assert.equal(bad.code, 1);
  assert.match(bad.out, /clickable-div-without-semantics/);

  const good = check(
    `export const A = () => (\n  <div role="button" tabIndex={0} onClick={() => undefined}>\n    x\n  </div>\n);\n`,
  );
  assert.equal(good.code, 0);

  const button = check(`export const A = () => <button onClick={() => undefined}>x</button>;\n`);
  assert.equal(button.code, 0);
});

test('an empty scrim that is hidden from assistive technology is not a control', () => {
  const scrim = check(
    `export const A = () => <div className="fixed inset-0" onClick={close} aria-hidden="true" />;\n`,
  );
  assert.equal(scrim.code, 0, 'ARIA forbids a focusable descendant of aria-hidden');

  const bare = check(`export const A = () => <div onClick={close} aria-hidden />;\n`);
  assert.equal(bare.code, 0, 'a valueless aria-hidden is aria-hidden="true"');

  const explicitlyShown = check(
    `export const A = () => <div onClick={close} aria-hidden={false} />;\n`,
  );
  assert.equal(explicitlyShown.code, 1, 'aria-hidden={false} leaves the element exposed');

  const hasContent = check(`export const A = () => <div onClick={close} aria-hidden>x</div>;\n`);
  assert.equal(hasContent.code, 1, 'an element with content is not a scrim');
});

test('a handler that only stops propagation is not a control', () => {
  const guardOnly = check(
    `export const A = () => <div onClick={(e) => e.stopPropagation()}>x</div>;\n`,
  );
  assert.equal(guardOnly.code, 0);

  const alsoActs = check(
    `export const A = () => <div onClick={(e) => { e.stopPropagation(); open(); }}>x</div>;\n`,
  );
  assert.equal(alsoActs.code, 1, 'a handler that also does something is a control');
});

test('a focus indicator counts when it is a background swap, a wrapper or a roving highlight', () => {
  const background = check(
    `export const A = () => <div className="outline-none focus:bg-accent focus:text-accent-foreground" />;\n`,
  );
  assert.equal(background.code, 0, 'a menu item shows focus by swapping its background');

  const roving = check(
    `export const A = () => <div className="outline-none data-[selected=true]:bg-accent" />;\n`,
  );
  assert.equal(roving.code, 0);

  const wrapper = check(
    `export const A = () => (\n  <div className="focus-within:ring-2">\n    <input\n      className="outline-none"\n    />\n  </div>\n);\n`,
  );
  assert.equal(wrapper.code, 0, 'the wrapper draws the ring for the bare input inside it');
});

test('outline-none is never its own focus replacement', () => {
  const { code, out } = check(
    `export const A = () => <button className="outline-none focus-visible:outline-none" />;\n`,
  );
  assert.equal(code, 1, 'suppressing the outline twice still leaves no indicator');
  assert.match(out, /outline-none-without-focus-ring/);
});

test('an element Tab never reaches owes no focus indicator, but a neighbour cannot excuse one', () => {
  const unfocusable = check(
    `export const A = () => (\n  <div\n    tabIndex={-1}\n    className="outline-none"\n  />\n);\n`,
  );
  assert.equal(unfocusable.code, 0, 'a -1 container is moved to by script, not by a keyboard user');

  const ternary = check(
    `export const A = () => (\n  <div\n    tabIndex={isOverlay ? -1 : undefined}\n    className="outline-none"\n  />\n);\n`,
  );
  assert.equal(ternary.code, 0);

  const neighbour = check(
    `export const A = () => (\n  <>\n    <div tabIndex={-1} />\n    <input\n      className="outline-none"\n    />\n  </>\n);\n`,
  );
  assert.equal(neighbour.code, 1, "a sibling's tabIndex must not excuse the input");
});

// A className long enough that the attribute sits well past any fixed number of lines from the
// tag opener, which is what the old window could not see across.
const LONG_CLASS_LINES = Array.from({ length: 16 }, (_, index) => `      'p-${index}',`).join('\n');

test('the focus rule judges the element it finds, however many lines its attributes take', () => {
  const farTabIndex = check(
    `export const A = () => (\n  <div\n    tabIndex={isOverlay ? -1 : undefined}\n    className={cn(\n${LONG_CLASS_LINES}\n      'outline-none',\n    )}\n  />\n);\n`,
  );
  assert.equal(farTabIndex.code, 0, 'a tabIndex of -1 on the same element counts at any distance');

  const farRing = check(
    `export const A = () => (\n  <input\n    className={cn(\n      'outline-none',\n${LONG_CLASS_LINES}\n      'focus-visible:ring-2',\n    )}\n  />\n);\n`,
  );
  assert.equal(farRing.code, 0, 'a ring in the same attribute counts at any distance');

  const absent = check(
    `export const A = () => (\n  <>\n    <div tabIndex={-1} className="focus-visible:ring-2" />\n    <div\n      className={cn(\n${LONG_CLASS_LINES}\n        'outline-none',\n      )}\n    />\n  </>\n);\n`,
  );
  assert.equal(absent.code, 1, 'a long element with neither a ring nor a -1 tabIndex still fails');
  assert.match(absent.out, /outline-none-without-focus-ring/);

  const focusable = check(
    `export const A = () => <div tabIndex={0} className="outline-none" />;\n`,
  );
  assert.equal(focusable.code, 1, 'a tabIndex of 0 is reached by Tab and owes an indicator');
});

test('a ring drawn on a pseudo-element counts, an always-on one or a suppressed one does not', () => {
  const stretched = check(
    `export const A = () => <a className="focus-visible:outline-none focus-visible:after:ring-2 after:absolute after:inset-0" />;\n`,
  );
  assert.equal(stretched.code, 0, 'a stretched link rings its ::after');

  const suppressed = check(
    `export const A = () => <a className="focus-visible:outline-none focus-visible:after:outline-none" />;\n`,
  );
  assert.equal(suppressed.code, 1);

  const alwaysOn = check(
    `export const A = () => <a className="outline-none after:ring-2 after:absolute" />;\n`,
  );
  assert.equal(alwaysOn.code, 1, 'a ring that is not tied to focus is not a focus indicator');

  const otherVariant = check(
    `export const A = () => <a className="outline-none focus-visible:hover:ring-2" />;\n`,
  );
  assert.equal(otherVariant.code, 1, 'only the pseudo-element variants are accepted');
});

test('a focus-within ring counts on an ancestor of the element and nowhere else', () => {
  const wrapperFarAway = check(
    `export const A = () => (\n  <label className="focus-within:ring-2">\n    <span\n${Array.from({ length: 16 }, (_, i) => `      data-a${i}="x"`).join('\n')}\n    >\n      x\n    </span>\n    <input className="outline-none" />\n  </label>\n);\n`,
  );
  assert.equal(wrapperFarAway.code, 0, 'the ancestor owns the ring, however many lines away');

  const sibling = check(
    `export const A = () => (\n  <div>\n    <div className="focus-within:ring-2" />\n    <input className="outline-none" />\n  </div>\n);\n`,
  );
  assert.equal(sibling.code, 1, 'a sibling that rings itself does nothing for the input');

  const notFocus = check(
    `export const A = () => (\n  <div className="hover:ring-2">\n    <input className="outline-none" />\n  </div>\n);\n`,
  );
  assert.equal(notFocus.code, 1, 'a hover ring on the wrapper is not a focus indicator');
});

test('the shared DialogContent is script-focused, but only that one and only without its own tabIndex', () => {
  const shared = check(
    `import { DialogContent } from '@agiworkforce/ui';\nexport const A = () => <DialogContent className="outline-none" />;\n`,
  );
  assert.equal(shared.code, 0, 'Radix FocusScope renders the content with tabIndex -1');

  const elsewhere = check(
    `import { DialogContent } from './my-dialog';\nexport const A = () => <DialogContent className="outline-none" />;\n`,
  );
  assert.equal(elsewhere.code, 1, 'the name alone proves nothing about where it comes from');

  const reachable = check(
    `import { DialogContent } from '@agiworkforce/ui';\nexport const A = () => <DialogContent tabIndex={0} className="outline-none" />;\n`,
  );
  assert.equal(reachable.code, 1, 'a caller that makes the content tabbable owes it an indicator');

  const otherComponent = check(
    `import { Panel } from '@agiworkforce/ui';\nexport const A = () => <Panel className="outline-none" />;\n`,
  );
  assert.equal(otherComponent.code, 1);
});

test('outline-none is read in class strings, not in comments', () => {
  const commented = check(`// outline-none is removed below\nexport const A = () => <p>x</p>;\n`);
  assert.equal(commented.code, 0);

  const constant = check(`export const BAD = 'outline-none border';\n`);
  assert.equal(constant.code, 1, 'a class constant is judged on its own line');

  const constantWithRing = check(`export const OK = 'outline-none focus-visible:ring-2';\n`);
  assert.equal(constantWithRing.code, 0);
});

test('a local identifier called rounded is not a radius class', () => {
  const identifier = check(
    `export function f(x: number) {\n  const rounded = Math.round(x);\n  if (rounded === 0) return 0;\n  return rounded;\n}\n`,
  );
  assert.equal(identifier.code, 0);

  const classString = check(`export const A = () => <div className="rounded border" />;\n`);
  assert.equal(classString.code, 1);
  assert.match(classString.out, /bare-radius-utility/);

  const template = check('export const A = ({ on }) => <div className={`rounded ${on}`} />;\n');
  assert.equal(template.code, 1, 'a template literal is a class string too');

  const both = check(
    `export function A({ x }) {\n  const rounded = Math.round(x);\n  return <div data-n={rounded} className="rounded-t" />;\n}\n`,
  );
  assert.equal(both.code, 1, 'the identifier is ignored, the class beside it is not');
  assert.match(both.out, /Fixture\.tsx:3 /);
  assert.doesNotMatch(both.out, /Fixture\.tsx:[12] /);
});

test('a pointer-coarse fallback is the touch path for a hover-gated action', () => {
  const reachable = check(
    `export const A = () => <button className="opacity-0 group-hover:opacity-100 pointer-coarse:opacity-100">x</button>;\n`,
  );
  assert.equal(reachable.code, 0);

  const hiddenOnTouch = check(
    `export const A = () => <button className="opacity-0 group-hover:opacity-100 pointer-coarse:opacity-0">x</button>;\n`,
  );
  assert.equal(hiddenOnTouch.code, 1, 'a coarse pointer that keeps it hidden is still hover-only');

  const wrongVariant = check(
    `export const A = () => <button className="opacity-0 group-hover:opacity-100 pointer-fine:opacity-100">x</button>;\n`,
  );
  assert.equal(wrongVariant.code, 1, 'only the coarse pointer is a touch path');

  const prefixed = check(
    `export const A = () => <button className="opacity-0 group-hover:opacity-100 max-md:pointer-coarse:opacity-100">x</button>;\n`,
  );
  assert.equal(prefixed.code, 0, 'a screen-size prefix on the same variant still reaches touch');
});

test('a baselined rule with no reason fails, so the list cannot become an allowlist', () => {
  const { code, out } = runGuard(
    seedFixture({
      source: `export const A = () => <p className="bg-amber-500">x</p>;\n`,
      baselineViolations: [
        { file: 'apps/web/features/Fixture.tsx', rule: 'raw-palette', literal: 'bg-amber-500' },
      ],
      baselineReasons: { 'raw-palette': 'legacy' },
    }),
  );
  assert.equal(code, 1);
  assert.match(out, /carry no reason/);
});

test('every rule the shipped baseline grandfathers carries a reason', () => {
  const baseline = JSON.parse(
    fs.readFileSync(path.join(repoRoot, 'scripts/.web-ui-invariants-baseline.json'), 'utf8'),
  );
  const rules = new Set(baseline.violations.map((violation) => violation.rule));
  for (const rule of rules) {
    assert.ok(
      (baseline._reasons?.[rule] ?? '').trim().length >= 60,
      `${rule} is baselined with no reason`,
    );
  }
});

test('the guard is registered as a package script and runs in CI', () => {
  assert.equal(
    manifest.scripts['check:web-ui-invariants'],
    'node --test scripts/check-web-ui-invariants.test.mjs && node scripts/check-web-ui-invariants.mjs',
  );
  const workflow = fs.readFileSync(path.join(repoRoot, '.github/workflows/ci.yml'), 'utf8');
  assert.match(workflow, /check:web-ui-invariants/);
});
