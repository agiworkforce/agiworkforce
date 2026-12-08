import { describe, expect, it } from 'vitest';
import {
  HOME_STARTERS,
  HOME_STARTER_LIMIT,
  selectHomeStarters,
  type HomeStarterRequirement,
} from '../homeStarterDefinitions';

function eligibleFor(...granted: HomeStarterRequirement[]) {
  return (requirement: HomeStarterRequirement) => granted.includes(requirement);
}

function ids(...granted: HomeStarterRequirement[]): string[] {
  return selectHomeStarters(eligibleFor(...granted)).map((starter) => starter.id);
}

describe('selectHomeStarters', () => {
  it('registers identifiers only, never display text', () => {
    for (const starter of HOME_STARTERS) {
      expect(Object.keys(starter).sort()).toEqual(
        starter.requires ? ['action', 'iconName', 'id', 'requires'] : ['action', 'iconName', 'id'],
      );
    }
  });

  it('keeps three unconditional starters so the list is never short', () => {
    expect(HOME_STARTERS.filter((starter) => !starter.requires)).toHaveLength(HOME_STARTER_LIMIT);
    expect(ids()).toHaveLength(HOME_STARTER_LIMIT);
  });

  it('gives a free shape Write, Connect, Summarize when an app can be connected', () => {
    expect(ids('connectableApps')).toEqual(['write', 'connect', 'summarize']);
  });

  it('falls back to Summarize and Explain when no app can be connected', () => {
    expect(ids()).toEqual(['write', 'summarize', 'explain']);
  });

  it('gives a paid shape Image, Write, then Connect', () => {
    expect(ids('imageGeneration', 'connectableApps')).toEqual(['image', 'write', 'connect']);
  });

  it('gives a paid shape without connectable apps Image, Write, Summarize', () => {
    expect(ids('imageGeneration')).toEqual(['image', 'write', 'summarize']);
  });

  it('never returns more than the limit', () => {
    expect(ids('imageGeneration', 'connectableApps')).toHaveLength(HOME_STARTER_LIMIT);
  });

  it('asks the host only about the requirements a starter declares', () => {
    const asked: HomeStarterRequirement[] = [];
    selectHomeStarters((requirement) => {
      asked.push(requirement);
      return true;
    });
    expect(new Set(asked)).toEqual(new Set(['imageGeneration', 'connectableApps']));
  });

  it('maps each action to the behaviour the product defines', () => {
    expect(
      Object.fromEntries(HOME_STARTERS.map((starter) => [starter.id, starter.action])),
    ).toEqual({
      image: 'image',
      write: 'prefill',
      connect: 'connect',
      summarize: 'attach',
      explain: 'prefill',
    });
  });
});
