import { expect, test, type Locator, type Page } from '@playwright/test';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { PUBLIC_APPROVED_FADES } from './lib/public-mask-paint';

type Device =
  | 'web'
  | 'desktop'
  | 'chrome'
  | 'panel'
  | 'editor'
  | 'terminal'
  | 'phone'
  | 'closeup'
  | 'step'
  | 'step-wide';
type Fade = 'above-900' | 'never';
type Owner = { labelledBy: string } | { link: string };
type Caller = {
  owner: Owner;
  label: string;
  device: Device;
  fade: Fade;
  count?: number;
  shownHeightShare?: number;
};

const DESIGN_SIZE: Record<Device, readonly [number, number]> = {
  web: [1120, 700],
  desktop: [1120, 700],
  chrome: [1120, 700],
  editor: [1120, 700],
  terminal: [880, 550],
  panel: [400, 640],
  phone: [390, 844],
  closeup: [720, 400],
  step: [520, 540],
  'step-wide': [880, 914],
};
const DISCLOSURE = /^Authored example of /u;
const HERO_FADE_ABOVE_PX = 900;
const RATIO_TOLERANCE = 0.01;
const RELAID_BELOW_PX = 832;
const EDGE_TOLERANCE_PX = 0.5;
const SETTLE_TIMEOUT_MS = 5000;

const WEB = `Authored example of the ${PRODUCT_NAMES.chat} interface`;
const DESKTOP = `Authored example of the ${PRODUCT_NAMES.desktop} app window`;
const EDITOR = `Authored example of ${PRODUCT_NAMES.code} for VS Code`;
const TERMINAL = `Authored example of the ${PRODUCT_NAMES.cli} in a terminal`;
const APPROVAL = 'Authored example of a tool waiting for approval in a chat';
const FILE_EDIT = 'Authored example of a file edit waiting for approval in a chat';
const ARTIFACT = 'Authored example of an artifact open beside a chat';
const PROJECT = 'Authored example of a project page with its settings open';
const MEMORY = `Authored example of the Memory settings in ${PRODUCT_NAMES.chat}`;
const RESEARCH = 'Authored example of a research plan waiting to start';
const COMPOSER = `Authored example of the ${PRODUCT_NAMES.chat} composer`;
const WORK_RUN = `Authored example of a multi-step task in ${PRODUCT_NAMES.chat}`;
const IMAGE = 'Authored example of a generated image in a chat';
const VIDEO_GENERATING = 'Authored example of a video being generated in a chat';
const VIDEO_READY = 'Authored example of a finished video in a chat';
const VOICE_SESSION = `Authored example of a voice session in ${PRODUCT_NAMES.chat}`;
const VOICE_DICTATION = `Authored example of dictation recording in the ${PRODUCT_NAMES.chat} composer`;
const WEB_PROOF = 'Authored example of a reply with its artifact, actions and model';
const RESEARCH_ASK = 'Authored example of a Deep Research question in the composer';
const RESEARCH_PLAN_STEP = 'Authored example of a research plan to review before it starts';
const RESEARCH_REPORT = 'Authored example of a finished research report with numbered citations';

const section = (labelledBy: string, label: string, device: Device = 'web'): Caller => ({
  owner: { labelledBy },
  label,
  device,
  fade: 'never',
});
const PLACEMENTS: Record<string, readonly Caller[]> = {
  // The other five apps wait behind their tabs; home-surface-explorer.spec.ts opens each one.
  '/': [
    section('agi-home-apps-title', WEB),
    section('agi-home-code-title', TERMINAL, 'terminal'),
    section('agi-home-approvals-title', FILE_EDIT),
  ],
  // The hero is a browser whose other tabs wait closed; app-pages.spec.ts opens each one.
  '/web': [
    section('agi-web-title', WEB),
    section('agi-web-proof-title', WEB_PROOF, 'closeup'),
    section('agi-web-steps-title', RESEARCH_ASK, 'step-wide'),
    section('agi-web-steps-title', RESEARCH_PLAN_STEP, 'step'),
    section('agi-web-steps-title', RESEARCH_REPORT, 'step'),
  ],
  '/desktop': [section('agi-fl-desktop-hero-title', DESKTOP, 'desktop')],
  // The terminals of the developer pages are real text; developer-pages.spec.ts covers them.
  '/cli': [],
  // The hero is a Chrome window with working controls; app-pages.spec.ts operates it.
  '/vscode-extension': [section('agi-vscode-slash-title', EDITOR, 'editor')],
  // The hub shows parts of the interface at reading size in its boxes, and no whole window.
  '/features': [],
  '/features/agents': [section('agi-features-agents-title', APPROVAL)],
  '/features/artifacts': [section('agi-features-artifacts-title', ARTIFACT)],
  '/features/deep-research': [section('agi-features-research-title', RESEARCH)],
  '/features/memory': [section('agi-features-memory-pane-title', MEMORY)],
  '/features/projects': [section('agi-features-projects-title', PROJECT)],
  '/features/ai-chat': [
    section('agi-features-ai-chat-title', WEB),
    section('agi-features-ai-chat-commands-title', COMPOSER),
  ],
  '/features/tools': [section('agi-features-tools-standing-title', APPROVAL)],
  '/features/images': [section('agi-features-images-create-title', IMAGE)],
  '/features/video': [
    section('agi-features-video-wait-title', VIDEO_GENERATING),
    section('agi-features-video-wait-title', VIDEO_READY),
  ],
  '/features/voice': [
    section('agi-features-voice-title', VOICE_SESSION),
    section('agi-features-voice-dictation-title', VOICE_DICTATION),
  ],
  '/agi-work': [section('agi-work-hero-title', WORK_RUN)],
  // The editor is the last frame of a strip that scrolls sideways; developer-pages.spec.ts opens it.

  '/use-cases': [
    section('agi-usecases-index-title', TERMINAL, 'terminal'),
    section('agi-usecases-index-title', PROJECT),
    section('agi-usecases-index-title', APPROVAL),
    section('agi-usecases-index-title', RESEARCH),
  ],
};

