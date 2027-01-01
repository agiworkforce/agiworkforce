import './app-preview.css';
import type { CSSProperties, ElementType, ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  AudioLines,
  BatteryFull,
  Bell,
  Blocks,
  BookImage,
  ChevronDown,
  ChevronRight,
  Clock,
  Cloud,
  Code2,
  Copy,
  Cpu,
  FilePen,
  FileText,
  Files,
  FolderOpen,
  GitBranch,
  HelpCircle,
  House,
  LayoutList,
  Lock,
  Menu,
  MessageSquare,
  Mic,
  MonitorSmartphone,
  MoreHorizontal,
  MoreVertical,
  PanelLeft,
  PanelRight,
  Play,
  Plus,
  RefreshCw,
  RotateCw,
  Search,
  Send,
  Settings,
  Share2,
  Shield,
  Signal,
  Square,
  SquarePen,
  ThumbsDown,
  ThumbsUp,
  UserCircle,
  Wifi,
} from 'lucide-react';
import { englishResources } from '@agiworkforce/i18n/en';
import {
  DEFAULT_TOOL_APPROVAL_POLICY,
  PRODUCT_NAMES,
  toolApprovalPolicyOption,
} from '@agiworkforce/types';
import { greetingHeadline } from '@agiworkforce/utils/greeting';
import { CLI_LOCAL_RUNTIMES } from '@/lib/marketing-constants';
import { AgiMark } from '@/shared/components/agi/AgiMark';
import { EditorPanel, proposedTab } from './EditorPanel';
import { APP_NAV_DESTINATIONS } from '@/shared/components/layout/app-nav-items';

export type AppPreviewView = 'thread' | 'new-chat';

const PHONE_GREETING = greetingHeadline('afternoon', 0);

export const WEB_COMPOSER_PLACEHOLDER = {
  thread: englishResources.chat.placeholder,
  empty: englishResources.chat.placeholderEmpty,
  turnActive: 'Add a message. It waits until this is done.',
} as const;

export function NewChatGreeting() {
  return <p className="agi-app-greeting">{englishResources.chat.start.heading}</p>;
}

export type PreviewKind =
  | 'web'
  | 'desktop'
  | 'chrome'
  | 'panel'
  | 'editor'
  | 'terminal'
  | 'phone'
  | 'closeup'
  | 'step'
  | 'step-wide';

interface PreviewGeometry {
  frame: number;
  width: number;
  height: number;
  contentScale?: number;
}

const APP_CONTENT_WIDTH = 768;
const WIDE_STEP_WIDTH = 880;
const STEP_GEOMETRY: PreviewGeometry = { frame: 520, width: 520, height: 540 };

export const PREVIEW_GEOMETRY: Record<PreviewKind, PreviewGeometry> = {
  web: { frame: 720, width: 1120, height: 700 },
  desktop: { frame: 720, width: 1120, height: 700 },
  chrome: { frame: 720, width: 1120, height: 700 },
  panel: { frame: 400, width: 400, height: 640 },
  editor: { frame: 720, width: 1120, height: 700 },
  terminal: { frame: 640, width: 880, height: 550 },
  phone: { frame: 270, width: 390, height: 844 },
  closeup: { frame: 720, width: 720, height: 400 },
  step: STEP_GEOMETRY,
  'step-wide': {
    frame: STEP_GEOMETRY.frame,
    width: WIDE_STEP_WIDTH,
    height: Math.round((STEP_GEOMETRY.height * WIDE_STEP_WIDTH) / STEP_GEOMETRY.width),
    contentScale: 0.85,
  },
};

