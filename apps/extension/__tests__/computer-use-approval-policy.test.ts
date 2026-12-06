import { describe, expect, it, vi } from 'vitest';
import {
  alwaysAskRefusal,
  approvalRequirement,
  classifySensitiveSite,
  describeApprovalReason,
} from '../src/features/computer-use/approvalPolicy';
import { asksInAutoMode } from '../src/features/computer-use/crucialActions';

vi.stubGlobal('chrome', {
  tabs: { get: async () => ({ url: 'https://example.com/form' }) },
  runtime: { id: 'test-extension', lastError: null },
});
const { resolveApprovalRequirement } = await import('../src/features/computer-use/agentLoop');

describe('classifySensitiveSite', () => {
  it.each([
    ['https://secure.chase.com/web/auth', 'banking'],
    ['https://www.firstcitizensbank.com', null],
    ['https://online.bank-of-somewhere.com/login', 'banking'],
    ['https://mychart.example-health.org/MyChart', 'health'],
    ['https://www.kp.org/', 'health'],
    ['https://accounts.google.com/o/oauth2/v2/auth', 'identity_provider'],
    ['https://acme.okta.com/app', 'identity_provider'],
    ['https://sso.acme.com/start', 'identity_provider'],
    ['https://my.1password.com/vaults', 'password_manager'],
    ['https://vault.bitwarden.com/#/vault', 'password_manager'],
    ['https://example.com/banking-news', null],
    ['https://notchase.com/', null],
    ['chrome://settings', null],
    ['not a url', null],
  ])('%s is %s', (url, expected) => {
    expect(classifySensitiveSite(url)).toBe(expected);
  });
});

