import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { toolStatusPhrase } from '@agiworkforce/provider-protocol';
import { AgentActivityTimeline } from '@agiworkforce/unified-chat';
import type { AgentActivityState } from '@agiworkforce/client-runtime';
import { APP_NAV_DESTINATIONS } from '@/shared/components/layout/app-nav-items';
import { PREVIEW_GEOMETRY } from './AppPreviews';
import { AgentRunScenePreview } from './WorkScenePreviews';

const repoRoot = resolve(__dirname, '../../../../../..');
const previewDir = 'apps/web/features/marketing/components/app-preview';
const readSource = (path: string) => readFileSync(resolve(repoRoot, path), 'utf8');
const expectSource = (path: string, needles: readonly string[]) => {
  const source = readSource(path);
  for (const needle of needles)
    expect(source, `${path} should contain ${needle}`).toContain(needle);
};

const texts = (container: HTMLElement, selector: string) =>
  Array.from(container.querySelectorAll(selector), (node) => node.textContent);
const text = (container: HTMLElement, selector: string) =>
  container.querySelector(selector)?.textContent;

const chatScenes: Array<[string, (className?: string) => React.ReactElement]> = [
  ['work-run', (className) => <AgentRunScenePreview className={className} />],
];

function draw(element: React.ReactElement): HTMLElement {
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(element);
  return host;
}

function sceneRoot(container: HTMLElement): HTMLElement {
  const root = container.querySelector<HTMLElement>('figure.agi-app');
  if (!root) throw new Error('scene root not rendered');
  return root;
}

describe('the chat scenes are scaled, passive pictures of the web app', () => {
  it.each(chatScenes)('%s carries the web geometry, its scene name and a label', (scene, make) => {
    const root = sceneRoot(render(make('owner-slot')).container);
    const geometry = PREVIEW_GEOMETRY.web;
    expect(root).toHaveClass('agi-dev', 'agi-app--web', 'agi-work', 'owner-slot');
    expect(root).toHaveAttribute('data-device', 'web');
    expect(root).toHaveAttribute('data-scene', scene);
    expect(root).toHaveAttribute('data-geometry', `${geometry.width}x${geometry.height}`);
    expect(root.getAttribute('aria-label')).toMatch(/^Authored example of /u);
    expect(root.style.getPropertyValue('--app-w')).toBe(String(geometry.width));
    expect(root.style.getPropertyValue('--app-h')).toBe(String(geometry.height));
  });

  it.each(chatScenes)('%s exposes no control a visitor could try to use', (_scene, make) => {
    const { container } = render(make());
    expect(sceneRoot(container).firstElementChild).toHaveAttribute('aria-hidden', 'true');
    expect(
      container.querySelectorAll(
        'button,a,input,textarea,select,[tabindex],[contenteditable],[role="button"]',
      ),
    ).toHaveLength(0);
  });

  it.each(chatScenes)('%s sits in a browser window on the chat address', (_scene, make) => {
    const { container } = render(make());
    expect(container.querySelectorAll('.agi-app-chrome .agi-app-lights i')).toHaveLength(3);
    expect(text(container, '.agi-app-url')).toBe('agiworkforce.com/chat');
  });

  it.each(chatScenes)('%s keeps the signed-in sidebar and the Auto picker', (_scene, make) => {
    const { container } = render(make());
    const direct = APP_NAV_DESTINATIONS.filter((item) => !item.onSwitch && !item.more).map(
      (item) => item.label,
    );
    expect(texts(container, '.agi-app-navrow')).toEqual(['New chat', 'Search', ...direct, 'More']);
    expect(texts(container, '.agi-app-navrow[data-active]')).toEqual([]);
    expect(container.querySelectorAll('.agi-app-session[data-active]')).toHaveLength(1);
    expect(container.querySelector('.agi-app-seg')).toBeNull();
    expect(texts(container, '.agi-app-model')).toEqual(['Auto']);
    expect(container.querySelector('.agi-app-under .agi-app-model')).not.toBeNull();
  });

  it.each(chatScenes)('%s names no model, provider, plan, price or local route', (_scene, make) => {
    const { container } = render(make());
    expect(container.textContent).not.toMatch(
      /Best \(auto\)|Served by|GPT|Claude|Gemini|Sonnet|Opus|\$\d|\bPro\b|\bPlus\b|\bLocal\b|BYOK|Your key|Ollama/iu,
    );
  });
});

