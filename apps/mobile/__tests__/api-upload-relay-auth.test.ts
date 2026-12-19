jest.mock('../services/authSession', () => ({
  getAuthToken: jest.fn(async () => 'test-token'),
  getAuthHeaders: jest.fn(async () => ({ Authorization: 'Bearer test-token' })),
  refreshAuthSession: jest.fn(async () => false),
  clearAuthSession: jest.fn(async () => undefined),
}));

jest.mock('react-native', () => ({
  Alert: { alert: jest.fn() },
  Platform: { OS: 'ios' },
  NativeModules: {},
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '1.2.0' } },
}));

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  router: { push: jest.fn() },
}));

jest.mock('../lib/constants', () => ({
  API_URL: 'https://api.test.local',
  TIMEOUTS: { DEFAULT: 10_000, UPLOAD: 30_000 },
}));

jest.mock('../src/platform/webContentPage', () => ({
  openWebContentPage: jest.fn(async () => true),
}));

jest.mock('../lib/abortSignal', () => ({
  combineAbortSignals: (signals: AbortSignal[]) => signals[0],
}));

jest.mock('../lib/egressGuard', () => ({
  guardedFetch: (input: RequestInfo | URL, init?: RequestInit) => globalThis.fetch(input, init),
}));

jest.mock('../lib/mmkv', () => ({
  storage: { getString: () => undefined, set: jest.fn(), delete: jest.fn() },
}));

jest.mock('../src/features/auth/services/cloudAccountTeardown', () => ({
  clearLocalCloudAccountState: jest.fn(),
}));

jest.mock('../src/features/auth/services/rememberedAccount', () => ({
  forgetRememberedAccount: jest.fn(),
}));

jest.mock('../src/features/auth/services/accountSecurityEvents', () => ({
  announcePasskeyRequired: jest.fn(),
}));

const mockGetInfoAsync = jest.fn();
const mockUploadAsync = jest.fn();
jest.mock('expo-file-system/legacy', () => ({
  FileSystemUploadType: { BINARY_CONTENT: 0 },
  getInfoAsync: (...args: unknown[]) => mockGetInfoAsync(...args),
  createUploadTask: jest.fn(() => ({
    uploadAsync: (...args: unknown[]) => mockUploadAsync(...args),
    cancelAsync: jest.fn(async () => undefined),
  })),
}));

jest.mock('../src/features/chat/upload/partedChatUpload', () => ({
  uploadChatAttachmentInParts: jest.fn(),
}));

import { createUploadTask } from 'expo-file-system/legacy';
import { api, resetApiAccountState } from '../services/api';

const ATTACHMENT = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'report.pdf',
  mimeType: 'application/pdf',
  byteCount: 4,
  type: 'file' as const,
  url: '/api/files/00000000-0000-4000-8000-000000000001',
};

function reply(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => 'application/json' },
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

const fetchMock = jest.fn();
const pdf = { name: 'report.pdf', type: 'application/pdf', uri: 'file:///report.pdf' };

function presignedTo(uploadUrl: string): void {
  fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith('/api/uploads/presign')) {
      return reply({
        storageKey: 'chat-attachments/user/report.pdf',
        uploadUrl,
        uploadMethod: 'PUT',
        uploadHeaders: { 'Content-Type': 'application/pdf' },
      });
    }
    if (url.endsWith('/api/uploads/chat-attachment/complete')) {
      return reply({ attachment: ATTACHMENT });
    }
    return reply({ error: 'unexpected' }, 500);
  });
}

function uploadHeaders(): Record<string, string> {
  const call = (createUploadTask as jest.Mock).mock.calls[0] as [
    string,
    string,
    { headers: Record<string, string> },
  ];
  return call[2].headers;
}

beforeEach(() => {
  jest.clearAllMocks();
  resetApiAccountState();
  globalThis.fetch = fetchMock as unknown as typeof globalThis.fetch;
  mockGetInfoAsync.mockResolvedValue({ exists: true, isDirectory: false, size: 4 });
  mockUploadAsync.mockResolvedValue({ status: 200, body: '', headers: {} });
});

describe('CLOUD-UPLOAD-RELAY-AUTH-01, the chat attachment upload on the phone', () => {
  it('sends the account credentials, and the presigned content type, to the API upload relay', async () => {
    presignedTo('https://api.test.local/api/uploads/relay?token=fixture');

    await api.uploadFile(pdf);

    expect(createUploadTask).toHaveBeenCalledTimes(1);
    expect((createUploadTask as jest.Mock).mock.calls[0]?.[0]).toBe(
      'https://api.test.local/api/uploads/relay?token=fixture',
    );
    expect(uploadHeaders()).toMatchObject({
      authorization: 'Bearer test-token',
      'x-requested-with': 'XMLHttpRequest',
      'content-type': 'application/pdf',
    });
  });

  it('sends no account credential to storage on another origin', async () => {
    presignedTo('https://storage.example.test/upload');

    await api.uploadFile(pdf);

    expect(uploadHeaders()).toEqual({ 'content-type': 'application/pdf' });
  });
});
