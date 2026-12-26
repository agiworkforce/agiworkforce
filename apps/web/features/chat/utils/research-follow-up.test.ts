import { describe, expect, it } from 'vitest';

import { researchFollowUpAttachments } from './research-follow-up';

const REPORT = {
  title: 'Node.js release status',
  summary: 'Node 24 is the active LTS line.',
  content: '## Overview\n\nNode 24 is LTS [1].',
  citations: [
    {
      id: '1',
      title: 'nodejs.org releases',
      url: 'https://nodejs.org/en/about/previous-releases',
      accessedAt: '2026-08-05T10:00:00.000Z',
    },
  ],
};

describe('researchFollowUpAttachments', () => {
  it('sends a report from another chat as a file of its own', async () => {
    const files = researchFollowUpAttachments(REPORT, [
      { role: 'user', content: 'Node 24 is LTS [1].' },
    ]);
    expect(files?.map((file) => file.name)).toEqual(['node-js-release-status.md']);
    const text = await files![0]!.text();
    expect(text).toContain('Node 24 is LTS [1].');
    expect(text).toContain('https://nodejs.org/en/about/previous-releases');
  });

  it('sends nothing extra when this chat already holds the report as an answer', () => {
    expect(
      researchFollowUpAttachments(REPORT, [
        { role: 'user', content: 'Which Node line is current?' },
        { role: 'assistant', content: '\n## Overview\n\n\nNode 24 is LTS [1].\n' },
      ]),
    ).toBeUndefined();
  });

  it('carries a report whose text is empty rather than taking any answer for it', () => {
    expect(
      researchFollowUpAttachments({ ...REPORT, content: '' }, [
        { role: 'assistant', content: 'Hello' },
      ]),
    ).toHaveLength(1);
  });
});
