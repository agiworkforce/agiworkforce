import { PRODUCT_NAMES } from '@agiworkforce/types';
import { describe, expect, it } from 'vitest';
import manifest from '../../package.json';

describe('editor title contribution', () => {
  const menus = manifest.contributes.menus as unknown as Record<
    string,
    Array<{ command: string; when?: string; group?: string }>
  >;
  const commands = manifest.contributes.commands as Array<{
    command: string;
    title: string;
    category?: string;
    icon?: string;
  }>;

  it('puts the open-chat icon in the editor title bar of file editors', () => {
    const entry = menus['editor/title']?.find(
      (item) => item.command === 'agi-workforce.openChatInEditor',
    );
    expect(entry?.group?.startsWith('navigation')).toBe(true);
    expect(entry?.when).toContain('resourceScheme == file');
  });

  it('gives the contributed command an icon so it renders as a button', () => {
    const command = commands.find((item) => item.command === 'agi-workforce.openChatInEditor');
    expect(command?.icon).toMatch(/^\$\(.+\)$/);
  });

  it.each([
    ['agi-diff-proposal', 'agi-workforce.acceptDiff', 'agi-workforce.rejectDiff'],
    ['agi-proposed', 'agi-workforce.allowProposedChange', 'agi-workforce.denyProposedChange'],
  ])('puts a yes and a no button on a %s comparison', (scheme, yes, no) => {
    const buttons = menus['editor/title']?.filter(
      (item) => item.when === `resourceScheme == ${scheme}`,
    );

    expect(buttons).toEqual([
      expect.objectContaining({ command: yes, group: 'navigation@1' }),
      expect.objectContaining({ command: no, group: 'navigation@2' }),
    ]);
    const icon = (id: string) => commands.find((item) => item.command === id)?.icon;
    expect([icon(yes), icon(no)]).toEqual(['$(check)', '$(close)']);
  });

  it('leaves the product name out of the menus and buttons, and in the palette', () => {
    const places = ['agi-workforce.editorMenu', 'editor/title', 'view/title'];
    const shown = new Set(places.flatMap((place) => menus[place]!.map((item) => item.command)));
    const entries = commands.filter(({ command }) => shown.has(command));

    expect(entries).toHaveLength(shown.size);
    expect(entries.filter(({ title }) => title.includes(PRODUCT_NAMES.code))).toEqual([]);
    expect(new Set(entries.map(({ category }) => category))).toEqual(new Set([PRODUCT_NAMES.code]));
  });

  it('steps through the marks of a reply from the title bar, but not in a comparison', () => {
    const steps = menus['editor/title']?.filter(({ command }) => /\.\w+Change$/u.test(command));
    const when = 'agi-workforce.agentEditsInEditor && !isInDiffEditor';

    expect(steps?.filter((item) => item.when === when)).toEqual([
      { command: 'agi-workforce.previousChange', when, group: 'navigation@1' },
      { command: 'agi-workforce.nextChange', when, group: 'navigation@2' },
    ]);
    const icon = (id: string) => commands.find((item) => item.command === id)?.icon;
    expect(icon('agi-workforce.previousChange')).toBe('$(arrow-up)');
    expect(icon('agi-workforce.nextChange')).toBe('$(arrow-down)');
  });

  it('adds one entry to the right-click menu, which holds the commands in their order', () => {
    expect(menus['editor/context']).toEqual([
      { submenu: 'agi-workforce.editorMenu', group: 'agi-workforce@1' },
    ]);
    expect(manifest.contributes.submenus).toEqual([
      { id: 'agi-workforce.editorMenu', label: PRODUCT_NAMES.code },
    ]);
    const entries = menus['agi-workforce.editorMenu'] ?? [];
    expect(entries.map((item) => item.command.replace('agi-workforce.', ''))).toEqual([
      'explain',
      'fix',
      'refactor',
      'generateTests',
      'docs',
      'codeReview',
      'askAboutCode',
      'explainError',
      'addToContext',
      'sendSelectionToNewSession',
      'memory.rememberSelection',
    ]);
    expect(entries.filter((item) => item.when === undefined).map((item) => item.command)).toEqual([
      'agi-workforce.askAboutCode',
      'agi-workforce.explainError',
      'agi-workforce.addToContext',
    ]);
  });
});