const PROFILES = [
  { width: 390, theme: 'light' },
  { width: HERO_FADE_ABOVE_PX, theme: 'dark' },
  { width: 1440, theme: 'dark' },
] as const;

function ownerOf(page: Page, owner: Owner): Locator {
  const main = page.getByRole('main');
  if ('link' in owner) return main.locator(`a[href="${owner.link}"]`);
  return main.locator(`[aria-labelledby="${owner.labelledBy}"]`);
}

function readPreview(figure: Locator) {
  return figure.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const windows = Array.from(element.children).filter((child) =>
      child.classList.contains('agi-app-window'),
    );
    return {
      device: element.getAttribute('data-device'),
      geometry: element.getAttribute('data-geometry'),
      left: box.left,
      right: box.right,
      width: box.width,
      height: box.height,
      viewport: document.documentElement.clientWidth,
      mask: style.maskImage,
      webkitMask: style.getPropertyValue('-webkit-mask-image'),
      children: element.children.length,
      windowHidden: windows.map((child) => child.getAttribute('aria-hidden')),
      focusable: element.querySelectorAll(
        'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable]',
      ).length,
    };
  });
}

for (const profile of PROFILES) {
  test.describe(`authored previews at ${profile.width}px in ${profile.theme}`, () => {
    test.use({
      viewport: { width: profile.width, height: 900 },
      colorScheme: profile.theme,
      reducedMotion: 'reduce',
    });

    for (const [route, callers] of Object.entries(PLACEMENTS)) {
      test(`${route} draws each preview where the page promises it`, async ({ page }) => {
        await page.addInitScript((theme) => localStorage.setItem('theme', theme), profile.theme);
        expect((await page.goto(route))?.status()).toBe(200);
        await page.evaluate(() => document.fonts.ready);

        const drawn = page.getByRole('main').locator('figure.agi-app').filter({ visible: true });
        await expect(drawn).toHaveCount(
          callers.reduce((total, caller) => total + (caller.count ?? 1), 0),
        );
        for (const label of await page
          .getByRole('main')
          .locator('figure.agi-app')
          .evaluateAll((figures) => figures.map((figure) => figure.getAttribute('aria-label')))) {
          expect(label, `${route} labels every drawn preview as authored`).toMatch(DISCLOSURE);
        }

        for (const caller of callers) {
          const where = `${route} ${JSON.stringify(caller.owner)} ${caller.label}`;
          const figures = ownerOf(page, caller.owner)
            .locator(`figure.agi-app[aria-label="${caller.label}"]`)
            .filter({ visible: true });
          await expect(figures, where).toHaveCount(caller.count ?? 1);
          const [designWidth, designHeight] = DESIGN_SIZE[caller.device];
          const fades = caller.fade === 'above-900' && profile.width > HERO_FADE_ABOVE_PX;
          for (const figure of await figures.all()) {
            await expect(async () => {
              const preview = await readPreview(figure);
              expect(preview.device, where).toBe(caller.device);
              expect(preview.geometry, where).toBe(`${designWidth}x${designHeight}`);
              expect(preview.children, where).toBe(1);
              expect(preview.windowHidden, where).toEqual(['true']);
              expect(preview.focusable, where).toBe(0);
              expect(preview.width, where).toBeGreaterThan(0);
              expect(preview.left, where).toBeGreaterThanOrEqual(-EDGE_TOLERANCE_PX);
              expect(preview.right, where).toBeLessThanOrEqual(
                preview.viewport + EDGE_TOLERANCE_PX,
              );
              // A narrow frame is laid out again at its own width, so its shape is its own there.
              const relaid =
                caller.device.startsWith('step') ||
                caller.device === 'closeup' ||
                preview.width <= RELAID_BELOW_PX;
              if (!relaid) {
                expect(
                  Math.abs(
                    preview.width / preview.height -
                      designWidth / (designHeight * (caller.shownHeightShare ?? 1)),
                  ),
                  where,
                ).toBeLessThan(RATIO_TOLERANCE);
              }
              if (fades) {
                expect(preview.mask, where).toMatch(PUBLIC_APPROVED_FADES.figure.image);
                expect(preview.webkitMask, where).toMatch(PUBLIC_APPROVED_FADES.figure.image);
              } else {
                expect(preview.mask, where).toBe('none');
                expect(preview.webkitMask, where).toBe('none');
              }
            }).toPass({ timeout: SETTLE_TIMEOUT_MS });
          }
        }

        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        ).toBeLessThanOrEqual(0);
      });
    }
  });
}
