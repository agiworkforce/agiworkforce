import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The automatic check in Edit and run takes a permission only from text a client marks as typed by
 * the person. A new sender that marks a file, a page or a suggestion hands that text the person's
 * voice, so every place that marks text, puts text in a composer or starts or steers a turn is
 * listed here with how often it does. A new one fails this test until somebody has read it.
 *
 * Before adding a line: send the parts the person did not write as `added`
 * (`messageTextInputs` in packages/contracts/local-runtime/src/typed-message.ts).
 */
const REVIEWED: Record<string, number> = {
  'apps/cli/src/agent/chat.rs': 1,
  'apps/cli/src/app_server/developer_host.rs': 1,
  'apps/cli/src/lib.rs': 2,
  'apps/cli/src/remote_control/host.rs': 1,
  'apps/cli/src/repl/mod.rs': 2,
  'apps/cli/src/safety/auto_review.rs': 1,
  'apps/cli/src/tui/remote_host.rs': 1,
  'apps/cli/src/tui/tui_app.rs': 4,
  'apps/desktop/electron/remote/remoteControlService.ts': 1,
  'apps/desktop/electron/runtime/developerSessionService.ts': 7,
  'apps/desktop/electron/runtime/dispatcher.ts': 2,
  'apps/desktop/electron/runtime/localRoutineService.ts': 1,
  'apps/desktop/gpui/src/ui/conversations.rs': 1,
  'apps/extension-vscode/src/core/commandSetup.ts': 5,
  'apps/extension-vscode/src/core/runInlineCommand.ts': 2,
  'apps/extension-vscode/src/extension.ts': 4,
  'apps/extension-vscode/src/features/chat-participant/chatParticipant.ts': 2,
  'apps/extension-vscode/src/features/context-handoff/index.ts': 2,
  'apps/extension-vscode/src/features/editor-utilities/editorUtilities.ts': 7,
  'apps/extension-vscode/src/features/instructions/customInstructions.ts': 1,
  'apps/extension-vscode/src/features/remote-control/remoteControlService.ts': 2,
  'apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts': 24,
  'apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts': 7,
  'apps/extension-vscode/src/features/sidebar-webview/typedMessages.ts': 1,
  'apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts': 8,
  'apps/extension-vscode/src/integrations/localRuntimeClient.ts': 2,
  'apps/extension-vscode/src/providers/errorExplainerProvider.ts': 2,
  'apps/extension-vscode/src/providers/terminalProvider.ts': 1,
  'apps/web/features/code/CloudCodePage.tsx': 1,
  'apps/web/features/code/components/LocalReviewPane.tsx': 1,
  'apps/web/features/code/components/LocalRunningCommands.tsx': 1,
  'apps/web/features/code/components/LocalSessionPanel.tsx': 7,
  'apps/web/features/code/hooks/use-local-session.ts': 2,
  'apps/web/features/desktop-host/lib/runtime-client.ts': 2,
  'packages/contracts/local-runtime/src/typed-message.ts': 2,
  'packages/platform/utils/src/remoteControl/codeRemoteController.ts': 3,
};

const REPOSITORY = resolve(__dirname, '../../../..');
const SOURCES = [
  'apps/cli/src',
  'apps/desktop/electron',
  'apps/desktop/gpui/src',
  'apps/desktop/src',
  'apps/desktop/src-tauri/src',
  'apps/extension-vscode/src',
  'apps/web/features/code',
  'apps/web/features/desktop-host',
  'packages/contracts/local-runtime/src',
  'packages/platform/utils/src/remoteControl',
  'packages/ui/unified-chat/src',
];
const SENDS =
  /\btyped: true\b|"typed": true|\btyped: Some\(true\)|typed_prompt = |\bmessageTextInputs\(|\.(?:start|steer)Turn\(|'turn\/(?:start|steer)'|"turn\/(?:start|steer)"|\b(?:start|steer|startRemote|startUnattended)DeveloperTurn\(|\b(?:askInChat|prefillComposer|resendInChat|promptAbout|runEditorUtility)\(|\bsendMessage\(undefined,|\b(?:_handleSendMessage|_sendForPerson|_postNavigationDraft)\(|type: 'composerDraft'|\b(?:sendOrRestore|putBack|onSendToAgent|onSendComments)\(/gu;

function sourceFiles(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) {
      return /^(?:__tests__|node_modules|dist|out|test|tests|target)$/u.test(entry.name)
        ? []
        : sourceFiles(path);
    }
    return /\.(?:ts|tsx|rs)$/u.test(entry.name) && !/\.(?:test|spec|d)\.tsx?$/u.test(entry.name)
      ? [path]
      : [];
  });
}

/** A Rust file without its test module, which always closes it. */
function shipped(path: string): string {
  const text = readFileSync(path, 'utf8');
  if (!path.endsWith('.rs')) return text;
  const tests = text.search(/^#\[cfg\(test\)\]\n(?:#\[.*\]\n)*mod tests\b/mu);
  return tests === -1 ? text : text.slice(0, tests);
}

describe('everything that speaks to the coding agent for the person', () => {
  it('is on the list of senders somebody has read', () => {
    const found: Record<string, number> = {};
    for (const folder of SOURCES) {
      for (const path of sourceFiles(join(REPOSITORY, folder))) {
        const count = shipped(path).match(SENDS)?.length ?? 0;
        if (count > 0) found[relative(REPOSITORY, path).replaceAll('\\', '/')] = count;
      }
    }
    expect(found).toEqual(REVIEWED);
  });
});
