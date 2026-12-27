import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  DEVELOPER_AGENT_MODE_LABELS,
  DEVELOPER_AGENT_MODES,
} from '@agiworkforce/local-runtime-contract';
import { describe, expect, it } from 'vitest';
import { surfaceCta } from '@/lib/surface-status';

/**
 * Claim guard for /vscode-extension. The page listed a "Local WebSocket
 * bridge on port 8787" that the extension does not have (walk finding VX-21),
 * so each claim it keeps is read back from the shipped extension's
 * package.json, and the words of the removed claim stay banned.
 */

const EXTENSION_ROOT = path.resolve(__dirname, '..', '..', '..', '..', 'extension-vscode');
const PAGE = path.resolve(__dirname, '..', 'page.tsx');

interface Manifest {
  name: string;
  publisher: string;
  contributes: {
    chatParticipants: Array<{ commands: Array<{ name: string; description: string }> }>;
    commands: Array<{ command: string; title: string }>;
    configuration: {
      properties: Record<
        string,
        { default?: unknown; description?: string; enum?: string[]; enumDescriptions?: string[] }
      >;
    };
  };
}

const manifest = JSON.parse(
  readFileSync(path.join(EXTENSION_ROOT, 'package.json'), 'utf8'),
) as Manifest;
const page = readFileSync(PAGE, 'utf8').replace(/\s+/gu, ' ');
const commandTitles = manifest.contributes.commands.map((command) => command.title);