export function PreviewRoot({
  kind,
  label,
  className,
  scene,
  operable = false,
  children,
}: {
  kind: PreviewKind;
  label: string;
  className?: string;
  scene?: string;
  /** Set when the window holds controls a visitor can use; the parts that are only drawn stay hidden. */
  operable?: boolean;
  children: ReactNode;
}) {
  const geometry = PREVIEW_GEOMETRY[kind];
  const style = {
    '--dev-w': geometry.frame,
    '--dev-h': Math.round((geometry.frame * geometry.height) / geometry.width),
    '--app-w': geometry.width,
    '--app-h': geometry.height,
    '--app-content-w': APP_CONTENT_WIDTH,
    '--app-content-scale': geometry.contentScale ?? 1,
  } as CSSProperties;
  return (
    <figure
      className={['agi-dev', `agi-dev--${kind}`, 'agi-app', `agi-app--${kind}`, className]
        .filter(Boolean)
        .join(' ')}
      style={style}
      data-device={kind}
      data-scene={scene}
      data-geometry={`${geometry.width}x${geometry.height}`}
      aria-label={label}
    >
      <div className="agi-app-window" aria-hidden={operable ? undefined : true}>
        {children}
      </div>
    </figure>
  );
}

export function TrafficLights() {
  return (
    <span className="agi-app-lights">
      <i />
      <i />
      <i />
    </span>
  );
}

const SIDEBAR_DESTINATIONS = APP_NAV_DESTINATIONS.filter(
  (item) =>
    !item.onSwitch && !item.adminOnly && !item.requiresHealthSpace && (!item.feature || !item.more),
);
const SIDEBAR_PERSON = { name: 'Maya Lind', plan: 'Premium' } as const;
const { newChatAction, navMore } = englishResources.chat.sidebar;

function SidebarRow({
  label,
  icon: Icon,
  active = false,
  children,
}: {
  label: string;
  icon: ElementType<{ className?: string }>;
  active?: boolean;
  children?: ReactNode;
}) {
  return (
    <span className="agi-app-navrow" data-active={active || undefined}>
      <Icon className="agi-app-icon" />
      {label}
      {children}
    </span>
  );
}

export function AppSidebar({
  chats,
  macChrome = false,
  activeId,
  sessionActive = true,
}: {
  chats: readonly string[];
  macChrome?: boolean;
  activeId?: string;
  sessionActive?: boolean;
}) {
  return (
    <aside className="agi-app-side">
      <div className="agi-app-brand">
        {macChrome ? <TrafficLights /> : null}
        <PanelLeft className="agi-app-icon" />
        {macChrome ? (
          <>
            <ArrowLeft className="agi-app-icon" />
            <ArrowRight className="agi-app-icon agi-app-faded" />
          </>
        ) : (
          <b>AGI</b>
        )}
        <span className="agi-app-surfaces agi-app-end">
          <span data-on="true">
            <House className="agi-app-icon" />
          </span>
          <span>
            <Code2 className="agi-app-icon" />
          </span>
        </span>
      </div>
      <nav className="agi-app-nav">
        <SidebarRow label={newChatAction} icon={SquarePen} />
        <SidebarRow label={englishResources.common.search} icon={Search} />
        {SIDEBAR_DESTINATIONS.filter((item) => !item.more || item.id === activeId).map((item) => (
          <SidebarRow
            key={item.id}
            label={item.label}
            icon={item.icon}
            active={item.id === activeId}
          />
        ))}
        <SidebarRow label={navMore} icon={MoreHorizontal}>
          <ChevronRight className="agi-app-icon agi-app-end agi-app-quiet" />
        </SidebarRow>
      </nav>
      <div className="agi-app-chats">
        <span className="agi-app-section">Recents</span>
        {chats.map((title, index) => (
          <span
            key={title}
            className="agi-app-session"
            data-active={(sessionActive && index === 0 && activeId === undefined) || undefined}
          >
            {title}
          </span>
        ))}
        <span className="agi-app-session agi-app-quiet">View all</span>
      </div>
      <div className="agi-app-person">
        <span className="agi-app-initial">{SIDEBAR_PERSON.name.slice(0, 1)}</span>
        {SIDEBAR_PERSON.name}
        <span className="agi-app-quiet">{SIDEBAR_PERSON.plan}</span>
        <i className="agi-app-ring agi-app-end" />
      </div>
    </aside>
  );
}

