import { describe, expect, it } from 'vitest';

import { normalizeClientVersion } from '@/lib/feature-flags/flag-evaluation-service';
import { builtWebVersion } from '../web-version';

const COMMIT = '3e54a1b2c3d4e5f60718293a4b5c6d7e8f901234';

describe('the version of a web build', () => {
  it('is the commit the build was made from', () => {
    expect(builtWebVersion({ AGI_RELEASE_SHA: COMMIT })).toBe('web-3e54a1b2c3d4');
    expect(builtWebVersion({ VERCEL_GIT_COMMIT_SHA: COMMIT })).toBe('web-3e54a1b2c3d4');
  });

  it('is the one the deployment names, when it names one', () => {
    expect(
      builtWebVersion({ NEXT_PUBLIC_APP_VERSION: ' 2026.12.1 ', AGI_RELEASE_SHA: COMMIT }),
    ).toBe('2026.12.1');
  });

  it('is absent when nothing says what the build is', () => {
    expect(builtWebVersion({ AGI_RELEASE_SHA: 'latest' })).toBeUndefined();
  });

  it('is never read as a release number, which a commit that starts with digits would be', () => {
    expect(normalizeClientVersion(COMMIT)).toBe('3');
    expect(normalizeClientVersion(builtWebVersion({ AGI_RELEASE_SHA: COMMIT }) ?? '')).toBeNull();
  });
});
