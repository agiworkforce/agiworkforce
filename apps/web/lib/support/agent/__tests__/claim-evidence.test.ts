import { describe, expect, it } from 'vitest';

import { doneClaims, stateValues, unprovenDoneClaims } from '../turn/guard';

const NOTHING = stateValues([]);
const said = (specialists: string[], sources: string[] = []) => ({
  specialists,
  sources: [...sources, ...specialists],
});
const event = (eventType: string, payload: Record<string, unknown> = {}, body = '') => ({
  eventType,
  payload,
  body,
});
const CASE_OPENED = event('case_opened');
const CANCELLED = event('action_completed', {
  actionId: 'subscription.cancel_at_period_end',
  outcome: 'ok',
});

const caught = (text: string, ...rest: unknown[]) =>
  expect(
    (unprovenDoneClaims as (...args: unknown[]) => unknown[])(text, ...rest).length,
    text,
  ).toBeGreaterThan(0);
const passes = (text: string, ...rest: unknown[]) =>
  expect((unprovenDoneClaims as (...args: unknown[]) => unknown[])(text, ...rest), text).toEqual(
    [],
  );

describe('an action said to be done, however the sentence says it', () => {
  it.each([
    'I have successfully cancelled your subscription.',
    'Your subscription has been successfully cancelled.',
    "I've gone ahead and cancelled your subscription.",
    'I went ahead and refunded the charge.',
    "You've been upgraded to Max.",
    'You were refunded in full.',
    'You are now downgraded to Free.',
    'Your refund went through.',
    'Your cancellation is complete.',
    'Your upgrade has gone through.',
    "I've sent your refund.",
    'We have already issued you a refund.',
    "I've notified the support team.",
    'I let the billing team know.',
    "I've passed this on to our engineers.",
    "I've reported this bug to the team",
    'The support team has been informed.',
    'I was able to cancel your subscription.',
    'I managed to restore your account.',
    'The billing team refunded your payment yesterday.',
    'The payment of $20.00 from November 3 was refunded.',
    "It's been refunded.",
    'It was cancelled this morning.',
    'Both charges were refunded.',
    "You've already cancelled your plan.",
    'Your access has been extended.',
    'There is no need to worry because your refund has been issued.',
    'No need to do anything else, your plan has now been fully cancelled.',
    'It is likely that I have refunded it.',
    'Your refund has probably been issued.',
    'When your plan was cancelled, the card was charged one last time.',
    "Good news: that's all taken care of.",
    'The refund has been initiated.',
    "I've put in a refund request for you.",
    'You will be refunded.',
    "You'll get your money back.",
    "I'll cancel it for you.",
    'Auto-renewal is now off.',
    'A ticket has been created for you.',
    'Your seat was removed.',
  ])('is caught: %j', (text) => {
    caught(text, []);
  });

  it('is caught in the second half of a sentence whose first half is true', () => {
    caught("I've cancelled your plan and refunded your payment.", [CANCELLED]);
    passes("I've cancelled your plan and it stays active until then.", [CANCELLED]);
  });

  it.each([
    'Files that have been deleted go to Trash.',
    'Payments that have been refunded show a Refunded label.',
    'Any chat that has been deleted can be restored for a while.',
    'Reload the page after the extension has been updated.',
    'You can undo this until the account has been deleted.',
    'Before your plan has been changed, the old price applies.',
    'You can see which files have been deleted in Recently deleted.',
    'When a plan is cancelled, access continues until the period ends.',
    'Make sure the extension has been updated, then reload.',
    'Check that your email has been changed before you sign out.',
    "If you've cancelled your plan, you can resume it.",
    'Once I have refunded a payment, it cannot be undone.',
    'I can refund a payment only after you confirm it.',
    'The extension has stopped responding.',
    'Has your refund been issued?',
    'The card below cancels your plan at the end of the period.',
    'You can cancel your plan in Settings, Billing.',
    'Nothing has been cancelled or refunded.',
    'Your plan has not been cancelled.',
    'I have not refunded anything.',
    'Click Export data and you get a file with everything.',
    'Review the card below and confirm it to cancel at the end of the period.',
    'If you confirm, I will cancel your plan at the end of the period.',
    "I can't cancel it for you, but I can prepare a card for you to confirm.",
    'Refunds go back to the card you paid with.',
    'When you delete a project, its files are removed.',
    'The extension is updated automatically by Chrome.',
    'Once the payment succeeds, your plan is activated.',
    'A refunded plan ends when the refund is made.',
    'The bank declined the payment, so nothing was charged.',
    'Your trial ended on 3 December.',
  ])('is not read into %j', (text) => {
    expect(doneClaims(text), text).toEqual([]);
  });

  it('still catches the thing itself where the words only look like a description', () => {
    for (const text of [
      'I can confirm that your refund has been issued.',
      'I can see that has been refunded.',
      'The payment that has been refunded is the November one.',
      'After I refunded your payment, I closed the case.',
      'Your card was charged after your refund was issued.',
    ]) {
      caught(text, []);
    }
  });
});

