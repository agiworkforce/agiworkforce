import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { listCanonicalModels } from '@agiworkforce/types';
import type { MediaJobEntry } from '@agiworkforce/cloud-contracts';
import { MediaJobsSection } from './MediaJobsSection';

const model = listCanonicalModels().find((entry) => entry.name !== entry.id)!;

function job(): MediaJobEntry {
  return {
    id: '7a0b6c1e-3d52-4f6a-9a41-0c8f5b2d7e10',
    kind: 'image',
    status: 'failed',
    prompt: 'A red bicycle',
    model: model.id,
    created_at: '2026-12-30T10:00:00.000Z',
    updated_at: '2026-12-30T10:00:05.000Z',
    error: null,
    retryable: true,
    cancellable: false,
    progress: null,
    result_urls: [],
    conversation_id: null,
  };
}

describe('MediaJobsSection', () => {
  it('names the model as people know it, not by its id', async () => {
    render(
      <MediaJobsSection
        transport={{
          listMediaJobs: async () => new Response(JSON.stringify({ jobs: [job()] })),
          cancelMediaJob: async () => new Response(null),
          retryMediaJob: async () => new Response(null),
        }}
      />,
    );

    expect(
      await screen.findByText((text) => text.startsWith(`Image, ${model.name},`)),
    ).toBeTruthy();
    expect(screen.queryByText((text) => text.includes(model.id))).toBeNull();
  });
});
