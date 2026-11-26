import { describe, expect, it } from 'vitest';

import { formatFileSize } from './format-file-size';

describe('formatFileSize', () => {
  it('keeps bytes for a file under a kilobyte', () => {
    expect(formatFileSize(49)).toBe('49 B');
    expect(formatFileSize(0)).toBe('0 B');
  });

  it('uses KB and MB above them', () => {
    expect(formatFileSize(2048)).toBe('2.0 KB');
    expect(formatFileSize(3 * 1024 * 1024)).toBe('3.0 MB');
  });
});
