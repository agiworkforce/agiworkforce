/** @vitest-environment jsdom */

import { describe, expect, it, vi, beforeEach } from 'vitest';
type ScanModule0 = typeof import('../src/features/cloud-bridge/clerkAuth');
type ScanModule1 = typeof import('../src/features/cloud-bridge/freeTrialClient');
type ScanModule2 = typeof import('../src/features/cloud-bridge/capabilityDocument');

const chromeMock = vi.hoisted(() => {
  Object.defineProperty(document, 'adoptedStyleSheets', {
    configurable: true,
    writable: true,
    value: [],
  });
  const event = () => ({ addListener: vi.fn(), removeListener: vi.fn(), hasListener: vi.fn() });
  const area = () => {
    const values: Record<string, unknown> = {};
    return {
      get: vi.fn(
        async (
          keys: string | string[] | null,
          callback?: (result: Record<string, unknown>) => void,
        ) => {
          const names =
            keys === null ? Object.keys(values) : typeof keys === 'string' ? [keys] : keys;
          const result = Object.fromEntries(
            names.filter((key) => key in values).map((key) => [key, structuredClone(values[key])]),
          );
          callback?.(result);
          return result;
        },
      ),
      set: vi.fn(async (items: Record<string, unknown>, callback?: () => void) => {
        Object.assign(values, structuredClone(items));
        callback?.();
      }),
      remove: vi.fn(async (keys: string | string[], callback?: () => void) => {
        for (const key of typeof keys === 'string' ? [keys] : keys) delete values[key];
        callback?.();
      }),
    };
  };
  const mock = {
    screenshotDataUrl: '' as string,
    screenshotError: '' as string,
    deferScreenshots: false,
    screenshotReplies: [] as Array<
      (response: { success: boolean; data?: string; error?: string }) => void
    >,
    taskCallback: undefined as ((response: unknown) => void) | undefined,
    tasks: [] as Array<Record<string, unknown>>,
    runtime: {
      id: 'test-extension',
      onMessage: event(),
      onConnect: event(),
      connect: vi.fn(() => ({
        onMessage: event(),
        onDisconnect: event(),
        postMessage: vi.fn(),
        disconnect: vi.fn(),
      })),
      sendMessage: vi.fn((message: { type?: string }, callback?: (response: unknown) => void) => {
        if (message?.type === 'CAPTURE_SCREENSHOT') {
          if (mock.deferScreenshots)
            return new Promise((resolve) => {
              mock.screenshotReplies.push((response) => {
                callback?.(response);
                resolve(response);
              });
            });
          const response = mock.screenshotError
            ? { success: false, error: mock.screenshotError }
            : { success: true, data: mock.screenshotDataUrl };
          callback?.(response);
          return Promise.resolve(response);
        }
        if (message.type === 'CREATE_SCHEDULED_TASK' || message.type === 'UPDATE_SCHEDULED_TASK') {
          mock.taskCallback = callback;
          return Promise.resolve(undefined);
        }
        const response =
          message.type === 'LIST_SCHEDULED_TASKS'
            ? { success: true, tasks: mock.tasks }
            : { success: true };
        callback?.(response);
        return Promise.resolve(response);
      }),
      getURL: vi.fn((path: string) => `chrome-extension://test/${path}`),
      getManifest: vi.fn(() => ({ version: '1.2.0' })),
      lastError: undefined as { message: string } | undefined,
    },
    storage: {
      local: area(),
      session: { ...area(), onChanged: event() },
      sync: area(),
      onChanged: event(),
    },
    tabs: {
      query: vi.fn(async () => []),
      sendMessage: vi.fn(),
      create: vi.fn(),
      onActivated: event(),
      onUpdated: event(),
    },
    windows: { getCurrent: vi.fn(async () => ({ id: 1 })) },
    commands: { getAll: vi.fn(async () => []) },
    permissions: { contains: vi.fn(async () => true) },
    action: { onClicked: event() },
    sidePanel: { setPanelBehavior: vi.fn(async () => undefined) },
    i18n: {
      getMessage: vi.fn((key: string, substitutions: string[] = []) =>
        catalogMessage(key, substitutions),
      ),
      getUILanguage: vi.fn(() => 'en'),
    },
  };
  (globalThis as Record<string, unknown>).chrome = mock;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}', { status: 503 })),
  );
  return mock;
});

const account = vi.hoisted(() => ({
  summarized: '',
  signedIn: true,
  uploadsAllowed: true,
  ready: true,
  modelIds: [] as string[],
  onChange: undefined as (() => void) | undefined,
  owner: { accountId: 'account-fixture', authIncarnation: 'session-fixture' },
  signOut: vi.fn(async (): Promise<void> => {
    account.signedIn = false;
  }),
}));

vi.mock('../src/features/cloud-bridge/clerkAuth', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  isClerkExtensionAuthConfigured: () => true,
  getFreshClerkAuthContext: async () =>
    account.signedIn ? { token: 'fixture-session', owner: account.owner } : null,
  getFreshClerkToken: async () => (account.signedIn ? 'fixture-session' : null),
  observeClerkAuth: async (onChange: () => void) => {
    account.onChange = onChange;
    return () => undefined;
  },
  endSession: () => account.signOut(),
}));

