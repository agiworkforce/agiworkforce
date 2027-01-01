import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { englishResources } from '@agiworkforce/i18n/en';
import { DEVELOPER_AGENT_MODE_LABELS } from '@agiworkforce/local-runtime-contract';
import { PRIVACY_MODE_DISPLAY } from '@agiworkforce/types';
import { Sidebar } from '@agiworkforce/ui';
import { GREETING_TIME_BANDS, resolveGreetingHeadline } from '@agiworkforce/utils/greeting';
import { CLI_LOCAL_RUNTIMES } from '@/lib/marketing-constants';
import { buildAppNavItems } from '@/shared/components/layout/app-nav-items';
import {
  ChromeAppPreview,
  DesktopAppPreview,
  EditorAppPreview,
  PhoneAppPreview,
  PREVIEW_GEOMETRY,
  SidePanelPreview,
  TerminalAppPreview,
  WebAppPreview,
  type PreviewKind,
} from './AppPreviews';

const CLOUD = PRIVACY_MODE_DISPLAY.managed.label;

const repoRoot = resolve(__dirname, '../../../../../..');
const readSource = (path: string) => readFileSync(resolve(repoRoot, path), 'utf8');
const vscodeStrings = JSON.parse(readSource('packages/ui/i18n/locales/en/vscode.json')) as Record<
  string,
  string
>;
/** The icons of one part of a picture, by the name lucide gives each. */
const icons = (container: HTMLElement, part: string) =>
  Array.from(
    container.querySelectorAll(`${part} svg.lucide`),
    (icon) => /lucide-([a-z-]+)/u.exec(icon.getAttribute('class') ?? '')?.[1],
  );

const previews: Array<[PreviewKind, () => React.ReactElement]> = [
  ['desktop', () => <DesktopAppPreview />],
  ['web', () => <WebAppPreview />],
  ['chrome', () => <ChromeAppPreview />],
  ['panel', () => <SidePanelPreview />],
  ['editor', () => <EditorAppPreview />],
  ['terminal', () => <TerminalAppPreview />],
  ['phone', () => <PhoneAppPreview />],
];

function previewRoot(container: HTMLElement): HTMLElement {
  const root = container.querySelector<HTMLElement>('figure.agi-app');
  if (!root) throw new Error('preview root not rendered');
  return root;
}

describe('every device preview is a scaled, passive picture of the product', () => {
  it.each(previews)('%s carries its design geometry and a label', (kind, make) => {
    const root = previewRoot(render(make()).container);
    const geometry = PREVIEW_GEOMETRY[kind];
    expect(root).toHaveClass('agi-dev', `agi-dev--${kind}`, `agi-app--${kind}`);
    expect(root).toHaveAttribute('data-device', kind);
    expect(root).toHaveAttribute('data-geometry', `${geometry.width}x${geometry.height}`);
    expect(root.getAttribute('aria-label')).toMatch(/^Authored example of /u);
    expect(root.style.getPropertyValue('--dev-w')).toBe(String(geometry.frame));
    expect(root.style.getPropertyValue('--app-w')).toBe(String(geometry.width));
    expect(root.style.getPropertyValue('--app-h')).toBe(String(geometry.height));
  });

  it.each(previews)('%s exposes no control a visitor could try to use', (_kind, make) => {
    const { container } = render(make());
    const root = previewRoot(container);
    expect(root.firstElementChild).toHaveAttribute('aria-hidden', 'true');
    expect(
      container.querySelectorAll(
        'button,a,input,textarea,select,[tabindex],[contenteditable],[role="button"]',
      ),
    ).toHaveLength(0);
  });

  it('keeps every design frame non-degenerate and no wider than its design', () => {
    for (const geometry of Object.values(PREVIEW_GEOMETRY)) {
      expect(geometry.frame).toBeGreaterThan(0);
      expect(geometry.frame).toBeLessThanOrEqual(geometry.width);
      expect(geometry.height).toBeGreaterThan(0);
    }
  });

  it('owner-supplied class names reach the root', () => {
    for (const element of [
      <WebAppPreview key="w" className="owner-slot" />,
      <PhoneAppPreview key="p" className="owner-slot" />,
      <TerminalAppPreview key="t" className="owner-slot" />,
    ]) {
      expect(previewRoot(render(element).container)).toHaveClass('owner-slot');
    }
  });
});

