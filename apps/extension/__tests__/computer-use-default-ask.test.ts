import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { APPROVAL_TIMEOUT_MS } from '../src/features/computer-use/agentLoop';
import { buildBrowserApprovalCard } from '../src/features/side-panel/computerUsePanel';
import { APPROVAL_ARMING_DELAY_MS } from '../src/features/side-panel/approvalArming';

const here = dirname(fileURLToPath(import.meta.url));
const read = (rel: string): string => readFileSync(resolve(here, '..', rel), 'utf8');

describe('computer-use default = Auto, crucial actions still ask', () => {
  const background = read('src/background.ts');
  const panel = read('src/features/side-panel/computerUsePanel.ts');

  it('background reads the stored mode through the one reader, so unset means Auto', () => {
    expect(background).toContain('readBrowserPermissionMode(askPref[ASK_BEFORE_ACTING_KEY])');
    expect(background).not.toMatch(/askPref\[ASK_BEFORE_ACTING_KEY\]\s*===\s*true/);
    expect(background).toMatch(/return decideBeforeAction\(\{/);
    expect(read('src/features/computer-use/askBeforeActing.ts')).toMatch(
      /crucial: asksInAutoMode\(requirement\)/,
    );
  });

  it('the permission mode control starts on the default mode, which is Auto', () => {
    expect(panel).toContain('showMode(DEFAULT_BROWSER_PERMISSION_MODE)');
  });
});

describe('computer-use ask gate persists and rehydrates', () => {
  const panel = read('src/features/side-panel/computerUsePanel.ts');

  it('rehydrates the stored gate instead of always rendering the default', () => {
    expect(panel).toMatch(/storage\?\.local\?\.get\(ASK_BEFORE_ACTING_KEY/);
    expect(panel).toContain('showMode(readBrowserPermissionMode(items?.[ASK_BEFORE_ACTING_KEY]))');
  });

  it('writes the mode the user chose, and only when the user changes the control', () => {
    expect(panel).toMatch(/modeSelect\.addEventListener\('change'/);
    expect(panel).toContain('[ASK_BEFORE_ACTING_KEY]: browserPermissionModeToStored(next)');
  });

  it('rolls the control back when the authoritative storage write fails', () => {
    expect(panel).toContain('showMode(previousMode)');
    expect(panel).toContain('The previous setting is still active.');
  });
});

describe('computer-use approval accessibility', () => {
  const panel = read('src/features/side-panel/computerUsePanel.ts');

  function approvalCard(onSettled = vi.fn(), resolve = vi.fn()) {
    const card = buildBrowserApprovalCard({
      toolName: 'click',
      title: 'Click \u201cNext\u201d on shop.example.com?',
      description: 'This moves to the next page.',
      canAllowForTask: true,
      isCurrent: () => true,
      onSettled,
      resolve,
    });
    document.body.appendChild(card.element);
    return { card, onSettled, resolve };
  }

  it('announces each pending approval and moves focus to the card, not to Allow', () => {
    const { card } = approvalCard();
    expect(card.element.getAttribute('role')).toBe('alertdialog');
    const title = document.getElementById(card.element.getAttribute('aria-labelledby')!);
    const description = document.getElementById(card.element.getAttribute('aria-describedby')!);
    // The title is the question in plain words; no tool name or element number is shown.
    expect(title?.textContent).toBe('Click \u201cNext\u201d on shop.example.com?');
    expect(title?.textContent).not.toContain('click:');
    expect(description?.textContent).toBe('This moves to the next page.');
    card.focus();
    expect(document.activeElement).toBe(card.element);
    card.element.remove();
  });

  it('does not strand focus when an approval is decided or expires', () => {
    vi.useFakeTimers();
    try {
      const decided = approvalCard();
      decided.card.focus();
      vi.advanceTimersByTime(APPROVAL_ARMING_DELAY_MS);
      (decided.card.element.querySelector('.sp-cu-approval-allow') as HTMLButtonElement).click();
      expect(decided.card.element.isConnected).toBe(false);
      expect(decided.onSettled).toHaveBeenCalledWith(true);
      expect(decided.resolve).toHaveBeenCalledWith('allow', undefined);

      const expired = approvalCard();
      expired.card.focus();
      vi.advanceTimersByTime(60_000);
      expect(expired.resolve).not.toHaveBeenCalled();
      vi.advanceTimersByTime(APPROVAL_TIMEOUT_MS - 60_000);
      expect(expired.card.element.getAttribute('role')).toBe('status');
      expect(document.activeElement).toBe(expired.card.element);
      expect(expired.resolve).toHaveBeenCalledWith('skip');
      expired.card.element.remove();
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the panel returning focus to Stop through the shared card', () => {
    expect(panel).toContain('if (restoreFocus) stopBtn.focus()');
  });
});
