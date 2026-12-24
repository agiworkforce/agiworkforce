import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  CONNECTORS_COMING_SOON_DETAIL,
  CONNECTORS_COMING_SOON_MESSAGE,
  PRODUCT_NAMES,
  PRIVACY_MODE_DISPLAY,
} from '@agiworkforce/types';

const CLOUD = PRIVACY_MODE_DISPLAY.managed.label;

/**
 * Claim guard for the landing page and the feature pages that describe how the
 * product behaves.
 *
 * Commit d42d3cb15 rewrote these pages onto the flagship system and carried a
 * set of claims the code does not make good on. Each case below pins the true
 * statement and bans the phrasing that was wrong, so a future writer trips on
 * the words rather than on a review.
 *
 * The bans are patterns, not quoted copy, because the defect is the claim and
 * not the sentence it arrived in.
 */

const WEB_ROOT = join(__dirname, '..');

function read(path: string): string {
  return readFileSync(join(WEB_ROOT, path), 'utf8');
}

function collapsed(path: string): string {
  return read(path).replace(/\s+/gu, ' ');
}

const LANDING = 'features/marketing/components/MarketingLanding.tsx';
const AI_CHAT = 'app/features/ai-chat/page.tsx';
const ARTIFACTS = 'app/features/artifacts/page.tsx';
const AGENTS = 'app/features/agents/page.tsx';
const AGI_WORK = 'app/agi-work/page.tsx';
const AGI_CODE = 'app/agi-code/page.tsx';

describe('landing, the Chrome surface card', () => {
  /**
   * apps/extension/src/features/cloud-bridge/freeTrialClient.ts posts every
   * extension chat turn to the Managed Cloud gateway under the signed-in
   * account token. The native-messaging bridge carries selections, captures and
   * queued messages into Desktop; it is not where answers come from. /chrome
   * -extension was corrected for the same claim in 3fbb1a024 and the landing
   * card repeated it.
   */
  const BANNED: ReadonlyArray<readonly [string, RegExp]> = [
    ['real work executes on desktop', /real work (executes|runs) on desktop/iu],
    ['work executes over the bridge', /work (executes|runs) on desktop over/iu],
    ['chat executes on desktop', /chat (models )?(and tools )?runs? on desktop/iu],
    ['models and tools run on desktop', /models and tools run on desktop/iu],
  ];

  for (const [label, pattern] of BANNED) {
    it(`does not claim ${label}`, () => {
      expect(collapsed(LANDING)).not.toMatch(pattern);
    });
  }

  it(`names ${CLOUD} as where an extension answer comes from`, () => {
    const source = collapsed(LANDING);
    expect(source).toContain(`Answers come back from ${CLOUD}`);
    expect(source).toContain(`Chat answered by ${CLOUD}`);
  });
});

describe('landing, the Desktop surface card', () => {
  /**
   * Since D-2026-09-15-04 the desktop is the Electron app for macOS
   * (apps/desktop/electron): the hosted app in a shell, plus approved folders,
   * computer use, and the Chrome bridge. The card must describe that app, not
   * the retained internal Tauri build.
   */
  it('describes the Electron app rather than the Tauri build', () => {
    const source = collapsed(LANDING);
    expect(source).toContain('${PRODUCT_NAMES.desktop} for macOS');
    expect(source).not.toMatch(/built in Rust|AppImage|Linux x64/u);
  });

  it('names capabilities the macOS app actually ships', () => {
    const source = collapsed(LANDING);
    expect(source).toContain('Approved folders and programs');
    expect(source).toContain('Computer use on macOS, asked per session and per app');
    expect(source).not.toMatch(/step by step|one step at a time/iu);
  });
});

describe('landing, the Tools and Connectors card', () => {
  it('reads the connectors note from the release switch instead of typing it', () => {
    const source = collapsed(LANDING);
    expect(source).toMatch(
      /import \{[^}]*\bconnectorsAvailabilityNote\b[^}]*\} from '@agiworkforce\/types';/u,
    );
    expect(source).toContain(
      "const CONNECTORS_NOTE = connectorsReleased() ? '' : ` ${connectorsAvailabilityNote()}`;",
    );
    expect(source).toContain(
      'body: `MCP servers and OAuth apps, behind explicit permissions.${CONNECTORS_NOTE}`,',
    );
    for (const sentence of [CONNECTORS_COMING_SOON_MESSAGE, CONNECTORS_COMING_SOON_DETAIL]) {
      expect(source).not.toContain(sentence);
    }
    expect(source).not.toMatch(/connectors are coming soon|apps connect today/iu);
  });
});

