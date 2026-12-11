// @vitest-environment node
import JSZip from 'jszip';
import { NextRequest } from 'next/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { readArchiveUpload } = await import('./archive-upload');
const { PLUGIN_UPLOAD_FILE_FIELD } = await import('./constants');
const { logger } = await import('@/lib/logger');
const { UPLOAD_REJECTED_MESSAGE } = await import('@/lib/security/upload-scan');

// WEB-LARGE-FILE-DLP-HEAD-ONLY-01: a plugin archive's bytes are compressed, so a scan of them
// reads none of the text the archive unpacks into and the product stores.

const SECRET = `STRIPE_SECRET_KEY=sk_live_${'EXAMPLE'.repeat(4)}`;

async function skillArchive(companion: string): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file(
    'notes-helper/SKILL.md',
    '---\nname: notes-helper\ndescription: Keeps notes tidy.\n---\n\nTidy the notes.\n',
  );
  zip.file('notes-helper/reference/setup.md', companion);
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', platform: 'UNIX' });
}

function uploadOf(archive: Uint8Array): NextRequest {
  const form = new FormData();
  form.set(
    PLUGIN_UPLOAD_FILE_FIELD,
    new File([Uint8Array.from(archive)], 'notes-helper.zip', { type: 'application/zip' }),
  );
  return new NextRequest('https://app.example/api/plugins/upload', {
    method: 'POST',
    body: form,
  });
}

describe('a plugin archive upload', () => {
  it('refuses a credential in a file the archive unpacks into', async () => {
    const archive = await skillArchive(`Set the key first:\n\n${SECRET}\n`);
    expect(new TextDecoder('latin1').decode(archive)).not.toContain('sk_live_');

    const warn = vi.spyOn(logger, 'warn');

    await expect(readArchiveUpload(uploadOf(archive), { acceptSingleSkill: true })).rejects.toThrow(
      UPLOAD_REJECTED_MESSAGE,
    );
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({
        archiveEntry: expect.stringContaining('setup.md'),
        findings: expect.arrayContaining([
          expect.objectContaining({ code: 'credential_material' }),
        ]),
      }),
      expect.any(String),
    );
    warn.mockRestore();
  });

  it('keeps an archive whose files hold no credential', async () => {
    const archive = await skillArchive('Run the setup once.\n');

    const read = await readArchiveUpload(uploadOf(archive), { acceptSingleSkill: true });

    expect(read).toMatchObject({ singleSkill: true });
  });
});