vi.mock('../src/features/cloud-bridge/freeTrialClient', async (importOriginal) => {
  const actual = await importOriginal<ScanModule1>();
  return {
    ...actual,
    getManagedModelAccess: async (): Promise<
      import('../src/features/cloud-bridge/freeTrialClient').ManagedModelAccess
    > => ({
      subscriptionTier: 'premium',
      subscriptionStatus: 'active',
      modelIds: account.modelIds,
      allowedAutoModes: [],
      usage: parseManagedUsageSummaryResponse({
        plan_tier: 'premium',
        usage_percentage: 0,
        usage_reset_at: null,
        period_start: null,
        period_end: null,
        session_usage_percentage: 0,
        session_reset_at: null,
        weekly_usage_percentage: 0,
        weekly_reset_at: null,
        flagship_weekly_usage_percentage: 0,
        flagship_weekly_reset_at: null,
        has_usage_remaining: true,
        usage_allocation: account.ready ? 'provisioned' : 'pending',
        subscription_status: 'active',
      }),
    }),
  };
});
vi.mock('../src/features/cloud-bridge/capabilityDocument', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  fetchAccountSummary: async () => ({
    displayName:
      ((account.summarized = account.owner.authIncarnation), account.owner.authIncarnation),
    email: null,
    capabilityDocument: {
      granted: account.uploadsAllowed ? ['canUploadFiles'] : [],
      deniedBy: account.uploadsAllowed ? {} : { canUploadFiles: ['settings'] },
      sources: {
        model: 'fixture-model',
        tier: 'fixture-tier',
        surface: 'fixture-surface',
        settings: 'fixture-settings',
      },
    },
  }),
}));
import { getRoutingSlotModel, parseManagedUsageSummaryResponse } from '@agiworkforce/types';
import {
  MAX_CHAT_ATTACHMENT_BYTES,
  MAX_CHAT_ATTACHMENT_MESSAGE_BYTES,
} from '@agiworkforce/cloud-contracts';
import {
  deleteConversation,
  saveConversation,
} from '../src/features/background/conversation-history';
import { getManagedModelBadgeLabel } from '../src/features/cloud-bridge/managedModelPicker';

import catalog from '../_locales/en/messages.json';
import {
  createMultimodalUserContent,
  MANAGED_CHAT_MAX_ATTACHMENTS,
  MANAGED_CHAT_MAX_ATTACHMENT_FILE_BYTES,
} from '../src/features/cloud-bridge/freeTrialClient';
import '../src/side_panel';

function catalogMessage(key: string, substitutions: string[]): string {
  const entry = (
    catalog as Record<
      string,
      { message: string; placeholders?: Record<string, { content: string }> }
    >
  )[key];
  if (!entry) return '';
  return entry.message.replace(/\$([A-Za-z0-9_]+)\$/g, (_match, name: string) =>
    (entry.placeholders?.[name.toLowerCase()]?.content ?? '').replace(
      /\$(\d)/g,
      (_digit, index: string) => substitutions[Number(index) - 1] ?? '',
    ),
  );
}

function attachmentBar(): HTMLElement {
  const bar = document.getElementById('sp-attachment-bar');
  if (!bar) throw new Error('composer attachment bar was never built');
  return bar;
}

function pendingDataUrls(): string[] {
  return Array.from(attachmentBar().querySelectorAll<HTMLImageElement>('.sp-attachment-thumb')).map(
    (img) => img.getAttribute('src') ?? '',
  );
}

function noticeText(): string {
  return attachmentBar().querySelector('.sp-attachment-notice')?.textContent ?? '';
}

function imageFile(sizeBytes: number, type = 'image/png', name = 'shot.png'): File {
  return new File([new Uint8Array(sizeBytes).fill(65)], name, { type });
}

function dataUrlOfBytes(bytes: number, mime = 'image/png'): string {
  return `data:${mime};base64,${'A'.repeat(Math.ceil(bytes / 3) * 4)}`;
}

function dropFiles(files: File[]): void {
  const shell = document.getElementById('sp-composer-shell') ?? attachmentBar().parentElement;
  if (!shell) throw new Error('composer shell was never built');
  const event = new Event('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', { value: { files, types: ['Files'] } });
  shell.dispatchEvent(event);
}

function pasteFiles(files: File[]): void {
  const input = document.getElementById('sp-input');
  if (!input) throw new Error('composer input was never built');
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: {
      items: files.map((file) => ({ kind: 'file', type: file.type, getAsFile: () => file })),
    },
  });
  input.dispatchEvent(event);
}

