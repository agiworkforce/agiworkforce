import { useState, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { CreditCard, Settings2 } from 'lucide-react';
import {
  NAV_GROUP_LABEL_TESTID,
  NAV_MATCHED_FIELD_TESTID,
  NAV_MATURITY_LABEL_TESTID,
  SettingsModal,
} from '../SettingsModal';
import { scrollWithinColumn } from '../../lib/scroll-within-column';
import { useUnsavedChangesGuard } from '../../primitives/UnsavedChanges';
import {
  SETTINGS_NAV_GROUPS_WEB,
  SETTINGS_NAV_GROUP_CUSTOMIZE,
  SETTINGS_NAV_GROUP_SETTINGS,
} from '../../settings-nav';
import type { SettingsNavGroupResolved } from '../../settings-nav';
import type { SettingsDataAdapter } from '../types';

type ScrollWithinColumnModule = typeof import('../../lib/scroll-within-column');
vi.mock('../../lib/scroll-within-column', async (importOriginal) => ({
  ...(await importOriginal<ScrollWithinColumnModule>()),
  scrollWithinColumn: vi.fn(),
}));

/**
 * Settings modal shell plus the connectors, skills and plugins panes: nav
 * grouped under Settings and Customize, connectors table with All, Connected
 * and Not connected tabs and honest statuses, Add dropdown (Browse connectors,
 * Add custom connector), skills table, shared directory browse.
 */

const adapter: SettingsDataAdapter = {
  connectors: [
    {
      id: 'github',
      name: 'GitHub',
      description: 'Repos and pull requests.',
      category: 'Developer',
      authType: 'oauth',
      actionCount: 3,
      phase: 1,
      iconBg: 'from-gray-700 to-gray-900',
      iconText: 'GH',
      canConnect: false,
      statusLabel: 'Not yet available on web',
    },
    {
      id: 'notion',
      name: 'Notion',
      description: 'Pages and databases.',
      category: 'Productivity',
      authType: 'oauth',
      actionCount: 4,
      phase: 1,
      iconBg: 'from-zinc-600 to-zinc-700',
      iconText: 'N',
      canConnect: false,
      statusLabel: 'Not yet available on web',
    },
    {
      id: 'stripe',
      name: 'Stripe',
      description: 'Payments data.',
      category: 'Finance',
      authType: 'api_key',
      actionCount: 5,
      phase: 2,
      iconBg: 'from-indigo-500 to-indigo-600',
      iconText: 'S',
      canConnect: false,
      statusLabel: 'Coming soon',
    },
    {
      id: 'local-filesystem',
      name: 'Local Filesystem',
      description: 'Local-only; must never render on web.',
      category: 'Exclusive',
      authType: 'pat',
      actionCount: 8,
      phase: 1,
      iconBg: 'from-amber-500 to-orange-600',
      iconText: 'FS',
      exclusive: true,
    },
  ],
  connectedConnectors: [{ connectorId: 'github', connectedAt: '2026-07-01T00:00:00.000Z' }],
  skills: [
    {
      id: 'humanizer',
      name: 'humanizer',
      description: 'Rewrite text',
      source: 'personal',
      tab: 'prompts',
    },
    {
      id: 'docx',
      name: 'docx',
      description: 'Word documents',
      source: 'bundled',
      tab: 'prompts',
      statusLabel: 'Included',
      downloadHref: '/api/skills/docx/download',
    },
  ],
  plugins: [],
  pluginCatalog: [
    {
      id: 'github-automation',
      name: 'GitHub Automation',
      description: 'Pull request and issue workflows.',
      enabled: false,
      author: 'AGI',
      skillCount: 3,
      statusLabel: 'Catalogue preview',
      detailsHref: '/plugins/github-automation',
    },
  ],
};

function renderModal(
  overrides: Partial<React.ComponentProps<typeof SettingsModal>> = {},
  adapterOverrides: Partial<SettingsDataAdapter> = {},
) {
  const onClose = vi.fn();
  const onSectionChange = vi.fn();
  const utils = render(
    <SettingsModal
      open
      onClose={onClose}
      activeSection="connectors"
      onSectionChange={onSectionChange}
      sectionContent={{}}
      navGroups={SETTINGS_NAV_GROUPS_WEB}
      adapter={{ ...adapter, ...adapterOverrides }}
      {...overrides}
    />,
  );
  return { onClose, onSectionChange, ...utils };
}

describe('SettingsModal nav (web IA)', () => {
  it('uses an accessible dialog boundary and a responsive stacked layout', () => {
    renderModal();

    const dialog = screen.getByRole('dialog', { name: 'Settings' });
    const nav = screen.getByRole('navigation', { name: 'Settings navigation' });

    expect(dialog.getAttribute('aria-labelledby')).toBeTruthy();
    expect(dialog.className).toContain('roomy:flex-row');
    expect(nav.className).toContain('roomy:w-[220px]');
    expect(screen.getByRole('searchbox', { name: 'Search settings' })).toBeTruthy();
    expect(dialog.querySelector('#settings-pane')?.tagName).toBe('SECTION');
  });

  it('cannot itself be scrolled by a control that is brought into view, only its columns can', () => {
    renderModal();
    const dialog = screen.getByRole('dialog');
    expect(dialog.classList.contains('overflow-clip')).toBe(true);
    expect(dialog.className).not.toMatch(/(?<![\w-])overflow(?:-[xy])?-(?:hidden|auto|scroll)/);
  });

  it('lays the sections out as a strip on phones and cues an overflowing column with a scroll fade', () => {
    renderModal();

    const nav = screen.getByRole('navigation', { name: 'Settings navigation' });
    const scrollRegion = screen.getByTestId('settings-nav-scroll-region');
    const topFade = screen.getByTestId('settings-nav-scroll-fade-top');
    const bottomFade = screen.getByTestId('settings-nav-scroll-fade-bottom');

    expect(nav.className).not.toContain('max-h-');
    expect(scrollRegion.className).toContain('flex-row');
    expect(scrollRegion.className).toContain('overflow-x-auto');
    expect(scrollRegion.className).toContain('roomy:flex-col');
    expect(topFade.className).toContain('roomy:block');
    expect(topFade.className).toContain('opacity-0');
    expect(bottomFade.className).toContain('opacity-0');

    Object.defineProperty(scrollRegion, 'scrollHeight', { configurable: true, value: 600 });
    Object.defineProperty(scrollRegion, 'clientHeight', { configurable: true, value: 300 });
    Object.defineProperty(scrollRegion, 'scrollTop', {
      configurable: true,
      writable: true,
      value: 0,
    });

    fireEvent.scroll(scrollRegion);

    expect(bottomFade.className).toContain('opacity-100');
    expect(topFade.className).toContain('opacity-0');

    scrollRegion.scrollTop = 300;
    fireEvent.scroll(scrollRegion);

    expect(topFade.className).toContain('opacity-100');
    expect(bottomFade.className).toContain('opacity-0');
  });

  it('gives the fade overlays their own blank space instead of overlapping the first and last rows', () => {
    renderModal();

    const scrollRegion = screen.getByTestId('settings-nav-scroll-region');
    const topFade = screen.getByTestId('settings-nav-scroll-fade-top');
    const bottomFade = screen.getByTestId('settings-nav-scroll-fade-bottom');

    expect(topFade.nextElementSibling?.className).toContain('h-6');
    expect(bottomFade.previousElementSibling?.className).toContain('h-6');
    expect(scrollRegion.contains(topFade.nextElementSibling)).toBe(true);
    expect(scrollRegion.contains(bottomFade.previousElementSibling)).toBe(true);
  });

  it('scrolls the active entry into view with the minimal nearest alignment on change', () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;

    const { rerender } = renderModal({ activeSection: 'general' });
    scrollIntoView.mockClear();

    rerender(
      <SettingsModal
        open
        onClose={vi.fn()}
        activeSection="billing"
        onSectionChange={vi.fn()}
        sectionContent={{}}
        navGroups={SETTINGS_NAV_GROUPS_WEB}
        adapter={adapter}
      />,
    );

    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
  });

  it('keeps hidden labels and other placed content of a section inside its own scrolling', () => {
    renderModal();
    const pane = document.getElementById('settings-pane')!;
    expect(pane.className.split(/\s+/)).toEqual(
      expect.arrayContaining(['relative', 'overflow-y-auto']),
    );
  });

  it('keeps the title and search pinned outside the scrolling entry list', () => {
    renderModal();

    const nav = screen.getByRole('navigation', { name: 'Settings navigation' });
    const scrollRegion = screen.getByTestId('settings-nav-scroll-region');
    const search = screen.getByRole('searchbox', { name: 'Search settings' });

    expect(scrollRegion.className).toContain('overflow-y-auto');
    expect(nav.className).not.toContain('overflow-y-auto');
    expect(scrollRegion.contains(search)).toBe(false);
  });

  it('renders no New skill control or Actions column when the adapter cannot author skills', () => {
    renderModal({ activeSection: 'skills' });

    expect(screen.queryByRole('button', { name: 'New skill' })).toBeNull();
    expect(screen.queryByRole('columnheader', { name: 'Actions' })).toBeNull();
  });

  it('shows New skill and per-row Edit/Delete only for a skill the adapter marks editable', () => {
    renderModal(
      { activeSection: 'skills' },
      {
        skills: [
          {
            id: 'humanizer',
            name: 'humanizer',
            description: 'Rewrite text',
            source: 'personal',
            tab: 'prompts',
            editable: true,
          },
          {
            id: 'docx',
            name: 'docx',
            description: 'Word documents',
            source: 'bundled',
            tab: 'prompts',
            statusLabel: 'Included',
          },
        ],
        onCreateSkill: vi.fn(),
        editSkill: vi.fn(),
        removeSkill: vi.fn(),
      },
    );

    expect(screen.getByRole('button', { name: 'New skill' })).toBeTruthy();
    const editableRow = screen.getByText('humanizer').closest('tr') as HTMLElement;
    expect(within(editableRow).getByRole('button', { name: 'Edit' })).toBeTruthy();
    expect(within(editableRow).getByRole('button', { name: 'Delete' })).toBeTruthy();
    const bundledRow = screen.getByText('docx').closest('tr') as HTMLElement;
    expect(within(bundledRow).queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(within(bundledRow).queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('opens the editor for the clicked skill and asks for confirmation before deleting', async () => {
    const editSkill = vi.fn();
    const removeSkill = vi.fn();
    renderModal(
      { activeSection: 'skills' },
      {
        skills: [
          {
            id: 'humanizer',
            name: 'humanizer',
            description: 'Rewrite text',
            source: 'personal',
            tab: 'prompts',
            editable: true,
          },
        ],
        onCreateSkill: vi.fn(),
        editSkill,
        removeSkill,
      },
    );

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(editSkill).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'humanizer', name: 'humanizer' }),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(removeSkill).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain('Delete skill?');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(removeSkill).toHaveBeenCalledWith('humanizer'));
  });

  it('hides secondary Plugin metadata below sm while preserving lifecycle actions', () => {
    renderModal(
      { activeSection: 'plugins' },
      {
        plugins: [
          {
            id: 'research-pack',
            name: 'Research Pack',
            description: 'A reviewed research workflow.',
            enabled: true,
            author: 'AGI',
            skillCount: 1,
            updatedAt: '2026-08-01T00:00:00.000Z',
          },
        ],
        setPluginEnabled: vi.fn(),
        removePlugin: vi.fn(),
      },
    );

    for (const heading of ['Author', 'Skills', 'Last updated']) {
      const column = screen.getByRole('columnheader', { name: heading });
      expect(column.className).toContain('hidden');
      expect(column.className).toContain('sm:table-cell');
    }
    expect(screen.getByRole('columnheader', { name: 'Actions' }).className).toContain('w-[40%]');
    expect(screen.getByText('Research Pack')).toBeTruthy();
    expect(screen.getByText('Enabled')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Disable' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Remove' })).toBeTruthy();
  });

  it('does not claim a deprecated, server-gated plugin is Enabled just because the stale installation row still says so', () => {
    renderModal(
      { activeSection: 'plugins' },
      {
        plugins: [
          {
            id: 'legacy-pack',
            name: 'Legacy Pack',
            description: 'Deprecated tool bundle.',
            enabled: true,
            installed: true,
            installable: false,
            statusLabel: 'Deprecated',
          },
        ],
        setPluginEnabled: vi.fn(),
        removePlugin: vi.fn(),
      },
    );

    expect(screen.getByText('Legacy Pack')).toBeTruthy();
    expect(screen.getByText('Deprecated')).toBeTruthy();
    expect(screen.queryByText('Enabled')).toBeNull();
  });

  it('finds the General profile surface from profile language', () => {
    renderModal();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search settings' }), {
      target: { value: 'profile' },
    });

    const nav = screen.getByRole('navigation', { name: 'Settings navigation' });
    expect(within(nav).getByRole('button', { name: 'General' })).toBeTruthy();
    expect(within(nav).queryByText('No matches.')).toBeNull();
  });

  describe('controls indexed inside a section', () => {
    const FIELD_NAV_GROUPS: SettingsNavGroupResolved[] = [
      {
        label: SETTINGS_NAV_GROUP_SETTINGS,
        items: [
          {
            key: 'general',
            label: 'General',
            icon: Settings2,
            fields: [
              { label: 'Chat font', keywords: ['typeface'] },
              { label: 'Chat text size', keywords: ['font size'] },
            ],
          },
          { key: 'billing', label: 'Billing', icon: CreditCard },
        ],
      },
    ];

    function UnsavedBilling() {
      const { dialog } = useUnsavedChangesGuard({ dirty: true });
      return (
        <div>
          {dialog}
          <p>Unsaved billing content</p>
        </div>
      );
    }

    function UnsavedOutsideTheModal() {
      return useUnsavedChangesGuard({ dirty: true }).dialog;
    }

    function FieldSearchHarness({
      initialSection = 'billing',
      billing = <p>Billing content</p>,
      beside = null,
    }: {
      initialSection?: string;
      billing?: ReactNode;
      beside?: ReactNode;
    }) {
      const [section, setSection] = useState(initialSection);
      return (
        <>
          {beside}
          <SettingsModal
            open
            onClose={vi.fn()}
            activeSection={section}
            onSectionChange={setSection}
            navGroups={FIELD_NAV_GROUPS}
            sectionContent={{
              general: (
                <div>
                  <input aria-label="Full name" />
                  <select aria-label="Chat font" />
                  <select aria-label="Chat text size" />
                </div>
              ),
              billing,
            }}
          />
        </>
      );
    }

    const reveal = vi.mocked(scrollWithinColumn);

    beforeEach(() => {
      reveal.mockClear();
    });

    function searchSettings(query: string) {
      fireEvent.change(screen.getByRole('searchbox', { name: 'Search settings' }), {
        target: { value: query },
      });
      return screen.getByRole('navigation', { name: 'Settings navigation' });
    }

    it.each(['font', 'text size', 'typeface', 'FONT SIZE'])(
      'finds the section that holds a control from the query "%s"',
      (query) => {
        render(<FieldSearchHarness />);
        const nav = searchSettings(query);

        expect(within(nav).getByRole('button', { name: 'General' })).toBeTruthy();
        expect(within(nav).queryByRole('button', { name: 'Billing' })).toBeNull();
        expect(within(nav).queryByText('No matches.')).toBeNull();
      },
    );

    it.each([
      ['font', 'Chat font'],
      ['text size', 'Chat text size'],
      ['font size', 'Chat text size'],
      ['typeface', 'Chat font'],
    ])('opens the section and focuses the control the query "%s" matched', (query, control) => {
      render(<FieldSearchHarness />);
      const nav = searchSettings(query);
      reveal.mockClear();

      fireEvent.click(within(nav).getByRole('button', { name: 'General' }));

      const target = screen.getByRole('combobox', { name: control });
      expect(document.activeElement).toBe(target);
      expect(reveal).toHaveBeenCalledWith(target, 'center');
    });

    it('opens the address a field names, and reveals nothing inside the entry', () => {
      const onSectionChange = vi.fn();
      render(
        <SettingsModal
          open
          onClose={vi.fn()}
          activeSection="general"
          onSectionChange={onSectionChange}
          navGroups={[
            {
              label: SETTINGS_NAV_GROUP_SETTINGS,
              items: [
                { key: 'general', label: 'General', icon: Settings2 },
                {
                  key: 'plugins',
                  label: 'Plugins',
                  icon: Settings2,
                  fields: [{ label: 'Connectors', keywords: ['mcp'], section: 'connectors' }],
                },
              ],
            },
          ]}
          sectionContent={{ general: <p>General</p>, plugins: <p>Plugins list</p> }}
        />,
      );
      const nav = searchSettings('connectors');

      fireEvent.click(within(nav).getByRole('button', { name: 'Plugins' }));

      expect(onSectionChange).toHaveBeenCalledWith('connectors');
      expect(onSectionChange).not.toHaveBeenCalledWith('plugins');
    });

    it('focuses the matched control when its section is already open', () => {
      render(<FieldSearchHarness initialSection="general" />);
      const nav = searchSettings('text size');

      fireEvent.click(within(nav).getByRole('button', { name: 'General' }));

      expect(document.activeElement).toBe(screen.getByRole('combobox', { name: 'Chat text size' }));
    });

    it('moves focus to no control when the section itself is what matched', () => {
      render(<FieldSearchHarness />);
      const nav = searchSettings('general');

      fireEvent.click(within(nav).getByRole('button', { name: 'General' }));

      expect(screen.getByRole('combobox', { name: 'Chat font' })).toBeTruthy();
      expect(document.activeElement?.getAttribute('aria-label')).not.toBe('Chat font');
      expect(document.activeElement?.getAttribute('aria-label')).not.toBe('Chat text size');
    });

    it('moves focus to no control when the query names the section as well as one of its controls', () => {
      render(<FieldSearchHarness />);
      const nav = searchSettings('e');
      reveal.mockClear();

      fireEvent.click(within(nav).getByRole('button', { name: 'General' }));

      expect(document.activeElement?.tagName).not.toBe('SELECT');
      expect(reveal).not.toHaveBeenCalled();
    });

    it('moves focus to no control when the section is opened without a search', () => {
      render(<FieldSearchHarness />);
      const nav = screen.getByRole('navigation', { name: 'Settings navigation' });

      fireEvent.click(within(nav).getByRole('button', { name: 'General' }));

      expect(screen.getByRole('combobox', { name: 'Chat font' })).toBeTruthy();
      expect(document.activeElement?.tagName).not.toBe('SELECT');
    });

    const UNSAVED_IN_THE_SECTION = <FieldSearchHarness billing={<UnsavedBilling />} />;
    const UNSAVED_BESIDE_THE_MODAL = <FieldSearchHarness beside={<UnsavedOutsideTheModal />} />;

    function pickGeneralWithUnsavedChanges(harness: ReactNode, query: string) {
      render(harness);
      const general = within(searchSettings(query)).getByRole('button', { name: 'General' });
      general.focus();
      reveal.mockClear();
      const focusReturned = vi.fn();
      general.addEventListener('focus', focusReturned);
      fireEvent.click(general);
      return { general, focusReturned };
    }

    it.each([
      ['the section being left', UNSAVED_IN_THE_SECTION],
      ['something beside the modal', UNSAVED_BESIDE_THE_MODAL],
    ])(
      'focuses the matched control once a discard prompt owned by %s has handed focus back',
      async (_owner, harness) => {
        const { general, focusReturned } = pickGeneralWithUnsavedChanges(harness, 'font');

        const prompt = await screen.findByRole('alertdialog');
        expect(screen.getByText(/illing content/)).toBeTruthy();
        expect(screen.queryByRole('combobox', { name: 'Chat font', hidden: true })).toBeNull();

        fireEvent.click(within(prompt).getByRole('button', { name: 'Discard' }));

        await waitFor(() => expect(focusReturned).toHaveBeenCalled());
        const target = screen.getByRole('combobox', { name: 'Chat font' });
        await waitFor(() => expect(document.activeElement).toBe(target));
        expect(document.activeElement).not.toBe(general);
        expect(reveal).toHaveBeenCalledWith(target, 'center');
        expect(screen.queryByRole('alertdialog')).toBeNull();
      },
    );

    it('stays on the unsaved section, with focus back on the nav item, when the prompt is declined', async () => {
      const { general, focusReturned } = pickGeneralWithUnsavedChanges(
        UNSAVED_IN_THE_SECTION,
        'font',
      );

      const prompt = await screen.findByRole('alertdialog');
      fireEvent.click(within(prompt).getByRole('button', { name: 'Keep editing' }));

      await waitFor(() => expect(focusReturned).toHaveBeenCalled());
      expect(document.activeElement).toBe(general);
      expect(screen.getByText('Unsaved billing content')).toBeTruthy();
      expect(screen.queryByRole('combobox', { name: 'Chat font' })).toBeNull();
      expect(reveal).not.toHaveBeenCalled();
    });

    it('shows the control a query matched under its section, as the result description', () => {
      render(<FieldSearchHarness />);
      const nav = searchSettings('typeface');

      const general = within(nav).getByRole('button', { name: 'General' });
      const matched = within(general).getByTestId(NAV_MATCHED_FIELD_TESTID);
      expect(matched.textContent).toBe('Chat font');
      expect(general.getAttribute('aria-describedby')).toBe(matched.id);
      expect(within(nav).getAllByTestId(NAV_MATCHED_FIELD_TESTID)).toHaveLength(1);
    });

    it('shows no matched control when the section itself matched or the search is empty', () => {
      render(<FieldSearchHarness />);
      const nav = screen.getByRole('navigation', { name: 'Settings navigation' });

      expect(within(nav).queryByTestId(NAV_MATCHED_FIELD_TESTID)).toBeNull();
      searchSettings('general');
      expect(within(nav).queryByTestId(NAV_MATCHED_FIELD_TESTID)).toBeNull();
      expect(
        within(nav).getByRole('button', { name: 'General' }).getAttribute('aria-describedby'),
      ).toBeNull();
    });

    it('focuses a control named by a label element rather than an aria-label', () => {
      const groups: SettingsNavGroupResolved[] = [
        {
          label: SETTINGS_NAV_GROUP_SETTINGS,
          items: [
            {
              key: 'general',
              label: 'General',
              icon: Settings2,
              fields: [{ label: 'Response length' }],
            },
            { key: 'billing', label: 'Billing', icon: CreditCard },
          ],
        },
      ];
      function LabelledHarness() {
        const [section, setSection] = useState('billing');
        return (
          <SettingsModal
            open
            onClose={vi.fn()}
            activeSection={section}
            onSectionChange={setSection}
            navGroups={groups}
            sectionContent={{
              general: (
                <div>
                  <label htmlFor="length">Response length</label>
                  <select id="length" />
                </div>
              ),
              billing: <p>Billing content</p>,
            }}
          />
        );
      }
      render(<LabelledHarness />);

      fireEvent.click(within(searchSettings('length')).getByRole('button', { name: 'General' }));

      expect(document.activeElement).toBe(
        screen.getByRole('combobox', { name: 'Response length' }),
      );
    });

    it('focuses the control rather than a region that shares its name', () => {
      const groups: SettingsNavGroupResolved[] = [
        {
          label: SETTINGS_NAV_GROUP_SETTINGS,
          items: [
            {
              key: 'general',
              label: 'General',
              icon: Settings2,
              fields: [{ label: 'Reply ready' }],
            },
            { key: 'billing', label: 'Billing', icon: CreditCard },
          ],
        },
      ];
      function SharedNameHarness() {
        const [section, setSection] = useState('billing');
        return (
          <SettingsModal
            open
            onClose={vi.fn()}
            activeSection={section}
            onSectionChange={setSection}
            navGroups={groups}
            sectionContent={{
              general: (
                <section aria-label="Reply ready">
                  <select aria-label="Reply ready" />
                </section>
              ),
              billing: <p>Billing content</p>,
            }}
          />
        );
      }
      render(<SharedNameHarness />);

      fireEvent.click(within(searchSettings('reply')).getByRole('button', { name: 'General' }));

      expect(document.activeElement).toBe(screen.getByRole('combobox', { name: 'Reply ready' }));
    });

    it('still reports no matches for a query nothing is indexed under', () => {
      render(<FieldSearchHarness />);
      const nav = searchSettings('nothing indexed here');

      expect(within(nav).getByText('No matches.')).toBeTruthy();
      expect(within(nav).queryByRole('button', { name: 'General' })).toBeNull();
    });
  });

  it('groups the nav under Settings and Customize', () => {
    renderModal();
    const nav = screen.getByRole('navigation', { name: 'Settings navigation' });
    expect(within(nav).getByRole('button', { name: 'Skills' })).toBeTruthy();
    expect(within(nav).getByRole('button', { name: 'Connectors' })).toBeTruthy();
    expect(within(nav).getByRole('button', { name: 'Plugins' })).toBeTruthy();
    expect(
      within(nav)
        .getAllByTestId(NAV_GROUP_LABEL_TESTID)
        .map((node) => node.textContent),
    ).toEqual([SETTINGS_NAV_GROUP_SETTINGS, SETTINGS_NAV_GROUP_CUSTOMIZE]);

    expect(SETTINGS_NAV_GROUPS_WEB.map((group) => group.label)).toEqual([
      SETTINGS_NAV_GROUP_SETTINGS,
      SETTINGS_NAV_GROUP_CUSTOMIZE,
    ]);
    const settingsKeys = SETTINGS_NAV_GROUPS_WEB[0]!.items.map((i) => i.key);
    expect(settingsKeys).toContain('reflect');
    expect(settingsKeys).toContain('time-focus');
    expect(settingsKeys[settingsKeys.length - 1]).toBe('help');
    expect(SETTINGS_NAV_GROUPS_WEB[1]!.items.map((i) => i.key)).toEqual([
      'skills',
      'connectors',
      'plugins',
      'slack',
    ]);
  });

  /**
   * The phone nav is one horizontal strip. While the headings were desktop
   * only, Skills, Connectors, Plugins and Memory ran on from the Settings
   * entries with nothing marking where one group ended.
   */
  it('keeps the group headings that divide the phone strip, but not one before its first entry', () => {
    renderModal();
    const nav = screen.getByRole('navigation', { name: 'Settings navigation' });

    const [first, ...rest] = within(nav).getAllByTestId(NAV_GROUP_LABEL_TESTID);
    expect(first!.className.split(/\s+/)).toContain('cramped:hidden');
    expect(first!.className).toContain('roomy:block');
    expect(rest.length).toBeGreaterThan(0);
    for (const label of rest) {
      expect(label.className).not.toContain('hidden');
      expect(label.className).toContain('whitespace-nowrap');
      expect(label.className).toContain('shrink-0');
    }
  });

  it('draws the group headings as sentence-case muted labels at the 14px body size', () => {
    renderModal();
    const nav = screen.getByRole('navigation', { name: 'Settings navigation' });

    for (const label of within(nav).getAllByTestId(NAV_GROUP_LABEL_TESTID)) {
      const classes = label.className.split(/\s+/);
      expect(classes).toContain('text-sm');
      expect(classes).toContain('text-muted-foreground');
      expect(classes).not.toContain('uppercase');
      expect(classes).not.toContain('text-caption');
      expect(classes.some((name) => name.startsWith('tracking-'))).toBe(false);
    }
  });

  it('drops a group heading when the search filter empties it', () => {
    renderModal();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search settings' }), {
      target: { value: 'plugins' },
    });

    const nav = screen.getByRole('navigation', { name: 'Settings navigation' });
    expect(within(nav).getByRole('button', { name: 'Plugins' })).toBeTruthy();
    expect(
      within(nav)
        .getAllByTestId(NAV_GROUP_LABEL_TESTID)
        .map((node) => node.textContent),
    ).toEqual([SETTINGS_NAV_GROUP_CUSTOMIZE]);
    expect(within(nav).queryByRole('button', { name: 'Billing' })).toBeNull();
  });

  it('closes on Escape', () => {
    const { onClose } = renderModal();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  it('navigates between sections via the left nav', () => {
    const { onSectionChange } = renderModal();
    const nav = screen.getByRole('navigation', { name: 'Settings navigation' });
    fireEvent.click(within(nav).getByRole('button', { name: 'Skills' }));
    expect(onSectionChange).toHaveBeenCalledWith('skills');
  });
});

