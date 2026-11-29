import '@/lib/observability/trace-storage.node';
import { afterEach, expect, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import * as jestDomMatchers from '@testing-library/jest-dom/matchers';
import type {} from '@testing-library/jest-dom/vitest';
import React from 'react';

// '@testing-library/jest-dom/vitest' imports its own resolution of vitest, which
// pnpm can link to a second build: that build patches chai's `throw` again and
// every `.rejects.toThrow(message)` then compares against a thrown function.
expect.extend(jestDomMatchers);

afterEach(() => {
  cleanup();
});

if (typeof HTMLElement !== 'undefined') {
  if (!HTMLElement.prototype.hasPointerCapture) {
    HTMLElement.prototype.hasPointerCapture = () => false;
  }
  if (!HTMLElement.prototype.setPointerCapture) {
    HTMLElement.prototype.setPointerCapture = () => {};
  }
  if (!HTMLElement.prototype.releasePointerCapture) {
    HTMLElement.prototype.releasePointerCapture = () => {};
  }
  if (!HTMLElement.prototype.scrollIntoView) {
    HTMLElement.prototype.scrollIntoView = () => {};
  }
}

if (typeof Range !== 'undefined' && !Range.prototype.getClientRects) {
  const emptyRectList = Object.assign([] as DOMRect[], {
    item: () => null,
  }) as unknown as DOMRectList;
  Range.prototype.getClientRects = () => emptyRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
}

globalThis.ResizeObserver = class ResizeObserver {
  disconnect() {}
  observe() {}
  unobserve() {}
} as unknown as typeof ResizeObserver;

process.env['NEXT_PUBLIC_APP_URL'] ||= 'https://app.agiworkforce.test';
process.env['STRIPE_SECRET_KEY'] = 'sk_test_key';
process.env['STRIPE_WEBHOOK_SECRET'] = 'whsec_test_secret';
process.env['AGI_MANAGED_COMPUTE_PRIVATE_BETA'] = '1';
process.env['AGI_KEY_PROVIDER'] = 'env';
process.env['CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY'] = '11'.repeat(32);
process.env['CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY_ID'] = '1';
process.env['CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY_RETIRED'] = '';

// A unit test must never reach the real database. `getNeonDb()` builds its
// client from AGI_DATABASE_URL ?? DATABASE_URL with no test-mode guard, and
// nothing here previously neutralised either, so a developer with the app's
// env loaded had one unmocked query between a test and production data. This
// is the same shape as the desktop bug where AGIWORKFORCE_APP_DATA_DIR was set
// for isolation but never read. Pointing both at an unroutable host turns that
// silent reach into a loud connection failure.
process.env['AGI_DATABASE_URL'] =
  'postgresql://test:test@127.0.0.1:1/agi_test_must_not_connect?sslmode=require';
process.env['DATABASE_URL'] = process.env['AGI_DATABASE_URL'];

// The same reach as the database above: the key-value composition root reads
// the credentials the process carries, and a developer with the app's env
// loaded would point every unmocked store call at the shared Upstash database.
// A test that wants a store injects one.
process.env['AGI_KV_PROVIDER'] = 'none';

vi.mock('next/headers', () => ({
  cookies: vi.fn(() => ({
    get: vi.fn(() => ({ value: 'test-cookie' })),
    getAll: vi.fn(() => []),
    set: vi.fn(),
    delete: vi.fn(),
  })),
}));

vi.mock('server-only', () => ({}));

// The inference kill switches fail closed: an instance that has never read the
// flag store refuses every model call, and the database above is unreachable
// by design. Every other test therefore reads "nothing is switched off", which
// is what an empty store answers. A test of the switches themselves calls
// `vi.unmock('@/lib/feature-flags/inference-kill-switches')`.
vi.mock('@/lib/feature-flags/inference-kill-switches', async () => {
  const actual = await vi.importActual<
    typeof import('@/lib/feature-flags/inference-kill-switches')
  >('@/lib/feature-flags/inference-kill-switches');
  return {
    ...actual,
    readInferenceKillSwitches: vi.fn(async () => ({
      status: 'read',
      switchedOff: { modelKeys: [], providers: [], routeIds: [] },
    })),
  };
});

vi.mock('@/lib/csrf', async () => {
  const actual = await vi.importActual<typeof import('@/lib/csrf')>('@/lib/csrf');
  return {
    ...actual,
    requireCsrfToken: vi.fn().mockResolvedValue(null),
  };
});

function makeMotionComponent(tag: string) {
  return React.forwardRef(({ children, ...props }: any, ref: any) => {
    const {
      initial: _initial,
      animate: _animate,
      exit: _exit,
      variants: _variants,
      transition: _transition,
      whileHover: _whileHover,
      whileTap: _whileTap,
      whileFocus: _whileFocus,
      whileInView: _whileInView,
      viewport: _viewport,
      layout: _layout,
      layoutId: _layoutId,
      drag: _drag,
      dragConstraints: _dragConstraints,
      onDragStart: _onDragStart,
      onDragEnd: _onDragEnd,
      onAnimationStart: _onAnimationStart,
      onAnimationComplete: _onAnimationComplete,
      ...domProps
    } = props;
    return React.createElement(tag, { ref, ...domProps }, children);
  });
}

const motionMock = {
  motion: {
    div: makeMotionComponent('div'),
    span: makeMotionComponent('span'),
    button: makeMotionComponent('button'),
    section: makeMotionComponent('section'),
    article: makeMotionComponent('article'),
    header: makeMotionComponent('header'),
    footer: makeMotionComponent('footer'),
    nav: makeMotionComponent('nav'),
    main: makeMotionComponent('main'),
    aside: makeMotionComponent('aside'),
    p: makeMotionComponent('p'),
    a: makeMotionComponent('a'),
    li: makeMotionComponent('li'),
    ul: makeMotionComponent('ul'),
    ol: makeMotionComponent('ol'),
    h1: makeMotionComponent('h1'),
    h2: makeMotionComponent('h2'),
    h3: makeMotionComponent('h3'),
    h4: makeMotionComponent('h4'),
    h5: makeMotionComponent('h5'),
    h6: makeMotionComponent('h6'),
    img: makeMotionComponent('img'),
    svg: makeMotionComponent('svg'),
    circle: makeMotionComponent('circle'),
    path: makeMotionComponent('path'),
    input: makeMotionComponent('input'),
    textarea: makeMotionComponent('textarea'),
    form: makeMotionComponent('form'),
    label: makeMotionComponent('label'),
    table: makeMotionComponent('table'),
    tr: makeMotionComponent('tr'),
    td: makeMotionComponent('td'),
    th: makeMotionComponent('th'),
  },
  AnimatePresence: ({ children }: any) => children,
  useAnimation: () => ({
    start: vi.fn(),
    stop: vi.fn(),
    set: vi.fn(),
  }),
  useInView: () => false,
  useMotionValue: (initial: any) => ({
    get: () => initial,
    set: vi.fn(),
    onChange: vi.fn(),
  }),
  useSpring: (value: any) => value,
  useTransform: (_value: any, _input: any, output: any) =>
    Array.isArray(output) ? output[0] : output,
  useDragControls: () => ({ start: vi.fn() }),
  useReducedMotion: () => false,
  useScroll: () => ({
    scrollX: { get: () => 0, set: vi.fn(), onChange: vi.fn() },
    scrollY: { get: () => 0, set: vi.fn(), onChange: vi.fn() },
    scrollXProgress: { get: () => 0, set: vi.fn(), onChange: vi.fn() },
    scrollYProgress: { get: () => 0, set: vi.fn(), onChange: vi.fn() },
  }),
  useVelocity: () => ({ get: () => 0, set: vi.fn(), onChange: vi.fn() }),
  m: {},
};

vi.mock('framer-motion', () => motionMock);

vi.mock('motion/react', () => motionMock);

vi.mock('motion-dom', () => ({
  animate: vi.fn(),
  scroll: vi.fn(),
  inView: vi.fn(),
  resize: vi.fn(),
  spring: vi.fn(),
  stagger: vi.fn(),
  timeline: vi.fn(),
  anticipate: vi.fn(),
  backIn: vi.fn(),
  backInOut: vi.fn(),
  backOut: vi.fn(),
  circIn: vi.fn(),
  circInOut: vi.fn(),
  circOut: vi.fn(),
  easeIn: vi.fn(),
  easeInOut: vi.fn(),
  easeOut: vi.fn(),
}));