function pickFiles(files: File[]): void {
  const input = document.getElementById('sp-attach-file-input') as HTMLInputElement | null;
  if (!input) throw new Error('composer file input was never built');
  Object.defineProperty(input, 'files', { value: files, configurable: true });
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

/** The panel reads the page's tab through the read gate before it asks the worker for pixels. */
async function flushCaptureGate(): Promise<void> {
  for (let tick = 0; tick < 4; tick += 1) await new Promise((resolve) => setTimeout(resolve, 0));
}

function captureScreenshot(dataUrl: string): Promise<void> {
  chromeMock.screenshotDataUrl = dataUrl;
  const screenshotItem = document.getElementById('sp-attach-screenshot-item');
  if (!screenshotItem) throw new Error('screenshot menu item was never built');
  screenshotItem.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  return flushCaptureGate();
}

const SETTLE_TIMEOUT_MS = 8_000;
vi.setConfig({ testTimeout: 30_000 });

function settled<T>(assertion: () => T | Promise<T>): Promise<T> {
  return vi.waitFor(assertion, { timeout: SETTLE_TIMEOUT_MS });
}

async function expectPendingCount(count: number): Promise<void> {
  await settled(() => {
    expect(pendingDataUrls()).toHaveLength(count);
  });
}

async function clearPending(): Promise<void> {
  dropFiles([imageFile(8, 'image/png', 'reset.png')]);
  await settled(() => {
    expect(attachmentBar().querySelector('.sp-attachment-retention')).toBeNull();
    expect(attachmentBar().querySelector('.sp-attachment-thumb')).not.toBeNull();
  });
  await settled(async () => {
    let removeBtn = attachmentBar().querySelector<HTMLElement>('.sp-attachment-remove');
    while (removeBtn) {
      removeBtn.click();
      removeBtn = attachmentBar().querySelector<HTMLElement>('.sp-attachment-remove');
    }
    for (let settle = 0; settle < 2; settle += 1) {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });
      expect(attachmentBar().querySelector('.sp-attachment-thumb')).toBeNull();
    }
  });
}

beforeEach(async () => {
  account.owner = { accountId: 'account-fixture', authIncarnation: 'session-fixture' };
  account.signedIn = true;
  account.uploadsAllowed = true;
  account.ready = true;
  account.modelIds = [getRoutingSlotModel('vision_fast')];
  chromeMock.screenshotError = '';
  chromeMock.deferScreenshots = false;
  chromeMock.screenshotReplies = [];
  chromeMock.runtime.lastError = undefined;
  chromeMock.tasks = [];
  chromeMock.taskCallback = undefined;
  account.signOut.mockReset().mockImplementation(async () => {
    account.signedIn = false;
  });
  account.onChange?.();
  await expectReadyAccount();
  await clearPending();
  expect(pendingDataUrls()).toHaveLength(0);
  expect(noticeText()).toBe('');
});

