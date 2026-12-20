import { describe, expect, it } from 'vitest';
import { registryOsVersion } from '../runtime/registryOsVersion';

describe('the operating system version the device registry shows', () => {
  it('sends none for a Mac, whose os.release() is the Darwin kernel version', () => {
    expect(registryOsVersion('darwin', '24.6.0')).toBe('');
  });

  it('sends the release on other systems', () => {
    expect(registryOsVersion('win32', '10.0.22631')).toBe('10.0.22631');
    expect(registryOsVersion('linux', '6.8.0')).toBe('6.8.0');
  });
});
