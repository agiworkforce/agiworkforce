import { describe, expect, it } from 'vitest';
import { mediaTypeEssence, parseMediaType } from '../media-type';

describe('parseMediaType', () => {
  it('reads the lowercase essence of one media type and keeps its parameters', () => {
    expect(parseMediaType(' Text/Plain; charset=UTF-8 ')).toEqual({
      essence: 'text/plain',
      value: 'Text/Plain; charset=UTF-8',
    });
  });

  it('refuses a comma list, so no member can stand in for the whole value', () => {
    for (const value of [
      'text/plain,text/html',
      'image/png;a=b,text/html',
      'text/plain , text/html',
    ]) {
      expect(parseMediaType(value)).toBeNull();
    }
  });

  it('refuses a value that is not a single type and subtype', () => {
    for (const value of [
      '',
      'text',
      'text/',
      '/html',
      'text/html;',
      'text/html; charset',
      'text/html; charset="utf-8"',
      'text/html\r\nx: 1',
      'text/ſvg',
      null,
      undefined,
    ]) {
      expect(mediaTypeEssence(value)).toBeNull();
    }
  });
});