describe('the work stylesheet keeps to the web app palette and to scale', () => {
  const css = readSource(`${previewDir}/work-scene-preview.css`);
  const component = readSource(`${previewDir}/WorkScenePreviews.tsx`);
  const shared = [
    readSource(`${previewDir}/app-preview.css`),
    readSource(`${previewDir}/AppPreviews.tsx`),
  ].join('\n');
  const classNames = (source: string, prefix: string) =>
    new Set(
      Array.from(
        source.matchAll(new RegExp(`(?<![\\w-])(${prefix}-[a-z0-9-]+)`, 'gu')),
        (match) => match[1] ?? '',
      ),
    );

  it('uses only the web app tokens', () => {
    const allowed =
      /^--(?:u|app-w|corner-pill|chat-font-mono|chat-(?:bg|sidebar-bg|input-bg|surface-hover|border|border-strong|text-primary|text-secondary|text-muted|text-placeholder|user-bubble-bg|success|success-text|destructive|destructive-text|code-bg|code-syntax-[a-z]+))$/u;
    const used = new Set(Array.from(css.matchAll(/var\((--[a-z0-9-]+)/gu), (match) => match[1]));
    expect(used.size).toBeGreaterThan(3);
    for (const token of used) expect(token).toMatch(allowed);
  });

  it('paints no amber, accent or warning colour and no raw colour value', () => {
    expect(css).not.toMatch(/amber|brown|orange|yellow|warning|accent/iu);
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/iu);
  });

  it('sizes everything from the design unit', () => {
    const lengths = Array.from(css.matchAll(/(?<![\w.-])(\d*\.?\d+)(px|rem|vw|vh|pt)\b/gu));
    expect(lengths.map((match) => match[0]).filter((length) => length !== '1px')).toEqual([]);
    expect(css).toContain('--u: calc(100cqw / var(--app-w));');
    expect(css).toContain('container-type: inline-size;');
    expect(css).not.toMatch(/@media|@container/u);
  });

  it('scopes every rule to the design root', () => {
    const selectors = Array.from(css.matchAll(/^([^\s@{}][^{}]*)\{/gmu), (match) =>
      (match[1] ?? '').trim(),
    );
    expect(selectors.length).toBeGreaterThan(10);
    for (const selector of selectors.flatMap((group) => group.split(/,(?![^(]*\))/u)))
      expect(selector.trim()).toMatch(
        /^:is\(\[data-design='agi'\], \[data-site\]\)\s+\.agi-(?:work|app)-?/u,
      );
  });

  it('styles every class the scenes draw and draws every class it styles', () => {
    const styled = classNames(css, 'agi-work');
    const drawn = classNames(component, 'agi-work');
    expect([...drawn].filter((name) => !styled.has(name))).toEqual([]);
    expect([...styled].filter((name) => !drawn.has(name))).toEqual([]);
    const borrowed = [...classNames(css, 'agi-app'), ...classNames(component, 'agi-app')];
    expect(borrowed.length).toBeGreaterThan(5);
    for (const name of borrowed) expect(shared, `${name} is not a shared class`).toContain(name);
  });

  it('imports its icons from the one icon package and writes no comment', () => {
    expect(component).not.toMatch(/\/\/|\/\*/u);
    expect(css).not.toMatch(/\/\*/u);
    const iconModules = Array.from(
      component.matchAll(/from '([^']*(?:lucide|icons)[^']*)'/gu),
      (match) => match[1],
    );
    expect(iconModules).toEqual(['lucide-react']);
  });
});

describe('Work run in the thread', () => {
  const container = draw(<AgentRunScenePreview />);
  const rows = Array.from(container.querySelectorAll('.agi-work-run-rows > *'));
  const tools = Array.from(container.querySelectorAll<HTMLElement>('.agi-work-tool'));

  it('opens on the task and the live elapsed line with no spinner', () => {
    expect(text(container, '.agi-app-user')).toBe('Summarize survey.csv as a one-page report.');
    expect(container.querySelector('.agi-work-run')).toHaveAttribute('data-status', 'running');
    expect(text(container, '.agi-work-run-summary')).toMatch(/^Working for \d+s$/u);
    expect(container.querySelectorAll('.agi-work-run-head svg')).toHaveLength(1);
  });

  it('puts the first plan step on the plan line and later steps in the rows', () => {
    expect(text(container, '.agi-work-run-plan')).toBe(
      'Read the survey export and list its questions.',
    );
    expect(texts(container, '.agi-work-step-text')).toEqual([
      '2. Count the answers to each question.',
      '3. Write a one-page summary report.',
    ]);
    expect(
      Array.from(container.querySelectorAll('.agi-work-step'), (node) =>
        node.getAttribute('data-status'),
      ),
    ).toEqual(['completed', 'running']);
    for (const step of container.querySelectorAll('.agi-work-step'))
      expect(step.querySelector('svg, img')).toBeNull();
  });

  it('lists the tool calls in order with one still running', () => {
    expect(rows.map((row) => row.className)).toEqual([
      'agi-work-tool',
      'agi-work-tool',
      'agi-work-step',
      'agi-work-tool',
      'agi-work-step',
      'agi-work-tool',
    ]);
    expect(tools.map((tool) => tool.getAttribute('data-tool'))).toEqual([
      'list_files',
      'read_file',
      'execute_code',
      'write_file',
    ]);
    expect(texts(container, '.agi-work-tool-name')).toEqual([
      'Listed files',
      'Read file',
      'Ran code',
      'Writing file',
    ]);
    expect(
      Array.from(container.querySelectorAll('.agi-work-tool-bar'), (bar) =>
        bar.getAttribute('data-status'),
      ),
    ).toEqual([null, null, null, 'running']);
    for (const bar of container.querySelectorAll('.agi-work-tool-bar')) {
      expect(bar.firstElementChild).toHaveClass('agi-work-tool-name');
      expect(bar.firstElementChild?.nextElementSibling?.tagName.toLowerCase()).toBe('svg');
      expect(bar.querySelectorAll('svg, img')).toHaveLength(1);
    }
    expect(container.textContent).not.toMatch(/\d+ms|\d+\.\ds|Running/u);
    expect(container.querySelector('.agi-work-tool-body')).toBeNull();
  });

  it('names each row the way the product timeline renders that step', () => {
    const doneAt = (index: number) => 1_000 + index * 100;
    const entries = tools.map((tool, index) => {
      const name = tool.getAttribute('data-tool') ?? '';
      const running = tool.querySelector('[data-status="running"]') !== null;
      return {
        kind: 'tool' as const,
        id: `tool:${name}`,
        toolCallId: name,
        name,
        category: name === 'execute_code' ? ('code-execution' as const) : ('filesystem' as const),
        summary: toolStatusPhrase(name) ?? name,
        status: running ? ('running' as const) : ('completed' as const),
        startedAtMs: doneAt(index),
        ...(running ? {} : { completedAtMs: doneAt(index) + 50 }),
      };
    });
    const activity: AgentActivityState = {
      schemaVersion: 1,
      sessionId: 'scene',
      turnId: 'scene-turn',
      lastSequence: entries.length,
      status: 'running',
      startedAtMs: 1_000,
      updatedAtMs: 2_000,
      entries,
    };
    const product = render(<AgentActivityTimeline activity={activity} defaultExpanded />);
    expect(screen.getByTestId('agent-activity-rows')).toBeTruthy();
    const productNames = Array.from(
      product.container.querySelectorAll('.inline-tool-call__label'),
      (node) => node.textContent,
    );
    expect(productNames).toEqual(texts(container, '.agi-work-tool-name'));
    expect(product.container.querySelector('[data-badge-kind]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /hide agent activity/i }));
    product.unmount();
  });

  it('keeps the ordinary chat composer, with Stop in the send slot', () => {
    const composer = container.querySelector('.agi-app-composer') as HTMLElement;
    expect(container.querySelector('.agi-app-seg')).toBeNull();
    expect(container.querySelector('.agi-work-bar')).toBeNull();
    expect(text(composer, '.agi-app-placeholder')).toBe(
      'Add a message. It waits until this is done.',
    );
    expect(composer.querySelector('.agi-app-send.agi-app-stop svg')).not.toBeNull();
  });

  it('the run spine and the composer still ship what the scene shows', () => {
    expectSource('packages/ui/unified-chat/src/components/AgentActivityTimeline.tsx', [
      "const AGI_WORK_RUNNING_PREFIX = 'Working for';",
      'return `${AGI_WORK_RUNNING_PREFIX} ${formatElapsedDuration(activity.startedAtMs, nowMs)}`;',
      "} from '../lib/thinking-duration';",
      'data-testid="agi-work-plan-sentence"',
    ]);
    expectSource('packages/ui/unified-chat/src/lib/thinking-duration.ts', [
      'export function formatElapsedDuration(startedAtMs: number, endedAtMs: number): string {',
      'return minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;',
    ]);
    expectSource('apps/web/app/api/llm/v1/chat/completions/lib/agiwork-plan.ts', [
      'summary: `${index + 1}. ${step.description}`,',
      'export const AGIWORK_PLAN_MIN_STEPS = 3;',
      "in_progress: 'running',",
    ]);
    expectSource('packages/ui/unified-chat/src/lib/agi-work-progress.ts', [
      "const sentence = first.summary.replace(PLAN_STEP_ORDINAL, '').trim();",
    ]);
    expectSource('apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts', [
      "if (toolName === 'execute_code') return 'code-execution';",
    ]);
    expectSource('apps/web/features/chat/components/Composer/ChatComposerNew.tsx', [
      "const TURN_ACTIVE_PLACEHOLDER = 'Add a message. It waits until this is done.';",
      "const sendButtonMode = isTurnActive ? 'stop' : 'send';",
    ]);
    expectSource('apps/web/features/chat/components/Composer/SendButton.tsx', [
      '<Square className="h-4 w-4" fill="currentColor" aria-hidden="true" />',
      "'bg-foreground text-background hover:bg-foreground/90'",
    ]);
  });
});
