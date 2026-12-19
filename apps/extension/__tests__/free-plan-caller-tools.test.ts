import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  chatBrowserToolDefinitions,
  createCallerToolsLatch,
  planAllowsChatBrowserTools,
} from '../src/features/computer-use/chatBrowserTools';

const panel = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../src/side_panel.ts'),
  'utf8',
);

describe('Free plan chats without caller tools', () => {
  it('allows caller tools on a paid plan and refuses them on Free or an unread plan', () => {
    expect(planAllowsChatBrowserTools('free')).toBe(false);
    expect(planAllowsChatBrowserTools(null)).toBe(false);
    expect(planAllowsChatBrowserTools(undefined)).toBe(false);
    expect(planAllowsChatBrowserTools('premium')).toBe(true);
    expect(planAllowsChatBrowserTools('max')).toBe(true);
  });

  it('builds no tool definitions when the panel passes no tier and no history', () => {
    expect(chatBrowserToolDefinitions(undefined, false)).toEqual([]);
  });

  it('gates the page tier on the plan', () => {
    const body = panel.slice(panel.indexOf('async function activeBrowserToolTier('));
    const head = body.slice(0, body.indexOf('\n}\n'));
    expect(head).toContain('if (!callerToolsAllowedForStream(streamId)) return undefined;');
  });

  it('gates history access on the stream verdict at both call sites that attach it to a turn', () => {
    const gated = panel.match(
      /callerToolsAllowedForStream\(streamId\)\s*\?\s*hasHistoryPermission\(\)/gu,
    );
    const sendGate = panel.match(
      /selectedModelSupportsChatTools\(\)\s*&&\s*callerToolsAllowedForStream\(streamId\)\s*\?\s*hasHistoryPermission\(\)/gu,
    );
    expect(gated).toHaveLength(2);
    expect(sendGate).toHaveLength(1);
    // The third use runs a search the user asked for.
    expect(panel.match(/hasHistoryPermission\(\)/gu)).toHaveLength(3);
  });

  it('refuses a Free browser task before it starts and keeps the prompt', () => {
    const start = panel.indexOf('void startComposerBrowserTask(prompt);');
    expect(start).toBeGreaterThan(0);
    const before = panel.slice(Math.max(0, start - 400), start);
    expect(before).toContain('if (!callerToolsAllowedForPlan())');
    expect(before).toContain("t('spBrowserTaskNeedsPlan')");
    expect(before).toContain('return false;');
  });

  it('keeps the verdict a stream was admitted with when the plan is lost midway', () => {
    let plan = true;
    const allowed = createCallerToolsLatch(() => plan);
    expect(allowed('stream-1')).toBe(true);
    plan = false;
    expect(allowed('stream-1')).toBe(true);
    expect(allowed('stream-2')).toBe(false);
    plan = true;
    expect(allowed('stream-2')).toBe(false);
    expect(allowed('stream-3')).toBe(true);
  });
});
