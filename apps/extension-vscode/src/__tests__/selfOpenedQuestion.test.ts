import { PRODUCT_NAMES } from '@agiworkforce/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { openedFromNotice } from '../platform/selfOpenedQuestion';
import { noticesLikeVsCode } from './noticesLikeVsCode';

describe('a question that opens from a notice', () => {
  let notices: ReturnType<typeof noticesLikeVsCode>;
  beforeEach(() => {
    notices = noticesLikeVsCode();
  });

  it('lets one notice stand for equal questions, because VS Code shows only the last', async () => {
    const first = openedFromNotice('Allow this command?');
    const second = openedFromNotice('Allow this command?');
    const third = openedFromNotice('Allow this command?');
    expect(notices.open()).toHaveLength(1);

    let settled = false;
    void first.then(() => (settled = true));
    await new Promise((resolve) => setImmediate(resolve));
    expect(settled).toBe(false);

    notices.press(`${PRODUCT_NAMES.code}: Allow this command?`);
    await expect(Promise.all([first, second, third])).resolves.toEqual([true, true, true]);
  });

  it('says that a closed notice was not opened, and starts afresh with the next one', async () => {
    const first = openedFromNotice('Allow this command?');
    notices.close(`${PRODUCT_NAMES.code}: Allow this command?`);
    await expect(first).resolves.toBe(false);

    const second = openedFromNotice('Allow this command?');
    notices.press(`${PRODUCT_NAMES.code}: Allow this command?`);
    await expect(second).resolves.toBe(true);
  });

  it('shows words from outside as words, never as a link VS Code would open', () => {
    void openedFromNotice('Allow [Update](command:workbench.action.quit) to control this?');
    const [text] = notices.open();
    expect(text).toContain('Update');
    expect(text).not.toMatch(/\]\(/u);
    expect(vscode.window.showWarningMessage).toHaveBeenCalledOnce();
  });
});
