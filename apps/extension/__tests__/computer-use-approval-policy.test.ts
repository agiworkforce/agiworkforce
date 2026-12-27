import { describe, expect, it, vi } from 'vitest';
import {
  type ActionActivation,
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

const activationOf = (
  kind: 'navigation' | 'download' | 'none',
  submitsForm = false,
): ActionActivation => ({ url: null, kind, method: null, submitsForm });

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
    ).toEqual({ alwaysAsk: true, reason: 'download', runsCode: true });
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
        pageUrl: 'https://www.example.com/orders',
      }),
    ).toEqual({ alwaysAsk: false });
  });

  it.each([
    ['https://secure.chase.com/web/auth', 'banking'],
    ['https://mychart.example-health.org/MyChart', 'health'],
    ['https://accounts.google.com/signin', 'identity_provider'],
    ['https://my.1password.com/vaults', 'password_manager'],
  ] as const)(
    'asks before console and network reads on %s (EXT-SENSITIVE-SITE-READ-APPROVAL-01)',
    (pageUrl, siteClass) => {
      for (const toolName of ['read_console', 'read_network']) {
        expect(approvalRequirement({ toolName, args: {}, pageUrl })).toEqual({
          alwaysAsk: true,
          reason: 'sensitive_site',
          siteClass,
        });
      }
    },
  );

  it('never asks before handing the page to the user, even on a sensitive site', () => {
    expect(
      approvalRequirement({
        toolName: 'ask_user_to_take_over',
        args: {},
        pageUrl: 'https://secure.chase.com/web/auth',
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
      const got = approvalRequirement({
        toolName,
        args: toolName === 'press_key' ? { key: 'Enter' } : {},
        pageUrl: plain,
        targetSignature,
      }).reason;
      // The word list for card numbers and keys is about what is typed: a click or a hover on such a
      // field only focuses it, and typing into it is what asks.
      const typedFieldWords =
        reason === 'sensitive_input' && !targetSignature.includes('|password|');
      // Hover is judged by the same words as a click (a hover can open a menu, a drop target or a tooltip
      // that a script acts on); no decision record names it routine.
      if (typedFieldWords && toolName !== 'press_key') expect(got).not.toBe('sensitive_input');
      else expect(got).toBe(reason);
    }
  });

  it('always asks before a click that starts a download (EXT-DOWNLOAD-CLICK-APPROVAL-01)', () => {
    expect(
      approvalRequirement({
        toolName: 'click',
        args: {},
        pageUrl: plain,
        targetSignature: 'a||||Latest results',
        activation: activationOf('download'),
      }),
    ).toEqual({ alwaysAsk: true, reason: 'download', runsCode: true });
    expect(
      approvalRequirement({
        toolName: 'press_key',
        args: { key: 'Enter' },
        pageUrl: plain,
        targetSignature: 'a||||Latest results',
        activation: activationOf('download'),
      }),
    ).toEqual({ alwaysAsk: true, reason: 'download', runsCode: true });
    for (const activation of [activationOf('navigation'), activationOf('none'), undefined]) {
      expect(
        approvalRequirement({
          toolName: 'click',
          args: {},
          pageUrl: plain,
          targetSignature: 'a||||Latest results',
          activation,
        }),
      ).toEqual({ alwaysAsk: false });
    }
  });

  it('still refuses a purchase control even when it would also download', () => {
    expect(
      approvalRequirement({
        toolName: 'click',
        args: {},
        pageUrl: plain,
        targetSignature: 'button||||Place order',
        activation: activationOf('download'),
      }).reason,
    ).toBe('purchase');
  });

  describe('purchase submission coverage (EXT-PURCHASE-SUBMISSION-COVERAGE-01)', () => {
    const click = (targetSignature: string, pageUrl = plain) =>
      approvalRequirement({ toolName: 'click', args: {}, pageUrl, targetSignature });

    it.each([
      'Realizar pedido',
      'Pagar ahora',
      'Finalizar compra',
      'Passer la commande',
      'Payer maintenant',
      'Jetzt kaufen',
      'Zahlungspflichtig bestellen',
      'Acquista ora',
      'Conferma ordine',
      'Comprar agora',
      'Nu betalen',
      '注文を確定する',
      '提交订单',
      '立即支付',
      '결제하기',
      'Order now',
      'Confirm booking',
    ])('treats the %s button as completing a purchase', (label) => {
      expect(click(`button||||${label}`)).toEqual({ alwaysAsk: true, reason: 'purchase' });
    });

    it('treats a link styled as a button the same as a button', () => {
      expect(click('a||||Place your order').reason).toBe('purchase');
      expect(click('div|link|||Complete purchase').reason).toBe('purchase');
    });

    it('reads the control name when a store ships an icon or an unlisted language', () => {
      expect(click('input||submit|placeYourOrder1|').reason).toBe('purchase');
      expect(click('button||button|place_order|').reason).toBe('purchase');
    });

    it('does not treat a link named for a page or a product as completing a purchase', () => {
      for (const label of [
        'Buy iPhone',
        'Purchase history',
        'Pay bills',
        'Order now and save',
        'Jetzt kaufen',
        'Comprar ahora',
      ]) {
        expect(click(`a||||${label}`).reason).not.toBe('purchase');
        expect(click(`div|link|||${label}`).reason).not.toBe('purchase');
      }
    });

    it('asks before a plain button that submits a form on a checkout page, whatever its name', () => {
      const checkout = 'https://shop.example.com/checkout/review';
      expect(
        approvalRequirement({
          toolName: 'click',
          args: {},
          pageUrl: checkout,
          targetSignature: 'button||||Weiter',
          activation: activationOf('none', true),
        }),
      ).toEqual({ alwaysAsk: true, reason: 'purchase' });
      expect(
        approvalRequirement({
          toolName: 'click',
          args: {},
          pageUrl: plain,
          targetSignature: 'button||||Weiter',
          activation: activationOf('none', true),
        }),
        // Sending a form is consequential on any page, whatever its button says ("Apply for me"
        // still stops before the final submit); only a GET form, a search or a filter, is routine.
      ).toEqual({ alwaysAsk: true, reason: 'publish' });
      expect(
        approvalRequirement({
          toolName: 'click',
          args: {},
          pageUrl: plain,
          targetSignature: 'button||||Search',
          activation: { ...activationOf('none', true), method: 'GET' },
        }),
      ).toEqual({ alwaysAsk: false });
      expect(
        approvalRequirement({
          toolName: 'click',
          args: {},
          pageUrl: checkout,
          targetSignature: 'button||||Show details',
        }),
      ).toEqual({ alwaysAsk: false });
    });

    it('does not mistake a product card link or a plain button for a purchase', () => {
      expect(
        click(`a||||Acme widget with free shipping. Buy now ${'and save more '.repeat(5)}`).reason,
      ).not.toBe('purchase');
      expect(click('button||||Ver métodos de pago').reason).not.toBe('purchase');
      expect(click('button||||Next page')).toEqual({ alwaysAsk: false });
    });

    it('asks before any submit control or Enter on a checkout page', () => {
      for (const pageUrl of [
        'https://shop.example.com/checkout',
        'https://shop.example.com/checkout/payment?step=2',
        'https://shop.example.com/cart/payment',
        'https://checkout.shop.example.com/c/abc',
      ]) {
        expect(click('button||submit||Weiter', pageUrl)).toEqual({
          alwaysAsk: true,
          reason: 'purchase',
        });
        expect(
          approvalRequirement({
            toolName: 'press_key',
            args: { key: 'Enter' },
            pageUrl,
            targetSignature: 'input||text|couponCode|Coupon',
          }),
        ).toEqual({ alwaysAsk: true, reason: 'purchase' });
        expect(
          approvalRequirement({
            toolName: 'press_key',
            args: { key: ' ' },
            pageUrl,
            targetSignature: 'button||submit||Weiter',
          }).reason,
        ).toBe('purchase');
      }
    });

    it('leaves an ordinary page and non-submitting keys alone', () => {
      expect(click('button||submit||Weiter', 'https://example.com/contact')).toEqual({
        alwaysAsk: false,
      });
      expect(
        approvalRequirement({
          toolName: 'press_key',
          args: { key: 'Tab' },
          pageUrl: 'https://shop.example.com/checkout',
          targetSignature: 'input||text|couponCode|Coupon',
        }),
      ).toEqual({ alwaysAsk: false });
      expect(click('button||button||Apply coupon', 'https://shop.example.com/checkout')).toEqual({
        alwaysAsk: false,
      });
    });

    it('still asks before Enter in a text field on an ordinary page, which may send it', () => {
      expect(
        approvalRequirement({
          toolName: 'press_key',
          args: { key: 'Enter' },
          pageUrl: 'https://example.com/contact',
          targetSignature: 'input||text|name|Name',
        }),
      ).toEqual({ alwaysAsk: true, reason: 'publish', finalSubmit: true });
    });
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
    'Enter in a message field is a send like the Send button (modifiers %j)',
    (modifiers) => {
      const requirement = approvalRequirement({
        toolName: 'press_key',
        args: { key: 'Enter', modifiers },
        pageUrl: page,
        targetSignature: composer,
      });
      expect(requirement).toEqual({ alwaysAsk: true, reason: 'publish', finalSubmit: true });
      // The final send asks once in Auto (D-2026-12-12-04).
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
          submitsForm: true,
        },
      }),
    ).toEqual({ alwaysAsk: true, reason: 'publish', finalSubmit: true });
  });

  it('Enter in a composer named after a search channel still asks', () => {
    expect(
      approvalRequirement({
        toolName: 'press_key',
        args: { key: 'Enter' },
        pageUrl: page,
        targetSignature: 'div|textbox|||Message #search-team|',
      }),
    ).toEqual({ alwaysAsk: true, reason: 'publish', finalSubmit: true });
  });

  it('Enter in a text field with no form asks', () => {
    expect(
      approvalRequirement({
        toolName: 'press_key',
        args: { key: 'Enter' },
        pageUrl: page,
        targetSignature: 'textarea||||Write a message|',
        activation: { url: null, kind: 'none', method: null, submitsForm: false },
      }),
    ).toEqual({ alwaysAsk: true, reason: 'publish', finalSubmit: true });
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

  it('Enter in a text field of a form asks, a GET form included when the field is not a search field', () => {
    const enter = (method: 'get' | 'post') =>
      approvalRequirement({
        toolName: 'press_key',
        args: { key: 'Enter' },
        pageUrl: page,
        targetSignature: 'input||text||Message|',
        activation: { url: page, kind: 'navigation', method, submitsForm: true },
      });
    expect(enter('post')).toEqual({ alwaysAsk: true, reason: 'publish', finalSubmit: true });
    // A form with no method attribute reports `get`, which is also what a script-submitted chat or
    // application form looks like: the method does not make a text field a search box.
    expect(enter('get')).toEqual({ alwaysAsk: true, reason: 'publish', finalSubmit: true });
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
      ).toEqual({ alwaysAsk: true, reason: 'publish', finalSubmit: true });
  });

  it('Enter in a GET form is a search only in a search field, not whatever the field is called', () => {
    const find = {
      url: 'https://library.example.com/find?query=',
      kind: 'navigation',
      method: 'get',
      submitsForm: true,
    } as const;
    expect(
      approvalRequirement({
        toolName: 'press_key',
        args: { key: 'Enter' },
        pageUrl: page,
        targetSignature: 'input||text|query|Find a book|',
        activation: find,
      }),
    ).toEqual({ alwaysAsk: true, reason: 'publish', finalSubmit: true });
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
          submitsForm: true,
        },
      }),
    ).toEqual({ alwaysAsk: true, reason: 'sensitive_site', siteClass: 'banking' });
  });

  it('typing a line break is decided as the Enter it can be, except in a native text area and a search field', () => {
    const typed = (targetSignature: string, text: string) =>
      approvalRequirement({ toolName: 'type', args: { text }, pageUrl: page, targetSignature });
    // The driver refuses a line break in a single-line field; in an editor it is inserted, and what the
    // editor does with it (a composer sends on Enter) is not known, so it asks as Enter does.
    expect(typed(composer, 'Sounds good\n')).toEqual({
      alwaysAsk: true,
      reason: 'publish',
      finalSubmit: true,
    });
    expect(typed('input||text|subject|Subject|', 'Hello\n')).toEqual({
      alwaysAsk: true,
      reason: 'publish',
      finalSubmit: true,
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
          submitsForm: false,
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
        activation: {
          url: 'https://www.paypal.com/activity',
          kind: 'navigation',
          method: null,
          submitsForm: false,
        },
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
          submitsForm: true,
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
          submitsForm: true,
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
        activation: {
          url: 'https://www.paypal.com/pay',
          kind: 'navigation',
          method: 'post',
          submitsForm: true,
        },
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
        activation: {
          url: 'https://example.com/more',
          kind: 'navigation',
          method: null,
          submitsForm: false,
        },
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
      'close_tab',
      { tabId: 7, returnToTabId: 8 },
      { tabPlan: { ...plan(plain), action: 'close_tab', returnTabId: 8, returnUrl: bank } },
    ],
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