describe('/features/ai-chat, the memory card', () => {
  /**
   * `/memory` is registered in packages/ui/unified-chat/src/lib/slashCommands.ts
   * under `registerBuiltinSlashCommands`, which no application calls; the web
   * composer's menu is built from `BUILT_IN_SLASH_COMMANDS`, which has no memory
   * entry. Typing /memory does nothing. The list lives at /settings/memory.
   */
  it('does not promise a /memory slash command', () => {
    const source = collapsed(AI_CHAT);
    expect(source).not.toMatch(/(type|typing|run|enter)\s+\/memory\b/iu);
    expect(source).not.toMatch(/\/memory\b['"]?\s*[,.]?\s*(to |opens|for )/iu);
  });

  it('keeps the slash-command ledger to the commands the menu builds', () => {
    const ledger = /caption="Slash commands"[\s\S]*?\]\}/u.exec(read(AI_CHAT));
    expect(ledger, 'slash command ledger not found').not.toBeNull();
    expect(ledger![0]).not.toMatch(/\/memory|\/plan|\/rewind|\/clear|\/model|\/help/u);
  });

  it('points at Settings for the memory list', () => {
    expect(collapsed(AI_CHAT)).toContain('Settings holds what the assistant has kept about you');
  });
});

describe('/features/artifacts, the panel shortcut', () => {
  /**
   * apps/web/features/chat/hooks/use-keyboard-shortcuts.ts binds
   * `toggle-artifacts` to key A with ctrl, meta AND shift. A bare Shift+A types
   * a letter.
   */
  it('does not claim a bare Shift+A toggles the panel', () => {
    expect(collapsed(ARTIFACTS)).not.toMatch(/shift\s?\+\s?a\b/iu);
  });

  it('names the full chord', () => {
    expect(collapsed(ARTIFACTS)).toContain('Ctrl or Cmd with Shift and A opens and closes it');
  });
});

describe('/features/agents, the sandbox surfaces', () => {
  /**
   * apps/cli/src/claude_parity.rs `render_sandbox` prints the permission mode,
   * the skip-permissions flag and the registered additional workspace roots. It
   * prints no tool allow or block list and no backend name, and the modes are
   * the `PermissionMode` values in apps/cli/src/cli_options.rs, not
   * "read-only, contained, unrestricted".
   */
  it('does not invent sandbox mode names', () => {
    const source = collapsed(AGENTS);
    expect(source).not.toMatch(/read-only, contained, and unrestricted/iu);
    expect(source).not.toMatch(/the tools it allows, the ones it blocks/iu);
  });

  it('describes what /sandbox actually prints', () => {
    const source = collapsed(AGENTS);
    expect(source).toContain('prints the permission mode the session is running under');
    expect(source).toContain('every extra workspace root registered for it');
  });

  /**
   * apps/cli/src/sandbox.rs `missing_sandbox_message` tells the operator to
   * re-run with --no-sandbox, so the sandbox is not something the CLI refuses to
   * start without. The page has to name that escape hatch rather than sell an
   * absolute.
   */
  it('names the sandbox opt-out rather than claiming an absolute', () => {
    const source = collapsed(AGENTS);
    expect(source).not.toMatch(/sandbox the cli refuses to start without/iu);
    expect(source).toContain('--no-sandbox');
  });
});