const noop = () => {};

/** The rows of the list the signed-in app draws, for somebody with chats and no projects. */
function appRows(): string[] {
  const { container } = render(
    <Sidebar
      sessions={[]}
      onSelect={noop}
      onNewChat={noop}
      onRename={noop}
      onDelete={noop}
      onOpenCode={noop}
      onOpenSearch={noop}
      onToggleCollapse={noop}
      navItems={buildAppNavItems({ pathname: '/chat', navigate: noop })}
    />,
  );
  for (const keys of container.querySelectorAll('kbd')) keys.remove();
  const labels = Array.from(
    container.querySelectorAll('button, a'),
    (row) => row.textContent ?? '',
  );
  const more = labels.indexOf(englishResources.chat.sidebar.navMore);
  return labels.slice(0, more + 1).filter((label) => label !== '');
}

describe('Web and Desktop share the real app shell', () => {
  it.each([
    ['web', <WebAppPreview key="web" />],
    ['desktop', <DesktopAppPreview key="desktop" />],
  ] as const)('%s draws the list the signed-in app draws, row by row', (_name, element) => {
    const { container } = render(element);
    const rows = Array.from(
      container.querySelectorAll('.agi-app-navrow'),
      (row) => row.textContent,
    );
    expect(rows.length).toBeGreaterThan(4);
    expect(rows).toEqual(appRows());
    expect(container.querySelectorAll('.agi-app-navrow[data-active]')).toHaveLength(0);
    expect(container.querySelectorAll('.agi-app-session[data-active]')).toHaveLength(1);
    expect(container.querySelector('.agi-app-section')?.textContent).toBe('Recents');
    expect(container.querySelector('.agi-app-chats')?.lastElementChild?.textContent).toBe(
      'View all',
    );
    expect(icons(container, '.agi-app-surfaces')).toEqual(['house', 'code-xml']);
    expect(container.querySelector('.agi-app-brand .lucide-bell')).toBeNull();
    expect(container.querySelector('.agi-app-person .lucide-bell')).toBeNull();
    expect(container.querySelector('.agi-app-side kbd')).toBeNull();
  });

  it.each([
    ['web', <WebAppPreview key="web" />],
    ['desktop', <DesktopAppPreview key="desktop" />],
  ] as const)('%s composer matches the real control order and wording', (_name, element) => {
    const { container } = render(element);
    const composer = container.querySelector('.agi-app-composer');
    expect(composer?.querySelector('.agi-app-placeholder')?.textContent).toBe(
      englishResources.chat.placeholder,
    );
    expect(composer?.querySelector('.agi-app-seg')).toBeNull();
    expect(composer?.textContent).not.toContain('Style');
    expect(composer).toHaveAttribute('data-rest', 'true');
    expect(icons(container, '.agi-app-composer')).toEqual(['plus', 'mic', 'audio-lines']);
    expect(composer?.querySelector('.agi-app-model')).toBeNull();
    expect(container.querySelector('.agi-app-under')?.textContent).toBe(
      `${englishResources.chat.composer.mistakes}AutoAsk first`,
    );
    expect(container.textContent).not.toMatch(/Enter to send|Best \(auto\)|Served by/u);
  });

  it('the web chat renders the chat strings the preview composer shows', () => {
    const page = readSource('apps/web/features/chat/pages/WebChatPage.tsx');
    expect(page).toMatch(
      /placeholder=\{\s*studyPlaceholder \?\?\s*\(threadAgent\s*\?\s*`Message \$\{threadAgent\.name\}`\s*:\s*t\(isEmptyChat \? 'chat:placeholderEmpty' : 'chat:placeholder'\)\)\s*\}/u,
    );
    expect(page).toMatch(/<GreetingBanner\s+showWorkspace\s*\/>/u);
  });

  it.each([
    ['web', <WebAppPreview key="web" view="new-chat" />],
    ['desktop', <DesktopAppPreview key="desktop" view="new-chat" />],
  ] as const)(
    '%s new chat shows the greeting over the empty-chat placeholder',
    (_name, element) => {
      const { container } = render(element);
      expect(container.querySelector('.agi-app-greeting')).not.toBeNull();
      expect(container.querySelector('.agi-app-placeholder')?.textContent).toBe(
        englishResources.chat.placeholderEmpty,
      );
    },
  );

  it('Desktop shows the web chat strings because it loads the web app', () => {
    expect(readSource('apps/desktop/electron/config.ts')).toContain(
      'export const CLOUD_APP_ORIGIN = resolveCloudAppOrigin();',
    );
  });

  it('Web sits in a browser window and Desktop in a Mac window', () => {
    const web = render(<WebAppPreview />).container;
    const desktop = render(<DesktopAppPreview />).container;
    expect(web.querySelector('.agi-app-url')?.textContent).toBe('agiworkforce.com/chat');
    expect(desktop.querySelector('.agi-app-url')).toBeNull();
    expect(desktop.querySelector('.agi-app-side .agi-app-lights')).not.toBeNull();
  });
});

