import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { capturePageObservation, fillObservedForm } from '../src/features/content/pageObservation';
import { parseFormFillPlan } from '../src/features/content/formFillPlan';
import { MAX_FILL_FIELDS } from '../src/features/content/pageElements';
import {
  CHAT_AUTOFILL_TOOL,
  parseChatBrowserToolCall,
} from '../src/features/computer-use/chatBrowserTools';

const URL = 'https://example.com/form';

beforeEach(() => {
  vi.stubGlobal('location', { href: URL });
  vi.stubGlobal('CSS', { escape: (value: string) => value });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    width: 100,
    height: 20,
  } as DOMRect);
  Object.defineProperty(HTMLElement.prototype, 'innerText', {
    configurable: true,
    get(this: HTMLElement) {
      return this.textContent ?? '';
    },
  });
  document.body.innerHTML = `<form>
    <label>Name<input id="name"></label><label>Email<input id="email" type="email"></label>
    <label>Phone<input id="phone" type="tel"></label><label>Notes<textarea id="notes"></textarea></label>
    <label>City<select id="city"><option value=""></option><option value="bos">Boston</option></select></label>
    <fieldset><legend>Size</legend><label>Small<input id="small" type="radio" name="size"></label><label>Large<input id="large" type="radio" name="size"></label></fieldset>
    <label>Onion<input id="onion" type="checkbox"></label>
    <label>I agree to the terms<input id="consent" type="checkbox"></label>
    <input id="password" type="password"><input id="card" autocomplete="cc-number"><input id="file" type="file">
    <button id="submit" type="submit">Submit</button></form>`;
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(HTMLElement.prototype, 'innerText');
});

function read() {
  const observation = capturePageObservation(URL);
  expect(observation.success).toBe(true);
  expect(observation.formSnapshotId).toBeTruthy();
  return observation.formSnapshotId!;
}

