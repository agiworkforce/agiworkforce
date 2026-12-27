import { vi } from 'vitest';

class MockSecretStorage {
  private _store = new Map<string, string>();

  async get(key: string): Promise<string | undefined> {
    return this._store.get(key);
  }

  async store(key: string, value: string): Promise<void> {
    this._store.set(key, value);
  }

  async delete(key: string): Promise<void> {
    this._store.delete(key);
  }

  onDidChange = vi.fn();
}

class EventEmitter<T> {
  private _listeners: Array<(e: T) => void> = [];

  event = (listener: (e: T) => void): Disposable => {
    this._listeners.push(listener);
    return new Disposable(() => {
      this._listeners = this._listeners.filter((l) => l !== listener);
    });
  };

  fire(data: T): void {
    for (const listener of this._listeners) {
      listener(data);
    }
  }

  dispose(): void {
    this._listeners = [];
  }
}

class Disposable {
  constructor(private readonly _fn: () => void = () => {}) {}

  dispose(): void {
    this._fn();
  }

  static from(...disposables: Disposable[]): Disposable {
    return new Disposable(() => {
      for (const d of disposables) {
        d.dispose();
      }
    });
  }
}

class Uri {
  static file(path: string): Uri {
    return new Uri('file', '', path, '', '');
  }

  static joinPath(base: Uri, ...parts: string[]): Uri {
    const joined = [base.fsPath, ...parts].join('/').replace(/\/+/g, '/');
    return Uri.file(joined);
  }