export function PreviewMarker({
  n,
  block = false,
  children,
}: {
  n: number;
  block?: boolean;
  children: ReactNode;
}) {
  return (
    <span className="agi-app-marked" data-block={block || undefined}>
      {children}
      <i className="agi-app-marker">{n}</i>
    </span>
  );
}

function Marked({ n, children }: { n?: number; children: ReactNode }) {
  return n === undefined ? <>{children}</> : <PreviewMarker n={n}>{children}</PreviewMarker>;
}

/** The first row of an open chat: its name on the left, three quiet buttons on the right. */
function AppHeader({ title }: { title: string | undefined }) {
  return (
    <div className="agi-app-header">
      <b>{title}</b>
      <MoreHorizontal className="agi-app-icon" />
      <Share2 className="agi-app-icon agi-app-end" />
      <LayoutList className="agi-app-icon" />
      <PanelRight className="agi-app-icon" />
    </div>
  );
}

export function ReplyActions({ markMore }: { markMore?: number }) {
  return (
    <span className="agi-app-actions">
      <Copy className="agi-app-icon" />
      <ThumbsUp className="agi-app-icon" />
      <ThumbsDown className="agi-app-icon" />
      <RefreshCw className="agi-app-icon" />
      <Marked n={markMore}>
        <MoreHorizontal className="agi-app-icon" />
      </Marked>
    </span>
  );
}

export function ComposerStop() {
  return (
    <span className="agi-app-send agi-app-stop">
      <Square className="agi-app-icon agi-app-stop-glyph" />
    </span>
  );
}

const PERMISSION = toolApprovalPolicyOption(DEFAULT_TOOL_APPROVAL_POLICY).shortLabel;

/** The message box with the row under it: one row at rest, two on the start page or with text. */
export function AppComposer({
  placeholder,
  draft,
  markModel,
  turnActive = false,
  startPage = false,
  children,
}: {
  placeholder?: string;
  draft?: string;
  markModel?: number;
  turnActive?: boolean;
  startPage?: boolean;
  children?: ReactNode;
}) {
  const shownPlaceholder =
    placeholder ??
    (turnActive ? WEB_COMPOSER_PLACEHOLDER.turnActive : WEB_COMPOSER_PLACEHOLDER.thread);
  const field = draft ? (
    <span className="agi-app-draft">{draft}</span>
  ) : (
    <span className="agi-app-placeholder">{shownPlaceholder}</span>
  );
  const stacked = Boolean(draft) || startPage || Boolean(children);
  return (
    <div className="agi-app-box">
      <div className="agi-app-composer" data-rest={stacked ? undefined : 'true'}>
        {stacked ? field : null}
        <div className="agi-app-composer-row">
          <div className="agi-app-composer-modes">
            <Plus className="agi-app-icon" />
            {children}
            {stacked ? null : field}
          </div>
          <div className="agi-app-composer-controls">
            <Mic className="agi-app-icon" />
            {turnActive ? (
              <ComposerStop />
            ) : draft ? (
              <span className="agi-app-send" data-send="true">
                <ArrowUp className="agi-app-icon" />
              </span>
            ) : (
              <AudioLines className="agi-app-icon" />
            )}
          </div>
        </div>
      </div>
      <div className="agi-app-under">
        {startPage ? (
          <span className="agi-app-under-item">
            <FolderOpen className="agi-app-icon" />
            Project
          </span>
        ) : (
          <span className="agi-app-under-item">{englishResources.chat.composer.mistakes}</span>
        )}
        <span className="agi-app-under-end">
          <Marked n={markModel}>
            <span className="agi-app-model">Auto</span>
          </Marked>
          <span>{PERMISSION}</span>
        </span>
      </div>
    </div>
  );
}

