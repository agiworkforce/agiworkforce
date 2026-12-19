jest.mock('expo', () => ({
  ...jest.requireActual('expo'),
  requireOptionalNativeModule: () => null,
}));

const mockRequiredDevice = jest.fn();
jest.mock('expo-device', () => {
  mockRequiredDevice();
  return { modelName: 'Pixel 9' };
});

import { feedbackClientContext, readDeviceModel } from '../src/features/feedback/clientContext';

describe('device model in a feedback report', () => {
  it('leaves the model out, without loading expo-device, on a build that lacks its native module', () => {
    expect(readDeviceModel()).toBeNull();
    expect(mockRequiredDevice).not.toHaveBeenCalled();
    expect(feedbackClientContext('cloud')).not.toHaveProperty('deviceModel');
  });
});
