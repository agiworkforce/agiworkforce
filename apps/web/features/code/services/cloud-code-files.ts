import { notebookApi } from '@/features/notebook/services/notebook-api';

const BINARY_PROBE_BYTES = 8_000;
const SESSION_BUSY_STATUS = 409;

export type SessionFileContent = { kind: 'text'; text: string } | { kind: 'binary' };

export class SessionFileError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`Session file request failed (${status})`);
    this.name = 'SessionFileError';
    this.status = status;
  }

  get conflict(): boolean {
    return this.status === SESSION_BUSY_STATUS;
  }
}

export function sessionFileDownloadUrl(sessionId: string, path: string): string {
  return notebookApi.downloadUrl(sessionId, path);
}

export async function listSessionFilePaths(
  sessionId: string,
  signal?: AbortSignal,
): Promise<string[]> {
  const { files } = await notebookApi.listFiles(sessionId, signal);
  return files.filter((file) => !file.isDir).map((file) => file.path);
}

function looksBinary(bytes: Uint8Array): boolean {
  return bytes.subarray(0, BINARY_PROBE_BYTES).includes(0);
}

export async function readSessionFile(
  sessionId: string,
  path: string,
  signal?: AbortSignal,
): Promise<SessionFileContent> {
  const response = await fetch(sessionFileDownloadUrl(sessionId, path), {
    credentials: 'include',
    ...(signal ? { signal } : {}),
  });
  if (!response.ok) throw new SessionFileError(response.status);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (looksBinary(bytes)) return { kind: 'binary' };
  try {
    return { kind: 'text', text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
  } catch {
    return { kind: 'binary' };
  }
}