describe('cloud-only surfaces never show a Local or own-key route', () => {
  const cloudSurfaces: Array<[string, () => React.ReactElement]> = [
    ['DesktopAppPreview', () => <DesktopAppPreview />],
    ['WebAppPreview', () => <WebAppPreview />],
    ['ChromeAppPreview', () => <ChromeAppPreview />],
    ['SidePanelPreview', () => <SidePanelPreview />],
    ['EditorAppPreview', () => <EditorAppPreview />],
  ];

  it.each(cloudSurfaces)('%s contains no Local, BYOK or own-key wording', (_name, make) => {
    const text = render(make()).container.textContent ?? '';
    expect(text).not.toMatch(/\bLocal\b|BYOK|Your key|Ollama/u);
  });

  it.each([
    ['web', () => <WebAppPreview view="new-chat" />],
    ['desktop', () => <DesktopAppPreview view="new-chat" />],
  ])('the %s new chat view draws the real greeting over the composer and no thread', (_k, make) => {
    const root = render(make()).container;
    const main = root.querySelector('.agi-app-main[data-view="new-chat"]');
    expect(main?.querySelector('.agi-app-greeting')?.textContent).toBe(
      englishResources.chat.start.heading,
    );
    expect(main?.querySelector('.agi-app-under')?.textContent).toBe('ProjectAutoAsk first');
    expect(main?.querySelector('.agi-app-thread')).toBeNull();
    expect(root.querySelector('.agi-app-session[data-active]')).toBeNull();
  });

  it('the preview greeting and the Code page greeting draw the sans greeting token', () => {
    const preview = readSource(
      'apps/web/features/marketing/components/app-preview/app-preview.css',
    );
    const greetingRule = /\.agi-app-greeting\s*\{[^}]*\}/u.exec(preview)?.[0] ?? '';
    expect(greetingRule).toContain('font-family: var(--chat-font-greeting);');
    const code = readSource('apps/web/features/code/CloudCodePage.module.css');
    const codeRule = /\.greeting\s*\{[^}]*\}/u.exec(code)?.[0] ?? '';
    expect(codeRule).toContain('font-family: var(--chat-font-greeting);');
  });

  it.each([
    ['apps/desktop/electron/config.ts', 'return isLocalhost(host) || isFirstPartyHost(host);'],
    [
      'apps/desktop/electron/config.ts',
      'if (!trimmed || !isAllowedApiBaseUrl(trimmed)) return null;',
    ],
    ['apps/desktop/electron/runtime/dispatcher.ts', 'localModels: false'],
    ['apps/web/lib/server/managed-cloud-routing/routing-request.ts', 'MANAGED_CLOUD_TRUST_MODE'],
    ['apps/extension/src/background.ts', 'executeChromeManagedChat'],
  ])('%s still contains %s', (path, needle) => {
    expect(readSource(path)).toContain(needle);
  });
});

