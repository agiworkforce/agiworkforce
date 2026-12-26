import { describe, expect, it } from 'vitest';

import { researchFollowUp } from './research-follow-up';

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

const CLOUD = { localModel: false };

describe('researchFollowUp', () => {
  it('sends a report from another chat as a file of its own', async () => {
    const { attachments, localReference } = researchFollowUp(
      REPORT,
      [{ role: 'user', content: 'Node 24 is LTS [1].' }],
      CLOUD,
    );
    expect(attachments?.map((file) => file.name)).toEqual(['node-js-release-status.md']);
    expect(localReference).toBeUndefined();
    const text = await attachments![0]!.text();
    expect(text).toContain('Node 24 is LTS [1].');
    expect(text).toContain('https://nodejs.org/en/about/previous-releases');
  });

  it('sends nothing extra when this chat already holds the report as an answer', () => {
    expect(
      researchFollowUp(
        REPORT,
        [
          { role: 'user', content: 'Which Node line is current?' },
          { role: 'assistant', content: '\n## Overview\n\n\nNode 24 is LTS [1].\n' },
        ],
        CLOUD,
      ),
    ).toEqual({});
  });

  it('carries a report whose text is empty rather than taking any answer for it', () => {
    expect(
      researchFollowUp({ ...REPORT, content: '' }, [{ role: 'assistant', content: 'Hello' }], CLOUD)
        .attachments,
    ).toHaveLength(1);
  });

  it('gives a model on this device the text, since it takes no file', () => {
    const { attachments, localReference } = researchFollowUp(REPORT, [], { localModel: true });
    expect(attachments).toBeUndefined();
    expect(localReference).toContain('Node 24 is LTS [1].');
    expect(localReference).toContain('https://nodejs.org/en/about/previous-releases');
  });
});