describe('side panel composer attachment caps', () => {
  it('uploads picked images durably and blocks Send until a failed upload is retried or removed', async () => {
    vi.mocked(fetch).mockClear();
    pickFiles([imageFile(16, 'image/png', 'durable-image.png')]);
    await expectPendingCount(1);
    await settled(() => {
      const presign = vi
        .mocked(fetch)
        .mock.calls.find(([url]) => String(url).endsWith('/api/uploads/presign'));
      expect(presign).toBeDefined();
      expect(JSON.parse(String(presign?.[1]?.body))).toMatchObject({
        kind: 'chat-attachment',
        fileName: 'durable-image.png',
        mimeType: 'image/png',
        byteCount: 16,
      });
      expect(attachmentBar().querySelector('.sp-attachment-doc-retry')).not.toBeNull();
      expect(
        document.querySelector<HTMLButtonElement>('[aria-label="Send message"]')?.disabled,
      ).toBe(true);
    });
  });

  it('puts the cursor in the message box when a file is taken off', async () => {
    pickFiles([imageFile(16, 'image/png', 'taken-off.png')]);
    await expectPendingCount(1);
    const remove = attachmentBar().querySelector<HTMLButtonElement>('.sp-attachment-remove')!;
    remove.focus();

    remove.click();

    expect(attachmentBar().querySelector('.sp-attachment-remove')).toBeNull();
    expect(document.activeElement).toBe(document.getElementById('sp-input'));
  });

  it('adopts the real side panel stylesheet in the browser fixture', () => {
    expect(document.adoptedStyleSheets).toHaveLength(1);
    expect(document.adoptedStyleSheets[0]).toBeInstanceOf(CSSStyleSheet);
    expect(document.adoptedStyleSheets[0]?.cssRules.length).toBeGreaterThan(0);
  });

  it('shows file-read progress while send is gated', async () => {
    pickFiles([imageFile(16, 'image/png', 'reading.png')]);

    expect(attachmentBar().textContent).toContain(catalog.spAttachmentAdding.message);
    await expectPendingCount(1);
    expect(noticeText()).toBe('');
  });

  it('shows an actionable screenshot capture failure', async () => {
    chromeMock.screenshotError = 'Capture unavailable';
    await captureScreenshot('');

    await settled(() => expect(noticeText()).toContain('Capture unavailable'));
    expect(pendingDataUrls()).toHaveLength(0);
  });

  it('stops dropped files at the transport count cap and says why', async () => {
    dropFiles(
      Array.from({ length: MANAGED_CHAT_MAX_ATTACHMENTS + 3 }, (_, i) =>
        imageFile(16, 'image/png', `drop-${i}.png`),
      ),
    );

    await expectPendingCount(MANAGED_CHAT_MAX_ATTACHMENTS);
    expect(noticeText()).toContain(String(MANAGED_CHAT_MAX_ATTACHMENTS));
  });

  it('hands the send path a payload it accepts once the composer is full', async () => {
    dropFiles(
      Array.from({ length: MANAGED_CHAT_MAX_ATTACHMENTS + 3 }, (_, i) =>
        imageFile(16, 'image/png', `drop-${i}.png`),
      ),
    );
    await expectPendingCount(MANAGED_CHAT_MAX_ATTACHMENTS);

    expect(() => createMultimodalUserContent('describe these', pendingDataUrls())).not.toThrow();
  });

  it('refuses a paste that would exceed the count cap', async () => {
    dropFiles(
      Array.from({ length: MANAGED_CHAT_MAX_ATTACHMENTS }, (_, i) =>
        imageFile(16, 'image/png', `drop-${i}.png`),
      ),
    );
    await expectPendingCount(MANAGED_CHAT_MAX_ATTACHMENTS);

    pasteFiles([imageFile(16, 'image/png', 'pasted.png')]);

    await settled(() => {
      expect(noticeText()).toContain(String(MANAGED_CHAT_MAX_ATTACHMENTS));
    });
    expect(pendingDataUrls()).toHaveLength(MANAGED_CHAT_MAX_ATTACHMENTS);
  });

  it('refuses a `+` menu pick that would exceed the count cap', async () => {
    dropFiles(
      Array.from({ length: MANAGED_CHAT_MAX_ATTACHMENTS }, (_, i) =>
        imageFile(16, 'image/png', `drop-${i}.png`),
      ),
    );
    await expectPendingCount(MANAGED_CHAT_MAX_ATTACHMENTS);

    pickFiles([imageFile(16, 'image/png', 'picked.png')]);

    await settled(() => {
      expect(noticeText()).toContain(String(MANAGED_CHAT_MAX_ATTACHMENTS));
    });
    expect(pendingDataUrls()).toHaveLength(MANAGED_CHAT_MAX_ATTACHMENTS);
  });

  it('accepts a file between the retired 10 MB literal and the canonical per-file cap', async () => {
    expect(MANAGED_CHAT_MAX_ATTACHMENT_FILE_BYTES).toBeGreaterThan(10 * 1024 * 1024);

    dropFiles([imageFile(10 * 1024 * 1024 + 1, 'image/png', 'just-over-ten.png')]);

    await expectPendingCount(1);
    expect(noticeText()).toBe('');
  });

  it('still refuses a file above the canonical per-file cap', async () => {
    dropFiles([imageFile(MANAGED_CHAT_MAX_ATTACHMENT_FILE_BYTES + 1, 'image/png', 'over-cap.png')]);

    await settled(() => {
      expect(noticeText()).toContain('over-cap.png is too large');
    });
    expect(pendingDataUrls()).toHaveLength(0);
  });

  it('rejects image types the transport cannot encode', async () => {
    dropFiles([imageFile(16, 'image/svg+xml', 'vector.svg')]);

    await settled(() => {
      expect(noticeText()).toContain('vector.svg cannot be attached');
    });
    expect(noticeText()).toContain('PNG');
    expect(pendingDataUrls()).toHaveLength(0);
  });

  it('keeps the `+` menu screenshot inside the request byte budget', async () => {
    const halfBudget = Math.floor(MAX_CHAT_ATTACHMENT_MESSAGE_BYTES * 0.6);
    await captureScreenshot(dataUrlOfBytes(halfBudget));
    await expectPendingCount(1);
    expect(noticeText()).toBe('');

    await captureScreenshot(dataUrlOfBytes(halfBudget));

    expect(pendingDataUrls()).toHaveLength(1);
    expect(noticeText()).toContain('MB');
  });
});

async function refreshAccount(): Promise<void> {
  expect(account.onChange).toBeTypeOf('function');
  account.onChange!();
  await settled(() => {
    expect((document.getElementById('sp-input') as HTMLTextAreaElement).disabled).toBe(
      !account.signedIn || !account.ready,
    );
    const message = account.signedIn ? 'spQuotaAllocationPending' : 'spGateSignInToChat';
    expect(document.getElementById('sp-cloud-gate-message')!.textContent).toBe(
      catalogMessage(message, []),
    );
  });
}