describe('Chrome side panel', () => {
  it.each([
    ['in the browser window', <ChromeAppPreview key="c" />],
    ['alone', <SidePanelPreview key="p" />],
  ] as const)('%s shows the real empty state and composer', (_name, element) => {
    const { container } = render(element);
    const panel = container.querySelector('.agi-app-panel');
    expect(panel?.querySelectorAll('.agi-app-panel-head svg')).toHaveLength(3);
    expect(panel?.querySelectorAll('.agi-app-panel-suggestion')).toHaveLength(0);
    expect(panel?.querySelector('.agi-app-panel-placeholder')?.textContent).toBe(
      'How can I help you today?',
    );
    expect(panel?.querySelector('.agi-app-panel-chip')?.textContent).toBe('Ask first');
    expect(panel?.querySelector('.agi-app-panel-model')?.textContent).toBe('Auto');
    expect(panel?.textContent).not.toMatch(/Managed Cloud|Paired|This page|\/tldr/u);
  });

  it('the extension still ships the strings the preview shows', () => {
    const messages = readSource('apps/extension/_locales/en/messages.json');
    for (const text of ['How can I help you today?', 'Ask first']) expect(messages).toContain(text);
  });
});

describe('VS Code view', () => {
  it('shows the real header, approval card and composer', () => {
    const { container } = render(<EditorAppPreview />);
    expect(container.querySelector('.agi-app-view-head .agi-app-mark')).not.toBeNull();
    expect(container.querySelector('.agi-app-view-title')?.textContent).toBe('Chat');
    expect(icons(container, '.agi-app-view-head')).toEqual([
      'rotate-ccw-clock',
      'plus',
      'ellipsis',
    ]);
    expect(container.querySelector('.agi-app-approval-title')?.textContent).toBe(
      vscodeStrings['webview.approval.editFile']?.replace('{name}', 'example.ts'),
    );
    expect(
      Array.from(
        container.querySelectorAll('.agi-app-approval-actions > span'),
        (i) => i.textContent,
      ),
    ).toEqual([vscodeStrings['webview.approval.allow'], vscodeStrings['webview.approval.deny']]);
    expect(container.querySelectorAll('.agi-app-approval-change [data-change="add"]')).toHaveLength(
      2,
    );
    expect(
      container.querySelectorAll('.agi-app-approval-change [data-change="remove"]'),
    ).toHaveLength(1);
    expect(container.querySelector('.agi-app-view-placeholder')?.textContent).toBe(
      vscodeStrings['webview.approval.typeInstead'],
    );
    const bar = container.querySelector('.agi-app-view-bar');
    expect(Array.from(bar?.children ?? [], (i) => i.textContent)).toEqual([
      '',
      DEVELOPER_AGENT_MODE_LABELS.ask,
      'Auto',
      '',
    ]);
    expect(icons(container, '.agi-app-view-bar')).toEqual([
      'plus',
      'shield',
      'chevron-down',
      'chevron-down',
      'square',
    ]);
    expect(container.querySelector('.agi-app-view-route')?.textContent).toBe(CLOUD);
    expect(container.querySelectorAll('.agi-app-code-row[data-change="add"]')).toHaveLength(2);
    expect(container.querySelectorAll('.agi-app-code-row[data-change="remove"]')).toHaveLength(1);
    expect(container.querySelector('.agi-app-diffstat')?.textContent).toBe('+2\u22121');
    expect(container.textContent).not.toMatch(/Accept|Reject/u);
  });

  it('the extension still puts these controls in this order', () => {
    const webview = readSource(
      'apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts',
    );
    for (const order of [
      ['id="headerTitle">Chat<', 'id="sessionsBtn"', 'id="newChatBtn"', 'id="actionsBtn"'],
      [
        'id="approvalDock"',
        'id="composerCard"',
        'id="plusBtn"',
        'id="controlsSummary"',
        'id="modelPill"',
        'id="stopBtn"',
      ],
    ]) {
      const places = order.map((part) => webview.indexOf(part));
      expect(places).not.toContain(-1);
      expect(places).toEqual([...places].sort((a, b) => a - b));
    }
    expect(webview).toContain('entry.actions.append(allowGroup, deny);');
    expect(webview).toContain('waiting.question ? L10N.typeAnswer : L10N.typeInstead');
    expect(webview).toContain('#sendBtn:disabled { display: none; }');
  });
});

