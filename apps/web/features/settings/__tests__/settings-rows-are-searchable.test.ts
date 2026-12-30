import { globSync, readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { RESPONSE_STYLE_TRAITS } from '@agiworkforce/types';
import { resources } from '@agiworkforce/i18n/resources';

import { WEB_SETTINGS_NAV_FIELDS } from '../components/web-settings-navigation';
import { AVAILABLE_CAPABILITY_SWITCHES, CAPABILITY_SWITCHES } from '../lib/capability-switches';
import { SETTINGS_ROWS } from '../lib/settings-rows';

const WEB = resolve(__dirname, '../../..');
const DRAWN_IN = [
  'features/settings/sections/*Section.tsx',
  'features/settings/components/**/*.tsx',
  'features/desktop-host/components/*Settings*.tsx',
  'features/desktop-host/components/{RemoteControl,BrowserPairing}Section.tsx',
  'features/desktop-host/components/DesktopDownloadRows.tsx',
  'features/billing/components/AutoReloadPanel.tsx',
  'features/account-security/components/AdvancedAccountSecurityPanel.tsx',
];
/** Pages of the workspace console, which the window does not hold. */
const CONSOLE_PAGES = new Set([
  'OrganizationSharingSection.tsx',
  'WorkspaceAuditSection.tsx',
  'WorkspacePolicySection.tsx',
]);

const ROW = /Row$|^(?:Card|SectionCard|SectionHeader|ExpandableSection|CopyableIdField)$/;
const CONTROL = new Set(['Switch', 'select', 'SegmentedControl']);
const HEADING = new Set(['h2', 'h3', 'CardTitle']);

/** Words that head an area, state a fact, name a step or say what went wrong. None is a setting. */
const NOT_A_SETTING = new Set([
  'Account deletion scheduled',
  'API Keys',
  'Artifacts and visualizations',
  'Billed through',
  'Bonus credits',
  'Characteristics',
  'Code execution and file creation',
  'Composer',
  'About you',
  'Email address',
  'Expanding your skills',
  'Friends',
  'Group usage history by',
  'Help',
  'How it works',
  'Invitation role',
  'Member to receive ownership',
  'Memory',
  'Memory is off',
  'New workspace owner',
  'Preferences',
  'Price',
  'Profile',
  'Published artifacts',
  'Purchased credits',
  'Recovery keys',
  'Referrals could not load',
  'Reflect could not load',
  'Reflect range',
  'Security settings',
  'Sessions',
  'Sign-in methods',
  'Status',
  'Step 1 of 3: Add your sign-in methods',
  'Step 2 of 3: Save your recovery keys',
  'Step 3 of 3: Confirm it is you',
  'Style and tone',
  'This month',
  'Tool approvals',
  'We signed out your devices to protect your account',
  'What you spent time on',
  'Work in progress',
  'Workspace administration',
  'Your progress',
  'Your role after the transfer',
  'Your time with AGI',
]);

const files = [...new Set(DRAWN_IN.flatMap((pattern) => globSync(pattern, { cwd: WEB })))]
  .filter((file) => !file.includes('.test.') && !CONSOLE_PAGES.has(basename(file)))
  .sort();

function literalNames(file: string): string[] {
  const text = readFileSync(resolve(WEB, file), 'utf8');
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const attribute = (node: ts.JsxOpeningLikeElement, names: readonly string[]) => {
    for (const property of node.attributes.properties) {
      if (!ts.isJsxAttribute(property) || !names.includes(property.name.getText())) continue;
      if (property.initializer && ts.isStringLiteral(property.initializer)) {
        found.push(property.initializer.text);
      }
    }
  };
  const visit = (node: ts.Node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText();
      if (ROW.test(tag)) attribute(node, ['label', 'title']);
      if (CONTROL.has(tag)) attribute(node, ['aria-label']);
    }
    if (ts.isJsxElement(node) && HEADING.has(node.openingElement.tagName.getText())) {
      for (const child of node.children) {
        if (ts.isJsxText(child) && child.text.trim()) found.push(child.text.trim());
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found.filter((name) => !NOT_A_SETTING.has(name));
}

describe('the search of the settings window', () => {
  it('knows every setting, because no page draws one with a name of its own', () => {
    expect(files.length).toBeGreaterThan(40);
    const unnamed = files.flatMap((file) => literalNames(file).map((name) => `${file}: ${name}`));
    expect(unnamed).toEqual([]);
  });

  it('finds nothing that no page draws', () => {
    const drawn = files.map((file) => readFileSync(resolve(WEB, file), 'utf8')).join('\n');
    const traits = new Set<string>(RESPONSE_STYLE_TRAITS.map((trait) => trait.key));
    const undrawn = Object.keys(SETTINGS_ROWS).filter(
      (id) => !traits.has(id) && !new RegExp(`['"]${id}['"]`).test(drawn),
    );
    expect(undrawn).toEqual([]);
  });

  it('finds no switch of Capabilities that the server withholds, as the page draws none', () => {
    const found = (WEB_SETTINGS_NAV_FIELDS.capabilities ?? []).map(({ id }) => id);
    const switches = CAPABILITY_SWITCHES.filter((key) => found.includes(key));
    expect(switches).toEqual(AVAILABLE_CAPABILITY_SWITCHES);
    const route = readFileSync(resolve(WEB, 'app/api/settings/preferences/route.ts'), 'utf8');
    expect(route).toMatch(
      /availableSwitches[^=]*= readsCapabilities\s*\? \[\.\.\.AVAILABLE_CAPABILITY_SWITCHES\]/,
    );
  });

  it('calls a setting on its page what the search calls it, in the language of the reader', () => {
    const inEnglish = files.filter((file) =>
      /SETTINGS_ROWS\.\w+\.label/.test(readFileSync(resolve(WEB, file), 'utf8')),
    );
    expect(inEnglish).toEqual([]);
  });

  it('has the name of every setting in every language', () => {
    const catalogues = Object.entries(
      resources as unknown as Record<string, { settings: { rows: Record<string, string> } }>,
    );
    expect(catalogues.length).toBeGreaterThan(10);
    for (const [language, { settings }] of catalogues) {
      const unnamed = Object.keys(SETTINGS_ROWS).filter((id) => !settings.rows[id]?.trim());
      expect({ language, unnamed }).toEqual({ language, unnamed: [] });
    }
    const english = resources.en.settings.rows as Record<string, string>;
    for (const [id, row] of Object.entries(SETTINGS_ROWS)) expect(english[id]).toBe(row.label);
  });
});
