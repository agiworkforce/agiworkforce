import { addCsrfHeaders } from '@/lib/client/csrf';

import { LIBRARY_API_PATH } from '../components/Composer/library-files';

/** Keeps a text file in the account's Library; throws the server's own reason when it cannot. */
export async function saveTextFileToLibrary(file: File, failure: string): Promise<void> {
  const response = await fetch(LIBRARY_API_PATH, {
    method: 'POST',
    credentials: 'include',
    headers: await addCsrfHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ fileName: file.name, content: await file.text() }),
  });
  if (response.ok) return;
  const body = (await response.json().catch(() => null)) as {
    error?: { message?: string } | string;
  } | null;
  const message = typeof body?.error === 'string' ? body.error : body?.error?.message;
  throw new Error(message ?? failure);
}