describe('CLI terminal', () => {
  it.each([
    ['local', 'Local', true],
    ['byok', 'Your key', false],
    ['managed', 'AGI Cloud', false],
  ] as const)(
    '%s sessions show the access label the preview takes from the registry',
    (routeMode, label, local) => {
      const { container } = render(<TerminalAppPreview routeMode={routeMode} />);
      expect(container.querySelector('.agi-app-tui')).toHaveAttribute('data-access', routeMode);
      expect(container.querySelector('.agi-app-tui-status em')?.textContent).toBe(`◉ ${label}`);
      const head = container.querySelector('.agi-app-tui-head')?.textContent ?? '';
      const runtime = CLI_LOCAL_RUNTIMES.names[0] ?? '';
      expect(runtime).not.toBe('');
      expect(head.includes(runtime)).toBe(local);
    },
  );

  it('shows the approval box with the choices the CLI offers', () => {
    const { container } = render(<TerminalAppPreview />);
    const box = container.querySelector('.agi-app-tui-box');
    expect(box).toHaveAttribute('data-title', 'Tool Approval');
    expect(box?.textContent).toContain('Allow write_file to modify:');
    expect(
      Array.from(box?.querySelectorAll('.agi-app-tui-choices span') ?? [], (i) => i.textContent),
    ).toEqual(['[ y Yes ]', '[ n No ]', '[ s Allow Session ]', '[ a Always allow ]']);
    expect(box?.querySelectorAll('.agi-app-tui-choices span[data-on]')).toHaveLength(1);
  });

  it('the CLI still prints the strings the preview shows', () => {
    const overlay = readSource('apps/cli/src/tui/widgets/approval_overlay.rs');
    for (const text of [
      'Tool Approval',
      'Allow write_file to modify:',
      ' Allow Session ',
      ' Always allow ',
    ])
      expect(overlay).toContain(text);
    expect(readSource('apps/cli/src/tui/tui_app.rs')).toContain('Message AGI...  / for commands');
    const design = readSource('apps/cli/src/design_system.rs');
    for (const text of ['"Local"', '"Your key"', '"AGI Cloud"']) expect(design).toContain(text);
  });

  it('shows workspace changes the way the CLI workspace pane prints them', () => {
    const { container } = render(<TerminalAppPreview view="changes" />);
    const box = container.querySelector('.agi-app-tui-box');
    expect(box).toHaveAttribute('data-title', 'Workspace · changes since the last commit');
    expect(container.querySelector('.agi-app-tui-choices')).toBeNull();
    const lines = Array.from(box?.querySelectorAll(':scope > span') ?? []);
    expect(lines[0]?.textContent).toBe('Changes since the last commit (1 file changed, +2 -1):');
    expect(lines[1]?.textContent).toBe('  M  src/greet.ts  +2 -1');
    const added = lines.filter((line) => line.getAttribute('data-diff') === 'add');
    const removed = lines.filter((line) => line.getAttribute('data-diff') === 'remove');
    expect([added.length, removed.length]).toEqual([2, 1]);
    for (const line of added) expect(line.textContent?.startsWith('+')).toBe(true);
    for (const line of removed) expect(line.textContent?.startsWith('-')).toBe(true);
    expect(lines.find((line) => line.getAttribute('data-diff') === 'hunk')?.textContent).toBe(
      '@@ -1,3 +1,4 @@',
    );
  });

  it('the CLI still prints the workspace pane the way the preview draws it', () => {
    const tui = readSource('apps/cli/src/tui/tui_app.rs');
    expect(tui).toContain('" Workspace · changes since the last commit "');
    for (const prefix of [
      'starts_with("+++")',
      "starts_with('+')",
      "starts_with('-')",
      'starts_with("@@")',
    ])
      expect(tui).toContain(prefix);
    expect(readSource('apps/cli/src/platform/runtime/git.rs')).toContain(
      '"changes since the last commit"',
    );
    const model = readSource('apps/cli/src/diff_model.rs');
    expect(model).toContain('"{} file{} changed, +{} -{}"');
    expect(model).toContain('"{}  {}  +{} -{}{suffix}"');
    expect(model).toContain("FileChangeKind::Modified => 'M'");
  });
});