export const WEB_CHATS = ['EU AI Act duties', 'Onboarding email', 'Pricing page copy'];
const WEB_TABLE = [
  ['Risk management', 'Required', 'Not required'],
  ['Human oversight', 'Design for it', 'Operate it'],
  ['Logging', 'Enable it', 'Keep six months'],
] as const;

export function WebThread() {
  return (
    <div className="agi-app-thread">
      <p className="agi-app-user">Compare the EU AI Act duties for providers versus deployers.</p>
      <div className="agi-app-reply">
        <span className="agi-app-toolline">
          Searched the web
          <ChevronRight className="agi-app-icon" />
        </span>
        <p>Providers build for each duty and deployers operate it. Side by side:</p>
        <div className="agi-app-table">
          <span className="agi-app-th">Duty</span>
          <span className="agi-app-th">Provider</span>
          <span className="agi-app-th">Deployer</span>
          {WEB_TABLE.flatMap((row) => row.map((cell) => <span key={row[0] + cell}>{cell}</span>))}
        </div>
        <ReplyActions />
      </div>
    </div>
  );
}

const DESKTOP_CHATS = ['Release notes', 'Quarterly notes', 'Project checklist'];

function DesktopThread() {
  return (
    <div className="agi-app-thread">
      <p className="agi-app-user">Draft a release note from these notes.</p>
      <div className="agi-app-reply">
        <p className="agi-app-heading">Release notes</p>
        <p>Here is a first draft to edit. I kept to what the notes say:</p>
        <ul className="agi-app-list">
          <li>Review the launch checklist before the update goes out.</li>
          <li>Record the open questions so nothing is lost.</li>
          <li>Plan the next update once those are answered.</li>
        </ul>
        <ReplyActions />
      </div>
    </div>
  );
}

function AppShell({
  kind,
  label,
  className,
  chats,
  view,
  children,
}: {
  kind: 'web' | 'desktop';
  label: string;
  className?: string;
  chats: readonly string[];
  view: AppPreviewView;
  children: ReactNode;
}) {
  const macChrome = kind === 'desktop';
  return (
    <PreviewRoot kind={kind} label={label} className={className}>
      {macChrome ? (
        <div className="agi-app-titlebar">
          <TrafficLights />
        </div>
      ) : (
        <div className="agi-app-chrome">
          <TrafficLights />
          <span className="agi-app-url">agiworkforce.com/chat</span>
        </div>
      )}
      <div className="agi-app-shell">
        <AppSidebar chats={chats} macChrome={macChrome} sessionActive={view === 'thread'} />
        <div className="agi-app-main" data-view={view}>
          {view === 'new-chat' ? (
            <NewChatGreeting />
          ) : (
            <>
              <AppHeader title={chats[0]} />
              {children}
            </>
          )}
          <AppComposer
            startPage={view === 'new-chat'}
            placeholder={
              view === 'new-chat' ? WEB_COMPOSER_PLACEHOLDER.empty : WEB_COMPOSER_PLACEHOLDER.thread
            }
          />
        </div>
      </div>
    </PreviewRoot>
  );
}

export function WebAppPreview({
  className,
  view = 'thread',
}: {
  className?: string;
  view?: AppPreviewView;
}) {
  return (
    <AppShell
      kind="web"
      label={`Authored example of the ${PRODUCT_NAMES.chat} interface`}
      className={className}
      chats={WEB_CHATS}
      view={view}
    >
      <WebThread />
    </AppShell>
  );
}

export function DesktopAppPreview({
  className,
  view = 'thread',
}: {
  className?: string;
  view?: AppPreviewView;
}) {
  return (
    <AppShell
      kind="desktop"
      label={`Authored example of the ${PRODUCT_NAMES.desktop} app window`}
      className={className}
      chats={DESKTOP_CHATS}
      view={view}
    >
      <DesktopThread />
    </AppShell>
  );
}