describe('one-plan native form filling', () => {
  it('verifies the last edited field after its blur handler has committed or rejected it', async () => {
    const input = document.querySelector<HTMLInputElement>('#name')!;
    input.addEventListener('blur', () => {
      input.value = '';
    });
    const result = await fillObservedForm({ fields: { '#name': 'Rejected on blur' } }, URL, read());
    expect(input.value).toBe('');
    expect(result.verified).toBe(false);
    expect(result.fields[0]).toMatchObject({ status: 'failed' });
    expect(result.fields[0]).not.toHaveProperty('verifiedValue');
  });
  it('defers an autocomplete without changing its query or claiming a selected answer', async () => {
    const input = document.querySelector<HTMLInputElement>('#name')!;
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    const result = await fillObservedForm({ fields: { '#name': 'Austin' } }, URL, read());
    expect(input.value).toBe('');
    expect(result.verified).toBe(false);
    expect(result.fields[0]).toMatchObject({
      status: 'skipped',
      reason: expect.stringContaining('autocomplete'),
    });
    expect(result.fields[0]).not.toHaveProperty('verifiedValue');
  });
  it('fills text, textarea, dropdown, radio and checkbox fields in one verified operation without submission', async () => {
    const onSubmit = vi.fn((event: Event) => event.preventDefault());
    document.querySelector('form')!.addEventListener('submit', onSubmit);
    const result = await fillObservedForm(
      {
        fields: {
          '#name': 'Test Applicant',
          '#email': 'test@example.com',
          '#phone': '202-555-0118',
          '#notes': 'One complete\nanswer',
          '#city': 'Boston',
          '#large': true,
          '#onion': true,
        },
      },
      URL,
      read(),
    );
    expect(result.filledCount).toBe(7);
    expect(result.verified).toBe(true);
    expect(result.fields.find((field) => field.selector === '#name')).toMatchObject({
      verifiedValue: 'Test Applicant',
    });
    expect(result.fields.find((field) => field.selector === '#notes')).toMatchObject({
      verifiedValue: 'One complete\nanswer',
    });
    expect(result.fields.find((field) => field.selector === '#city')).toMatchObject({
      verifiedValue: 'Boston',
    });
    expect(result.fields.find((field) => field.selector === '#onion')).toMatchObject({
      verifiedValue: true,
    });
    expect(result.fields.every((field) => field.status === 'filled')).toBe(true);
    expect((document.getElementById('city') as HTMLSelectElement).value).toBe('bos');
    expect((document.getElementById('large') as HTMLInputElement).checked).toBe(true);
    expect((document.getElementById('notes') as HTMLTextAreaElement).value).toBe(
      'One complete\nanswer',
    );
    expect(onSubmit).not.toHaveBeenCalled();
    expect(result.submitted).toBe(false);
  });

  it('refuses protected controls and unobserved selectors while filling ordinary fields', async () => {
    const result = await fillObservedForm(
      {
        fields: {
          '#name': 'Test Applicant',
          '#password': 'secret',
          '#card': '4111111111111111',
          '#file': '/tmp/file',
          '#submit': 'Submit',
          '#consent': true,
        },
      },
      URL,
      read(),
    );
    // Auto ticks the terms a form needs on its own (owner direction 2026-12-12); a submit button, a file,
    // a password and a card number stay out of a batch.
    expect(result.filledCount).toBe(2);
    expect(result.verified).toBe(false);
    expect(
      result.fields
        .filter((field) => field.status !== 'filled')
        .every((field) => field.verifiedValue === undefined),
    ).toBe(true);
    expect((document.getElementById('consent') as HTMLInputElement).checked).toBe(true);
    expect((document.getElementById('password') as HTMLInputElement).value).toBe('');
    expect((document.getElementById('card') as HTMLInputElement).value).toBe('');
    expect(result.fields.filter((field) => field.status === 'skipped')).toHaveLength(4);
  });

  it('preserves existing answers unless the plan explicitly requests edits', async () => {
    const name = document.getElementById('name') as HTMLInputElement;
    name.value = 'Original';
    expect(
      (await fillObservedForm({ fields: { '#name': 'Changed' } }, URL, read())).filledCount,
    ).toBe(0);
    expect(name.value).toBe('Original');
    expect(
      (
        await fillObservedForm(
          { fields: { '#name': 'Changed' }, replaceExisting: true },
          URL,
          read(),
        )
      ).filledCount,
    ).toBe(1);
    expect(name.value).toBe('Changed');
  });

  it('does not write secret-looking values into ordinary fields', async () => {
    const result = await fillObservedForm(
      { fields: { '#notes': `sk-ant-${'A'.repeat(60)}` } },
      URL,
      read(),
    );
    expect(result.filledCount).toBe(0);
    expect(result.fields[0]?.reason).toContain('protected data');
    expect((document.getElementById('notes') as HTMLTextAreaElement).value).toBe('');
  });

  it('does not overwrite an answer edited after the observation, even with requested edits', async () => {
    const snapshot = read();
    const name = document.getElementById('name') as HTMLInputElement;
    name.value = 'Entered by the user after the read';
    const result = await fillObservedForm(
      { fields: { '#name': 'Changed' }, replaceExisting: true },
      URL,
      snapshot,
    );
    expect(result.filledCount).toBe(0);
    expect(name.value).toBe('Entered by the user after the read');
    expect(result.fields[0]?.reason).toContain('answer changed');
  });

  it('refuses a replaced field even if its selector and label match', async () => {
    const snapshot = read();
    const name = document.getElementById('name')!;
    name.replaceWith(name.cloneNode(true));
    const result = await fillObservedForm({ fields: { '#name': 'Changed' } }, URL, snapshot);
    expect(result.filledCount).toBe(0);
    expect((document.getElementById('name') as HTMLInputElement).value).toBe('');
  });

  it('rechecks the signature after focus handlers run', async () => {
    const name = document.getElementById('name') as HTMLInputElement;
    name.addEventListener('focus', () => name.setAttribute('aria-label', 'One-time code'));
    const result = await fillObservedForm({ fields: { '#name': 'Changed' } }, URL, read());
    expect(result.filledCount).toBe(0);
    expect(name.value).toBe('');
  });

  it('checks each field again after earlier input handlers replace another field', async () => {
    document.getElementById('name')!.addEventListener('input', () => {
      const email = document.getElementById('email')!;
      email.replaceWith(email.cloneNode(true));
    });
    const result = await fillObservedForm(
      { fields: { '#name': 'Test', '#email': 'test@example.com' } },
      URL,
      read(),
    );
    expect(result.filledCount).toBe(1);
    expect((document.getElementById('email') as HTMLInputElement).value).toBe('');
  });

  it('reports a rejected or invalid retained value as failed', async () => {
    document.getElementById('name')!.addEventListener('input', (event) => {
      (event.target as HTMLInputElement).value = '';
    });
    const result = await fillObservedForm(
      { fields: { '#name': 'Test', '#email': 'invalid email' } },
      URL,
      read(),
    );
    expect(result.filledCount).toBe(0);
    expect(result.fields.every((field) => field.status === 'failed')).toBe(true);
    expect(result.verified).toBe(false);
    expect(result.fields.every((field) => field.verifiedValue === undefined)).toBe(true);
  });

  it('reports a selected option label without exposing its hidden option value', async () => {
    const hidden = `sk-ant-${'A'.repeat(60)}`;
    (document.querySelector('#city option[value="bos"]') as HTMLOptionElement).value = hidden;
    const result = await fillObservedForm({ fields: { '#city': 'Boston' } }, URL, read());
    expect(result.verified).toBe(true);
    expect(result.fields[0]).toMatchObject({ status: 'filled', verifiedValue: 'Boston' });
    expect(JSON.stringify(result)).not.toContain(hidden);
  });

  it('waits for queued input handlers before marking a native value verified', async () => {
    const name = document.getElementById('name') as HTMLInputElement;
    name.addEventListener('input', () => {
      setTimeout(() => {
        name.value = '';
      }, 0);
    });
    const result = await fillObservedForm({ fields: { '#name': 'Rejected later' } }, URL, read());
    expect(result.verified).toBe(false);
    expect(result.filledCount).toBe(0);
    expect(result.fields[0]).toMatchObject({ status: 'failed' });
    expect(result.fields[0]?.verifiedValue).toBeUndefined();
  });

  it('does not reuse a consumed or superseded observation', async () => {
    const old = read();
    const current = read();
    await expect(fillObservedForm({ fields: { '#name': 'Test' } }, URL, old)).rejects.toThrow(
      'Read the current page',
    );
    await fillObservedForm({ fields: { '#name': 'Test' } }, URL, current);
    await expect(fillObservedForm({ fields: { '#name': 'Other' } }, URL, current)).rejects.toThrow(
      'Read the current page',
    );
  });

  it('uses normal checkbox events so page state follows the retained control value', async () => {
    let pageState = false;
    const onion = document.getElementById('onion') as HTMLInputElement;
    const changed = vi.fn(() => {
      pageState = onion.checked;
    });
    onion.addEventListener('click', changed);
    expect((await fillObservedForm({ fields: { '#onion': true } }, URL, read())).filledCount).toBe(
      1,
    );
    expect(pageState).toBe(true);
    expect(
      (await fillObservedForm({ fields: { '#onion': false }, replaceExisting: true }, URL, read()))
        .filledCount,
    ).toBe(1);
    expect(pageState).toBe(false);
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it('refuses changed source URLs before any mutation', async () => {
    await expect(
      fillObservedForm({ fields: { '#name': 'Test' } }, `${URL}?changed`, read()),
    ).rejects.toThrow('Read the current page');
    expect((document.getElementById('name') as HTMLInputElement).value).toBe('');
  });
});

describe('form plan validation', () => {
  it.each([
    null,
    [],
    {},
    { fields: {} },
    { fields: [] },
    { fields: { '#name': 3 } },
    { fields: { '': 'Test' } },
    { fields: { '#name': 'Test' }, submit: true },
    { fields: { '#name': 'Test' }, replaceExisting: 'true' },
    {
      fields: Object.fromEntries(
        Array.from({ length: MAX_FILL_FIELDS + 1 }, (_, i) => [`#f${i}`, 'Test']),
      ),
    },
  ])('rejects unsupported plans: %j', (value) => expect(parseFormFillPlan(value)).toBeNull());

  it('parses one bounded general plan as a direct form tool call', () => {
    const plan = { fields: { '#name': 'Test', '#onion': true }, replaceExisting: true };
    expect(
      parseChatBrowserToolCall({
        id: 'fill-1',
        function: { name: CHAT_AUTOFILL_TOOL, arguments: JSON.stringify(plan) },
      }),
    ).toEqual({ kind: 'fill_fields', toolCallId: 'fill-1', plan });
  });
});

describe('the sign-in identifier', () => {
  const SIGN_IN = 'https://portal.example.com/signin.html';

  function readSignIn(): string {
    vi.stubGlobal('location', { href: SIGN_IN });
    const observation = capturePageObservation(SIGN_IN);
    expect(observation.success).toBe(true);
    return observation.formSnapshotId!;
  }

  it('is not typed until the user confirmed it, and is typed once they did', async () => {
    const email = document.querySelector<HTMLInputElement>('#email')!;
    const refused = await fillObservedForm(
      { fields: { '#email': 'qa.tester@example.com' } },
      SIGN_IN,
      readSignIn(),
    );
    expect(email.value).toBe('');
    expect(refused.fields[0]).toMatchObject({ status: 'skipped' });
    expect(String(refused.fields[0].reason)).toContain('sign-in');
    // Nothing in that answer promises a prompt that does not exist.
    expect(String(refused.fields[0].reason)).not.toMatch(/when the page prompts/i);

    const confirmed = await fillObservedForm(
      { fields: { '#email': 'qa.tester@example.com' } },
      SIGN_IN,
      readSignIn(),
      { confirmedIdentifiers: ['#email'] },
    );
    expect(email.value).toBe('qa.tester@example.com');
    expect(confirmed.fields[0]).toMatchObject({ status: 'filled' });
  });

  it('never types a password, with or without the confirmation', async () => {
    const password = document.querySelector<HTMLInputElement>('#password')!;
    const result = await fillObservedForm(
      { fields: { '#password': 'hunter2' } },
      SIGN_IN,
      readSignIn(),
      true,
    );
    expect(password.value).toBe('');
    expect(result.fields[0]).toMatchObject({ status: 'skipped' });
  });

  it('types the username on a sensitive bank-like site once confirmed, and leaves the password empty', async () => {
    const BANK = 'http://www.qa-bank-1209.com:8765/signin.html';
    document.body.innerHTML = `<form><label for="user">Email</label><input id="user" type="email" name="user">
      <label for="pass">Password</label><input id="pass" type="password" name="pass"><button type="submit">Sign in</button></form>`;
    const read = (): string => {
      vi.stubGlobal('location', { href: BANK });
      return capturePageObservation(BANK).formSnapshotId!;
    };
    const plan = { fields: { '#user': 'qa.user', '#pass': 'hunter2' } };
    // Without the confirmation the site rule skips it, as it should.
    const refused = await fillObservedForm(plan, BANK, read());
    expect(document.querySelector<HTMLInputElement>('#user')!.value).toBe('');
    expect(refused.fields.find((f: { key: string }) => f.key === '#user')).toMatchObject({
      status: 'skipped',
    });
    // The panel confirms only after the site's approval, and only the field it named.
    await fillObservedForm(plan, BANK, read(), { confirmedIdentifiers: ['#user'] });
    expect(document.querySelector<HTMLInputElement>('#user')!.value).toBe('qa.user');
    expect(document.querySelector<HTMLInputElement>('#pass')!.value).toBe('');
  });

  it('unlocks only the fields it named: another field in the batch keeps its own rule', async () => {
    const SIGN = 'https://portal.example.com/signin.html';
    document.body.innerHTML = `<form><label for="user">Email</label><input id="user" type="email" name="user">
      <label for="dob">Date of birth</label><input id="dob" name="dob"></form>`;
    vi.stubGlobal('location', { href: SIGN });
    const id = capturePageObservation(SIGN).formSnapshotId!;
    // A date of birth is protected before the confirmation is looked at, and was not named in it.
    await fillObservedForm({ fields: { '#user': 'qa.user', '#dob': '1990-01-01' } }, SIGN, id, {
      confirmedIdentifiers: ['#user'],
    });
    expect(document.querySelector<HTMLInputElement>('#user')!.value).toBe('qa.user');
    expect(document.querySelector<HTMLInputElement>('#dob')!.value).toBe('');
  });

  it('describes the plan by labels, naming only the sign-in identifier as unlockable', async () => {
    const SIGN = 'https://portal.example.com/signin.html';
    document.body.innerHTML = `<form><label for="user">Email</label><input id="user" type="email" name="user">
      <label for="pass">Password</label><input id="pass" type="password" name="pass"></form>`;
    vi.stubGlobal('location', { href: SIGN });
    const id = capturePageObservation(SIGN).formSnapshotId!;
    const described = (await fillObservedForm(
      { fields: { '#user': 'a', '#pass': 'b' } },
      SIGN,
      id,
      { describeOnly: true },
    )) as unknown as { described: Array<{ key: string; label: string; identifier: boolean }> };
    expect(described.described.find((f) => f.key === '#user')).toMatchObject({
      label: 'Email',
      identifier: true,
    });
    expect(described.described.find((f) => f.key === '#pass')?.identifier).toBe(false);
  });

  it('says what each field holds after a fill, so a filled field is never read as empty', async () => {
    const BANK = 'http://www.qa-bank-1209.com:8765/signin.html';
    document.body.innerHTML = `<form><label for="user">Email</label><input id="user" type="email" name="user">
      <label for="pass">Password</label><input id="pass" type="password" name="pass"></form>`;
    vi.stubGlobal('location', { href: BANK });
    // The person has typed their own password; the agent never does.
    document.querySelector<HTMLInputElement>('#pass')!.value = 'their-own-secret';
    const id = capturePageObservation(BANK).formSnapshotId!;
    const result = (await fillObservedForm(
      { fields: { '#user': 'qa.user', '#pass': 'hunter2' } },
      BANK,
      id,
      { confirmedIdentifiers: ['#user'] },
    )) as unknown as {
      summary: string;
      verified: boolean;
      fields: Array<{ key: string; status: string; now?: string }>;
    };
    // "qa.user" is typed into an email field: the page calls it invalid, but it is there. The result
    // says what the field holds and that it was not typed again, never that it did not stick.
    expect(result.fields.find((f) => f.key === '#user')).toMatchObject({
      status: 'failed',
      now: 'holds "qa.user"',
      reason: expect.stringContaining('The field holds the requested value'),
    });
    expect(result.summary).not.toContain('did not retain');
    // Withheld: filled, and the value is not in the result.
    expect(result.fields.find((f) => f.key === '#pass')).toMatchObject({
      status: 'skipped',
      now: 'filled, value hidden',
    });
    expect(result.summary).toContain('Email now holds "qa.user"');
    expect(result.summary).toContain('value hidden');
    expect(result.summary).not.toContain('their-own-secret');
    expect(result.summary).not.toContain('hunter2');
    expect(result.summary).toContain('0 of 2 fields filled');
  });

  it('reads a withheld field as filled in the observation, never as empty and never with its value', () => {
    const SIGN = 'https://portal.example.com/signin.html';
    document.body.innerHTML = `<form><label for="pass">Password</label><input id="pass" type="password"></form>`;
    vi.stubGlobal('location', { href: SIGN });
    const empty = capturePageObservation(SIGN).text ?? '';
    expect(empty).toContain('"state":"empty"');
    document.querySelector<HTMLInputElement>('#pass')!.value = 'typed by the person';
    const filled = capturePageObservation(SIGN).text ?? '';
    expect(filled).toContain('"state":"filled, value hidden"');
    expect(filled).not.toContain('typed by the person');
  });
});
