import { describe, expect, it, vi } from 'vitest';
import { MAX_PLAN_ATTACHMENT_BYTES } from '@agiworkforce/types';
import {
  ARTIFACT_RUNTIME_BODY_CEILING_BYTES,
  ARTIFACT_STORAGE_VALUE_LIMIT_BYTES,
} from '@agiworkforce/cloud-contracts';
import { withErrorHandler } from '../error-handler';
import { MAX_SCREENSHOT_DATA_URL_CHARS } from '../server/feedback-screenshot-store';
import {
  DEFAULT_API_PAYLOAD_CEILING_BYTES,
  FEEDBACK_REPORT_BODY_CEILING_BYTES,
  findPayloadCeilingBreach,
  payloadCeilingBytes,
} from '../payload-ceiling';

function post(path: string, contentLength: number | null): Request {
  const headers = new Headers();
  if (contentLength !== null) headers.set('content-length', String(contentLength));
  return new Request(`https://app.test${path}`, { method: 'POST', headers });
}

describe('payloadCeilingBytes', () => {
  it('gives every API path a ceiling, and the longest matching prefix wins', () => {
    expect(payloadCeilingBytes('/api/projects')).toBe(DEFAULT_API_PAYLOAD_CEILING_BYTES);
    expect(payloadCeilingBytes('/api/uploads/local-project-knowledge')).toBe(
      MAX_PLAN_ATTACHMENT_BYTES,
    );
    expect(payloadCeilingBytes('/api/scim/v2/Users')).toBe(256 * 1024);
    expect(payloadCeilingBytes('/api/llm/v1/chat/completions')).toBe(2_000_000);
  });
});

describe('the two routes that take a report with a picture', () => {
  it.each(['/api/feedback', '/api/mobile/feedback'])('%s fits the largest picture', (path) => {
    const largest = MAX_SCREENSHOT_DATA_URL_CHARS + 128 * 1024;
    expect(payloadCeilingBytes(path)).toBe(FEEDBACK_REPORT_BODY_CEILING_BYTES);
    expect(findPayloadCeilingBreach(post(path, largest))).toBeNull();
    expect(findPayloadCeilingBreach(post(path, 7 * 1024 * 1024))).not.toBeNull();
  });

  it.each(['/api/feedback/reports', '/api/feedback-export', '/api/mobile/feedback/x'])(
    '%s keeps the ceiling every other route has',
    (path) => {
      expect(payloadCeilingBytes(path)).toBe(DEFAULT_API_PAYLOAD_CEILING_BYTES);
    },
  );
});

describe('findPayloadCeilingBreach', () => {
  it('flags a body that declares more than its route allows', () => {
    expect(findPayloadCeilingBreach(post('/api/projects', 50 * 1024 * 1024))).toMatchObject({
      ceilingBytes: DEFAULT_API_PAYLOAD_CEILING_BYTES,
    });
  });

  it('lets a published app send a value just over its storage cap, so the route names the limit', () => {
    const justOver = ARTIFACT_STORAGE_VALUE_LIMIT_BYTES + 1024;
    expect(
      findPayloadCeilingBreach(post('/api/artifacts/runtime/abc123/storage', justOver)),
    ).toBeNull();
    expect(payloadCeilingBytes('/api/artifacts/runtime/abc123/storage')).toBe(
      ARTIFACT_RUNTIME_BODY_CEILING_BYTES,
    );
    expect(ARTIFACT_RUNTIME_BODY_CEILING_BYTES).toBeGreaterThan(ARTIFACT_STORAGE_VALUE_LIMIT_BYTES);
  });

  it('lets a legitimate attachment through on the upload route', () => {
    expect(
      findPayloadCeilingBreach(post('/api/uploads/local-project-knowledge', 20 * 1024 * 1024)),
    ).toBeNull();
  });

  it('ignores bodyless methods, non-API paths and undeclared lengths', () => {
    const get = new Request('https://app.test/api/projects', { method: 'GET' });
    expect(findPayloadCeilingBreach(get)).toBeNull();
    expect(findPayloadCeilingBreach(post('/chat', 50 * 1024 * 1024))).toBeNull();
    expect(findPayloadCeilingBreach(post('/api/projects', null))).toBeNull();
  });
});

describe('withErrorHandler enforces the ceiling before the handler runs', () => {
  it('answers 413 and never invokes the route for an oversized body', async () => {
    const handler = vi.fn(async (_request: Request) => new Response('ok'));
    const wrapped = withErrorHandler(handler);

    const response = await wrapped(post('/api/projects', 64 * 1024 * 1024));

    expect(response.status).toBe(413);
    expect(handler).not.toHaveBeenCalled();
    const body = (await response.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('PAYLOAD_TOO_LARGE');
    expect(body.error.message).toBe('That is too large to send. The limit is 4 MB.');
  });

  it('leaves a request inside its ceiling untouched', async () => {
    const handler = vi.fn(async (_request: Request) => new Response('ok'));
    const wrapped = withErrorHandler(handler);

    const response = await wrapped(post('/api/projects', 1024));

    expect(response.status).toBe(200);
    expect(handler).toHaveBeenCalledTimes(1);
  });
});
