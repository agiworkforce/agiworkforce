import { describe, expect, it } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

interface PkgKeybinding {
  command: string;
  key?: string;
  mac?: string;
  when?: string;
}

function bindings(): PkgKeybinding[] {
  const pkg = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, '../../package.json'), 'utf8'),
  ) as {
    contributes: { keybindings: PkgKeybinding[] };
  };
  return pkg.contributes.keybindings;
}

const binding = (command: string, key: string): PkgKeybinding | undefined =>
  bindings().find((entry) => entry.command === command && (entry.mac ?? entry.key) === key);

// Checked against VS Code 1.150's default keybindings on 2026-12-13: our shortcuts give way
// wherever a built-in action, accessibility action or text-editing key owns the same chord.
describe('AGI Code keybindings next to VS Code defaults', () => {
  it('leaves Cmd+Shift+Alt+G to the screen reader cursor announcement', () => {
    expect(binding('agi-workforce.agentMode', 'cmd+shift+alt+g')?.when).toBe(
      '!accessibilityModeEnabled || !editorTextFocus',
    );
  });

  it('keeps Cmd+Shift+A off accessibility mode and the built-in browser editor', () => {
    const when = binding('agi-workforce.chat', 'cmd+shift+a')?.when ?? '';
    for (const branch of when.split('||')) {
      expect(branch).toContain('!accessibilityModeEnabled');
      expect(branch).toContain("activeEditor != 'workbench.editor.browser'");
      expect(branch).toContain('!terminalFocus');
      // VS Code's own Agents window keeps Cmd+Shift+A for people who use it (lead decision B).
      expect(branch).toContain('!chatHasCreatedSessionInAgentsWindow');
    }
  });

  it("also opens chat with Cmd+Esc or Ctrl+Esc, the leaders' chord, where VS Code does not use it", () => {
    const entry = binding('agi-workforce.chat', 'cmd+escape');
    expect(entry?.key).toBe('ctrl+escape');
    // VS Code 1.150 uses the chord only to close Quick Input, to collapse an open
    // comment widget, and (Ctrl+Esc) to cancel a running VS Code Chat request.
    for (const guard of [
      '!inQuickInput',
      '!commentWidgetVisible',
      '!chatSessionHasActiveRequest',
    ]) {
      expect(entry?.when).toContain(guard);
    }
  });

  it('never rejects a proposed change when Escape is clearing a selection or closing a peek', () => {
    const when = binding('agi-workforce.rejectDiff', 'escape')?.when ?? '';
    for (const guard of [
      '!editorHasSelection',
      '!editorHasMultipleSelections',
      '!suggestWidgetVisible',
      '!findWidgetVisible',
      '!inReferenceSearchEditor',
      '!testing.isPeekVisible',
    ]) {
      expect(when).toContain(guard);
    }
  });

  it("takes VS Code's own next and previous change keys only where our changes are", () => {
    for (const [command, key] of [
      ['agi-workforce.nextChange', 'alt+f5'],
      ['agi-workforce.previousChange', 'shift+alt+f5'],
    ] as const) {
      const branches = (binding(command, key)?.when ?? '').split('||');
      expect(branches).toHaveLength(2);
      for (const branch of branches) {
        expect(branch).toContain('editorTextFocus');
        // A comparison steps through its own changes with the same keys.
        expect(branch).toContain('!isInDiffEditor');
        expect(branch).toMatch(/agi-workforce\.(?:hasDiff|agentEditsInEditor)/u);
      }
    }
  });
});