  static parse(value: string): Uri {
    const parts =
      /^([A-Za-z][A-Za-z0-9+.-]*):(?:\/\/([^/?#]*))?([^?#]*)(?:\?([^#]*))?(?:#(.*))?$/.exec(value);
    if (parts === null) return new Uri('file', '', value, '', '');
    return new Uri(
      parts[1] ?? 'file',
      parts[2] ?? '',
      parts[3] ?? '',
      parts[4] ?? '',
      parts[5] ?? '',
    );
  }

  constructor(
    public readonly scheme: string,
    public readonly authority: string,
    public readonly path: string,
    public readonly query: string,
    public readonly fragment: string,
  ) {}

  get fsPath(): string {
    return this.path;
  }

  with(
    change: Partial<{
      scheme: string;
      authority: string;
      path: string;
      query: string;
      fragment: string;
    }>,
  ): Uri {
    return new Uri(
      change.scheme ?? this.scheme,
      change.authority ?? this.authority,
      change.path ?? this.path,
      change.query ?? this.query,
      change.fragment ?? this.fragment,
    );
  }

  toString(): string {
    return `${this.scheme}://${this.authority}${this.path}${this.query ? '?' + this.query : ''}`;
  }
}

class Position {
  constructor(
    public readonly line: number,
    public readonly character: number,
  ) {}
}

class Range {
  constructor(
    public readonly start: Position | number,
    public readonly startCharacter?: number | Position,
    public readonly end?: Position | number,
    public readonly endCharacter?: number,
  ) {
    if (
      typeof start === 'number' &&
      typeof startCharacter === 'number' &&
      typeof end === 'number' &&
      typeof endCharacter === 'number'
    ) {
      this.start = new Position(start, startCharacter);
      this.end = new Position(end, endCharacter);
    } else if (start instanceof Position && startCharacter instanceof Position) {
      this.end = startCharacter;
    }
  }

  get isEmpty(): boolean {
    const s = this.start as Position;
    const e = this.end as Position;
    return s.line === e.line && s.character === e.character;
  }
}

class CodeLens {
  constructor(
    public readonly range: Range,
    public readonly command?: {
      title: string;
      command: string;
      tooltip?: string;
      arguments?: unknown[];
    },
  ) {}
}

class InlineCompletionItem {
  constructor(
    public readonly insertText: string,
    public readonly range?: Range,
  ) {}
}

class CodeAction {
  command?: { command: string; title: string; arguments?: unknown[] };
  diagnostics?: unknown[];
  isPreferred?: boolean;
  edit?: unknown;

  constructor(
    public readonly title: string,
    public readonly kind?: { value: string },
  ) {}
}

class Diagnostic {
  source?: string;

  constructor(
    public readonly range: Range,
    public readonly message: string,
    public readonly severity?: number,
  ) {}
}

class Hover {
  constructor(
    public readonly contents: MarkdownString | string,
    public readonly range?: Range,
  ) {}
}

class Selection extends Range {
  get active(): Position {
    return this.end as Position;
  }

  get anchor(): Position {
    return this.start as Position;
  }

  get isEmpty(): boolean {
    const s = this.start as Position;
    const e = this.end as Position;
    return s.line === e.line && s.character === e.character;
  }
}

class TreeItem {
  id?: string;
  description?: string;
  tooltip?: string;
  iconPath?: unknown;
  contextValue?: string;
  command?: unknown;
  accessibilityInformation?: { label: string; role?: string };

  constructor(
    public label: string,
    public collapsibleState?: number,
  ) {}
}

class ThemeIcon {
  constructor(public readonly id: string) {}
}

export class MockQuickPick<T> {
  title = '';
  placeholder = '';
  busy = false;
  matchOnDescription = false;
  matchOnDetail = false;
  items: T[] = [];
  selectedItems: T[] = [];
  buttons: unknown[] = [];
  shown = false;
  disposed = false;
  private readonly handlers = new Map<string, (value: never) => void>();

  onDidHide = (handler: () => void): { dispose(): void } => this.on('hide', handler);
  onDidAccept = (handler: () => void): { dispose(): void } => this.on('accept', handler);
  onDidTriggerButton = (handler: (button: unknown) => void): { dispose(): void } =>
    this.on('button', handler);
  onDidTriggerItemButton = (handler: (event: unknown) => void): { dispose(): void } =>
    this.on('itemButton', handler);

  private on(name: string, handler: (value: never) => void): { dispose(): void } {
    this.handlers.set(name, handler);
    return { dispose: () => this.handlers.delete(name) };
  }

  fire(name: 'hide' | 'accept' | 'button' | 'itemButton', value?: unknown): void {
    this.handlers.get(name)?.(value as never);
  }

  show(): void {
    this.shown = true;
  }

  hide(): void {
    this.shown = false;
    this.fire('hide');
  }

  dispose(): void {
    this.disposed = true;
  }
}

export const createdQuickPicks: MockQuickPick<unknown>[] = [];

class ThemeColor {
  constructor(public readonly id: string) {}
}

class CancellationTokenSource {
  private _cancelled = false;
  private _emitter = new EventEmitter<void>();

  token = {
    isCancellationRequested: false,
    onCancellationRequested: (listener: () => void) => this._emitter.event(listener),
  };

  cancel(): void {
    if (!this._cancelled) {
      this._cancelled = true;
      this.token.isCancellationRequested = true;
      this._emitter.fire();
    }
  }

  dispose(): void {
    this._emitter.dispose();
  }
}

class WorkspaceEdit {
  private _edits: Array<{
    type: string;
    uri: Uri;
    content?: string;
    range?: Range;
    newText?: string;
  }> = [];

  createFile(uri: Uri, options?: unknown): void {
    this._edits.push({ type: 'createFile', uri });
  }

  insert(uri: Uri, position: Position, newText: string): void {
    this._edits.push({ type: 'insert', uri, newText });
  }

  replace(uri: Uri, range: Range, newText: string): void {
    this._edits.push({ type: 'replace', uri, range, newText });
  }

  entries(): Array<[Uri, Array<{ range: Range; newText: string }>]> {
    const grouped = new Map<string, [Uri, Array<{ range: Range; newText: string }>]>();
    for (const edit of this._edits) {
      if (edit.type !== 'replace' || !edit.range || edit.newText === undefined) continue;
      const entry = grouped.get(edit.uri.toString()) ?? [edit.uri, []];
      entry[1].push({ range: edit.range, newText: edit.newText });
      grouped.set(edit.uri.toString(), entry);
    }
    return [...grouped.values()];
  }

  deleteFile(uri: Uri): void {
    this._edits.push({ type: 'deleteFile', uri });
  }
}

class MockStatusBarItem {
  text = '';
  tooltip = '';
  command: string | undefined;
  backgroundColor: ThemeColor | undefined;

  show = vi.fn();
  hide = vi.fn();
  dispose = vi.fn();
}

class MockExtensionContext {
  subscriptions: Disposable[] = [];
  secrets = new MockSecretStorage();
  extensionUri = Uri.file('/mock/extension');
  private _globalState = new Map<string, unknown>();
  private _workspaceState = new Map<string, unknown>();

  globalState = {
    get: <T>(key: string, defaultValue?: T): T | undefined =>
      (this._globalState.get(key) ?? defaultValue) as T | undefined,
    update: async (key: string, value: unknown): Promise<void> => {
      this._globalState.set(key, value);
    },
    keys: (): readonly string[] => [...this._globalState.keys()],
    setKeysForSync: vi.fn(),
  };

  workspaceState = {
    get: <T>(key: string, defaultValue?: T): T | undefined =>
      (this._workspaceState.get(key) ?? defaultValue) as T | undefined,
    update: async (key: string, value: unknown): Promise<void> => {
      this._workspaceState.set(key, value);
    },
    keys: (): readonly string[] => [...this._workspaceState.keys()],
  };
}

class MockTelemetryLogger {
  logUsage = vi.fn();
  logError = vi.fn();
  dispose = vi.fn();
}

class MockTextDocument {
  constructor(
    public readonly content: string = '',
    public readonly languageId: string = 'plaintext',
    public readonly uri: Uri = Uri.file('/mock/file.txt'),
  ) {}

  getText(_range?: Range): string {
    return this.content;
  }

  positionAt(offset: number): Position {
    let line = 0;
    let char = 0;
    for (let i = 0; i < Math.min(offset, this.content.length); i++) {
      if (this.content[i] === '\n') {
        line++;
        char = 0;
      } else {
        char++;
      }
    }
    return new Position(line, char);
  }

  get lineCount(): number {
    return this.content.split('\n').length;
  }

  get fileName(): string {
    return this.uri.fsPath;
  }

  lineAt(line: number): { text: string; range: Range } {
    const lines = this.content.split('\n');
    const text = lines[line] ?? '';
    return {
      text,
      range: new Range(line, 0, line, text.length),
    };
  }
}

class MockWebview {
  html = '';
  options: unknown = {};
  cspSource = 'https://mock.csp.source';
  private _messageEmitter = new EventEmitter<unknown>();

  onDidReceiveMessage = this._messageEmitter.event;
  postMessage = vi.fn().mockResolvedValue(true);

  asWebviewUri(uri: Uri): Uri {
    return uri;
  }
}

class MarkdownString {
  isTrusted?: boolean;
  supportThemeIcons?: boolean;

  constructor(public value: string = '') {}

  appendMarkdown(text: string): this {
    this.value += text;
    return this;
  }

  appendText(text: string): this {
    this.value += text;
    return this;
  }

  appendCodeblock(code: string, language?: string): this {
    this.value += `\`\`\`${language ?? ''}\n${code}\n\`\`\``;
    return this;
  }
}

class ChatRequestTurn {
  constructor(
    public readonly prompt: string,
    public readonly command?: string,
  ) {}
}

class ChatResponseTurn {
  constructor(
    public readonly response: unknown[] = [],
    public readonly result: { metadata?: Record<string, unknown> } = {},
  ) {}
}

class ChatResponseMarkdownPart {
  constructor(public readonly value: string | { value: string }) {}
}

class LanguageModelChatMessage {
  static User(content: string): LanguageModelChatMessage {
    return new LanguageModelChatMessage('user', content);
  }

  static Assistant(content: string): LanguageModelChatMessage {
    return new LanguageModelChatMessage('assistant', content);
  }

  constructor(
    public readonly role: string,
    public readonly content: string,
  ) {}
}

// ─── Exported vscode namespace ────────────────────────────────────────────────

export const window = {
  state: { focused: true, active: true },
  onDidChangeWindowState: vi.fn(() => new Disposable(() => undefined)),
  activeTextEditor: undefined as unknown,
  visibleTextEditors: [] as unknown[],
  showInformationMessage: vi.fn().mockResolvedValue(undefined),
  showWarningMessage: vi.fn().mockResolvedValue(undefined),
  showErrorMessage: vi.fn().mockResolvedValue(undefined),
  showInputBox: vi.fn().mockResolvedValue(undefined),
  showQuickPick: vi.fn().mockResolvedValue(undefined),
  createQuickPick: vi.fn(() => {
    const pick = new MockQuickPick<unknown>();
    createdQuickPicks.push(pick);
    return pick;
  }),
  showOpenDialog: vi.fn().mockResolvedValue(undefined),
  showTextDocument: vi.fn().mockResolvedValue(undefined),
  createStatusBarItem: vi.fn(() => new MockStatusBarItem()),
  createTextEditorDecorationType: vi.fn(() => ({ dispose: vi.fn() })),
  createTerminal: vi.fn(() => ({ show: vi.fn(), sendText: vi.fn(), dispose: vi.fn() })),
  registerTerminalLinkProvider: vi.fn(() => new Disposable()),
  withProgress: vi.fn(
    async (_options: unknown, task: (progress: unknown, token: unknown) => Promise<void>) => {
      const progress = { report: vi.fn() };
      const token = {
        isCancellationRequested: false,
        onCancellationRequested: vi.fn(() => new Disposable()),
      };
      return task(progress, token);
    },
  ),
  registerUriHandler: vi.fn(() => new Disposable()),
  registerWebviewViewProvider: vi.fn(() => new Disposable()),
  registerWebviewPanelSerializer: vi.fn(() => new Disposable()),
  registerTreeDataProvider: vi.fn(() => new Disposable()),
  createTreeView: vi.fn(() => ({
    reveal: vi.fn(),
    visible: false,
    onDidChangeSelection: vi.fn(() => new Disposable()),
    onDidChangeVisibility: vi.fn(() => new Disposable()),
    dispose: vi.fn(),
  })),
  createOutputChannel: vi.fn(() => ({
    appendLine: vi.fn(),
    append: vi.fn(),
    clear: vi.fn(),
    show: vi.fn(),
    hide: vi.fn(),
    dispose: vi.fn(),
  })),
  terminals: [] as unknown[],
  activeTerminal: undefined as unknown,
  onDidCloseTerminal: vi.fn(() => new Disposable()),
  onDidOpenTerminal: vi.fn(() => new Disposable()),
  onDidChangeActiveTerminal: vi.fn(() => new Disposable()),
  onDidChangeTerminalShellIntegration: vi.fn(() => new Disposable()),
  onDidStartTerminalShellExecution: vi.fn(() => new Disposable()),
  onDidEndTerminalShellExecution: vi.fn(() => new Disposable()),
  setStatusBarMessage: vi.fn(() => new Disposable()),
  createWebviewPanel: vi.fn(() => ({
    webview: new MockWebview(),
    onDidDispose: vi.fn(),
    onDidChangeViewState: vi.fn(() => new Disposable()),
    reveal: vi.fn(),
    dispose: vi.fn(),
  })),
  onDidChangeActiveTextEditor: vi.fn(() => new Disposable()),
  onDidChangeTextEditorSelection: vi.fn(() => new Disposable()),
  onDidChangeVisibleTextEditors: vi.fn(() => new Disposable()),
  onDidChangeTextEditorViewColumn: vi.fn(() => new Disposable()),
  tabGroups: {
    onDidChangeTabs: vi.fn(() => new Disposable()),
    all: [] as unknown[],
    activeTabGroup: { tabs: [] as unknown[], activeTab: undefined as unknown, viewColumn: 1 },
    close: vi.fn().mockResolvedValue(true),
  },
};

export const workspace = {
  workspaceFolders: undefined as unknown,
  textDocuments: [] as unknown[],
  notebookDocuments: [],
  name: undefined as string | undefined,
  isTrusted: true,
  registerFileSystemProvider: vi.fn(() => ({ dispose: vi.fn() })),
  getConfiguration: vi.fn((_section?: string) => ({
    get: vi.fn(<T>(_key: string, defaultValue?: T): T | undefined => defaultValue),
    update: vi.fn().mockResolvedValue(undefined),
    has: vi.fn().mockReturnValue(false),
    inspect: vi.fn().mockReturnValue(undefined),
  })),
  getWorkspaceFolder: vi.fn((_uri: Uri) => undefined as unknown),
  onDidChangeConfiguration: vi.fn(() => new Disposable()),
  onDidSaveTextDocument: vi.fn(() => new Disposable()),
  onDidOpenTextDocument: vi.fn(() => new Disposable()),
  onDidCloseTextDocument: vi.fn(() => new Disposable()),
  onDidChangeTextDocument: vi.fn(() => new Disposable()),
  onDidDeleteFiles: vi.fn(() => new Disposable()),
  onDidRenameFiles: vi.fn(() => new Disposable()),
  onDidChangeWorkspaceFolders: vi.fn(() => new Disposable()),
  onDidGrantWorkspaceTrust: vi.fn(() => new Disposable()),
  openTextDocument: vi.fn().mockResolvedValue(new MockTextDocument()),
  applyEdit: vi.fn().mockResolvedValue(true),
  registerTextDocumentContentProvider: vi.fn(() => new Disposable()),
  createFileSystemWatcher: vi.fn(() => ({
    onDidCreate: vi.fn(() => new Disposable()),
    onDidChange: vi.fn(() => new Disposable()),
    onDidDelete: vi.fn(() => new Disposable()),
    dispose: vi.fn(),
  })),
  fs: {
    readDirectory: vi.fn().mockResolvedValue([]),
    readFile: vi.fn().mockResolvedValue(new Uint8Array()),
    writeFile: vi.fn().mockResolvedValue(undefined),
    stat: vi.fn().mockResolvedValue({ type: 1, ctime: 0, mtime: 0, size: 0 }),
    delete: vi.fn().mockResolvedValue(undefined),
    isWritableFileSystem: vi.fn((scheme: string) => (scheme === 'file' ? true : undefined)),
  },
  findFiles: vi.fn().mockResolvedValue([]),
  asRelativePath: vi.fn((uri: Uri | string) =>
    typeof uri === 'string' ? uri : uri.fsPath.replace('/mock/workspace/', ''),
  ),
};

export const languages = {
  onDidChangeDiagnostics: vi.fn(() => new Disposable()),
  getDiagnostics: vi.fn(() => [] as unknown[]),
  registerCodeActionsProvider: vi.fn(() => new Disposable()),
  registerHoverProvider: vi.fn(() => new Disposable()),
  registerDocumentLinkProvider: vi.fn(() => new Disposable()),
  registerInlineCompletionItemProvider: vi.fn(() => new Disposable()),
  registerCodeLensProvider: vi.fn(() => new Disposable()),
  createDiagnosticCollection: vi.fn(() => ({
    set: vi.fn(),
    delete: vi.fn(),
    clear: vi.fn(),
    dispose: vi.fn(),
  })),
};

export const commands = {
  registerCommand: vi.fn(() => new Disposable()),
  executeCommand: vi.fn().mockResolvedValue(undefined),
};

export const extensions = {
  getExtension: vi.fn(() => ({
    packageJSON: { version: '0.3.0' },
    isActive: true,
  })),
};

export const env = {
  appName: 'Visual Studio Code',
  language: 'en',
  isTelemetryEnabled: true,
  createTelemetryLogger: vi.fn((_sender: unknown, _options?: unknown) => new MockTelemetryLogger()),
  openExternal: vi.fn().mockResolvedValue(true),
  clipboard: {
    readText: vi.fn().mockResolvedValue(''),
    writeText: vi.fn().mockResolvedValue(undefined),
  },
};

export const lm = {
  selectChatModels: vi.fn().mockResolvedValue([]),
};

export const ChatResultFeedbackKind = { Unhelpful: 0, Helpful: 1 };

export const chat = {
  createChatParticipant: vi.fn((_id: string, _handler: unknown) => ({
    iconPath: undefined,
    followupProvider: undefined,
    onDidReceiveFeedback: vi.fn(() => ({ dispose: vi.fn() })),
    dispose: vi.fn(),
  })),
};

export const StatusBarAlignment = {
  Left: 1,
  Right: 2,
} as const;

export const EndOfLine = { LF: 1, CRLF: 2 } as const;

export class TabInputText {
  constructor(public readonly uri: Uri) {}
}

export class TabInputTextDiff {
  constructor(
    public readonly original: Uri,
    public readonly modified: Uri,
  ) {}
}

export const ViewColumn = {
  Active: -1,
  Beside: -2,
  One: 1,
  Two: 2,
  Three: 3,
} as const;

export const TreeItemCollapsibleState = {
  None: 0,
  Collapsed: 1,
  Expanded: 2,
} as const;

export const ProgressLocation = {
  Notification: 15,
  SourceControl: 1,
  Window: 10,
} as const;

export const ConfigurationTarget = {
  Global: 1,
  Workspace: 2,
  WorkspaceFolder: 3,
} as const;

export const DiagnosticSeverity = {
  Error: 0,
  Warning: 1,
  Information: 2,
  Hint: 3,
} as const;

export const SymbolKind: Record<string | number, string | number> = Object.fromEntries(
  [
    'File',
    'Module',
    'Namespace',
    'Package',
    'Class',
    'Method',
    'Property',
    'Field',
    'Constructor',
    'Enum',
    'Interface',
    'Function',
    'Variable',
    'Constant',
    'String',
    'Number',
    'Boolean',
    'Array',
    'Object',
    'Key',
    'Null',
    'EnumMember',
    'Struct',
    'Event',
    'Operator',
    'TypeParameter',
  ].flatMap((name, value) => [
    [name, value],
    [String(value), name],
  ]),
);

export const CodeActionKind = {
  QuickFix: { value: 'quickfix', append: (v: string) => ({ value: `quickfix.${v}` }) },
  Refactor: { value: 'refactor', append: (v: string) => ({ value: `refactor.${v}` }) },
  Empty: { value: '', append: (v: string) => ({ value: v }) },
};

export const InlineCompletionTriggerKind = {
  Automatic: 0,
  Invoke: 1,
} as const;

export const OverviewRulerLane = {
  Left: 1,
  Center: 2,
  Right: 4,
  Full: 7,
} as const;

export class DocumentLink {
  tooltip?: string;
  constructor(
    public range: Range,
    public target?: Uri,
  ) {}
}

export const TextEditorRevealType = {
  Default: 0,
  InCenter: 1,
  InCenterIfOutsideViewport: 2,
  AtTop: 3,
} as const;

export const FilePermission = { Readonly: 1 };

export const FileChangeType = { Changed: 1, Created: 2, Deleted: 3 } as const;

export const FileType = {
  Unknown: 0,
  File: 1,
  Directory: 2,
  SymbolicLink: 64,
} as const;

export const ExtensionMode = {
  Production: 1,
  Development: 2,
  Test: 3,
} as const;

export const QuickPickItemKind = {
  Separator: -1,
  Default: 0,
} as const;

export const TerminalShellExecutionCommandLineConfidence = {
  Low: 0,
  Medium: 1,
  High: 2,
} as const;

export class RelativePattern {
  constructor(
    public readonly base: Uri | string,
    public readonly pattern: string,
  ) {}
}

export const version = '1.95.0';

export {
  CancellationTokenSource,
  Disposable,
  EventEmitter,
  CodeAction,
  CodeLens,
  Diagnostic,
  Hover,
  InlineCompletionItem,
  MarkdownString,
  Position,
  Range,
  Selection,
  ThemeColor,
  ThemeIcon,
  TreeItem,
  Uri,
  WorkspaceEdit,
  ChatRequestTurn,
  ChatResponseTurn,
  ChatResponseMarkdownPart,
  LanguageModelChatMessage,
  MockExtensionContext as ExtensionContext,
  MockSecretStorage as SecretStorage,
  MockTelemetryLogger as TelemetryLogger,
};