describe('/vscode-extension, claims the shipped extension backs', () => {
  it('names no bridge, socket, port or handshake the extension does not have', () => {
    for (const pattern of [
      /WebSocket/iu,
      /\b8787\b/u,
      /Desktop bridge/iu,
      /handshake/iu,
      /allowlisted message types/iu,
      /\bport\b/iu,
    ]) {
      expect(pattern.test(page), `page still says ${pattern}`).toBe(false);
    }
  });

  it('lists exactly the slash commands the chat participant declares', () => {
    const declared = manifest.contributes.chatParticipants[0]!.commands.map((c) => `/${c.name}`);
    const listed = [...page.matchAll(/cmd: '(\/[a-z]+)'/gu)].map((match) => match[1]);
    expect(listed).toEqual(declared);
    expect(declared).toHaveLength(6);
    expect(page).toMatch(/Six commands/u);
  });

  it('describes each slash command as the participant does', () => {
    for (const command of manifest.contributes.chatParticipants[0]!.commands) {
      if (command.name === 'refactor' || command.name === 'model') continue;
      expect(page, command.name).toContain(command.description.replace(/\.$/u, ''));
    }
  });

  it('links the Marketplace item the manifest publishes', () => {
    const { href } = surfaceCta('vscode');
    expect(href).toContain(`itemName=${manifest.publisher}.${manifest.name}`);
  });

  it('names agent modes and a default the extension has', () => {
    const mode = manifest.contributes.configuration.properties['agiWorkforce.agent.mode']!;
    expect(mode.enum).toEqual(['ask', 'auto', 'plan', 'bypass']);
    expect(mode.default).toBe('auto');
    // The page lists the rows of the mode menu, in its order and under its names: every mode the
    // manifest offers, and the menu's own row for edits alone before Auto.
    expect([...DEVELOPER_AGENT_MODES].sort()).toEqual([...(mode.enum ?? [])].sort());
    const read = (file: string) =>
      readFileSync(path.join(EXTENSION_ROOT, 'src', file), 'utf8').replace(/\s+/gu, ' ');
    const postures = read('features/permissions/editAutomatically.ts');
    const editsOnly = /EDIT_AUTOMATICALLY_LABEL = '([^']+)'/u.exec(postures)?.[1];
    const editsOnlyHint = /EDIT_AUTOMATICALLY_HINT = '([^']+)'/u.exec(postures)?.[1];
    expect(read('features/sidebar-webview/webviewContent.ts')).toMatch(
      /mode === 'auto' \? \[ \{ value: 'edit-automatically'/u,
    );
    const listed = [
      ...page.matchAll(
        /name: (?:DEVELOPER_AGENT_MODE_LABELS\.([a-z]+)|'([^']+)'), does: '([^']+)'/gu,
      ),
    ];
    expect(listed.map((entry) => entry[1] ?? entry[2])).toEqual(
      DEVELOPER_AGENT_MODES.flatMap((id) => (id === 'auto' ? [editsOnly, id] : [id])),
    );
    expect(listed).toHaveLength(5);
    expect(page).toMatch(/Five choices/u);
    expect(listed.find((entry) => entry[2] === editsOnly)?.[3]).toBe(`${editsOnlyHint}.`);
    expect(page).toContain('<strong>{name}</strong>');
    for (const label of Object.values(DEVELOPER_AGENT_MODE_LABELS)) {
      expect(mode.description, label).toMatch(new RegExp(`\\b${label}\\b`, 'u'));
    }
    expect(
      listed.filter((entry) => entry[3]!.startsWith('The default.')).map(([, id]) => id),
    ).toEqual([mode.default]);
    expect(page).not.toMatch(/\brisk/iu);
    // The default is described as it behaves: ordinary edits and safe commands run without a
    // prompt, and a second model checks other ordinary commands.
    expect(mode.enumDescriptions?.[1]).toMatch(/runs commands known to be safe/u);
    expect(mode.enumDescriptions?.[1]).toMatch(/A second model checks other ordinary commands/u);
    expect(page).toMatch(
      /runs safe commands without asking and has a second model check other ordinary commands/u,
    );
  });

  it('names the actions above a change as the extension does', () => {
    const strings = JSON.parse(
      readFileSync(
        path.join(EXTENSION_ROOT, '../../packages/ui/i18n/locales/en/vscode.json'),
        'utf8',
      ),
    ) as Record<string, string>;
    const named = (key: string) => strings[`editorChange.${key}`];
    expect(page).toContain(`with ${named('accept')} and ${named('reject')} above the old lines`);
    expect(page).toContain(`marked with ${named('keep')} and ${named('undo')}`);
    // The comparison opens by itself, and the file itself shows only the lines that go away.
    const provider = readFileSync(
      path.join(EXTENSION_ROOT, 'src/providers/diffDecorationProvider.ts'),
      'utf8',
    );
    expect(provider).toContain('this._openComparison(session, editor.viewColumn, true);');
    expect(page).toContain('The new code opens in a comparison');
  });

  it('promises Keep and Undo for the panel, never for the @agi participant', () => {
    const chat = readFileSync(
      path.join(EXTENSION_ROOT, 'src/features/chat-participant/chatParticipant.ts'),
      'utf8',
    );
    expect(chat).not.toMatch(/announceTurnWritten|showDiff/u);
    expect(page.match(/panel to keep or undo what a reply changed/gu)).toHaveLength(2);
    expect(page).toContain('When a reply in the panel edits a file you already had');
  });

  it('points at commands that exist', () => {
    expect(commandTitles).toContain('AGI Code: Install AGI CLI');
    expect(page).toMatch(/Install AGI CLI from the Command Palette/u);
    expect(commandTitles).toContain('AGI Code: Restore Discarded Changes');
    expect(page).toMatch(/Restore a change you discarded/u);
    expect(commandTitles).toContain('AGI Code: Continue This Session in the Terminal');
    expect(page).toMatch(/continue the same session in the terminal/u);
  });

  it('attaches only what the editor-context settings attach', () => {
    const props = manifest.contributes.configuration.properties;
    expect(props['agiWorkforce.editorContext.attachOpenFile']?.default).toBe(true);
    expect(props['agiWorkforce.editorContext.attachSelection']?.default).toBe(true);
    expect(page).toMatch(/Attaches the open file, your selection and that file’s problems/u);
    expect(page).not.toMatch(/project structure|Pinned files/iu);
  });
});
