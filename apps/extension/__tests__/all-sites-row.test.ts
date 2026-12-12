// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createAllSitesRow, type AllSitesControl } from '../src/features/options/all-sites-row';

vi.stubGlobal('chrome', { i18n: { getMessage: (key: string) => key } });

function control(initial: boolean, grants = true) {
  const state = { approved: initial, requests: 0, removed: 0 };
  const api: AllSitesControl = {
    has: async () => state.approved,
    request: async () => {
      state.requests += 1;
      return grants;
    },
    record: async (approved) => {
      state.approved = approved;
    },
    remove: async () => {
      state.removed += 1;
    },
  };
  return { api, state };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('the Work on all websites setting', () => {
  it('shows the current state, and turning it on asks Chrome once and records the approval', async () => {
    const { api, state } = control(false);
    const row = createAllSitesRow(api);
    await row.loaded;
    expect(row.status.textContent).toBe('optAllSitesOff');
    row.toggle.checked = true;
    row.toggle.dispatchEvent(new Event('change'));
    await settle();
    await settle();
    expect(state.requests).toBe(1);
    expect(state.approved).toBe(true);
    expect(row.status.textContent).toBe('optAllSitesOn');
  });

  it('records nothing when Chrome refuses, and says so', async () => {
    const { api, state } = control(false, false);
    const row = createAllSitesRow(api);
    await row.loaded;
    row.toggle.checked = true;
    row.toggle.dispatchEvent(new Event('change'));
    await settle();
    await settle();
    expect(state.approved).toBe(false);
    expect(row.status.textContent).toBe('optAllSitesRefused');
    expect(row.toggle.checked).toBe(false);
  });

  it('takes the approval back and removes Chrome’s access when turned off', async () => {
    const { api, state } = control(true);
    const row = createAllSitesRow(api);
    await row.loaded;
    expect(row.toggle.checked).toBe(true);
    row.toggle.checked = false;
    row.toggle.dispatchEvent(new Event('change'));
    await settle();
    await settle();
    expect(state.approved).toBe(false);
    expect(state.removed).toBe(1);
    expect(state.requests).toBe(0);
  });
});
