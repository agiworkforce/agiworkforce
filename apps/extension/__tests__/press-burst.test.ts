import { expect, it } from 'vitest';
import {
  createPressBurst,
  PRESS_BURST_MS,
  type ComposerPress,
} from '../src/features/side-panel/pressBurst';

/** Presses as [milliseconds since the one before, control]; the answer says which of them acted. */
function acted(presses: ReadonlyArray<readonly [number, ComposerPress]>): boolean[] {
  let at = 1_000;
  const burst = createPressBurst(() => at);
  return presses.map(([wait, press]) => {
    at += wait;
    if (burst.ignores(press)) return false;
    burst.acts(press);
    return true;
  });
}

it.each([
  [
    'a second press on Send right after Stop',
    [
      [0, 'stop'],
      [200, 'send'],
    ],
    [true, false],
  ],
  [
    'each ignored press extends the time',
    [
      [0, 'stop'],
      [400, 'send'],
      [400, 'send'],
      [400, 'send'],
    ],
    [true, false, false, false],
  ],
  [
    'a press on the switched-off button counts too',
    [
      [0, 'stop'],
      [400, 'stopping'],
      [400, 'send'],
    ],
    [true, false, false],
  ],
  [
    'half a second of rest',
    [
      [0, 'stop'],
      [PRESS_BURST_MS, 'send'],
    ],
    [true, true],
  ],
  [
    'the same control',
    [
      [0, 'send'],
      [100, 'send'],
    ],
    [true, true],
  ],
  [
    'Send, then Stop in its place',
    [
      [0, 'send'],
      [100, 'stop'],
    ],
    [true, false],
  ],
  [
    'the microphone after Stop',
    [
      [0, 'stop'],
      [100, 'voice'],
    ],
    [true, false],
  ],
  [
    'Send after the microphone',
    [
      [0, 'voice'],
      [100, 'send'],
    ],
    [true, true],
  ],
] as ReadonlyArray<readonly [string, ReadonlyArray<readonly [number, ComposerPress]>, boolean[]]>)(
  '%s',
  (_name, presses, expected) => {
    expect(acted(presses)).toEqual(expected);
  },
);