describe('approvalRequirement', () => {
  const plain = 'https://example.com/form';

  it('always asks before a download', () => {
    expect(
      approvalRequirement({ toolName: 'download_file', args: { url: 'x' }, pageUrl: plain }),
    ).toEqual({ alwaysAsk: true, reason: 'download' });
  });

  it('always asks for user-selected uploads even on ordinary sites with a known input', () => {
    expect(
      approvalRequirement({
        toolName: 'upload_file',
        args: { index: 3 },
        pageUrl: plain,
        targetSignature: 'input||file|resume|Upload resume',
      }),
    ).toEqual({ alwaysAsk: true, reason: 'upload' });
  });

  it('treats a click or type on a file input as an upload', () => {
    expect(
      approvalRequirement({
        toolName: 'click',
        args: { index: 3 },
        pageUrl: plain,
        targetSignature: 'input||file|cv|Upload',
      }),
    ).toEqual({ alwaysAsk: true, reason: 'upload' });
    expect(
      approvalRequirement({
        toolName: 'click',
        args: { selector: 'input[type="file"]' },
        pageUrl: plain,
      }),
    ).toEqual({ alwaysAsk: true, reason: 'upload' });
  });

  it('asks before typing into a password or payment field', () => {
    expect(
      approvalRequirement({
        toolName: 'type',
        args: { index: 1, text: 'hunter2' },
        pageUrl: plain,
        targetSignature: 'input||password|pw|',
      }),
    ).toEqual({ alwaysAsk: true, reason: 'sensitive_input' });
    expect(
      approvalRequirement({
        toolName: 'type',
        args: { index: 2, text: '4242' },
        pageUrl: plain,
        targetSignature: 'input||text|cc|Card number',
      }).reason,
    ).toBe('sensitive_input');
    expect(
      approvalRequirement({
        toolName: 'type',
        args: { index: 2, text: 'Ada' },
        pageUrl: plain,
        targetSignature: 'input||text|first_name|First name',
      }),
    ).toEqual({ alwaysAsk: false });
  });

  it('defaults every acting or reading step on a sensitive site to ask', () => {
    for (const toolName of ['click', 'type', 'scroll', 'read_dom', 'screenshot', 'find']) {
      expect(
        approvalRequirement({ toolName, args: {}, pageUrl: 'https://www.paypal.com/myaccount' }),
      ).toEqual({ alwaysAsk: true, reason: 'sensitive_site', siteClass: 'banking' });
    }
  });

  it('asks before navigating to a sensitive site or an authorization request', () => {
    expect(
      approvalRequirement({
        toolName: 'navigate',
        args: { url: 'https://lastpass.com/vault' },
        pageUrl: plain,
      }),
    ).toEqual({ alwaysAsk: true, reason: 'sensitive_site', siteClass: 'password_manager' });
    expect(
      approvalRequirement({
        toolName: 'navigate',
        args: {
          url: 'https://github.com/login/oauth/authorize?client_id=abc&redirect_uri=https://x.test',
        },
        pageUrl: plain,
      }).reason,
    ).toBe('authorization');
  });

  it('asks before acting on a consent screen or a permissions page', () => {
    expect(
      approvalRequirement({
        toolName: 'click',
        args: { index: 1 },
        pageUrl: 'https://app.example.com/oauth/authorize?client_id=a&response_type=code',
      }).reason,
    ).toBe('authorization');
    expect(
      approvalRequirement({
        toolName: 'click',
        args: { index: 1 },
        pageUrl: 'https://github.com/settings/applications',
      }).reason,
    ).toBe('permission_change');
    expect(
      approvalRequirement({
        toolName: 'scroll',
        args: {},
        pageUrl: 'https://github.com/settings/applications',
      }),
    ).toEqual({ alwaysAsk: false });
  });

  it('leaves routine steps on an ordinary page to the ask-before-acting preference', () => {
    expect(
      approvalRequirement({
        toolName: 'click',
        args: { index: 1 },
        pageUrl: plain,
        targetSignature: 'button||||Next page',
      }),
    ).toEqual({ alwaysAsk: false });
    expect(
      approvalRequirement({
        toolName: 'read_network',
        args: {},
        pageUrl: 'https://secure.chase.com',
      }),
    ).toEqual({ alwaysAsk: false });
  });

  it('rejects unsupported actions before they can inherit the full-control preference', () => {
    expect(() =>
      approvalRequirement({ toolName: 'execute_arbitrary_script', args: {}, pageUrl: plain }),
    ).toThrow('Unsupported browser action');
  });

  it.each(['click', 'hover', 'press_key'])('%s requires an identified live target', (toolName) => {
    for (const targetSignature of [null, '', 'input', 'input||||']) {
      expect(approvalRequirement({ toolName, args: {}, pageUrl: plain, targetSignature })).toEqual({
        alwaysAsk: true,
        reason: 'unidentified_input',
      });
    }
  });

  it.each(['click', 'hover', 'press_key'])('%s cannot bypass sensitive controls', (toolName) => {
    for (const [targetSignature, reason] of [
      ['input||password|password|Password', 'sensitive_input'],
      ['input||text|creditCardNumber|', 'sensitive_input'],
      ['input||text|private_key|', 'sensitive_input'],
      ['input||text|apiToken|', 'sensitive_input'],
      ['input||file|resume|Upload resume', 'upload'],
      ['button||||Sign in', 'authentication'],
      ['button||||Authorize', 'authorization'],
      ['button||||Pay now', 'purchase'],
      ['button||||Publish post', 'publish'],
      ['button||||Revoke access', 'permission_change'],
    ] as const) {
      expect(
        approvalRequirement({ toolName, args: {}, pageUrl: plain, targetSignature }).reason,
      ).toBe(reason);
    }
  });

  it.each(['drag', 'swipe'])('%s binds mandatory approval to both endpoints', (toolName) => {
    const normal = 'div||||A calendar event';
    const sensitive = 'input||password|password|Password';
    for (const [sourceSignature, destinationSignature, reason] of [
      [sensitive, normal, 'sensitive_input'],
      [normal, sensitive, 'sensitive_input'],
      [normal, 'button||||Publish', 'publish'],
      ['button||||Pay now', normal, 'purchase'],
      [normal, null, 'unidentified_input'],
      [null, normal, 'unidentified_input'],
      ['stale-index', normal, 'unidentified_input'],
    ] as const) {
      expect(
        approvalRequirement({
          toolName,
          args: {},
          pageUrl: plain,
          sourceSignature,
          destinationSignature,
        }),
      ).toEqual({ alwaysAsk: true, reason });
    }
    expect(
      approvalRequirement({
        toolName,
        args: {},
        pageUrl: plain,
        sourceSignature: normal,
        destinationSignature: 'div||||Thursday column',
      }),
    ).toEqual({ alwaysAsk: false });
  });

  it.each(['hover', 'press_key', 'drag', 'swipe'])(
    '%s retains the mandatory authorization and permission-page gates',
    (toolName) => {
      expect(
        approvalRequirement({
          toolName,
          args: {},
          pageUrl: 'https://app.example.com/oauth/authorize?client_id=a&response_type=code',
        }).reason,
      ).toBe('authorization');
      expect(
        approvalRequirement({
          toolName,
          args: {},
          pageUrl: 'https://github.com/settings/applications',
        }).reason,
      ).toBe('permission_change');
      expect(
        approvalRequirement({ toolName, args: {}, pageUrl: 'https://github.com/login' }).reason,
      ).toBe('authentication');
    },
  );

  it.each(['click', 'hover', 'press_key', 'drag', 'swipe'])(
    '%s asks if the acting page could not be established',
    (toolName) => {
      expect(
        approvalRequirement({
          toolName,
          args: {},
          pageUrl: null,
          targetSignature: 'button||||Next page',
          sourceSignature: 'div||||Calendar item',
          destinationSignature: 'div||||Thursday column',
        }).reason,
      ).toBe('unidentified_input');
    },
  );

  it('explains the reason to the person asked and in a refusal', () => {
    expect(
      describeApprovalReason({ alwaysAsk: true, reason: 'sensitive_site', siteClass: 'health' }),
    ).toContain('health site');
    expect(describeApprovalReason({ alwaysAsk: false })).toBeNull();
    expect(alwaysAskRefusal({ alwaysAsk: true, reason: 'download' })).toContain(
      'always needs approval',
    );
  });
});

