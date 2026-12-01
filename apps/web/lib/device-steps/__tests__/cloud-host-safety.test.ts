import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock('@/lib/e2b/agent-home', async (importOriginal) => ({
  ...(await importOriginal<AgentHomeModule>()),
  wakeAgentHome: vi.fn(),
}));

import { cloudComputerDisposition } from '@agiworkforce/cloud-contracts';
import type { DeviceStepRequest } from '@agiworkforce/local-runtime-contract';

import type { ElementFacts, PageFacts } from '../cloud-host-inspect';
import {
  assessCloudHostCall,
  classifyCloudHostScreenStep,
  cloudHostNavigateRefusal,
  containsCardNumber,
} from '../cloud-host-safety';

type LoggerModule = typeof import('@/lib/logger');
type AgentHomeModule = typeof import('@/lib/e2b/agent-home');

function element(overrides: Partial<ElementFacts> = {}): ElementFacts {
  return {
    tag: 'button',
    type: '',
    role: '',
    autocomplete: '',
    name: '',
    text: '',
    href: null,
    editable: false,
    frameOrigin: null,
    captchaFrame: false,
    form: null,
    ...overrides,
  };
}

const POST_FORM: NonNullable<ElementFacts['form']> = {
  actionOrigin: 'https://site.example',
  method: 'post',
  role: '',
  hasPassword: false,
  hasPayment: false,
  fieldTypes: ['text', 'email', 'submit'],
  fieldCount: 3,
};

function facts(overrides: Partial<PageFacts> = {}): PageFacts {
  return {
    url: 'https://site.example/',
    origin: 'https://site.example',
    title: 'Site',
    viewport: { left: 0, top: 87, zoom: 1 },
    pointInViewport: true,
    pointAboveViewport: false,
    pageHasFocus: true,
    target: null,
    focused: null,
    captchaOnPage: false,
    filledPassword: false,
    ...overrides,
  };
}

const click: DeviceStepRequest = { tool: 'device_click', x: 10, y: 200 };
const classOf = (step: DeviceStepRequest, page: PageFacts) =>
  classifyCloudHostScreenStep(step, page).actionClass;

