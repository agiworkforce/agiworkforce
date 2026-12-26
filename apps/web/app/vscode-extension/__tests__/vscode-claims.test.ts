import { readFileSync } from 'node:fs';
import path from 'node:path';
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
        { default?: unknown; enum?: string[]; enumDescriptions?: string[] }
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
    expect(page).toMatch(/Auto, the default/u);
    expect(page).toMatch(/Four modes/u);
    // Every mode the manifest offers is named on the page, and Auto is described as it behaves:
    // ordinary edits and safe commands run without a prompt, and a second model checks other ordinary commands.
    for (const name of ['Ask', 'Auto', 'Plan', 'Bypass']) {
      expect(page).toMatch(new RegExp(`'${name}[ ,]`, 'u'));
    }
    expect(mode.enumDescriptions?.[1]).toMatch(/runs commands known to be safe/u);
    expect(mode.enumDescriptions?.[1]).toMatch(/A second model checks other ordinary commands/u);
    expect(page).toMatch(
      /runs safe commands without asking and has a second model check other ordinary commands/u,
    );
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