describe('Mobile', () => {
  it('shows the home screen only', () => {
    const { container } = render(<PhoneAppPreview />);
    expect(container.querySelector('.agi-app-phone-title.agi-app-mark')).not.toBeNull();
    expect(
      Array.from(container.querySelectorAll('.agi-app-phone-mode > span'), (item) => [
        item.textContent,
        item.hasAttribute('data-on'),
      ]),
    ).toEqual([
      ['Local', true],
      ['Cloud', false],
    ]);
    expect(container.querySelector('.agi-app-phone-heading')?.textContent).toBe(
      GREETING_TIME_BANDS.afternoon.variants[0],
    );
    expect(container.querySelector('.agi-app-phone-sub')).toBeNull();
    expect(container.querySelector('.agi-app-phone-placeholder')?.textContent).toBe(
      'Type or hold to talk',
    );
    expect(container.querySelector('.agi-app-phone-model')?.textContent).toBe('Auto');
    expect(container.querySelector('.agi-app-drawer')).toBeNull();
    expect(container.textContent).not.toMatch(/No project|space|return/u);
  });

  it('draws the real drawer rows when the side panel is open', () => {
    const { container } = render(<PhoneAppPreview drawerOpen />);
    const drawer = container.querySelector('.agi-app-drawer');
    expect(drawer?.querySelector('.agi-app-drawer-brand.agi-app-mark')).not.toBeNull();
    expect(drawer?.querySelectorAll('.agi-app-drawer-btn')).toHaveLength(3);
    const rows = Array.from(
      drawer?.querySelectorAll('.agi-app-drawer-row') ?? [],
      (row) => row.textContent,
    );
    expect(rows.slice(0, 4)).toEqual(['Chats', 'Projects', 'Library', 'Remote']);
    expect(rows.slice(-3)).toEqual(['Settings', 'Notifications', 'Help & About']);
    expect(rows).toContain('See all chats');
    expect(container.querySelector('.agi-app-phone-scrim')).not.toBeNull();
  });

  it('the mobile app still ships the strings the preview shows', () => {
    const chat = readSource('apps/mobile/app/(app)/(tabs)/chat.tsx');
    expect(chat).toContain(
      "import { resolveGreetingHeadline } from '@agiworkforce/utils/greeting';",
    );
    expect(chat).toContain('resolveGreetingHeadline(greetingTime, greetingName)');
    expect(resolveGreetingHeadline(new Date(2026, 0, 3, 14), '')).toBe(
      GREETING_TIME_BANDS.afternoon.variants[0],
    );
    expect(readSource('apps/mobile/src/features/chat/components/ChatInput.tsx')).toContain(
      "? 'Type or hold to talk'",
    );
  });
});