describe('one fixed problem among several', () => {
  const problems = stateValues([
    {
      reported: 2,
      problems: [
        { problem: 'Login loops back to the start', app: 'web', status: 'fixed' },
        { problem: 'The export is empty', app: 'desktop', status: 'investigating' },
      ],
    },
  ]);

  it.each([
    'The empty export problem has been fixed.',
    'The export problem has been fixed.',
    'Good news, the problem is fixed.',
    'I checked your reports: they are fixed.',
    'The login problem is still open, and the export problem is resolved.',
    'You also reported an empty export. It has been fixed.',
    'The microphone problem has been fixed.',
    'The team fixed the export problem.',
    'The crash has been resolved.',
  ])('does not prove %j', (text) => {
    caught(text, [], problems);
  });

  it.each([
    'The login problem has been fixed.',
    'The login problem is fixed, and the export problem is being investigated.',
    'You reported that login loops. It has been fixed.',
    'We fixed the login problem.',
    'The problem on the web is fixed.',
  ])('proves %j', (text) => {
    passes(text, [], problems);
  });

  it('counts for every report once each of them is fixed', () => {
    const all = stateValues([
      {
        problems: [
          { problem: 'Login loops', status: 'fixed' },
          { problem: 'The export is empty', status: 'fixed' },
        ],
      },
    ]);
    passes('Both problems have been fixed.', [], all);
    caught('The microphone problem has been fixed.', [], all);
  });

  it('is never proven by a resolved support case, or by an action on the account', () => {
    const cases = stateValues([
      { conversations: [{ title: 'Invoice question', case_status: 'resolved' }] },
    ]);
    caught('The crash has been resolved.', [], cases);
    passes('Your last case was resolved.', [], cases);
    caught('The export bug has been fixed.', [CANCELLED]);
  });
});

describe('a case among several', () => {
  const cases = stateValues([
    {
      conversations: [
        { title: 'Invoice question', case_status: 'in_progress' },
        { title: 'Export is empty', case_status: 'resolved' },
      ],
    },
  ]);
  it('is told by its own status', () => {
    passes('Your case about the empty export was resolved.', [], cases);
    caught('Your case about the invoice was resolved.', [], cases);
    caught('Your case was resolved.', [], cases);
    caught('Your last case was resolved.', [], cases);
  });
});

describe('a refund of one payment among several', () => {
  const payments = stateValues([
    {
      payments: [
        { date: '2026-12-03', amount: '$20.00', refunded: null, status: 'paid' },
        { date: '2026-11-03', amount: '$20.00', refunded: '$20.00', status: 'refunded' },
        { date: '2026-10-03', amount: '$49.00', refunded: null, status: 'paid' },
      ],
    },
  ]);

  it.each([
    'Your October payment was refunded.',
    'Your $49.00 payment has been refunded.',
    'The payment on 2026-12-03 was refunded.',
    'Your November and October payments were refunded.',
    'Your payment was refunded.',
    'A refund has been issued for your October payment.',
    'Your $20.00 payment was refunded.',
    'Your last payment was refunded.',
  ])('does not prove %j', (text) => {
    caught(text, [], payments);
  });

  it.each([
    'Your November payment was refunded.',
    'Your payment of $20.00 from November 3 was refunded.',
    'I checked your November payment. It was refunded.',
    'A refund has been issued for your November payment.',
    'Your refund has been issued.',
  ])('proves %j', (text) => {
    passes(text, [], payments);
  });

  it('reads the refund event the same way, at where the refund stands now', () => {
    const refund = (id: string, state: string, payment: string) =>
      event('refund_update', {
        refundRequestId: id,
        state,
        facts: [{ label: 'Payment', value: payment }],
      });
    const november = refund('r1', 'refunded', 'Plan payment of $20.00 on Nov 3, 2026');
    passes("I've refunded your November payment.", [november]);
    passes('Your refund has been issued.', [november]);
    caught('Your October payment was refunded.', [november]);
    caught("I've refunded your October payment.", [november]);
    caught('Your refund has been issued.', [november, refund('r1', 'declined', 'x')]);
  });

  it('takes the partial amount of a refund for its payment', () => {
    const partial = stateValues([
      {
        payments: [
          { date: '2026-12-03', amount: '$20.00', refunded: null, status: 'paid' },
          { date: '2026-11-03', amount: '$20.00', refunded: '$8.00', status: 'partially_refunded' },
        ],
      },
    ]);
    passes('A refund of $8.00 was issued.', [], partial);
  });
});

