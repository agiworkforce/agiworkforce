import { describe, expect, it } from 'vitest';

import { buildCustomerEmail, buildStaffAlertEmail } from '../content';
import { CUSTOMER_NOTIFICATION_EVENTS, STAFF_NOTIFICATION_EVENTS } from '../outbox';

const REFERENCE = 'AGI-20261213-ABCD1234';

describe('customer support emails', () => {
  it.each(CUSTOMER_NOTIFICATION_EVENTS)(
    '%s carries the reference, a link and no content',
    (event) => {
      const email = buildCustomerEmail({
        event,
        reference: REFERENCE,
        conversationUrl: 'https://example.test/support?conversation=abc',
      });
      for (const part of [email.subject, email.text, email.html]) {
        expect(part).toContain(REFERENCE);
      }
      expect(email.text).toContain('https://example.test/support?conversation=abc');
      expect(email.text).toMatch(/Replies to this email are not read/);
    },
  );

  it('says how to read the reply when no link can be given', () => {
    const email = buildCustomerEmail({
      event: 'staff_reply',
      reference: REFERENCE,
      conversationUrl: null,
    });
    expect(email.text).not.toMatch(/https?:/);
    expect(email.text).toMatch(/same browser/);
  });

  it('escapes the link in the HTML part', () => {
    const email = buildCustomerEmail({
      event: 'staff_reply',
      reference: REFERENCE,
      conversationUrl: 'https://example.test/support?conversation=a&access="x"',
    });
    expect(email.html).not.toContain('"x"');
    expect(email.html).toContain('&amp;access=');
  });
});

describe('staff alert emails', () => {
  it.each(STAFF_NOTIFICATION_EVENTS)(
    '%s names only the reference, category, priority and the desk link',
    (event) => {
      const email = buildStaffAlertEmail({
        event,
        reference: REFERENCE,
        category: 'billing',
        priority: 'high',
        deskUrl: 'https://example.test/admin/support?case=1',
        unprovenRequester: false,
      });
      expect(email.text.split('\n').filter((line) => line.trim().length > 0)).toEqual([
        expect.any(String),
        `Reference: ${REFERENCE}`,
        'Category: Billing',
        'Priority: high',
        'Open it in the support desk: https://example.test/admin/support?case=1',
      ]);
    },
  );

  it('does not call a visitor, or whoever writes on a recovery or an appeal, a customer', () => {
    const alert = (unprovenRequester: boolean) =>
      buildStaffAlertEmail({
        event: 'staff_customer_waiting',
        reference: REFERENCE,
        category: 'account_access',
        priority: 'normal',
        deskUrl: 'https://example.test/admin/support?case=1',
        unprovenRequester,
      });
    expect(alert(false).subject).toMatch(/Customer waiting/);
    for (const part of Object.values(alert(true))) {
      expect(part).not.toMatch(/customer|recovery|appeal/i);
    }
  });
});