function SidePanel() {
  return (
    <div className="agi-app-panel">
      <div className="agi-app-panel-head">
        <Clock className="agi-app-icon" />
        <FilePen className="agi-app-icon" />
        <MoreVertical className="agi-app-icon" />
      </div>
      <div className="agi-app-panel-empty">
        <AgiMark className="agi-app-panel-mark" />
      </div>
      <div className="agi-app-panel-composer">
        <span className="agi-app-panel-placeholder">How can I help you today?</span>
        <div className="agi-app-panel-bar">
          <Plus className="agi-app-icon agi-app-icon--lg" />
          <span className="agi-app-panel-chip">
            <Shield className="agi-app-icon agi-app-icon--sm" />
            Ask first
          </span>
          <span className="agi-app-panel-model agi-app-end">
            <AgiMark className="agi-app-mark agi-app-mark--sm" />
            Auto
            <ChevronDown className="agi-app-icon agi-app-icon--sm" />
          </span>
          <Mic className="agi-app-icon" />
        </div>
      </div>
    </div>
  );
}

const PAGE_LINES = [94, 88, 97, 82, 91, 0, 89, 76, 93, 85, 0, 92, 86, 78, 90];

export function ChromeAppPreview({ className }: { className?: string }) {
  return (
    <PreviewRoot
      kind="chrome"
      label="Authored example of the AGI side panel in Chrome"
      className={className}
    >
      <div className="agi-app-tabstrip">
        <TrafficLights />
        <span className="agi-app-tab">
          <FileText className="agi-app-icon agi-app-icon--sm" />
          Q3 Strategy
        </span>
        <Plus className="agi-app-icon agi-app-quiet" />
      </div>
      <div className="agi-app-toolbar">
        <ArrowLeft className="agi-app-icon" />
        <ArrowRight className="agi-app-icon agi-app-quiet" />
        <RotateCw className="agi-app-icon" />
        <span className="agi-app-omnibox">
          <Lock className="agi-app-icon agi-app-icon--sm" />
          docs.example.com/q3-strategy
        </span>
        <AgiMark className="agi-app-mark" />
        <PanelRight className="agi-app-icon" />
      </div>
      <div className="agi-app-browser">
        <div className="agi-app-page">
          <span className="agi-app-page-title">Q3 Strategy</span>
          {PAGE_LINES.map((width, index) =>
            width ? <i key={index} style={{ inlineSize: `${width}%` }} /> : <b key={index} />,
          )}
        </div>
        <SidePanel />
      </div>
    </PreviewRoot>
  );
}

export function SidePanelPreview({ className }: { className?: string }) {
  return (
    <PreviewRoot
      kind="panel"
      label="Authored example of the AGI Chrome side panel"
      className={className}
    >
      <SidePanel />
    </PreviewRoot>
  );
}

type CodeToken = readonly [text: string, kind?: 'keyword' | 'function' | 'type' | 'string'];

const EDITOR_CODE: ReadonlyArray<{
  line: string;
  change?: 'add' | 'remove';
  tokens: readonly CodeToken[];
}> = [
  {
    line: '1',
    tokens: [
      ['export function', 'keyword'],
      [' greet', 'function'],
      ['(name: '],
      ['string', 'type'],
      ['): '],
      ['string', 'type'],
      [' {'],
    ],
  },
  {
    line: '2',
    change: 'remove',
    tokens: [['  return', 'keyword'], [' `Hello, ${name}`', 'string'], [';']],
  },
  {
    line: '2',
    change: 'add',
    tokens: [['  const', 'keyword'], [' trimmed = name.'], ['trim', 'function'], ['();']],
  },
  {
    line: '3',
    change: 'add',
    tokens: [
      ['  return', 'keyword'],
      [' trimmed ? '],
      ['`Hello, ${trimmed}`', 'string'],
      [' : '],
      ["'Hello'", 'string'],
      [';'],
    ],
  },
  { line: '4', tokens: [['}']] },
];