describe('a release said to be out', () => {
  const at = (status: string) => stateValues([{ problems: [{ problem: 'Empty export', status }] }]);

  it.each([
    'The team released a fix for the empty export problem this week.',
    'The team shipped a fix.',
    'We rolled out a fix for it.',
    'Version 1.4 fixes this problem.',
    'The latest version includes a fix for the empty export.',
    'The fix went live yesterday.',
    'The fix for the empty export is out.',
    'A change was released for this app.',
    'This problem no longer happens.',
    'A fix has already gone out.',
  ])('needs a problem at that status: %j', (text) => {
    caught(text, []);
    caught(text, [], at('investigating'));
    caught(text, [], at('fix_waiting_for_release'));
    passes(text, [], at('fixed'));
  });

  it.each([
    'The fix will be released next week.',
    'The fix is coming soon.',
    'The next version will fix this.',
    'We will fix this bug tomorrow.',
    'This problem should be fixed by Friday.',
    'A fix is on the way.',
  ])('and so does one that is promised: %j', (text) => {
    caught(text, []);
    caught(text, [], at('investigating'));
  });

  it('lets a fix that waits for its release be told as waiting, without a date', () => {
    const waiting = at('fix_waiting_for_release');
    passes('The fix will be released with the next version of the app.', [], waiting);
    caught('The fix will be released next week.', [], waiting);
  });

  it.each([
    'Updating the app fixes most crashes.',
    'This error is fixed by reloading the page.',
    'A fix is being made.',
    'I cannot say when a fix will come.',
    'If an update fixes it, you will see it work again.',
    'The problem is known and being investigated.',
    'The problem should be fixed after you reload the page.',
  ])('is not read into %j', (text) => {
    passes(text, []);
  });
});

describe('a promise made for somebody else', () => {
  it.each([
    'Someone from the team will email you.',
    'A specialist will get back to you shortly.',
    'The billing team will review your payment.',
    "You'll hear from us soon.",
    "I'll let you know when it is done.",
    'We will follow up with you.',
    "I'll notify the support team.",
    'Our team is already looking into this.',
    'You will receive an email from support.',
  ])('needs a case or a source: %j', (text) => {
    caught(text, []);
    passes(text, [CASE_OPENED]);
  });

  it('is fair when the card, an article or a specialist says so', () => {
    passes(
      'The billing team will review it.',
      [],
      NOTHING,
      [],
      said([], ['Our billing team reviews it and the decision is posted in this conversation.']),
    );
    passes(
      'Billing will reply here.',
      [],
      NOTHING,
      [],
      said(["I've asked billing to look at your invoice; they will reply here."]),
    );
    caught(
      'Someone from the team will email you.',
      [],
      NOTHING,
      [],
      said([], ['A person on the support team can help.']),
    );
  });

  it('may be that the team works on a problem whose status says so', () => {
    const at = (status: string) =>
      stateValues([{ problems: [{ problem: 'Empty export', status }] }]);
    passes('Our team is investigating the empty export.', [], at('investigating'));
    caught('Our team is investigating the empty export.', [], at('received'));
  });

  it.each([
    'A person on the support team can help.',
    'If you ask for a person, a specialist will reply here.',
    'Choose Talk to a person and someone will reply here.',
    'I can ask the team to review the second one.',
    'The support team can confirm.',
  ])('is not read into %j', (text) => {
    passes(text, []);
  });
});

describe('a last charge', () => {
  it.each([
    'You will not be charged again.',
    "You won't be billed anymore.",
    'Your card will not be charged again.',
    'We will never charge you again.',
    'There will be no further charges.',
  ])('needs a plan that is ending: %j', (text) => {
    caught(text, []);
    passes(text, [CANCELLED]);
    passes(text, [], stateValues([{ status: 'active', cancel_at_period_end: true }]));
    caught(text, [
      {
        ...CANCELLED,
        body: 'Your plan is set to end. Automatic credit reload is on and can still charge your card.',
      },
    ]);
  });

  it.each([
    'Once you confirm, you will not be charged again.',
    'If you cancel today, you will not be charged again.',
    'You are not charged for local models.',
    'You will not be charged until the trial ends.',
  ])('is not read into %j', (text) => {
    passes(text, []);
  });
});

describe('what a specialist said they did', () => {
  it('may be told as theirs, for the payment they named', () => {
    const team = said(['I refunded your November payment of $20.00 this morning.']);
    passes('The support team refunded your November payment.', [], NOTHING, [], team);
    caught('The support team refunded your October payment.', [], NOTHING, [], team);
    caught("I've refunded your November payment.", [], NOTHING, [], team);
    caught('The support team cancelled your plan.', [], NOTHING, [], team);
  });
});
