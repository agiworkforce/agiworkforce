import { describe, expect, it } from 'vitest';

import {
  WEB_SETTINGS_BUILT_IN_SECTIONS,
  WEB_SETTINGS_CONTENT_SECTIONS,
} from '@/features/settings/lib/web-settings-sections';

import {
  buildSettingsBrowseHash,
  buildSettingsCustomConnectorHash,
  buildSettingsDirectoryHash,
  buildSettingsPluginCatalogHash,
  buildSettingsHash,
  parseSettingsDirectoryHash,
  parseSettingsHash,
  settingsHashForSection,
  skillFileDownloadHref,
  SETTINGS_SECTION_HASH_SLUGS,
  SETTINGS_SECTION_SLUGS,
} from '../routing';

const EVERY_WEB_SECTION = [...WEB_SETTINGS_CONTENT_SECTIONS, ...WEB_SETTINGS_BUILT_IN_SECTIONS];

describe('every settings pane owns a hash', () => {
  it.each(EVERY_WEB_SECTION)('builds and parses the %s hash', (section) => {
    const hash = buildSettingsHash(section);
    expect(hash, `${section} has no hash slug`).not.toBeNull();
    expect(parseSettingsHash(hash!)).toEqual({
      section,
      entryId: null,
      custom: false,
      directory: false,
      catalog: false,
    });
  });

  it('names a slug for every section the web modal renders and no others', () => {
    expect(Object.keys(SETTINGS_SECTION_HASH_SLUGS).sort()).toEqual([...EVERY_WEB_SECTION].sort());
  });

  it('gives each pane exactly one slug', () => {
    const slugs = Object.values(SETTINGS_SECTION_HASH_SLUGS);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it('keeps the customize form for the three directory sections', () => {
    expect(buildSettingsHash('skills')).toBe('#settings/customize-skills');
    expect(buildSettingsHash('connectors')).toBe('#settings/customize-connectors');
    expect(buildSettingsHash('plugins')).toBe('#settings/customize-plugins');
  });

  it('does not answer to a directory section under its bare key', () => {
    expect(parseSettingsHash('#settings/skills')).toBeNull();
    expect(parseSettingsHash('#settings/connectors')).toBeNull();
    expect(parseSettingsHash('#settings/plugins')).toBeNull();
  });

  it('has no hash for a section the web modal cannot render', () => {
    expect(buildSettingsHash('developer')).toBeNull();
    expect(buildSettingsHash('not-a-section')).toBeNull();
  });
});

describe('parseSettingsHash', () => {
  it('ignores a hash that is not a settings link', () => {
    expect(parseSettingsHash('#directory/skills')).toBeNull();
    expect(parseSettingsHash('#chat/thread-1')).toBeNull();
    expect(parseSettingsHash('')).toBeNull();
    expect(parseSettingsHash('#settings')).toBeNull();
  });

  it('reads a pane the directory does not own', () => {
    expect(parseSettingsHash('#settings/billing')).toEqual({
      section: 'billing',
      entryId: null,
      custom: false,
      directory: false,
      catalog: false,
    });
    expect(parseSettingsHash('#settings/time-focus')).toEqual({
      section: 'time-focus',
      entryId: null,
      custom: false,
      directory: false,
      catalog: false,
    });
  });

  it('reads a browse deep link and decodes the id', () => {
    expect(parseSettingsHash('#settings/customize-connectors/browse/io.github%2Fslack')).toEqual({
      section: 'connectors',
      entryId: 'io.github/slack',
      custom: false,
      directory: true,
      catalog: false,
    });
  });
});

describe('the directory view owns a hash under each customize section', () => {
  it('builds and reads the directory hash for each kind', () => {
    expect(buildSettingsDirectoryHash('plugins')).toBe('#settings/customize-plugins/directory');
    expect(parseSettingsHash(buildSettingsDirectoryHash('skills'))).toEqual({
      section: 'skills',
      entryId: null,
      custom: false,
      directory: true,
      catalog: false,
    });
    expect(parseSettingsHash(buildSettingsDirectoryHash('connectors'))?.directory).toBe(true);
  });

  it('leaves the section hash on the list of what the account has', () => {
    expect(parseSettingsHash('#settings/customize-skills')?.directory).toBe(false);
  });
});

describe('the plugins catalogue owns a hash of its own', () => {
  it('writes and reads it apart from the overview', () => {
    expect(buildSettingsPluginCatalogHash()).toBe('#settings/customize-plugins/directory/plugins');
    expect(parseSettingsHash(buildSettingsPluginCatalogHash())).toMatchObject({
      section: 'plugins',
      directory: true,
      catalog: true,
    });
    expect(parseSettingsHash(buildSettingsDirectoryHash('plugins'))).toMatchObject({
      directory: true,
      catalog: false,
    });
  });

  it('is only the plugins section that has one', () => {
    expect(parseSettingsHash('#settings/customize-skills/directory/plugins')?.catalog).toBe(false);
  });
});

describe('the custom connector form owns a hash', () => {
  it('builds the form hash under the connectors section', () => {
    expect(buildSettingsCustomConnectorHash()).toBe('#settings/customize-connectors/new');
  });

  it('round trips the form hash', () => {
    expect(parseSettingsHash(buildSettingsCustomConnectorHash())).toEqual({
      section: 'connectors',
      entryId: null,
      custom: true,
      directory: false,
      catalog: false,
    });
  });

  it('leaves the section hash alone', () => {
    expect(parseSettingsHash('#settings/customize-connectors')?.custom).toBe(false);
    expect(parseSettingsHash('#settings/customize-connectors/browse/slack')?.custom).toBe(false);
  });

  it('reads as the plain section for the directory, which owns no form', () => {
    expect(parseSettingsDirectoryHash(buildSettingsCustomConnectorHash())).toEqual({
      section: 'connectors',
      entryId: null,
    });
  });
});

describe('parseSettingsDirectoryHash', () => {
  it('reads each customize section', () => {
    expect(parseSettingsDirectoryHash('#settings/customize-skills')).toEqual({
      section: 'skills',
      entryId: null,
    });
    expect(parseSettingsDirectoryHash('#settings/customize-connectors')).toEqual({
      section: 'connectors',
      entryId: null,
    });
    expect(parseSettingsDirectoryHash('#settings/customize-plugins')).toEqual({
      section: 'plugins',
      entryId: null,
    });
  });

  it('stays directory-only now that every pane has a hash', () => {
    expect(parseSettingsHash('#settings/billing')).not.toBeNull();
    expect(parseSettingsDirectoryHash('#settings/billing')).toBeNull();
    expect(parseSettingsDirectoryHash('#settings/memory')).toBeNull();
  });

  it('opens the pane that absorbed a folded section from its old hash', () => {
    expect(parseSettingsHash('#settings/memory')).toEqual({
      section: 'personalization',
      entryId: null,
      custom: false,
      directory: false,
      catalog: false,
    });
    expect(buildSettingsHash('personalization')).toBe('#settings/personalization');
  });

  it('reads a browse deep link and decodes the id', () => {
    expect(
      parseSettingsDirectoryHash('#settings/customize-connectors/browse/io.github%2Fslack'),
    ).toEqual({ section: 'connectors', entryId: 'io.github/slack' });
  });

  it('treats a browse link with no id as the section itself', () => {
    expect(parseSettingsDirectoryHash('#settings/customize-plugins/browse')).toEqual({
      section: 'plugins',
      entryId: null,
    });
  });
});

describe('settingsHashForSection', () => {
  it.each(EVERY_WEB_SECTION)('names the hash for the %s pane', (section) => {
    expect(settingsHashForSection(section, '')).toBe(buildSettingsHash(section));
  });

  it('replaces a directory hash when another pane takes over', () => {
    expect(settingsHashForSection('billing', '#settings/customize-connectors')).toBe(
      '#settings/billing',
    );
  });

  it('drops a settings hash for a section the web modal cannot render', () => {
    expect(settingsHashForSection('developer', '#settings/customize-connectors')).toBe('');
  });

  it('leaves a hash the settings modal does not own alone', () => {
    expect(settingsHashForSection('developer', '#chat/thread-1')).toBeNull();
    expect(settingsHashForSection('developer', '')).toBeNull();
  });
});

describe('buildSettingsBrowseHash', () => {
  it('builds a section link', () => {
    expect(buildSettingsBrowseHash('skills')).toBe('#settings/customize-skills');
    expect(buildSettingsBrowseHash('plugins', null)).toBe('#settings/customize-plugins');
  });

  it('round trips a detail link', () => {
    const hash = buildSettingsBrowseHash('connectors', 'io.github/slack');
    expect(hash).toBe('#settings/customize-connectors/browse/io.github%2Fslack');
    expect(parseSettingsDirectoryHash(hash)).toEqual({
      section: 'connectors',
      entryId: 'io.github/slack',
    });
  });

  it('names a slug for every directory section', () => {
    expect(Object.keys(SETTINGS_SECTION_SLUGS).sort()).toEqual(['connectors', 'plugins', 'skills']);
  });
});

describe('skillFileDownloadHref', () => {
  it('encodes the skill and every path segment', () => {
    expect(skillFileDownloadHref('canvas design', 'fonts/Bold Italic.ttf')).toBe(
      '/api/skills/canvas%20design/files/fonts/Bold%20Italic.ttf?download=1',
    );
  });
});
