const mockUploadFile = jest.fn();

jest.mock('@/services/api', () => ({
  api: { uploadFile: (...args: unknown[]) => mockUploadFile(...args) },
}));

import { ApiHttpError } from '@/services/apiErrors';
import { uploadLibraryFile } from '../libraryUpload';

beforeEach(() => mockUploadFile.mockReset());

describe('uploading a picked file to the Library', () => {
  it('refuses an unsupported file type before anything is sent', async () => {
    const reason = await uploadLibraryFile({
      name: 'firmware-blob.bin',
      uri: 'file:///tmp/firmware-blob.bin',
      mimeType: 'application/octet-stream',
      size: 65_536,
    });

    expect(reason).toContain('isn’t a supported file type');
    expect(mockUploadFile).not.toHaveBeenCalled();
  });

  it('refuses a file over the cloud size limit before anything is sent', async () => {
    const reason = await uploadLibraryFile({
      name: 'huge-field-notes.txt',
      uri: 'file:///tmp/huge-field-notes.txt',
      mimeType: 'text/plain',
      size: 125_829_094,
    });

    expect(reason).toContain('is too large for AGI Cloud');
    expect(mockUploadFile).not.toHaveBeenCalled();
  });

  it('uploads an accepted file and reports no refusal', async () => {
    mockUploadFile.mockResolvedValueOnce({ id: 'asset-1' });

    const reason = await uploadLibraryFile({
      name: 'heron-tally.txt',
      uri: 'file:///tmp/heron-tally.txt',
      mimeType: 'text/plain',
      size: 38,
    });

    expect(reason).toBeNull();
    expect(mockUploadFile).toHaveBeenCalledWith({
      name: 'heron-tally.txt',
      type: 'text/plain',
      uri: 'file:///tmp/heron-tally.txt',
    });
  });

  it('shows the server sentence when the server refuses the upload', async () => {
    mockUploadFile.mockRejectedValueOnce(
      new ApiHttpError('You have reached today’s upload limit.', 413),
    );

    const reason = await uploadLibraryFile({
      name: 'notes.txt',
      uri: 'file:///tmp/notes.txt',
      mimeType: 'text/plain',
      size: 120,
    });

    expect(reason).toBe('You have reached today’s upload limit.');
  });
});
