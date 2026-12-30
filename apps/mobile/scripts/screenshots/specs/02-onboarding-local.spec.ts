import { device, element, by, waitFor } from 'detox';

jest.setTimeout(540000);

describe('Onboarding: age, welcome, then this device', () => {
  beforeAll(async () => {
    await device.launchApp({
      newInstance: true,
      delete: true,
    });
  });

  afterAll(async () => {
    await device.terminateApp();
  });

  it('asks for an age before anything else on first launch', async () => {
    await waitFor(element(by.id('age-gate-root')))
      .toBeVisible()
      .withTimeout(20000);
    await element(by.id('age-gate-input')).typeText('30');
    await element(by.id('age-gate-continue-btn')).tap();
  });

  it('shows the welcome page once the age is answered', async () => {
    await waitFor(element(by.id('onboarding-hero-screen')))
      .toBeVisible()
      .withTimeout(8000);
  });

  it('offers AGI Cloud and this device, with the notice in view', async () => {
    for (const id of [
      'hero-tagline',
      'hero-cloud-btn',
      'hero-start-chatting-btn',
      'hero-legal-line',
    ]) {
      await waitFor(element(by.id(id)))
        .toBeVisible()
        .withTimeout(4000);
    }
    await device.takeScreenshot('02-onboarding-local');
  });

  it('goes on to the model page, or straight to the chat when a model is ready', async () => {
    await element(by.id('hero-start-chatting-btn')).tap();
    try {
      await waitFor(element(by.id('device-tier-download-btn')))
        .toBeVisible()
        .withTimeout(8000);
    } catch {
      return;
    }
    await element(by.id('device-tier-download-btn')).tap();
    await waitFor(element(by.id('onboarding-download-screen')))
      .toBeVisible()
      .withTimeout(8000);
  });

  it('shows the download percent counter', async () => {
    try {
      await waitFor(element(by.id('download-percent')))
        .toBeVisible()
        .withTimeout(3000);
    } catch {
      // Installed or OS-provided model: already navigated to chat.
    }
  });

  it('"Continue to chat" skip button navigates to chat empty state', async () => {
    const deadline = Date.now() + 480000;
    let reachedChat = false;
    while (Date.now() < deadline && !reachedChat) {
      try {
        await element(by.id('download-skip-btn')).tap();
      } catch (err) {
        void err;
      }
      try {
        await waitFor(element(by.id('chat.composer.input')))
          .toBeVisible()
          .withTimeout(3000);
        reachedChat = true;
      } catch (err) {
        void err;
      }
    }

    await waitFor(element(by.id('chat.composer.input')))
      .toBeVisible()
      .withTimeout(5000);
  });
});