describe('reading what a cloud computer step acts on', () => {
  it('classes clicks by the control and its form, not by where the page says to click', () => {
    const cases: Array<[Partial<ElementFacts>, string]> = [
      [{ tag: 'a', text: 'Next page', href: 'https://site.example/2' }, 'interact'],
      [{ tag: 'a', text: 'Send us feedback', href: 'https://site.example/f' }, 'interact'],
      [{ type: 'submit', text: 'Send', form: POST_FORM }, 'send'],
      [{ type: 'submit', text: 'Continue', form: POST_FORM }, 'submit'],
      [{ type: 'submit', text: 'Place order', form: POST_FORM }, 'purchase'],
      [{ type: 'submit', text: 'Continue', form: { ...POST_FORM, hasPayment: true } }, 'purchase'],
      [{ type: 'submit', text: 'Next', form: { ...POST_FORM, hasPassword: true } }, 'credential'],
      [{ role: 'button', tag: 'div', text: 'Buy now' }, 'purchase'],
      [{ role: 'button', tag: 'div', text: 'Post' }, 'send'],
      [{ text: 'Delete account' }, 'account_change'],
      [{ text: 'I agree' }, 'account_change'],
      [{ tag: 'input', type: 'password', editable: true }, 'credential'],
      [{ tag: 'input', autocomplete: 'one-time-code', editable: true }, 'credential'],
      [{ tag: 'input', autocomplete: 'cc-number', editable: true }, 'payment_details'],
      [{ tag: 'input', type: 'file' }, 'send'],
      [{ tag: 'iframe', frameOrigin: 'https://pay.example' }, 'unreadable'],
      [{ tag: 'iframe', frameOrigin: 'https://www.google.com', captchaFrame: true }, 'captcha'],
      [
        {
          type: 'submit',
          text: 'Search',
          form: { ...POST_FORM, method: 'get', fieldTypes: ['search', 'submit'] },
        },
        'interact',
      ],
    ];
    for (const [target, expected] of cases) {
      expect(classOf(click, facts({ target: element(target) })), JSON.stringify(target)).toBe(
        expected,
      );
    }
  });

  it('reads a click on the browser bar as browsing and a click it cannot place as unreadable', () => {
    expect(classOf(click, facts({ pointAboveViewport: true, pointInViewport: false }))).toBe(
      'browse',
    );
    expect(classOf(click, facts({ pointInViewport: false }))).toBe('unreadable');
    expect(classOf(click, facts({ target: null }))).toBe('unreadable');
  });

  it('hands every input to the person while a typed password waits in the page', () => {
    const page = facts({ filledPassword: true, target: element({ tag: 'a', text: 'Show' }) });
    expect(classifyCloudHostScreenStep(click, page)).toEqual({
      actionClass: 'credential',
      note: 'filled_password',
    });
  });

  it('classes typing by the focused field, a card number in the text, and a newline that submits', () => {
    const type = (text: string): DeviceStepRequest => ({ tool: 'device_type', text });
    const field = element({ tag: 'input', type: 'text', editable: true, form: POST_FORM });
    expect(classOf(type('hello'), facts({ focused: field }))).toBe('interact');
    expect(classOf(type('hello\n'), facts({ focused: field }))).toBe('submit');
    expect(classOf(type('4111 1111 1111 1111'), facts({ focused: field }))).toBe('payment_details');
    expect(
      classOf(
        type('hunter2'),
        facts({ focused: element({ tag: 'input', type: 'password', editable: true }) }),
      ),
    ).toBe('credential');
    expect(classOf(type('example.com'), facts({ pageHasFocus: false }))).toBe('unreadable');
  });

  it('classes Enter by what it submits, and Enter in a composer as a send', () => {
    const enter: DeviceStepRequest = { tool: 'device_key', key: 'enter', modifiers: [] };
    const sendKeys: DeviceStepRequest = {
      tool: 'device_key',
      key: 'enter',
      modifiers: ['control'],
    };
    const field = element({ tag: 'input', type: 'email', editable: true, form: POST_FORM });
    const composer = element({ tag: 'div', editable: true });
    expect(classOf(enter, facts({ focused: field }))).toBe('submit');
    expect(classOf(enter, facts({ focused: composer }))).toBe('send');
    expect(classOf(sendKeys, facts({ focused: composer }))).toBe('send');
    expect(
      classOf({ tool: 'device_key', key: 'tab', modifiers: [] }, facts({ focused: field })),
    ).toBe('interact');
  });

  it('finds card numbers by Luhn, not by any long number', () => {
    expect(containsCardNumber('4111-1111-1111-1111')).toBe(true);
    expect(containsCardNumber('order 1234567890123')).toBe(false);
  });
});

describe('what a class does', () => {
  it('only tightens under a rule and asks for ordinary input at Ask every time', () => {
    expect(cloudComputerDisposition('purchase', {})).toBe('ask');
    expect(cloudComputerDisposition('purchase', { rules: { purchase: 'never' } })).toBe('never');
    expect(cloudComputerDisposition('credential', {})).toBe('take_over');
    expect(cloudComputerDisposition('interact', {})).toBe('act');
    expect(cloudComputerDisposition('interact', { askEveryTime: true })).toBe('ask');
    expect(cloudComputerDisposition('browse', { askEveryTime: true })).toBe('act');
  });
});

describe('the address blocklist for opening a page', () => {
  it('refuses local, private, metadata and obfuscated addresses, and sites the workspace denies', () => {
    for (const url of [
      'http://169.254.169.254/latest/meta-data/',
      'http://127.0.0.1:8080/',
      'http://[::1]/',
      'http://10.1.2.3/',
      'http://192.168.1.1/',
      'http://localhost/',
      'http://printer.local/',
      'http://metadata.google.internal/',
      'http://2852039166/',
      'http://0x7f000001/',
      'http://intranet/',
      'ftp://example.com/',
    ]) {
      expect(cloudHostNavigateRefusal(url, null), url).not.toBeNull();
    }
    expect(cloudHostNavigateRefusal('https://example.com/', null)).toBeNull();
    expect(
      cloudHostNavigateRefusal('https://blocked.example/', {
        allow: [],
        deny: ['blocked.example'],
      }),
    ).not.toBeNull();
  });

  it('decides a navigation without waking the computer', async () => {
    const wake = vi.fn();
    const assessment = await assessCloudHostCall(
      { userId: 'u', agentId: 'a', conversationId: 'c', planTier: 'max', rules: {} },
      { qualifiedName: 'device_browser_navigate', args: { url: 'http://169.254.169.254/' } },
      { toolApprovalPolicy: 'autonomous' },
      { wake, inspect: vi.fn() },
    );
    expect(assessment?.disposition).toBe('never');
    expect(wake).not.toHaveBeenCalled();
  });
});