describe('/agi-work, the plan', () => {
  /**
   * apps/web/app/api/llm/v1/chat/completions/lib/agiwork-plan.ts
   * `advanceAgiWorkPlan` has exactly two transitions: 'start' marks the first
   * pending step in progress, and one terminal transition settles every
   * remaining step at once. No step is tracked individually, and
   * apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts logs
   * "continuing without a plan" when the planning turn returns nothing
   * parseable.
   */
  it('does not claim each step is tracked through the run', () => {
    expect(collapsed(AGI_WORK)).not.toMatch(
      /each moving from pending to in progress to completed/iu,
    );
  });

  it('states how the plan really moves', () => {
    const source = collapsed(AGI_WORK);
    expect(source).toContain('The first step is marked in progress as the run starts');
    expect(source).toContain('the rest settle when it ends');
  });

  /**
   * app/acceptable-use/page.tsx and app/agent-permissions/page.tsx: the website
   * default is Run actions without asking for eligible actions; destructive or unknown
   * actions still ask. The headline may not promise a question before every action.
   */
  it('names which actions ask instead of promising to ask before acting', () => {
    const source = collapsed(AGI_WORK);
    expect(source).not.toMatch(/asks before it acts|asks before any action/iu);
    expect(source).toContain('then asks before destructive or unknown actions');
  });

  it('does not promise a plan on every run', () => {
    const source = collapsed(AGI_WORK);
    expect(source).not.toMatch(/three to six step plan before the first tool call/iu);
    expect(source).toContain('the task continues without one instead of stopping');
  });

  /**
   * packages/contracts/types/src/billing-catalog.ts maps `agi_work` to
   * PREMIUM_AND_ABOVE_TIERS, and ChatComposerNew.tsx renders the Chat | AGI Work control only
   * when `canUseBillingPlanCapability(tier, 'agi_work')` holds.
   */
  it('keeps the plan gate on the entry paid plan and above', () => {
    expect(collapsed(AGI_WORK)).toContain(
      "const TASK_PLANS = billingPlanCapabilityPlanLabels('agi_work');",
    );
  });

  /**
   * apps/web/app/chat/page.tsx preselects AGI Work only when the proxy stamps
   * the requested path as /agi-work, so a link to /chat opens plain chat.
   */
  it('describes one composer, with no Chat and Work switch (D-2026-12-13-01)', () => {
    const source = collapsed(AGI_WORK);
    expect(source).toContain('There is no separate mode to switch to');
    expect(source).toContain('choose Run as task in the + menu');
    expect(source).not.toMatch(/switch Chat to Work|segmented control|mode of the composer/iu);
  });

  it(`sends Open ${PRODUCT_NAMES.work} through sign-in back to /agi-work, not to plain chat`, () => {
    expect(read('app/chat/page.tsx')).toMatch(/requestedPath === AGI_WORK_PATH/u);
    const source = collapsed(AGI_WORK);
    expect(source).toContain("const TASK_ENTRY_HREF = '/login?redirectTo=%2Fagi-work';");
    expect(source).toContain('<Button href={TASK_ENTRY_HREF}>Start a task</Button>');
    expect(source).not.toMatch(/<Button href="\/chat">/u);
  });
});

describe('/agi-code, session forking', () => {
  /**
   * apps/cli/src/lib.rs exposes forking as `Command::Fork` and
   * `SessionAction::Fork` (`agi fork <id>`, `agi session fork <id> --at-turn`).
   * The only slash commands carrying "fork" in apps/cli/src/claude_parity.rs are
   * /fork-byok and /fork-cloud, which change the trust route, not the session.
   */
  it('does not claim a /fork slash command', () => {
    expect(collapsed(AGI_CODE)).not.toMatch(/fork it with \/fork/iu);
  });

  it('names the command that forks a session', () => {
    expect(collapsed(AGI_CODE)).toContain('agi session fork');
  });
});

describe(`/agi-code, ${CLOUD} on the developer surfaces`, () => {
  /**
   * packages/contracts/types/src/billing-catalog.ts maps `developer_surfaces`
   * to PREMIUM_AND_ABOVE_TIERS, and apps/web/lib/free-chat-surface-policy.ts puts the CLI and
   * VS Code under that capability, so neither is open to a Free account.
   */
  it('names the plans from the catalog instead of calling it open by default', () => {
    const source = collapsed(AGI_CODE);
    expect(source).toContain("billingPlanCapabilityPlanLabels('developer_surfaces')");
    expect(source).toMatch(/included with \$\{DEVELOPER_SURFACE_PLANS\} on these two surfaces/u);
    expect(source).not.toMatch(/open by default/iu);
  });
});
