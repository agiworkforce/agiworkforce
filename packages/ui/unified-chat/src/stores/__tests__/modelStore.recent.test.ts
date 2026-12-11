import { beforeEach, describe, expect, it } from 'vitest';
import { useModelStore } from '../modelStore';

describe('recording a recently used model', () => {
  beforeEach(() => {
    useModelStore.setState({ selectedModelId: 'auto', recentModelIds: [] });
  });

  it('keeps the newest five without moving the selected model', () => {
    for (const id of ['a', 'b', 'c', 'd', 'e', 'f', 'c']) {
      useModelStore.getState().recordRecentModel(id);
    }

    expect(useModelStore.getState().recentModelIds).toEqual(['c', 'f', 'e', 'd', 'b']);
    expect(useModelStore.getState().selectedModelId).toBe('auto');
  });

  it('leaves selectModel moving the selection for the surfaces that read it', () => {
    useModelStore.getState().selectModel('x');

    expect(useModelStore.getState().selectedModelId).toBe('x');
    expect(useModelStore.getState().recentModelIds).toEqual(['x']);
  });
});
