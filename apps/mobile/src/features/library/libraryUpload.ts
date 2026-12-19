import { api } from '@/services/api';
import { ApiHttpError } from '@/services/apiErrors';
import { toUserMessage } from '@/services/userMessage';
import { isAcceptableAttachment } from '@/src/features/chat/utils/attachmentValidation';

export interface LibraryUploadFile {
  name: string;
  uri: string;
  mimeType?: string | null;
  size?: number | null;
}

function isUploadRefusal(error: unknown): error is ApiHttpError {
  return (
    error instanceof ApiHttpError &&
    error.status >= 400 &&
    error.status < 500 &&
    error.status !== 408 &&
    error.status !== 429 &&
    error.message.trim().length > 0
  );
}

/** Uploads one picked file to the account's Library; resolves to the reason it was refused, or null. */
export async function uploadLibraryFile(file: LibraryUploadFile): Promise<string | null> {
  const mimeType = file.mimeType ?? '';
  const refusal = isAcceptableAttachment({
    fileName: file.name,
    mimeType,
    uri: file.uri,
    ...(file.size != null ? { fileSize: file.size } : {}),
  });
  if (refusal !== true) return refusal;
  try {
    await api.uploadFile({ name: file.name, type: mimeType, uri: file.uri });
    return null;
  } catch (error) {
    return isUploadRefusal(error)
      ? error.message
      : toUserMessage(error, `"${file.name}" could not be uploaded. Try again.`);
  }
}