describe('a keyboard send asks like the Send button', () => {
  const page = 'https://mail.example.com/inbox';
  const composer = 'div|textbox|||Message Body|';

  it.each([[[]], [['Control']], [['Meta']], [['Shift']]])(
    'Enter in a message field asks like the Send button (modifiers %j)',
    (modifiers) => {
      const requirement = approvalRequirement({
        toolName: 'press_key',
        args: { key: 'Enter', modifiers },
        pageUrl: page,
        targetSignature: composer,
      });
      expect(requirement).toEqual({ alwaysAsk: true, reason: 'publish' });
      expect(asksInAutoMode(requirement)).toBe(true);
    },
  );

  it('Enter in a text field whose form posts asks', () => {
    expect(
      approvalRequirement({
        toolName: 'press_key',
        args: { key: 'Enter' },
        pageUrl: page,
        targetSignature: 'input||text|reply|Reply|',
        activation: {
          url: 'https://mail.example.com/send',
          kind: 'navigation',
          method: 'post',
        },
      }),
    ).toEqual({ alwaysAsk: true, reason: 'publish' });
  });

  it('Enter in a composer named after a search channel still asks', () => {
    expect(
      approvalRequirement({
        toolName: 'press_key',
        args: { key: 'Enter' },
        pageUrl: page,
        targetSignature: 'div|textbox|||Message #search-team|',
      }),
    ).toEqual({ alwaysAsk: true, reason: 'publish' });
  });

  it('Enter in a text field with no form asks', () => {
    expect(
      approvalRequirement({
        toolName: 'press_key',
        args: { key: 'Enter' },
        pageUrl: page,
        targetSignature: 'textarea||||Write a message|',
        activation: { url: null, kind: 'none', method: null },
      }),
    ).toEqual({ alwaysAsk: true, reason: 'publish' });
  });

  it.each([
    'input||search|q||',
    'input|searchbox|text|||',
    'div|searchbox|||Search mail|',
    'input||text|search|Search this site|',
  ])('Enter in a search field does not ask (%s)', (targetSignature) => {
    expect(
      approvalRequirement({
        toolName: 'press_key',
        args: { key: 'Enter' },
        pageUrl: page,
        targetSignature,
      }),
    ).toEqual({ alwaysAsk: false });
  });

  it('Enter in a text field of a form that names no action or method asks', () => {
    expect(
      approvalRequirement({
        toolName: 'press_key',
        args: { key: 'Enter' },
        pageUrl: page,
        targetSignature: 'input||text||Message|',
        activation: { url: page, kind: 'navigation', method: 'get' },
      }),
    ).toEqual({ alwaysAsk: true, reason: 'publish' });
  });

  it('Enter in a text box or combobox that is not a single-line search input asks', () => {
    for (const targetSignature of ['textarea|combobox||q|Search|', 'div|combobox|||Search|'])
      expect(
        approvalRequirement({
          toolName: 'press_key',
          args: { key: 'Enter' },
          pageUrl: page,
          targetSignature,
        }),
      ).toEqual({ alwaysAsk: true, reason: 'publish' });
  });

  it('Enter in a GET form asks unless the field is a search field', () => {
    const find = {
      url: 'https://library.example.com/find?query=',
      kind: 'navigation',
      method: 'get',
    } as const;
    expect(
      approvalRequirement({
        toolName: 'press_key',
        args: { key: 'Enter' },
        pageUrl: page,
        targetSignature: 'input||text|query|Find a book|',
        activation: find,
      }),
    ).toEqual({ alwaysAsk: true, reason: 'publish' });
    expect(
      approvalRequirement({
        toolName: 'press_key',
        args: { key: 'Enter' },
        pageUrl: page,
        targetSignature: 'input||search|query|Find a book|',
        activation: find,
      }),
    ).toEqual({ alwaysAsk: false });
  });

  it('Enter in a search field that submits into a bank asks', () => {
    expect(
      approvalRequirement({
        toolName: 'press_key',
        args: { key: 'Enter' },
        pageUrl: page,
        targetSignature: 'input||search|q|Search|',
        activation: {
          url: 'https://secure.chase.com/search?q=',
          kind: 'navigation',
          method: 'get',
        },
      }),
    ).toEqual({ alwaysAsk: true, reason: 'sensitive_site', siteClass: 'banking' });
  });

  it('typing a line break into an editor asks like Enter', () => {
    const typed = (targetSignature: string, text: string) =>
      approvalRequirement({ toolName: 'type', args: { text }, pageUrl: page, targetSignature });
    expect(typed(composer, 'Sounds good\n')).toEqual({ alwaysAsk: true, reason: 'publish' });
    expect(typed(composer, 'Line one\r\nLine two')).toEqual({
      alwaysAsk: true,
      reason: 'publish',
    });
    expect(typed('input||text|subject|Subject|', 'Hello\n')).toEqual({
      alwaysAsk: true,
      reason: 'publish',
    });
    expect(typed('input||search|q|Search|', 'lakes\n')).toEqual({ alwaysAsk: false });
    expect(typed('textarea||||Cover letter|', 'Dear team,\n\nThanks')).toEqual({
      alwaysAsk: false,
    });
    expect(typed(composer, 'Sounds good')).toEqual({ alwaysAsk: false });
  });

  it('Enter on a button or link keeps the control-label rules', () => {
    for (const targetSignature of ['button||||Next page|', 'a||||Read more|']) {
      expect(
        approvalRequirement({
          toolName: 'press_key',
          args: { key: 'Enter' },
          pageUrl: page,
          targetSignature,
        }),
      ).toEqual({ alwaysAsk: false });
    }
    expect(
      approvalRequirement({
        toolName: 'press_key',
        args: { key: 'Enter' },
        pageUrl: page,
        targetSignature: 'a||||Statements|',
        activation: {
          url: 'https://www.paypal.com/activity',
          kind: 'navigation',
          method: null,
        },
      }),
    ).toEqual({ alwaysAsk: true, reason: 'sensitive_site', siteClass: 'banking' });
  });

  it('other keys in a message field do not ask', () => {
    for (const key of ['a', 'Backspace', 'ArrowUp', 'Tab']) {
      expect(
        approvalRequirement({
          toolName: 'press_key',
          args: { key },
          pageUrl: page,
          targetSignature: composer,
        }),
      ).toEqual({ alwaysAsk: false });
    }
  });
});

