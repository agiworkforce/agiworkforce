/**
 * EXT-VIDEO-START-DROPPED-01. A video start that was interrupted before the
 * server admitted it is retried from the stored start id. The retry must carry
 * the same idempotency key, so a start that did reach the server is not billed
 * twice, and a new video must carry a new one.
 */
import { describe, expect, it, vi } from 'vitest';
import {
  isChromeVideoTaskId,
  startChromeVideo,
} from '../src/features/cloud-bridge/videoGenerationClient';

function admitted(taskId: string): Response {
  return new Response(JSON.stringify({ success: true, task_id: taskId, status: 'queued' }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function keyOf(call: unknown[]): string {
  return (call[1] as { headers: Record<string, string> }).headers['Idempotency-Key']!;
}

describe('video start retry', () => {
  it('sends the same idempotency key when the stored start id is retried', async () => {
    const fetchImpl = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('network down before the server answered'))
      .mockResolvedValueOnce(admitted('vid_1'));
    const operationId = '0190a000-0000-7000-8000-000000000002';
    const options = {
      getAuthToken: async () => 'token',
      fetchImpl,
      operationId: () => operationId,
    };

    await expect(startChromeVideo('a lighthouse', options)).rejects.toThrow('network down');
    await expect(startChromeVideo('a lighthouse', options)).resolves.toMatchObject({
      taskId: 'vid_1',
    });

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(keyOf(fetchImpl.mock.calls[0]!)).toBe(keyOf(fetchImpl.mock.calls[1]!));
  });

  it('sends a different key for a different video', async () => {
    const fetchImpl = vi.fn(async () => admitted('vid_2'));
    let next = 0;
    const options = {
      getAuthToken: async () => 'token',
      fetchImpl,
      operationId: () => `0190a000-0000-7000-8000-00000000010${next++}`,
    };

    await startChromeVideo('a lighthouse', options);
    await startChromeVideo('a lighthouse', options);

    expect(keyOf(fetchImpl.mock.calls[0]!)).not.toBe(keyOf(fetchImpl.mock.calls[1]!));
  });

  it('refuses an admitted task whose id could not be put safely in a status request', async () => {
    const fetchImpl = vi.fn(async () => admitted('vid/../../x'));

    await expect(
      startChromeVideo('a lighthouse', { getAuthToken: async () => 'token', fetchImpl }),
    ).rejects.toThrow('unreadable');
    expect(isChromeVideoTaskId('vid_1')).toBe(true);
    expect(isChromeVideoTaskId('vid/../../x')).toBe(false);
  });
});
