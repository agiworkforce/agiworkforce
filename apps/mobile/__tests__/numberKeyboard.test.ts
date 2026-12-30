import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { Platform } from 'react-native';
import { numberKeyboard } from '../src/shared/utils/numberKeyboard';

const ROOT = join(__dirname, '..');
const OWNER = join('src', 'shared', 'utils', 'numberKeyboard.ts');
const NUMBER_PAD =
  /['"](number-pad|decimal-pad|phone-pad)['"]|keyboardType="numeric"|\? 'numeric'$/;

function sources(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe('numberKeyboard', () => {
  const pad = Object.getOwnPropertyDescriptor(Platform, 'isPad');
  afterEach(() => {
    if (pad) Object.defineProperty(Platform, 'isPad', pad);
    jest.restoreAllMocks();
  });

  it('keeps the number pads on a phone', () => {
    Object.defineProperty(Platform, 'isPad', { configurable: true, get: () => false });
    expect(numberKeyboard('number-pad')).toBe('number-pad');
    expect(numberKeyboard('decimal-pad')).toBe('decimal-pad');
  });

  it('opens the full keyboard on an iPad, whose number pad swallows the next touch', () => {
    Object.defineProperty(Platform, 'isPad', { configurable: true, get: () => true });
    expect(numberKeyboard('number-pad')).toBe('numbers-and-punctuation');
    expect(numberKeyboard('decimal-pad')).toBe('numbers-and-punctuation');
  });

  it('is what every field that takes digits asks', () => {
    const files = ['app', 'src', 'components'].flatMap((folder) => sources(join(ROOT, folder)));
    expect(files.length).toBeGreaterThan(100);
    const bare = files.flatMap((path) => {
      const name = relative(ROOT, path);
      if (name === OWNER) return [];
      return readFileSync(path, 'utf8')
        .split('\n')
        .filter((line) => NUMBER_PAD.test(line) && !line.includes('numberKeyboard('))
        .map((line) => `${name}: ${line.trim()}`);
    });
    expect(bare).toEqual([]);
  });
});