describe('attachment account and capability admission', () => {
  it('blocks the composer until Retry finds an available model', async () => {
    account.modelIds = [];
    account.onChange!();
    const action = document.getElementById('sp-cloud-gate-action') as HTMLButtonElement;
    await settled(() => {
      expect((document.getElementById('sp-input') as HTMLTextAreaElement).disabled).toBe(true);
      expect(document.getElementById('sp-cloud-gate-message')!.textContent).toBe(
        catalogMessage('spGateUnavailable', []),
      );
      expect(action.hidden).toBe(false);
      expect(action.textContent).toBe(catalogMessage('spGateRetry', []));
    });

    account.modelIds = [getRoutingSlotModel('vision_fast')];
    action.click();
    await expectReadyAccount();
  });

  it('refuses file intake when the signed-in account denies uploads', async () => {
    account.uploadsAllowed = false;
    account.onChange!();
    await settled(() =>
      expect((document.getElementById('sp-attach-file-item') as HTMLButtonElement).hidden).toBe(
        true,
      ),
    );
    dropFiles([imageFile(16)]);
    await settled(() => expect(noticeText()).toBe(catalogMessage('spAttachmentUploadsOff', [])));
    expect(pendingDataUrls()).toHaveLength(0);
  });
  it('disables capture until allocation is ready and refuses signed-out file drops', async () => {
    for (const signedIn of [false, true]) {
      account.signedIn = signedIn;
      account.ready = false;
      await refreshAccount();
      expect((document.getElementById('sp-attach-btn') as HTMLButtonElement).disabled).toBe(true);
      expect(
        (document.getElementById('sp-attach-screenshot-item') as HTMLButtonElement).disabled,
      ).toBe(true);
      if (!signedIn) {
        dropFiles([imageFile(16)]);
        await settled(() =>
          expect(noticeText()).toBe(catalogMessage('spAttachmentUploadsOff', [])),
        );
        expect(pendingDataUrls()).toHaveLength(0);
      }
    }
  });
});

async function expectReadyAccount(): Promise<void> {
  await settled(() => {
    expect((document.getElementById('sp-input') as HTMLTextAreaElement).disabled).toBe(false);
    expect(account.summarized).toBe(account.owner.authIncarnation);
    expect((document.getElementById('sp-attach-file-item') as HTMLButtonElement).hidden).toBe(
      !account.uploadsAllowed,
    );
  });
}

async function changeOwner(authIncarnation: string): Promise<void> {
  account.owner = { ...account.owner, authIncarnation };
  account.onChange!();
  await expectReadyAccount();
}