const EDITOR_FILE = 'example.ts';
const EDITOR_CHANGE = {
  file: EDITOR_FILE,
  folder: 'src',
  rows: EDITOR_CODE.flatMap(({ line, change, tokens }) =>
    change === undefined
      ? []
      : [{ line: Number(line), kind: change, text: tokens.map(([text]) => text).join('') }],
  ),
};

export function EditorAppPreview({ className }: { className?: string }) {
  return (
    <PreviewRoot
      kind="editor"
      label={`Authored example of ${PRODUCT_NAMES.code} for VS Code`}
      className={className}
    >
      <div className="agi-app-titlebar agi-app-titlebar--editor">
        <TrafficLights />
        <span className="agi-app-command">
          <Search className="agi-app-icon agi-app-icon--sm" />
          workspace
        </span>
        <PanelRight className="agi-app-icon agi-app-quiet" />
      </div>
      <div className="agi-app-editor">
        <div className="agi-app-activity">
          <Files className="agi-app-icon agi-app-icon--lg" />
          <Search className="agi-app-icon agi-app-icon--lg" />
          <GitBranch className="agi-app-icon agi-app-icon--lg" />
          <Play className="agi-app-icon agi-app-icon--lg" />
          <Blocks className="agi-app-icon agi-app-icon--lg" />
          <span className="agi-app-activity-on">
            <AgiMark className="agi-app-mark" />
          </span>
        </div>
        <EditorPanel change={EDITOR_CHANGE}>
          <p className="agi-app-view-user">Add a fallback for an empty name.</p>
          <p>I will trim the name and greet without it when nothing is left.</p>
        </EditorPanel>
        <div className="agi-app-code">
          <div className="agi-app-code-tabs">
            <span data-active="true">
              <FileText className="agi-app-icon agi-app-icon--sm" />
              {proposedTab(EDITOR_FILE)}
            </span>
          </div>
          <span className="agi-app-crumbs">
            src
            <ChevronRight className="agi-app-icon agi-app-icon--sm" />
            {EDITOR_FILE}
            <ChevronRight className="agi-app-icon agi-app-icon--sm" />
            greet
          </span>
          <div className="agi-app-code-lines">
            {EDITOR_CODE.map((row) => (
              <span
                key={row.line + (row.change ?? '')}
                className="agi-app-code-row"
                data-change={row.change}
              >
                <i>{row.line}</i>
                <b>{row.change === 'add' ? '+' : row.change === 'remove' ? '-' : ''}</b>
                <span>
                  {row.tokens.map(([text, kind], position) => (
                    <span key={`${position}${text}`} data-token={kind}>
                      {text}
                    </span>
                  ))}
                </span>
              </span>
            ))}
          </div>
        </div>
      </div>
      <div className="agi-app-statusbar">
        <span>
          <GitBranch className="agi-app-icon agi-app-icon--sm" />
          main
        </span>
        <span className="agi-app-end">Ln 3, Col 12</span>
        <span>Spaces: 2</span>
        <span>UTF-8</span>
        <span>TypeScript</span>
        <span>
          <AgiMark className="agi-app-mark agi-app-mark--sm" />
        </span>
      </div>
    </PreviewRoot>
  );
}

export type TerminalRouteMode = 'local' | 'byok' | 'managed';

const TERMINAL_ACCESS: Record<TerminalRouteMode, string> = {
  local: 'Local',
  byok: 'Your key',
  managed: 'AGI Cloud',
};

const TERMINAL_CHOICES = ['y Yes', 'n No', 's Allow Session', 'a Always allow'];

export type TerminalView = 'approval' | 'changes';

type TerminalChangeKind = 'meta' | 'file' | 'hunk' | 'add' | 'remove';

const TERMINAL_CHANGES_TITLE = 'Workspace · changes since the last commit';