describe('SettingsModal nav badges', () => {
  it('renders no badge when nothing needs attention', () => {
    renderModal();
    const nav = screen.getByRole('navigation', { name: 'Settings navigation' });
    // Exact-name match: a badge would make the accessible name "Connectors 2".
    expect(within(nav).getByRole('button', { name: 'Connectors' })).toBeTruthy();
  });

  it('marks the section and says what is wrong, not just a number', () => {
    renderModal({
      navBadges: { connectors: { count: 2, description: '2 connectors need to be reconnected' } },
    });
    const nav = screen.getByRole('navigation', { name: 'Settings navigation' });

    expect(within(nav).getByText('2')).toBeTruthy();
    // "2" alone tells a screen-reader user nothing about what needs attention.
    expect(within(nav).getByLabelText('2 connectors need to be reconnected')).toBeTruthy();
  });

  it('caps the count so a long list cannot distort the nav row', () => {
    renderModal({
      navBadges: { connectors: { count: 42, description: '42 connectors need to be reconnected' } },
    });
    expect(screen.getByText('9+')).toBeTruthy();
  });

  it('renders nothing for a zero count', () => {
    renderModal({ navBadges: { connectors: { count: 0, description: 'nothing' } } });
    const nav = screen.getByRole('navigation', { name: 'Settings navigation' });
    expect(within(nav).getByRole('button', { name: 'Connectors' })).toBeTruthy();
    expect(within(nav).queryByText('0')).toBeNull();
  });
});