describe('image intake stays with its admitted account epoch', () => {
  describe('New Chat and existing conversation invalidation', () => {
    it('New Chat immediately cancels a pending image read without admitting its late result', async () => {
      const readers: FileReader[] = [];
      let complete!: (event: ProgressEvent<FileReader>) => void;
      vi.spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(function (
        this: FileReader,
      ) {
        readers.push(this);
        complete = this.onload!;
      });
      const abort = vi.spyOn(FileReader.prototype, 'abort');
      pickFiles([imageFile(16)]);
      await settled(() => expect(readers).toHaveLength(1));
      const reader = readers[0]!;
      expect((document.getElementById('sp-attach-btn') as HTMLButtonElement).disabled).toBe(true);
      document.getElementById('sp-new-chat-btn')!.click();
      const blockedAfterReset = (document.getElementById('sp-attach-btn') as HTMLButtonElement)
        .disabled;
      Object.defineProperty(reader, 'result', { value: dataUrlOfBytes(16) });
      complete.call(reader, new ProgressEvent('load') as ProgressEvent<FileReader>);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(blockedAfterReset).toBe(false);
      expect(abort).toHaveBeenCalledOnce();
      expect(pendingDataUrls()).toHaveLength(0);
      expect(noticeText()).toBe('');
    });

    it.each(['menu'] as const)(
      'New Chat releases a pending %s capture and its late reply cannot release the new intake',
      async (source) => {
        chromeMock.deferScreenshots = true;
        const button = document.getElementById('sp-attach-screenshot-item') as HTMLButtonElement;
        button.click();
        await flushCaptureGate();
        expect(chromeMock.screenshotReplies).toHaveLength(1);
        document.getElementById('sp-new-chat-btn')!.click();
        const blockedAfterReset = (document.getElementById('sp-attach-btn') as HTMLButtonElement)
          .disabled;
        const oldReply = chromeMock.screenshotReplies[0]!;
        if (blockedAfterReset) {
          oldReply({ success: true, data: dataUrlOfBytes(16) });
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
        (document.getElementById('sp-attach-screenshot-item') as HTMLButtonElement).click();
        await flushCaptureGate();
        expect(chromeMock.screenshotReplies).toHaveLength(2);
        oldReply({ success: true, data: dataUrlOfBytes(16) });
        const blockedDuringNewIntake = (
          document.getElementById('sp-attach-btn') as HTMLButtonElement
        ).disabled;
        expect(pendingDataUrls()).toHaveLength(0);
        chromeMock.screenshotReplies[1]!({ success: true, data: dataUrlOfBytes(24) });
        await expectPendingCount(1);
        expect(blockedAfterReset).toBe(false);
        expect(blockedDuringNewIntake).toBe(true);
        expect(pendingDataUrls()).toEqual([dataUrlOfBytes(24)]);
        expect(noticeText()).toBe('');
      },
    );

    it('New Chat preserves already admitted image drafts within the same account', async () => {
      pickFiles([imageFile(16)]);
      await expectPendingCount(1);
      const admitted = pendingDataUrls();
      document.getElementById('sp-new-chat-btn')!.click();
      expect(pendingDataUrls()).toEqual(admitted);
      expect((document.getElementById('sp-attach-btn') as HTMLButtonElement).disabled).toBe(false);
    });

    async function selectAdmittedModel(): Promise<void> {
      account.modelIds = [getRoutingSlotModel('general_fast')];
      const label = getManagedModelBadgeLabel(account.modelIds[0]!);
      account.onChange!();
      let option!: HTMLButtonElement;
      await settled(() => {
        option = Array.from(
          document.querySelectorAll<HTMLButtonElement>('#sp-model-dropdown [role="menuitemradio"]'),
        ).find((button) => button.textContent?.includes(label))!;
        expect(option).toBeDefined();
      });
      option.click();
      expect(document.getElementById('sp-model-badge')!.textContent).toBe(label);
    }

    it('model selection releases the obsolete capture lease and preserves completed images', async () => {
      pickFiles([imageFile(16)]);
      await expectPendingCount(1);
      const admitted = pendingDataUrls();
      chromeMock.deferScreenshots = true;
      (document.getElementById('sp-attach-screenshot-item') as HTMLButtonElement).click();
      await flushCaptureGate();
      await selectAdmittedModel();
      const blockedAfterSelection = (document.getElementById('sp-attach-btn') as HTMLButtonElement)
        .disabled;
      chromeMock.screenshotReplies[0]!({ success: true, data: dataUrlOfBytes(24) });
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(blockedAfterSelection).toBe(false);
      expect(pendingDataUrls()).toEqual(admitted);
    });

    it('account model reconciliation releases an obsolete capture lease', async () => {
      await selectAdmittedModel();
      chromeMock.deferScreenshots = true;
      (document.getElementById('sp-attach-screenshot-item') as HTMLButtonElement).click();
      await flushCaptureGate();
      account.modelIds = [getRoutingSlotModel('vision_fast')];
      account.onChange!();
      await settled(() =>
        expect(document.getElementById('sp-model-badge')!.textContent).toBe(
          getManagedModelBadgeLabel('auto'),
        ),
      );
      const blockedAfterReconciliation = (
        document.getElementById('sp-attach-btn') as HTMLButtonElement
      ).disabled;
      chromeMock.screenshotReplies[0]!({ success: true, data: dataUrlOfBytes(24) });
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(blockedAfterReconciliation).toBe(false);
      expect(pendingDataUrls()).toHaveLength(0);
    });

    it('restoring a saved conversation releases its predecessor capture lease', async () => {
      const content = 'Stored conversation intake ownership fixture';
      const conversationId = await saveConversation(account.owner, [
        { role: 'user', content, timestamp: Date.now(), runtime: 'managed-cloud' },
      ]);
      try {
        document.getElementById('sp-history-btn')!.click();
        let restore!: HTMLButtonElement;
        await settled(() => {
          restore = Array.from(
            document.querySelectorAll<HTMLButtonElement>('[data-conversation-restore="true"]'),
          ).find((button) => button.textContent?.includes(content))!;
          expect(restore).toBeDefined();
        });
        chromeMock.deferScreenshots = true;
        (document.getElementById('sp-attach-screenshot-item') as HTMLButtonElement).click();
        await flushCaptureGate();
        restore.click();
        await settled(() =>
          expect(document.getElementById('sp-messages')!.textContent).toContain(content),
        );
        const blockedAfterRestore = (document.getElementById('sp-attach-btn') as HTMLButtonElement)
          .disabled;
        chromeMock.screenshotReplies[0]!({ success: true, data: dataUrlOfBytes(24) });
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(blockedAfterRestore).toBe(false);
        expect(pendingDataUrls()).toHaveLength(0);
      } finally {
        for (const reply of chromeMock.screenshotReplies) reply({ success: false });
        await deleteConversation(account.owner, conversationId);
      }
    });
  });

  it('cancels a delayed file read on same-account session replacement and rejects late completion', async () => {
    const readers: FileReader[] = [];
    let complete!: (event: ProgressEvent<FileReader>) => void;
    vi.spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(function (this: FileReader) {
      readers.push(this);
      complete = this.onload!;
    });
    const abort = vi.spyOn(FileReader.prototype, 'abort');
    dropFiles([imageFile(16)]);
    await settled(() => expect(readers).toHaveLength(1));
    const reader = readers[0]!;
    await changeOwner('replacement-session');
    expect(abort).toHaveBeenCalledOnce();
    Object.defineProperty(reader, 'result', { value: dataUrlOfBytes(16) });
    complete.call(reader, new ProgressEvent('load') as ProgressEvent<FileReader>);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(pendingDataUrls()).toHaveLength(0);
    expect(document.querySelector('.sp-attachment-notices')).toBeNull();
    expect((document.getElementById('sp-attach-btn') as HTMLButtonElement).disabled).toBe(false);
  });

  it.each(['menu'] as const)(
    'discards a delayed %s capture after session replacement and an A-to-B-to-A return',
    async (source) => {
      chromeMock.deferScreenshots = true;
      const button = document.getElementById('sp-attach-screenshot-item') as HTMLButtonElement;
      button.click();
      await flushCaptureGate();
      expect(chromeMock.screenshotReplies).toHaveLength(1);
      await changeOwner('replacement-session');
      await changeOwner('session-fixture');
      chromeMock.screenshotReplies[0]!({ success: true, data: dataUrlOfBytes(16) });
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(pendingDataUrls()).toHaveLength(0);
      expect(noticeText()).toBe('');
      expect((document.getElementById('sp-attach-btn') as HTMLButtonElement).disabled).toBe(false);
    },
  );

  it('ignores an old capture without releasing a new account intake', async () => {
    chromeMock.deferScreenshots = true;
    (document.getElementById('sp-attach-screenshot-item') as HTMLButtonElement).click();
    await flushCaptureGate();
    await changeOwner('replacement-session');
    (document.getElementById('sp-attach-screenshot-item') as HTMLButtonElement).click();
    await flushCaptureGate();
    expect(chromeMock.screenshotReplies).toHaveLength(2);
    chromeMock.screenshotReplies[0]!({ success: true, data: dataUrlOfBytes(16) });
    expect(pendingDataUrls()).toHaveLength(0);
    expect((document.getElementById('sp-send-btn') as HTMLButtonElement).disabled).toBe(true);
    expect((document.getElementById('sp-attach-btn') as HTMLButtonElement).disabled).toBe(true);
    const input = document.getElementById('sp-input') as HTMLTextAreaElement;
    input.value = 'Keep this draft until capture finishes';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const sent = chromeMock.runtime.sendMessage.mock.calls.filter(
      ([message]) => message.type === 'CHAT_MESSAGE',
    ).length;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(input.value).toBe('Keep this draft until capture finishes');
    expect(
      chromeMock.runtime.sendMessage.mock.calls.filter(
        ([message]) => message.type === 'CHAT_MESSAGE',
      ),
    ).toHaveLength(sent);
    chromeMock.screenshotReplies[1]!({ success: true, data: dataUrlOfBytes(16) });
    await expectPendingCount(1);
    expect((document.getElementById('sp-attach-btn') as HTMLButtonElement).disabled).toBe(false);
  });

  it('refuses capture while signed out or uploads are unavailable, including late results', async () => {
    chromeMock.deferScreenshots = true;
    (document.getElementById('sp-attach-screenshot-item') as HTMLButtonElement).click();
    await flushCaptureGate();
    account.uploadsAllowed = false;
    account.onChange!();
    await expectReadyAccount();
    chromeMock.screenshotReplies[0]!({ success: true, data: dataUrlOfBytes(16) });
    expect(pendingDataUrls()).toHaveLength(0);
    const requests = chromeMock.screenshotReplies.length;
    (document.getElementById('sp-attach-screenshot-item') as HTMLButtonElement).click();
    await flushCaptureGate();
    expect(chromeMock.screenshotReplies).toHaveLength(requests);
    account.signedIn = false;
    await refreshAccount();
    (document.getElementById('sp-attach-screenshot-item') as HTMLButtonElement).click();
    await flushCaptureGate();
    expect(chromeMock.screenshotReplies).toHaveLength(requests);
  });
});

describe('document attachments through the `+` menu picker', () => {
  const defaultFetch = vi.mocked(fetch).getMockImplementation()!;
  const assetIdByName = new Map<string, string>();

  function acceptingUploads(): void {
    assetIdByName.clear();
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const url = String(input);
      const jsonResponse = (body: unknown): Response =>
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      if (url.endsWith('/api/uploads/presign')) {
        const request = JSON.parse(String(init?.body)) as { fileName: string };
        return jsonResponse({
          storageKey: `uploads/${request.fileName}`,
          uploadUrl: `https://storage.example.test/${encodeURIComponent(request.fileName)}`,
          uploadMethod: 'PUT',
          uploadHeaders: {},
        });
      }
      if (init?.method === 'PUT') return new Response(null, { status: 200 });
      if (url.endsWith('/api/uploads/chat-attachment/complete')) {
        const request = JSON.parse(String(init?.body)) as {
          fileName: string;
          mimeType: string;
          byteCount: number;
        };
        const id = crypto.randomUUID();
        assetIdByName.set(request.fileName, id);
        return jsonResponse({
          attachment: {
            id,
            name: request.fileName,
            mimeType: request.mimeType,
            byteCount: request.byteCount,
            type: 'file',
            url: `/api/files/${id}`,
          },
        });
      }
      return new Response('{}', { status: 503 });
    });
  }

  function documentFile(name: string, type: string, bytes = 32): File {
    return new File([new Uint8Array(bytes).fill(66)], name, { type });
  }

  function noticeTexts(): string[] {
    return Array.from(attachmentBar().querySelectorAll('.sp-attachment-notice')).map(
      (node) => node.textContent ?? '',
    );
  }

  function documentNames(): string[] {
    return Array.from(attachmentBar().querySelectorAll('.sp-attachment-doc-name')).map(
      (node) => node.textContent ?? '',
    );
  }

  async function sendDraft(text: string): Promise<Record<string, unknown>> {
    const input = document.getElementById('sp-input') as HTMLTextAreaElement;
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const before = chromeMock.runtime.sendMessage.mock.calls.filter(
      ([message]) => message.type === 'CHAT_MESSAGE',
    ).length;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settled(() => {
      expect(
        chromeMock.runtime.sendMessage.mock.calls.filter(
          ([message]) => message.type === 'CHAT_MESSAGE',
        ),
      ).toHaveLength(before + 1);
    });
    return chromeMock.runtime.sendMessage.mock.calls
      .filter(([message]) => message.type === 'CHAT_MESSAGE')
      .at(-1)![0] as Record<string, unknown>;
  }

  beforeEach(() => {
    document.getElementById('sp-new-chat-btn')!.click();
    acceptingUploads();
    return () => {
      vi.mocked(fetch).mockImplementation(defaultFetch);
    };
  });

  it('uploads a PDF, a text file and a Markdown file and sends each as a file part with an asset id', async () => {
    pickFiles([
      documentFile('report.pdf', 'application/pdf'),
      documentFile('notes.txt', 'text/plain'),
      documentFile('readme.md', 'text/markdown'),
    ]);

    await settled(() => {
      expect(documentNames()).toEqual(['report.pdf', 'notes.txt', 'readme.md']);
      expect(assetIdByName.size).toBe(3);
      expect(
        document.querySelector<HTMLButtonElement>('[aria-label="Send message"]')?.disabled,
      ).toBe(false);
    });
    expect(noticeText()).toBe('');

    const sent = await sendDraft('summarize these');
    const fileAttachments = sent.fileAttachments as Array<{ assetId: string; mimeType: string }>;
    expect(fileAttachments).toEqual([
      { assetId: assetIdByName.get('report.pdf'), mimeType: 'application/pdf' },
      { assetId: assetIdByName.get('notes.txt'), mimeType: 'text/plain' },
      { assetId: assetIdByName.get('readme.md'), mimeType: 'text/markdown' },
    ]);
    expect(sent.attachments).toBeUndefined();

    const parts = createMultimodalUserContent('summarize these', [], fileAttachments);
    expect(parts).toEqual([
      { type: 'text', text: 'summarize these' },
      ...fileAttachments.map(({ assetId }) => ({ type: 'file', file: { asset_id: assetId } })),
    ]);
  });

  it('admits a Markdown file the browser reports without a type', async () => {
    pickFiles([documentFile('changelog.md', '')]);

    await settled(() => expect(assetIdByName.has('changelog.md')).toBe(true));
    expect(noticeText()).toBe('');
    const sent = await sendDraft('what changed');
    expect(sent.fileAttachments).toEqual([
      { assetId: assetIdByName.get('changelog.md'), mimeType: expect.stringMatching(/^text\//) },
    ]);
  });

  it('refuses types the composer does not carry and names the file', async () => {
    pickFiles([
      documentFile('data.csv', 'text/csv'),
      documentFile('bundle.zip', 'application/zip'),
      documentFile('diagram.svg', 'image/svg+xml'),
    ]);

    await settled(() => {
      expect(noticeTexts()).toEqual(
        ['data.csv', 'bundle.zip', 'diagram.svg'].map((name) =>
          catalogMessage('spAttachmentUnsupported', [name]),
        ),
      );
    });
    expect(documentNames()).toEqual([]);
    expect(assetIdByName.size).toBe(0);
  });

  it('refuses a document over the per-file limit and says how large the limit is', async () => {
    pickFiles([documentFile('huge.pdf', 'application/pdf', MAX_CHAT_ATTACHMENT_BYTES + 1)]);

    await settled(() => {
      expect(noticeText()).toBe(
        catalogMessage('spAttachmentFileTooLarge', [
          'huge.pdf',
          `${Math.round((MAX_CHAT_ATTACHMENT_BYTES / (1024 * 1024)) * 10) / 10} MB`,
        ]),
      );
    });
    expect(documentNames()).toEqual([]);
  });

  it('refuses a document that would take the message past the combined size limit', async () => {
    const half = Math.floor(MAX_CHAT_ATTACHMENT_MESSAGE_BYTES / 2) + 1;
    pickFiles([
      documentFile('first.txt', 'text/plain', half),
      documentFile('second.txt', 'text/plain', half),
    ]);

    await settled(() => {
      expect(noticeText()).toBe(
        catalogMessage('spAttachmentOverBudget', [
          'second.txt',
          `${Math.round((MAX_CHAT_ATTACHMENT_MESSAGE_BYTES / (1024 * 1024)) * 10) / 10} MB`,
        ]),
      );
    });
    expect(documentNames()).toEqual(['first.txt']);
  });

  it('refuses a document past the file count limit and names the limit', async () => {
    pickFiles(
      Array.from({ length: MANAGED_CHAT_MAX_ATTACHMENTS }, (_, i) =>
        documentFile(`part-${i}.txt`, 'text/plain'),
      ),
    );
    await settled(() => expect(documentNames()).toHaveLength(MANAGED_CHAT_MAX_ATTACHMENTS));

    pickFiles([documentFile('one-too-many.pdf', 'application/pdf')]);

    await settled(() => {
      expect(noticeText()).toBe(
        catalogMessage('spAttachmentTooMany', [
          'one-too-many.pdf',
          String(MANAGED_CHAT_MAX_ATTACHMENTS),
        ]),
      );
    });
    expect(documentNames()).not.toContain('one-too-many.pdf');
  });
});