describe('a click whose link or form opens a sensitive site', () => {
  const plain = 'https://example.com/form';

  it('asks like navigate', () => {
    expect(
      approvalRequirement({
        toolName: 'click',
        args: { index: 2 },
        pageUrl: plain,
        targetSignature: 'a||||Your statements|',
        activation: { url: 'https://www.paypal.com/activity', kind: 'navigation', method: null },
      }),
    ).toEqual({ alwaysAsk: true, reason: 'sensitive_site', siteClass: 'banking' });
    expect(
      approvalRequirement({
        toolName: 'click',
        args: { index: 2 },
        pageUrl: plain,
        targetSignature: 'button||submit||Continue|',
        activation: {
          url: 'https://github.com/login/oauth/authorize?client_id=abc&redirect_uri=https://x.test',
          kind: 'navigation',
          method: 'get',
        },
      }).reason,
    ).toBe('authorization');
  });

  it.each(['Space', ' '])('a %j press on a submit button into a bank asks', (key) => {
    expect(
      approvalRequirement({
        toolName: 'press_key',
        args: { key },
        pageUrl: plain,
        targetSignature: 'button||submit||Continue|',
        activation: {
          url: 'https://secure.chase.com/transfer',
          kind: 'navigation',
          method: 'post',
        },
      }),
    ).toEqual({ alwaysAsk: true, reason: 'sensitive_site', siteClass: 'banking' });
  });

  it('keeps the purchase refusal ahead of the destination', () => {
    expect(
      approvalRequirement({
        toolName: 'click',
        args: { index: 2 },
        pageUrl: plain,
        targetSignature: 'button||submit||Pay now|',
        activation: { url: 'https://www.paypal.com/pay', kind: 'navigation', method: 'post' },
      }).reason,
    ).toBe('purchase');
  });

  it('leaves a link to an ordinary site alone', () => {
    expect(
      approvalRequirement({
        toolName: 'click',
        args: { index: 2 },
        pageUrl: plain,
        targetSignature: 'a||||Read more|',
        activation: { url: 'https://example.com/more', kind: 'navigation', method: null },
      }),
    ).toEqual({ alwaysAsk: false });
  });
});

