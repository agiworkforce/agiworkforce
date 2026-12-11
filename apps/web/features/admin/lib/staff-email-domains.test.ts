import { describe, expect, it } from 'vitest';

import { emailDomainIsAllowed, parseStaffEmailDomains } from './staff-email-domains';

describe('parseStaffEmailDomains', () => {
  it('splits, trims, lower-cases, drops a leading at sign and repeats', () => {
    expect(parseStaffEmailDomains(' A.example, @b.example ,a.example,, ')).toEqual([
      'a.example',
      'b.example',
    ]);
  });

  it('drops a configured entry with a non-ASCII character', () => {
    expect(parseStaffEmailDomains('\u212A.example,b.example')).toEqual(['b.example']);
  });

  it.each([undefined, null, '', ' , '])('reads %j as no domains', (raw) => {
    expect(parseStaffEmailDomains(raw)).toEqual([]);
  });
});

describe('emailDomainIsAllowed', () => {
  const domains = ['a.example'];

  it('matches the domain exactly and nothing that merely ends with it', () => {
    expect(emailDomainIsAllowed('x@a.example', domains)).toBe(true);
    expect(emailDomainIsAllowed('x@A.EXAMPLE', domains)).toBe(true);
    expect(emailDomainIsAllowed('x@mail.a.example', domains)).toBe(false);
    expect(emailDomainIsAllowed('x@nota.example', domains)).toBe(false);
    expect(emailDomainIsAllowed('x@a.example.evil.test', domains)).toBe(false);
  });

  it('refuses a domain that only lower-cases into a match, such as the Kelvin sign', () => {
    expect(emailDomainIsAllowed('x@\u212A.example', ['k.example'])).toBe(false);
    expect(emailDomainIsAllowed('x@\u0130.example', ['i.example'])).toBe(false);
    expect(emailDomainIsAllowed('x@k.example', ['k.example'])).toBe(true);
  });

  it('reads the domain after the last at sign', () => {
    expect(emailDomainIsAllowed('a.example@evil.test', domains)).toBe(false);
    expect(emailDomainIsAllowed('"x@a.example"@evil.test', domains)).toBe(false);
  });

  it('refuses empty, malformed and unconfigured input', () => {
    expect(emailDomainIsAllowed(null, domains)).toBe(false);
    expect(emailDomainIsAllowed('', domains)).toBe(false);
    expect(emailDomainIsAllowed('no-at-sign', domains)).toBe(false);
    expect(emailDomainIsAllowed('@a.example', domains)).toBe(false);
    expect(emailDomainIsAllowed('x@', domains)).toBe(false);
    expect(emailDomainIsAllowed('x@a.example', [])).toBe(false);
  });
});
