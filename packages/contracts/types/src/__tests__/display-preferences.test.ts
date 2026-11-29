import { describe, expect, it } from 'vitest';
import {
  DISPLAY_PREFERENCES_NAMESPACE,
  SHOW_MODEL_NAME_DEFAULT,
  SHOW_MODEL_NAME_KEY,
  readShowModelName,
} from '../display-preferences';

describe('display preferences', () => {
  it('hides the model name by default', () => {
    expect(SHOW_MODEL_NAME_DEFAULT).toBe(false);
    expect(readShowModelName(undefined)).toBe(false);
    expect(readShowModelName(null)).toBe(false);
    expect(readShowModelName({})).toBe(false);
  });

  it('reads an explicit boolean', () => {
    expect(readShowModelName({ [SHOW_MODEL_NAME_KEY]: true })).toBe(true);
    expect(readShowModelName({ [SHOW_MODEL_NAME_KEY]: false })).toBe(false);
  });

  it('treats anything else as the default', () => {
    expect(readShowModelName({ [SHOW_MODEL_NAME_KEY]: 'true' })).toBe(false);
    expect(readShowModelName({ [SHOW_MODEL_NAME_KEY]: 1 })).toBe(false);
    expect(readShowModelName(['showModelName'])).toBe(false);
    expect(readShowModelName('yes')).toBe(false);
  });

  it('is stored with the other appearance choices, not with the routing preferences', () => {
    expect(DISPLAY_PREFERENCES_NAMESPACE).toBe('appearance');
  });
});