describe('SettingsModal nav maturity label', () => {
  const labelledGroups: SettingsNavGroupResolved[] = SETTINGS_NAV_GROUPS_WEB.map((group) => ({
    ...group,
    items: group.items.map((item) =>
      item.key === 'plugins' ? { ...item, maturityLabel: 'Beta' } : item,
    ),
  }));

  it('shows the label as a pill on the row the surface marked, and nowhere else', () => {
    renderModal({ navGroups: labelledGroups });
    const nav = screen.getByRole('navigation', { name: 'Settings navigation' });

    const plugins = within(nav).getByRole('button', { name: 'Plugins' });
    expect(within(plugins).getByTestId(NAV_MATURITY_LABEL_TESTID).textContent).toBe('Beta');
    expect(within(nav).getAllByTestId(NAV_MATURITY_LABEL_TESTID)).toHaveLength(1);
  });

  it('keeps the row name and reads the label as its description', () => {
    renderModal({ navGroups: labelledGroups });
    const nav = screen.getByRole('navigation', { name: 'Settings navigation' });

    const plugins = within(nav).getByRole('button', { name: 'Plugins' });
    const describedBy = plugins.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(describedBy)?.textContent).toBe('Beta');
    expect(
      within(nav).getByRole('button', { name: 'Connectors' }).getAttribute('aria-describedby'),
    ).toBeNull();
  });

  it('lets the pill wrap under the label instead of squeezing the label to an ellipsis', () => {
    renderModal({ navGroups: labelledGroups });
    const nav = screen.getByRole('navigation', { name: 'Settings navigation' });

    const plugins = within(nav).getByRole('button', { name: 'Plugins' });
    const pill = within(plugins).getByTestId(NAV_MATURITY_LABEL_TESTID);
    const label = within(plugins).getByText('Plugins');

    expect(pill.parentElement).toBe(label.parentElement);
    expect(pill.parentElement?.classList.contains('flex-wrap')).toBe(true);
    expect(pill.classList.contains('shrink-0')).toBe(true);
  });

  it('shows no pill when the surface sets no label', () => {
    renderModal();
    const nav = screen.getByRole('navigation', { name: 'Settings navigation' });
    expect(within(nav).queryByTestId(NAV_MATURITY_LABEL_TESTID)).toBeNull();
  });
});