const TERMINAL_CHANGES: ReadonlyArray<{ text: string; kind?: TerminalChangeKind }> = [
  { text: 'Changes since the last commit (1 file changed, +2 -1):' },
  { text: '  M  src/greet.ts  +2 -1' },
  { text: ' ' },
  { text: 'diff --git a/src/greet.ts b/src/greet.ts', kind: 'meta' },
  { text: '--- a/src/greet.ts', kind: 'file' },
  { text: '+++ b/src/greet.ts', kind: 'file' },
  { text: '@@ -1,3 +1,4 @@', kind: 'hunk' },
  { text: ' export function greet(name: string): string {' },
  { text: '-  return `Hello, ${name}`;', kind: 'remove' },
  { text: '+  const trimmed = name.trim();', kind: 'add' },
  { text: "+  return trimmed ? `Hello, ${trimmed}` : 'Hello';", kind: 'add' },
  { text: ' }' },
];

export function TerminalAppPreview({
  className,
  routeMode = 'local',
  view = 'approval',
}: {
  className?: string;
  routeMode?: TerminalRouteMode;
  view?: TerminalView;
}) {
  const provider = routeMode === 'local' ? CLI_LOCAL_RUNTIMES.names[0] : undefined;
  return (
    <PreviewRoot
      kind="terminal"
      label={`Authored example of the ${PRODUCT_NAMES.cli} in a terminal`}
      className={className}
    >
      <div className="agi-app-titlebar agi-app-titlebar--terminal">
        <TrafficLights />
        <span className="agi-app-titletext">agi</span>
      </div>
      <div className="agi-app-tui" data-access={routeMode}>
        <div className="agi-app-tui-head">
          <AgiMark className="agi-app-mark" />
          <span>Auto</span>
          {provider ? <em>{provider}</em> : null}
          <span>main</span>
        </div>
        {view === 'changes' ? (
          <div className="agi-app-tui-box agi-app-tui-changes" data-title={TERMINAL_CHANGES_TITLE}>
            {TERMINAL_CHANGES.map((line, index) => (
              <span key={`${index}-${line.text}`} data-diff={line.kind}>
                {line.text}
              </span>
            ))}
          </div>
        ) : (
          <div className="agi-app-tui-box" data-title="Tool Approval">
            <span>Allow write_file to modify:</span>
            <span>
              file.txt <i>(+1 / -1 lines)</i>
            </span>
            <span data-diff="remove">- alpha</span>
            <span data-diff="add">+ beta</span>
            <span className="agi-app-tui-choices">
              {TERMINAL_CHOICES.map((choice, index) => (
                <span key={choice} data-on={index === 0 || undefined}>
                  [ {choice} ]
                </span>
              ))}
            </span>
            <i>←/→ move Enter confirm Tab note Esc = No</i>
          </div>
        )}
        <div className="agi-app-tui-box agi-app-tui-input" data-title="Default">
          <span>
            <b>&gt;</b> <i>Message… / for commands</i>
          </span>
        </div>
        <div className="agi-app-tui-status">
          <span>Default</span>
          <em>◉ {TERMINAL_ACCESS[routeMode]}</em>
          <span>
            ctx <u>[█░░░░░░░]</u> 12%
          </span>
          <i>/: commands</i>
          <i>Esc: quit</i>
          <i>Shift+Tab: mode</i>
        </div>
      </div>
    </PreviewRoot>
  );
}

const DRAWER_DESTINATIONS = [
  ['Chats', MessageSquare],
  ['Projects', FolderOpen],
  ['Library', BookImage],
  ['Remote', MonitorSmartphone],
] as const;

const DRAWER_RECENTS = ['Launch demo notes', 'Trip packing list', 'Weekly plan'];

const DRAWER_FOOTER = [
  ['Settings', Settings],
  ['Notifications', Bell],
  ['Help & About', HelpCircle],
] as const;