describe('opening, switching, going back or reloading into a sensitive site', () => {
  const plain = 'https://example.com/form';
  const bank = 'https://secure.chase.com/accounts';
  const plan = (targetUrl: string) => ({
    action: 'open_tab',
    sourceTabId: 1,
    sourceUrl: plain,
    sourceDocumentId: 'a',
    targetDocumentId: null,
    returnDocumentId: null,
    targetTabId: null,
    targetUrl,
    returnTabId: null,
    returnUrl: null,
  });

  it.each([
    ['open_tab', { url: bank }, { tabPlan: plan(bank) }],
    ['switch_tab', { tabId: 7 }, { tabPlan: { ...plan(bank), action: 'switch_tab' } }],
    [
      'go_back',
      {},
      { historyTarget: { direction: 'back', sourceEntryId: 2, entryId: 1, url: bank } },
    ],
    [
      'go_forward',
      {},
      { historyTarget: { direction: 'forward', sourceEntryId: 1, entryId: 2, url: bank } },
    ],
    ['reload', {}, { navigationUrl: bank }],
  ] as const)('%s into a bank asks', (toolName, args, targets) => {
    const requirement = approvalRequirement({ toolName, args, pageUrl: plain, ...targets });
    expect(requirement).toEqual({
      alwaysAsk: true,
      reason: 'sensitive_site',
      siteClass: 'banking',
    });
    expect(asksInAutoMode(requirement)).toBe(true);
  });

  it('opening a tab on a sign-in consent screen asks', () => {
    const consent =
      'https://github.com/login/oauth/authorize?client_id=abc&redirect_uri=https://x.test';
    expect(
      approvalRequirement({ toolName: 'open_tab', args: { url: consent }, pageUrl: plain }).reason,
    ).toBe('authorization');
  });

  it('opening, switching, going back or reloading on ordinary sites keeps its usual rule', () => {
    const other = 'https://example.com/jobs';
    expect(
      approvalRequirement({
        toolName: 'open_tab',
        args: { url: other },
        pageUrl: plain,
        tabPlan: plan(other),
      }),
    ).toEqual({ alwaysAsk: false });
    expect(
      approvalRequirement({
        toolName: 'go_back',
        args: {},
        pageUrl: plain,
        historyTarget: { direction: 'back', sourceEntryId: 2, entryId: 1, url: other },
      }),
    ).toEqual({ alwaysAsk: true, reason: 'history_navigation' });
    expect(
      approvalRequirement({ toolName: 'reload', args: {}, pageUrl: plain, navigationUrl: plain }),
    ).toEqual({ alwaysAsk: true, reason: 'reload' });
  });
});

describe('the loop passes the planned destination to the policy', () => {
  it.each([
    ['switch_tab', { tabId: 7 }, { tabPlan: { targetUrl: 'https://my.1password.com/vaults' } }],
    ['go_back', {}, { historyTarget: { url: 'https://my.1password.com/vaults' } }],
  ] as const)('%s into a password manager asks', async (toolName, args, targets) => {
    await expect(
      resolveApprovalRequirement(1, toolName, args, {}, {
        targetSignature: null,
        ...targets,
      } as Parameters<typeof resolveApprovalRequirement>[4]),
    ).resolves.toEqual({
      alwaysAsk: true,
      reason: 'sensitive_site',
      siteClass: 'password_manager',
    });
  });
});
