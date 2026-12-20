jest.mock('@agiworkforce/cloud-contracts', () => ({
  ...jest.requireActual('@agiworkforce/cloud-contracts'),
  CONTENT_REPORT_EXCERPT_MAX_CHARS: 40,
}));

const mockStorage = new Map<string, string>();
jest.mock('@/lib/mmkv', () => ({
  storage: {
    getString: (key: string) => mockStorage.get(key),
    set: (key: string, value: string) => {
      mockStorage.set(key, value);
    },
    delete: (key: string) => {
      mockStorage.delete(key);
    },
  },
}));

const mockApiPost = jest.fn();
jest.mock('@/services/api', () => ({
  api: { post: (...args: unknown[]) => mockApiPost(...args) },
}));

import { CONTENT_REPORT_EXCERPT_MAX_CHARS } from '@agiworkforce/cloud-contracts';
import { saveContentReport } from '../services/contentReport';

const ACTUAL_EXCERPT_MAX_CHARS: number = jest.requireActual(
  '@agiworkforce/cloud-contracts',
).CONTENT_REPORT_EXCERPT_MAX_CHARS;

describe('saveContentReport, excerpt limit', () => {
  beforeEach(() => {
    mockStorage.clear();
    mockApiPost.mockReset().mockResolvedValue({});
  });

  it('caps the excerpt at the limit the shared contract sets, not a copy of it', async () => {
    expect(CONTENT_REPORT_EXCERPT_MAX_CHARS).not.toBe(ACTUAL_EXCERPT_MAX_CHARS);
    const { report } = await saveContentReport({
      messageId: 'msg-limit',
      conversationId: 'conv-limit',
      contentExcerpt: 'X'.repeat(CONTENT_REPORT_EXCERPT_MAX_CHARS * 3),
      category: 'other',
      userNote: '',
      sendEmail: false,
    });

    expect(report.contentExcerpt).toHaveLength(CONTENT_REPORT_EXCERPT_MAX_CHARS);
    expect(mockApiPost).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ contentExcerpt: 'X'.repeat(CONTENT_REPORT_EXCERPT_MAX_CHARS) }),
    );
  });
});
