import { Alert } from 'react-native';

jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///cache/',
  deleteAsync: jest.fn(async () => undefined),
  getInfoAsync: jest.fn(async () => ({ exists: true })),
  makeDirectoryAsync: jest.fn(async () => undefined),
  writeAsStringAsync: jest.fn(async () => undefined),
  EncodingType: { UTF8: 'utf8' },
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => undefined),
}));

jest.mock('../diagnosticsBundle', () => ({
  exportMobileDiagnostics: jest.fn(async () => ({
    diagnostics: { surface: 'mobile' },
    summary: 'surface: mobile',
    filename: 'agi-diagnostics.json',
  })),
}));

import * as Sharing from 'expo-sharing';
import { confirmMobileDiagnosticsShare, shareMobileDiagnostics } from '../shareDiagnostics';

describe('diagnostics share consent', () => {
  afterEach(() => jest.restoreAllMocks());

  it('says the person picks the recipient, matching the share sheet that follows', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title, _body, buttons) => {
      buttons?.find((button) => button.text === 'Continue')?.onPress?.();
    });

    await expect(confirmMobileDiagnosticsShare()).resolves.toBe(true);
    const body = String(alert.mock.calls[0]?.[1]);
    expect(body).toMatch(/you choose where to send it/i);
    expect(body).not.toMatch(/sends .* to AGI Workforce/i);

    await shareMobileDiagnostics();
    expect(Sharing.shareAsync).toHaveBeenCalledTimes(1);
  });

  it('resolves false when the person cancels', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation((_title, _body, buttons) => {
      buttons?.find((button) => button.style === 'cancel')?.onPress?.();
    });

    await expect(confirmMobileDiagnosticsShare()).resolves.toBe(false);
  });
});
