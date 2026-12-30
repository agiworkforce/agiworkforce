import { by, device, element, waitFor } from 'detox';

const COLD_SIMULATOR_LAUNCH_TIMEOUT_MS = 5 * 60 * 1000;
// launchApp resolves when the app process connects, not when React has drawn. On a hosted
// simulator the first screen has followed it by more than a minute, so this wait carries
// that time itself and does not depend on how long the recorder takes to start.
const FIRST_SCREEN_TIMEOUT_MS = 4 * 60 * 1000;
const NEXT_SCREEN_TIMEOUT_MS = 60 * 1000;
const ACTIONS_ALLOWANCE_MS = 2 * 60 * 1000;

describe('Mobile first-run shell', () => {
  beforeAll(async () => {
    await device.launchApp({
      newInstance: true,
      delete: true,
      launchArgs: { detoxEnableSynchronization: '0' },
    });
    await device.disableSynchronization();
  }, COLD_SIMULATOR_LAUNCH_TIMEOUT_MS);

  afterAll(async () => {
    await device.terminateApp();
  });

  it(
    'asks for an age before onboarding',
    async () => {
      await waitFor(element(by.id('age-gate-root')))
        .toBeVisible()
        .withTimeout(FIRST_SCREEN_TIMEOUT_MS);
      await element(by.id('age-gate-input')).typeText('30');
      await element(by.id('age-gate-continue-btn')).tap();
    },
    FIRST_SCREEN_TIMEOUT_MS + ACTIONS_ALLOWANCE_MS,
  );

  it(
    'offers AGI Cloud and this device on one welcome page',
    async () => {
      await waitFor(element(by.id('onboarding-hero-screen')))
        .toBeVisible()
        .withTimeout(NEXT_SCREEN_TIMEOUT_MS);
      await waitFor(element(by.text('Stop switching AI apps')))
        .toBeVisible()
        .withTimeout(NEXT_SCREEN_TIMEOUT_MS);
      for (const choice of ['hero-cloud-btn', 'hero-start-chatting-btn']) {
        await waitFor(element(by.id(choice)))
          .toBeVisible()
          .withTimeout(NEXT_SCREEN_TIMEOUT_MS);
      }
    },
    4 * NEXT_SCREEN_TIMEOUT_MS + ACTIONS_ALLOWANCE_MS,
  );
});
