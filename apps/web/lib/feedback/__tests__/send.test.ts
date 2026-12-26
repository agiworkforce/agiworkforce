import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { feedbackReportBody } from '@agiworkforce/cloud-contracts';

import { clearCsrfToken } from '@/lib/client/csrf';
import { sendReport } from '../send';

const fetchMock = vi.fn<typeof fetch>();

const { diagnostics: _none, ...report } = feedbackReportBody({
  reportId: 'report-000000000001',
  source: 'web',
  type: 'bug',
  subject: 'Something is broken',
  message: 'It broke',
  occurredAt: new Date().toISOString(),
  platform: 'web',
  version: 'unknown',
  userAgent: 'test',
});

const page = () => new Response('<html>Welcome to the hotel network</html>', { status: 200 });

beforeEach(() => {
  clearCsrfToken();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

describe('sending a report through a network that answers for AGI', () => {
  it('takes no page for a yes', async () => {
    fetchMock.mockImplementation(async (url) =>
      String(url) === '/api/csrf' ? Response.json({ token: 't', expiresIn: 3_600_000 }) : page(),
    );
    await expect(sendReport(report)).resolves.toEqual({ kind: 'unavailable', status: 200 });
  });

  it('does not end the report when the page came instead of the token', async () => {
    fetchMock.mockImplementation(async () => page());
    await expect(sendReport(report)).resolves.toEqual({ kind: 'unavailable', status: 200 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('says what the server says when it refuses the report itself', async () => {
    fetchMock.mockImplementation(async (url) =>
      String(url) === '/api/csrf'
        ? Response.json({ token: 't', expiresIn: 3_600_000 })
        : Response.json({ error: { message: 'Invalid feedback payload' } }, { status: 422 }),
    );
    await expect(sendReport(report)).resolves.toMatchObject({
      kind: 'refused',
      message: 'Invalid feedback payload',
    });
  });
});
