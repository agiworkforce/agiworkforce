import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { preferFunctionWebSearch } = await import('./request-processor');

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('preferFunctionWebSearch', () => {
  it('uses the function search tool for a streamed chat turn with a backend', () => {
    expect(
      preferFunctionWebSearch({ researchMode: false, stream: true, backendConfigured: true }),
    ).toBe(true);
  });

  it('keeps hosted search for deep research', () => {
    expect(
      preferFunctionWebSearch({ researchMode: true, stream: true, backendConfigured: true }),
    ).toBe(false);
  });

  it('uses the function search for research when the founder’s console says so', () => {
    const research = { researchMode: true, stream: true, backendConfigured: true };
    expect(preferFunctionWebSearch({ ...research, researchUsesFunction: true })).toBe(true);
    expect(preferFunctionWebSearch({ ...research, researchUsesFunction: false })).toBe(false);
    expect(
      preferFunctionWebSearch({
        ...research,
        researchUsesFunction: true,
        backendConfigured: false,
      }),
    ).toBe(false);
  });

  it('keeps hosted search without a backend or a stream', () => {
    expect(
      preferFunctionWebSearch({ researchMode: false, stream: true, backendConfigured: false }),
    ).toBe(false);
    expect(
      preferFunctionWebSearch({ researchMode: false, stream: false, backendConfigured: true }),
    ).toBe(false);
  });

  it('can be switched back to hosted search', () => {
    vi.stubEnv('AGI_WEB_SEARCH_PREFER_NATIVE', '1');
    expect(
      preferFunctionWebSearch({ researchMode: false, stream: true, backendConfigured: true }),
    ).toBe(false);
  });
});