export function PhoneAppPreview({
  className,
  label = `Authored example of the ${PRODUCT_NAMES.mobile} chat screen`,
  drawerOpen = false,
  mode = 'local',
  children,
}: {
  className?: string;
  label?: string;
  drawerOpen?: boolean;
  mode?: 'local' | 'cloud';
  /** Something the app shows over the screen, such as a question. */
  children?: ReactNode;
}) {
  return (
    <PreviewRoot kind="phone" label={label} className={className}>
      <div className="agi-app-phone-status">
        <span>9:41</span>
        <span className="agi-app-phone-island" />
        <span className="agi-app-phone-signal">
          <Signal className="agi-app-icon" />
          <Wifi className="agi-app-icon" />
          <BatteryFull className="agi-app-icon agi-app-icon--lg" />
        </span>
      </div>
      <div className="agi-app-phone-head">
        <Menu className="agi-app-icon agi-app-icon--xl" />
        <AgiMark className="agi-app-mark agi-app-phone-title" />
        <span className="agi-app-phone-compose agi-app-end">
          <SquarePen className="agi-app-icon agi-app-icon--lg" />
        </span>
      </div>
      <div className="agi-app-phone-body">
        <span className="agi-app-phone-mode">
          <span data-on={mode === 'local' ? 'true' : undefined}>
            <Cpu className="agi-app-icon" />
            Local
          </span>
          <span data-on={mode === 'cloud' ? 'true' : undefined}>
            <Cloud className="agi-app-icon" />
            Cloud
          </span>
        </span>
        <span className="agi-app-phone-heading">{PHONE_GREETING}</span>
      </div>
      <div className="agi-app-phone-composer">
        <span className="agi-app-phone-placeholder">Type or hold to talk</span>
        <div className="agi-app-phone-composer-row">
          <Plus className="agi-app-icon agi-app-icon--xl" />
          <span className="agi-app-phone-model">
            <AgiMark className="agi-app-mark" />
            Auto
            <ChevronDown className="agi-app-icon agi-app-icon--sm" />
          </span>
          <Mic className="agi-app-icon agi-app-icon--xl agi-app-end" />
          <span className="agi-app-phone-send">
            <Send className="agi-app-icon agi-app-icon--lg" />
          </span>
        </div>
      </div>
      {drawerOpen ? <PhoneDrawer /> : null}
      {children}
    </PreviewRoot>
  );
}

function PhoneDrawer() {
  return (
    <>
      <span className="agi-app-phone-scrim" />
      <div className="agi-app-drawer">
        <div className="agi-app-drawer-head">
          <AgiMark className="agi-app-mark agi-app-drawer-brand" />
          <span className="agi-app-drawer-btn">
            <Search className="agi-app-icon agi-app-icon--lg" />
          </span>
          <span className="agi-app-drawer-btn">
            <SquarePen className="agi-app-icon agi-app-icon--lg" />
          </span>
          <span className="agi-app-drawer-btn">
            <UserCircle className="agi-app-icon agi-app-icon--lg" />
          </span>
        </div>
        <div className="agi-app-drawer-rows">
          {DRAWER_DESTINATIONS.map(([label, Icon], index) => (
            <span key={label} className="agi-app-drawer-row" data-active={index === 0 || undefined}>
              <Icon className="agi-app-icon agi-app-icon--lg" />
              {label}
            </span>
          ))}
        </div>
        <div className="agi-app-drawer-rows">
          <span className="agi-app-drawer-section">Recents</span>
          {DRAWER_RECENTS.map((title) => (
            <span key={title} className="agi-app-drawer-row">
              {title}
            </span>
          ))}
          <span className="agi-app-drawer-row agi-app-quiet">
            See all chats
            <ChevronRight className="agi-app-icon agi-app-end" />
          </span>
        </div>
        <div className="agi-app-drawer-rows agi-app-drawer-foot">
          {DRAWER_FOOTER.map(([label, Icon]) => (
            <span key={label} className="agi-app-drawer-row">
              <Icon className="agi-app-icon agi-app-icon--lg" />
              {label}
            </span>
          ))}
        </div>
      </div>
    </>
  );
}