describe('Connectors pane (table)', () => {
  it('keeps the primary table limited to connected or genuinely connectable rows', () => {
    renderModal();
    expect(screen.getByRole('columnheader', { name: 'Connector' })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Type' })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Status' })).toBeTruthy();

    const table = screen.getByRole('table');
    expect(within(table).getByText('Connected')).toBeTruthy();
    // Preview-only rows stay in Browse rather than flooding the operational
    // table with dead actions.
    expect(screen.queryByText('Notion')).toBeNull();
    expect(screen.queryByText('Stripe')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Connect / })).toBeNull();

    // Local-only (exclusive) connectors never render on this surface.
    expect(screen.queryByText('Local Filesystem')).toBeNull();
  });

  it('filters rows via the All | Connected | Not connected tabs', () => {
    renderModal();
    fireEvent.click(screen.getByRole('tab', { name: /^Connected/ }));
    expect(screen.getByText('GitHub')).toBeTruthy();
    expect(screen.queryByText('Notion')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: /^Not connected/ }));
    expect(screen.queryByText('GitHub')).toBeNull();
    expect(screen.getByText('No connectors match your filters.')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: /^All/ }));
    expect(screen.getByText('GitHub')).toBeTruthy();
  });

  it('keeps the tab count legible when the selected tab inverts its colours', () => {
    renderModal();

    for (const name of [/^All/, /^Connected/, /^Not connected/]) {
      fireEvent.click(screen.getByRole('tab', { name }));
      const selected = screen.getByRole('tab', { name });
      const count = within(selected).getByText(/^\d+$/);
      // The selected tab paints bg-foreground/text-background, so any colour
      // the count sets for itself survives the inversion and lands dark-on-dark.
      expect(selected.className).toContain('bg-foreground');
      expect(count.className).not.toMatch(/(^|\s)text-/);
    }
  });

  it('filters rows via search', () => {
    renderModal();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search connectors' }), {
      target: { value: 'github' },
    });
    expect(screen.getByText('GitHub')).toBeTruthy();
  });

  it('promotes a real custom-MCP connection action when no connector is ready', () => {
    renderModal(
      {},
      {
        connectedConnectors: [],
        addCustomConnector: vi.fn(),
      },
    );

    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByText('Notion')).toBeNull();
    expect(screen.getByText('Connect your first tool')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Connect remote MCP server' }));
    expect(screen.getByText('Add custom connector')).toBeTruthy();
  });

  it('opens an in-place detail view with real metadata and Disconnect for connected rows', async () => {
    const disconnectConnector = vi.fn();
    renderModal({}, { disconnectConnector });
    fireEvent.click(screen.getByRole('button', { name: 'GitHub' }));

    // Detail view: back affordance, description, details from the catalog.
    expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();
    expect(screen.getByText('Repos and pull requests.')).toBeTruthy();
    expect(screen.getByText('Authentication')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    fireEvent.click(
      within(screen.getByRole('alertdialog', { name: 'Disconnect GitHub?' })).getByRole('button', {
        name: 'Disconnect',
      }),
    );
    await waitFor(() => expect(disconnectConnector).toHaveBeenCalledWith('github'));

    // Back returns to the table.
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('columnheader', { name: 'Connector' })).toBeTruthy();
  });

  it('does not make the entire connector table row a mouse-only control', () => {
    renderModal();
    const githubRow = screen.getByRole('button', { name: 'GitHub' }).closest('tr');
    expect(githubRow).toBeTruthy();

    // "Developer" renders twice in this row: the mobile-only inline category
    // (sm:hidden) and the desktop-only category column (hidden sm:table-cell)
    // added when the Type column moved under the name below sm.
    fireEvent.click(within(githubRow!).getAllByText('Developer')[0]!);
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
  });

  it('announces connector loading and errors', () => {
    const first = renderModal({}, { connectorsLoading: true });
    expect(screen.getByRole('status').textContent).toContain('Loading connectors…');

    first.unmount();
    renderModal({}, { connectorsLoading: false, connectorsError: 'Directory unavailable.' });
    expect(screen.getByRole('alert').textContent).toContain('Directory unavailable.');
  });

  it('renders a scoped connectorsNotice alongside the table instead of replacing it', () => {
    renderModal(
      {},
      { connectorsLoading: false, connectorsNotice: 'One source could not be loaded.' },
    );

    expect(screen.getByRole('columnheader', { name: 'Connector' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('One source could not be loaded.');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('renders a Connect button ONLY when the surface can actually connect, surfacing failures inline', async () => {
    const connectConnector = vi.fn().mockRejectedValue(new Error('OAuth flow failed.'));
    renderModal(
      {},
      {
        connectConnector,
        connectors: [
          {
            ...adapter.connectors![1]!,
            canConnect: true,
            statusLabel: undefined,
          },
        ],
        connectedConnectors: [],
      },
    );
    const connectBtn = screen.getByRole('button', { name: 'Connect Notion' });
    fireEvent.click(connectBtn);
    await waitFor(() => expect(connectConnector).toHaveBeenCalledWith('notion'));
    expect(await screen.findByText('OAuth flow failed.')).toBeTruthy();
  });

  it('renders the surface-supplied per-scope permission list in the connector detail view', () => {
    renderModal({
      renderConnectorScopes: (connectorId) => <div>Scopes for {connectorId}</div>,
    });
    fireEvent.click(screen.getByRole('button', { name: 'GitHub' }));
    expect(screen.getByText('Scopes for github')).toBeTruthy();
  });

  it('renders no scope list when the surface supplies none', () => {
    renderModal();
    fireEvent.click(screen.getByRole('button', { name: 'GitHub' }));
    expect(screen.queryByText(/Scopes for/)).toBeNull();
  });

  it('opens the custom-connector docs without tearing down the settings modal', () => {
    renderModal();
    fireEvent.click(screen.getByRole('button', { name: /^Add$/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Add custom connector' }));

    const learnMore = screen.getByRole('link', { name: 'Learn more' });
    expect(learnMore.getAttribute('target')).toBe('_blank');
    expect(learnMore.getAttribute('rel')).toContain('noreferrer');
  });

  // CONNECTOR-FORM-PASSWORD-AUTOFILL-01
  it('opts the custom-connector fields out of password-manager autofill', () => {
    renderModal({}, { addCustomConnector: vi.fn(), customConnectorAuthTokenSupported: true });

    fireEvent.click(screen.getByRole('button', { name: /^Add$/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Add custom connector' }));

    const nameInput = screen.getByPlaceholderText('My connector');
    const tokenInput = screen.getByPlaceholderText('Token is encrypted before storage');

    // A bare text input followed by a password input is the login-form shape
    // that made Chrome fill the account email + saved ACCOUNT PASSWORD here.
    expect(nameInput.getAttribute('autocomplete')).toBe('off');
    // `off` is ignored by managers on login-shaped forms; `new-password` is not.
    expect(tokenInput.getAttribute('autocomplete')).toBe('new-password');

    for (const el of [nameInput, tokenInput]) {
      expect(el.hasAttribute('data-1p-ignore')).toBe(true);
      expect(el.getAttribute('data-lpignore')).toBe('true');
      expect(el.hasAttribute('data-bwignore')).toBe(true);
      // Neither field may look like a username/password slot to a manager.
      expect(el.getAttribute('name')).not.toMatch(/user|email|login|^password$/i);
    }
  });

  it('Add custom connector can securely forward an optional bearer token and surfaces errors', async () => {
    const addCustomConnector = vi
      .fn()
      .mockRejectedValue(new Error('Custom connectors are not yet supported on web.'));
    renderModal(
      {},
      {
        addCustomConnector,
        customConnectorAuthTokenSupported: true,
      },
    );

    fireEvent.click(screen.getByRole('button', { name: /^Add$/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Add custom connector' }));

    expect(screen.getByText('Add custom connector')).toBeTruthy();
    expect(screen.getByText('Beta')).toBeTruthy();
    expect(screen.getByText(/Only use connectors you trust/)).toBeTruthy();

    // Add stays disabled until name + a valid https URL are supplied.
    const addBtn = screen.getByRole('button', { name: 'Add' });
    expect(addBtn).toHaveProperty('disabled', true);
    fireEvent.change(screen.getByPlaceholderText('My connector'), {
      target: { value: 'My MCP' },
    });
    fireEvent.change(screen.getByPlaceholderText('https://example.com/mcp'), {
      target: { value: 'http://insecure.example' },
    });
    expect(screen.getByText('Enter a valid https:// URL.')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('https://example.com/mcp'), {
      target: { value: 'https://mcp.example.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('Token is encrypted before storage'), {
      target: { value: 'secret-token' },
    });
    expect(addBtn).toHaveProperty('disabled', false);

    fireEvent.click(addBtn);
    await waitFor(() =>
      expect(addCustomConnector).toHaveBeenCalledWith({
        name: 'My MCP',
        url: 'https://mcp.example.com',
        authToken: 'secret-token',
      }),
    );
    expect(await screen.findByText('Custom connectors are not yet supported on web.')).toBeTruthy();
    expect(screen.getByText('Add custom connector')).toBeTruthy();
  });

  it('prefills name/url/token from a pasted JSON config, then submits through the normal Add flow', async () => {
    const addCustomConnector = vi.fn().mockResolvedValue(undefined);
    renderModal(
      {},
      {
        addCustomConnector,
        customConnectorAuthTokenSupported: true,
      },
    );

    fireEvent.click(screen.getByRole('button', { name: /^Add$/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Add custom connector' }));

    const addBtn = screen.getByRole('button', { name: 'Add' });
    expect(addBtn).toHaveProperty('disabled', true);

    fireEvent.change(screen.getByLabelText('MCP server JSON config'), {
      target: {
        value: JSON.stringify({
          mcpServers: {
            linear: {
              url: 'https://mcp.linear.app/mcp',
              headers: { Authorization: 'Bearer secret-token', 'X-Custom': 'dropped' },
            },
          },
        }),
      },
    });
    fireEvent.click(screen.getByRole('button', { name: /parse & fill in fields below/i }));

    expect(screen.getByPlaceholderText('My connector')).toHaveProperty('value', 'linear');
    expect(screen.getByPlaceholderText('https://example.com/mcp')).toHaveProperty(
      'value',
      'https://mcp.linear.app/mcp',
    );
    expect(screen.getByPlaceholderText('Token is encrypted before storage')).toHaveProperty(
      'value',
      'secret-token',
    );
    // A header this product cannot store is surfaced, not silently dropped.
    expect(screen.getByText(/X-Custom.*will not be saved/i)).toBeTruthy();
    expect(addBtn).toHaveProperty('disabled', false);

    fireEvent.click(addBtn);
    await waitFor(() =>
      expect(addCustomConnector).toHaveBeenCalledWith({
        name: 'linear',
        url: 'https://mcp.linear.app/mcp',
        authToken: 'secret-token',
      }),
    );
  });

  it('shows the parser-specific error for malformed JSON instead of a generic message', async () => {
    renderModal({}, { addCustomConnector: vi.fn(), customConnectorAuthTokenSupported: true });

    fireEvent.click(screen.getByRole('button', { name: /^Add$/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Add custom connector' }));

    fireEvent.change(screen.getByLabelText('MCP server JSON config'), {
      target: { value: '{not json' },
    });
    fireEvent.click(screen.getByRole('button', { name: /parse & fill in fields below/i }));

    expect(screen.getByText('That is not valid JSON.')).toBeTruthy();
  });

  it('labels a custom_mcp connector Unverified in the table, its detail card, and the add form', () => {
    const customConnector = {
      id: 'my-mcp',
      name: 'My MCP',
      description: 'A user-added remote server.',
      category: 'Custom',
      authType: 'custom_mcp',
      actionCount: 0,
      phase: 1,
      iconBg: 'from-slate-500 to-slate-700',
      iconText: 'MC',
      canConnect: true,
    };
    renderModal(
      {},
      { connectors: [...(adapter.connectors ?? []), customConnector], addCustomConnector: vi.fn() },
    );

    const row = screen.getByRole('button', { name: 'My MCP' }).closest('tr') as HTMLElement;
    expect(within(row).getByText('Unverified')).toBeTruthy();

    fireEvent.click(within(row).getByRole('button', { name: 'My MCP' }));
    expect(screen.getAllByText('Unverified').length).toBeGreaterThan(0);
    expect(
      screen.getByText(
        /Added by URL, not reviewed\. It can read what you send and send instructions back\./,
      ),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(screen.getByRole('button', { name: /^Add$/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Add custom connector' }));
    expect(
      screen.getByText(
        /Added by URL, not reviewed\. It can read what you send and send instructions back\./,
      ),
    ).toBeTruthy();
  });
});

describe('Skills pane (table)', () => {
  it('renders a Skill/Author table with honest author labels', () => {
    renderModal({ activeSection: 'skills' });
    expect(screen.getByText('Instructions for specific tasks. Use one with / or @.')).toBeTruthy();
    expect(screen.queryByText(/Desktop app|\.agiworkforce\/skills/)).toBeNull();
    expect(screen.getByRole('columnheader', { name: 'Skill' })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Author' })).toBeTruthy();
    expect(screen.getByText('humanizer')).toBeTruthy();
    expect(screen.getByText('You')).toBeTruthy(); // personal source
    expect(screen.getByText('AGI')).toBeTruthy(); // bundled source
    expect(screen.queryByRole('button', { name: /^Add$/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Browse' })).toBeNull();
  });
});

describe('Plugins pane (table)', () => {
  it('shows the honest empty state and no Add dropdown when no capabilities exist', () => {
    renderModal({ activeSection: 'plugins' });
    expect(
      screen.getByText(
        'No plugins installed. Browse the directory to add an available Web plugin.',
      ),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Add$/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Browse' })).toBeNull();
  });

  it('renders plugin rows with optional columns only when real data exists, and gates Add items on capabilities', () => {
    renderModal(
      { activeSection: 'plugins' },
      {
        plugins: [
          {
            id: 'p1',
            name: 'Docs Pack',
            description: 'Document tooling',
            enabled: true,
            author: 'AGI',
            skillCount: 4,
            updatedAt: '2026-07-01T00:00:00.000Z',
          },
        ],
        onAddPluginMarketplace: vi.fn(),
        onUploadPlugin: vi.fn(),
      },
    );
    expect(screen.getByRole('columnheader', { name: 'Plugin' })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Author' })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Skills' })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Last updated' })).toBeTruthy();
    expect(screen.getByText('Docs Pack')).toBeTruthy();
    expect(screen.getByRole('table').className).toContain('table-fixed');

    fireEvent.click(screen.getByRole('button', { name: /^Add$/ }));
    expect(screen.getByRole('menuitem', { name: 'Add marketplace' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Upload plugin' })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: /Create/ })).toBeNull();
  });
});

describe('Customize panels render the directory', () => {
  const directoryAdapter = {
    sections: ['skills'] as const,
    skills: {
      installable: true,
      entries: [
        { id: 'humanizer', name: 'humanizer', slashName: true, description: 'Rewrites text' },
      ],
      sortOptions: ['name'] as const,
    },
  };

  it('replaces the skills table with the directory panel when an adapter is supplied', () => {
    renderModal({ activeSection: 'skills', directoryAdapter });
    expect(screen.getByPlaceholderText('Search skills')).toBeTruthy();
    expect(screen.getByRole('button', { name: '/humanizer' })).toBeTruthy();
    expect(screen.queryByRole('columnheader', { name: 'Skill' })).toBeNull();
  });

  it('keeps the legacy table when no directory adapter is supplied', () => {
    renderModal({ activeSection: 'skills' });
    expect(screen.getByRole('columnheader', { name: 'Skill' })).toBeTruthy();
    expect(screen.queryByPlaceholderText('Search skills')).toBeNull();
  });

  it('leaves a section the adapter does not serve on its legacy panel', () => {
    renderModal({ activeSection: 'connectors', directoryAdapter });
    expect(screen.queryByPlaceholderText('Search connectors')).toBeNull();
  });

  const connectorsDirectory = {
    sections: ['connectors'] as const,
    connectors: { entries: [], sortOptions: ['name'] as const },
  };

  it('offers Browse connectors and Add custom connector under one Add menu', () => {
    renderModal(
      { activeSection: 'connectors', directoryAdapter: connectorsDirectory },
      { addCustomConnector: vi.fn() },
    );

    fireEvent.click(screen.getByRole('button', { name: /^Add$/ }));
    expect(screen.getByRole('menuitem', { name: 'Browse connectors' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Add custom connector' })).toBeTruthy();
  });

  it('shows no Add menu when the surface cannot create a custom connector', () => {
    renderModal(
      { activeSection: 'connectors', directoryAdapter: connectorsDirectory },
      { addCustomConnector: undefined },
    );

    expect(screen.getByPlaceholderText('Search connectors')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Add$/ })).toBeNull();
  });

  it('opens the custom connector form from the Add menu and reports it', () => {
    const onCustomConnectorOpenChange = vi.fn();
    renderModal(
      {
        activeSection: 'connectors',
        directoryAdapter: connectorsDirectory,
        onCustomConnectorOpenChange,
      },
      { addCustomConnector: vi.fn() },
    );

    fireEvent.click(screen.getByRole('button', { name: /^Add$/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Add custom connector' }));

    expect(onCustomConnectorOpenChange).toHaveBeenCalledWith(true);
    expect(screen.queryByPlaceholderText('Search connectors')).toBeNull();
  });

  /**
   * Radix dismisses the dialog from its own document-level Escape listener,
   * registered when the dialog mounted and so ahead of any menu's. Without
   * keepOpenForMenuEscape, Escape over an open menu tore the whole of Settings
   * down and the menu was never the thing that closed.
   */
  it('closes an open menu on Escape and the dialog only on the next one', () => {
    const { onClose } = renderModal(
      { activeSection: 'connectors', directoryAdapter: connectorsDirectory },
      { addCustomConnector: vi.fn() },
    );

    fireEvent.click(screen.getByRole('button', { name: /^Add$/ }));
    expect(screen.getByRole('menuitem', { name: 'Browse connectors' })).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menuitem', { name: 'Browse connectors' })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  it('opens the custom connector form straight from a link', () => {
    renderModal(
      {
        activeSection: 'connectors',
        directoryAdapter: connectorsDirectory,
        openCustomConnector: true,
      },
      { addCustomConnector: vi.fn() },
    );

    expect(screen.queryByPlaceholderText('Search connectors')).toBeNull();
    expect(screen.getByRole('heading', { name: /Add custom connector/ })).toBeTruthy();
  });

  it('reports the form closing so the link can stop naming it', () => {
    const onCustomConnectorOpenChange = vi.fn();
    renderModal(
      {
        activeSection: 'connectors',
        directoryAdapter: connectorsDirectory,
        openCustomConnector: true,
        onCustomConnectorOpenChange,
      },
      { addCustomConnector: vi.fn() },
    );

    fireEvent.click(screen.getByRole('button', { name: /back/i }));

    expect(onCustomConnectorOpenChange).toHaveBeenCalledWith(false);
    expect(screen.getByPlaceholderText('Search connectors')).toBeTruthy();
  });

  it('renders the directory for a section the adapter does serve', () => {
    renderModal({
      activeSection: 'plugins',
      directoryAdapter: {
        ...directoryAdapter,
        sections: ['skills', 'plugins'] as const,
        plugins: { entries: [], sortOptions: ['name'] as const },
      },
    });
    expect(screen.getByPlaceholderText('Search plugins')).toBeTruthy();
  });
});

describe('SettingsModal on a phone', () => {
  function stubPointer(coarse: boolean) {
    vi.mocked(window.matchMedia).mockImplementation(
      (query: string) =>
        ({
          matches: coarse && query === '(pointer: coarse)',
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        }) as MediaQueryList,
    );
  }

  afterEach(() => {
    stubPointer(false);
  });

  it('opens without focusing the search field on a touch screen, so no keyboard covers the page', async () => {
    stubPointer(true);
    renderModal({ activeSection: 'general' });
    const dialog = screen.getByRole('dialog', { name: 'Settings' });

    await waitFor(() => expect(document.activeElement).toBe(dialog));
    expect(document.activeElement).not.toBe(
      screen.getByRole('searchbox', { name: 'Search settings' }),
    );
  });

  it('still moves focus into the dialog with a mouse and keyboard', async () => {
    stubPointer(false);
    renderModal({ activeSection: 'general' });
    const dialog = screen.getByRole('dialog', { name: 'Settings' });

    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    expect(document.activeElement).not.toBe(dialog);
  });

  it('fills the whole phone screen and keeps the desktop frame from md up', () => {
    renderModal();
    const classes = screen.getByRole('dialog', { name: 'Settings' }).className.split(/\s+/);

    expect(classes).toContain('h-[100dvh]');
    expect(classes).toContain('cramped:max-h-none');
    expect(classes).toContain('roomy:h-[min(90vh,800px)]');
    expect(classes).toContain('roomy:rounded-xl');
  });

  it('puts the title and a 44px close button in one 48px row on phones', () => {
    renderModal();
    const title = screen.getByRole('heading', { name: 'Settings' });
    const close = screen.getByRole('button', { name: 'Close settings' });
    const titleClasses = title.className.split(/\s+/);
    const closeClasses = close.className.split(/\s+/);

    expect(titleClasses).toEqual(expect.arrayContaining(['cramped:h-12', 'cramped:items-center']));
    expect(closeClasses).toEqual(
      expect.arrayContaining(['h-8', 'w-8', 'cramped:h-11', 'cramped:w-11', 'cramped:top-0.5']),
    );
    expect(screen.getAllByRole('button', { name: 'Close settings' })).toHaveLength(1);
  });

  it('grows the hit area of every control in the window, never the track of a switch', () => {
    renderModal();
    const dialog = screen.getByRole('dialog', { name: 'Settings' });
    const classes = dialog.className.split(/\s+/);

    expect(dialog.hasAttribute('data-touch-area')).toBe(true);
    expect(classes.some((name) => /\[role=switch\].*:(min-)?[hw]-/.test(name))).toBe(false);
  });

  it('centres the active entry in the strip when the strip scrolls sideways', () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    const props = {
      open: true,
      onClose: vi.fn(),
      onSectionChange: vi.fn(),
      sectionContent: {},
      navGroups: SETTINGS_NAV_GROUPS_WEB,
      adapter,
    };
    const { rerender } = render(<SettingsModal {...props} activeSection="general" />);
    const strip = screen.getByTestId('settings-nav-scroll-region');
    Object.defineProperty(strip, 'scrollWidth', { configurable: true, value: 1200 });
    Object.defineProperty(strip, 'clientWidth', { configurable: true, value: 390 });
    strip.scrollLeft = 0;
    strip.getBoundingClientRect = () => ({ left: 0, width: 390 }) as DOMRect;
    const billing = within(strip).getByRole('button', { name: /Billing/ });
    billing.getBoundingClientRect = () => ({ left: 600, width: 90 }) as DOMRect;
    scrollIntoView.mockClear();

    rerender(<SettingsModal {...props} activeSection="billing" />);

    expect(strip.scrollLeft).toBe(600 - (390 - 90) / 2);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it('reveals the active entry when the settings strip narrows', () => {
    const callbacks = new Map<Element, () => void>();
    vi.stubGlobal(
      'ResizeObserver',
      class ResizeObserver {
        constructor(private readonly callback: () => void) {}
        observe(node: Element) {
          callbacks.set(node, this.callback);
        }
        disconnect() {}
      },
    );
    try {
      const { unmount } = renderModal({
        activeSection: 'plugins',
        navGroups: SETTINGS_NAV_GROUPS_WEB,
      });
      const strip = screen.getByTestId('settings-nav-scroll-region');
      Object.defineProperty(strip, 'scrollWidth', { configurable: true, value: 1200 });
      Object.defineProperty(strip, 'clientWidth', { configurable: true, value: 320 });
      strip.getBoundingClientRect = () => ({ left: 0, width: 320 }) as DOMRect;
      const plugins = within(strip).getByRole('button', { name: /Plugins/ });
      plugins.getBoundingClientRect = () => ({ left: 850, width: 105 }) as DOMRect;

      act(() => callbacks.get(strip)?.());

      expect(strip.scrollLeft).toBe(850 - (320 - 105) / 2);
      unmount();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('SettingsModal size', () => {
  const dialog = () => screen.getByRole('dialog');
  const pane = () => document.getElementById('settings-pane')!.firstElementChild as HTMLElement;

  it('keeps the default width and content column unchanged', () => {
    renderModal({ activeSection: 'general', sectionContent: { general: <p>General</p> } });
    expect(dialog().className).toContain('roomy:w-[min(96vw,860px)]');
    expect(dialog().className).not.toContain('1024px');
    expect(pane().className).toBe('mx-auto w-full pt-10 roomy:pt-0 max-w-[672px]');
  });

  it('gives the wide size a 1024 px dialog and a 736 px content column', () => {
    renderModal({
      size: 'wide',
      activeSection: 'general',
      sectionContent: { general: <p>General</p> },
    });
    expect(dialog().className).toContain('roomy:w-[min(96vw,1024px)]');
    expect(dialog().className).not.toContain('860px');
    expect(pane().className).toBe('mx-auto w-full pt-10 roomy:pt-0 max-w-[736px]');
  });
});

describe('a bar pinned at the top of a settings pane', () => {
  it('reaches the edge of the scrolling pane, which has no space of its own above the content', () => {
    renderModal({ activeSection: 'general', sectionContent: { general: <p>General</p> } });
    const scroller = document.getElementById('settings-pane')!;
    expect(scroller.className).toContain('overflow-y-auto');
    expect(scroller.className).not.toMatch(/(?:^|[\s:])(?:p|py|pt)-/);
    expect(scroller.firstElementChild?.className).toContain('pt-10 roomy:pt-0');
  });
});

describe('SettingsModal custom connector section', () => {
  const directoryAdapter = { sections: ['connectors', 'plugins'] } as const;

  it('opens the custom connector form on the connectors section by default', () => {
    renderModal(
      { activeSection: 'connectors', directoryAdapter, openCustomConnector: true },
      { addCustomConnector: vi.fn() },
    );
    expect(screen.getByRole('button', { name: /back/i })).toBeTruthy();
  });

  it('opens the form on the section a surface names, and not on the one it does not', () => {
    const { unmount } = renderModal(
      {
        activeSection: 'plugins',
        directoryAdapter,
        openCustomConnector: true,
        customConnectorSection: 'plugins',
        sectionContent: { plugins: <p>Plugins pane</p> },
      },
      { addCustomConnector: vi.fn() },
    );
    expect(screen.getByRole('button', { name: /back/i })).toBeTruthy();
    expect(screen.queryByText('Plugins pane')).toBeNull();
    unmount();

    renderModal(
      {
        activeSection: 'plugins',
        directoryAdapter,
        openCustomConnector: true,
        sectionContent: { plugins: <p>Plugins pane</p> },
      },
      { addCustomConnector: vi.fn() },
    );
    expect(screen.getByText('Plugins pane')).toBeTruthy();
  });
});

describe('SettingsModal nav footer', () => {
  it('renders nothing under the rail by default', () => {
    renderModal({ activeSection: 'general', sectionContent: { general: <p>General</p> } });
    expect(screen.queryByTestId('settings-nav-footer')).toBeNull();
  });

  it('renders a surface control under the rail, inside the navigation, after the scrolling list', () => {
    renderModal({
      activeSection: 'general',
      sectionContent: { general: <p>General</p> },
      navFooter: <button type="button">Help</button>,
    });
    const nav = screen.getByRole('navigation', { name: 'Settings navigation' });
    const footer = within(nav).getByTestId('settings-nav-footer');
    expect(within(footer).getByRole('button', { name: 'Help' })).toBeTruthy();
    const list = within(nav).getByTestId('settings-nav-scroll-region');
    expect(list.compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('SettingsModal hidden group names', () => {
  const groups: SettingsNavGroupResolved[] = [
    {
      label: 'Account and billing',
      labelHidden: true,
      items: [{ key: 'account', label: 'Account', icon: Settings2 }],
    },
    { label: 'Settings', items: [{ key: 'general', label: 'General', icon: Settings2 }] },
  ];

  it('keeps a hidden name for assistive technology and does not print the other', () => {
    renderModal({
      activeSection: 'general',
      navGroups: groups,
      sectionContent: { general: <p>General</p>, account: <p>Account</p> },
    });
    const labels = screen.getAllByTestId('settings-nav-group-label');
    expect(labels.map((label) => label.textContent)).toEqual(['Account and billing', 'Settings']);
    expect(labels[0]?.className).toContain('sr-only');
    expect(labels[1]?.className).not.toContain('sr-only');
  });

  it('sets groups with unprinted names apart by more than the gap between entries, wide or narrow', () => {
    renderModal({
      activeSection: 'general',
      navGroups: groups,
      sectionContent: { general: <p>General</p>, account: <p>Account</p> },
    });
    const outer = screen.getByTestId('settings-nav-groups');
    expect(outer.className).toContain('gap-4');
    expect(outer.className).toContain('roomy:gap-3');
    expect(outer.className).not.toMatch(/(^| )gap-1( |$)/);
    expect(outer.className).not.toMatch(/border/);
  });

  it('keeps the plain gap when every group prints its name', () => {
    renderModal({
      activeSection: 'general',
      navGroups: [
        { label: 'One', items: [{ key: 'general', label: 'General', icon: Settings2 }] },
        { label: 'Two', items: [{ key: 'account', label: 'Account', icon: Settings2 }] },
      ],
      sectionContent: { general: <p>General</p> },
    });
    expect(screen.getByTestId('settings-nav-groups').className).toContain('gap-1');
  });
});
