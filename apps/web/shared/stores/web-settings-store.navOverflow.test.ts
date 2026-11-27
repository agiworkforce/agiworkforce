import { beforeEach, describe, expect, it } from 'vitest';
import { useSettingsStore } from './web-settings-store';

describe('sidebar More state', () => {
  beforeEach(() => {
    localStorage.clear();
    useSettingsStore.setState({ pinnedNavIds: [], navMoreOpen: false });
  });

  it('pins and unpins a destination once', () => {
    const { setNavItemPinned } = useSettingsStore.getState();
    setNavItemPinned('agents', true);
    setNavItemPinned('agents', true);
    setNavItemPinned('study', true);
    expect(useSettingsStore.getState().pinnedNavIds).toEqual(['agents', 'study']);
    setNavItemPinned('agents', false);
    expect(useSettingsStore.getState().pinnedNavIds).toEqual(['study']);
  });

  it('persists the pins and the open state in browser storage', () => {
    useSettingsStore.getState().setNavItemPinned('sites', true);
    useSettingsStore.getState().setNavMoreOpen(true);
    const saved = JSON.parse(localStorage.getItem('agiworkforce-web-settings') ?? '{}');
    expect(saved.state.pinnedNavIds).toEqual(['sites']);
    expect(saved.state.navMoreOpen).toBe(true);
  });
});
