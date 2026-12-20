import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * A browser task works in the background, the way a person's own tabs keep working while they read
 * another one: the tab they are looking at stays in front and no window takes focus. Any call that
 * brings a tab forward, focuses or flashes a window, or needs the tab in front to capture it, fails
 * here when it appears on a task path.
 */
const ROOT = join(process.cwd(), 'src');
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');

const FOCUS_OR_ACTIVATE: ReadonlyArray<[string, RegExp]> = [
  ['tabs.update with active', /tabs\.update\([^)]*\bactive\s*:\s*true/su],
  ['tabs.update with highlighted', /tabs\.update\([^)]*\bhighlighted\s*:\s*true/su],
  ['tabs.highlight', /tabs\.highlight\(/u],
  ['tabs.create in front', /tabs\.create\(\{[^}]*\bactive\s*:\s*true/su],
  ['windows.update focus', /windows\.update\([^)]*\b(?:focused|drawAttention)\s*:/su],
  ['windows.create focused', /windows\.create\(\{[^}]*\bfocused\s*:\s*true/su],
  ['CDP bring to front', /Page\.bringToFront|Target\.activateTarget/u],
  ['capture of the tab in front', /captureVisibleTab/u],
];

function offences(source: string): string[] {
  return FOCUS_OR_ACTIVATE.filter(([, pattern]) => pattern.test(source)).map(([name]) => name);
}

/** The worker's browser-task section: start, admission, the run, take over and hand back. */
function workerTaskSection(): string {
  const worker = read('background.ts');
  const start = worker.indexOf("case 'AGI_START_COMPUTER_USE': {");
  const end = worker.indexOf("case 'CANCEL_COMPUTER_USE': {", start);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return worker.slice(start, end);
}

describe('a browser task never takes the screen from the person', () => {
  it.each([
    'features/browser-tools/taskTabs.ts',
    'features/computer-use/agentLoop.ts',
    'features/computer-use/cdpDriver.ts',
    'features/computer-use/debuggerSession.ts',
    'features/computer-use/runOwnership.ts',
    'features/computer-use/taskNavigation.ts',
  ])('%s brings no tab forward and focuses no window', (path) => {
    expect(offences(read(path))).toEqual([]);
  });

  it("the worker's task start, run, take over and hand back bring no tab forward", () => {
    expect(offences(workerTaskSection())).toEqual([]);
  });

  it('admits a task whose tab is not the one in front instead of refusing or switching to it', () => {
    const section = workerTaskSection();
    expect(section).not.toContain('target tab is no longer active');
    expect(section).not.toMatch(/!latest\.active/u);
  });

  it('lets a task tab work in the background: focus emulation and an active lifecycle on attach', () => {
    const session = read('features/computer-use/debuggerSession.ts');
    expect(session).toContain("'Emulation.setFocusEmulationEnabled', { enabled: true }");
    expect(session).toContain("'Page.setWebLifecycleState', { state: 'active' }");
    expect(session.indexOf('await prepareBackgroundTab(tabId);')).toBeGreaterThan(
      session.indexOf('await attachDebuggee(tabId);'),
    );
  });

  it('takes task screenshots through the debugger, which works on a background tab', () => {
    expect(read('features/computer-use/cdpDriver.ts')).toContain("'Page.captureScreenshot'");
  });
});
