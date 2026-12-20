import { useRef } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { baseInitOptions } from '@agiworkforce/i18n';
import {
  billingPlanCapabilityPlanLabels,
  interactionMode,
  PRODUCT_NAMES,
} from '@agiworkforce/types';

import { ComposerPlusMenu, type ComposerPlusMenuProps } from './ComposerPlusMenu';
import { invalidatePalettePlugins } from '@features/chat/services/palette-plugin-catalog';
import { useStyleStore } from '@features/chat/stores/style-store';

type TypesModule = typeof import('@agiworkforce/types');

const connectorRelease = vi.hoisted(() => ({ released: true, selective: false }));
vi.mock('@agiworkforce/types', async (importOriginal) => {
  const original = await importOriginal<TypesModule>();
  return {
    ...original,
    connectorsReleased: () => connectorRelease.released,
    connectorReleased: (id: unknown) =>
      connectorRelease.released || (connectorRelease.selective && original.connectorReleased(id)),
    hasReleasedConnectors: () =>
      connectorRelease.released || (connectorRelease.selective && original.hasReleasedConnectors()),
  };
});

const TRIGGER_LABEL = 'Open composer menu';

function baseProps(): Omit<ComposerPlusMenuProps, 'anchorRef' | 'contentRef'> {
  return {
    open: true,
    onRequestClose: vi.fn(),
    closeMenu: vi.fn(),
    workPalette: false,
    onAddFiles: vi.fn(),
    onAttachLibraryFile: vi.fn(),
    mediaModeActive: false,
    attachmentsUnavailable: false,
    mediaModeNoun: 'Image',
    billingPolicyReady: true,
    billingPolicyError: false,
    mediaAvailabilityStatus: 'ready',
    hostCanGenerateImage: true,
    imageModelsAvailable: true,
    canUseImageGeneration: true,
    imageMode: false,
    onCreateImage: vi.fn(),
    hostCanGenerateVideo: false,
    videoModelsAvailable: false,
    canUseVideoGeneration: false,
    videoMode: false,
    onCreateVideo: vi.fn(),
    showLocalFolderRow: false,
    showDesktopActionRows: false,
    isReadingClipboard: false,
    onAttachClipboard: vi.fn(),
    onRunLocalCommand: vi.fn(),
    onUseBrowser: vi.fn(),
    deviceStepsEnabled: true,
    onToggleDeviceSteps: vi.fn(),
    onAttachFromLocalFolder: vi.fn(),
    showWorkingFolderRow: false,
    canPickFolder: false,
    folderName: null,
    onPickFolder: vi.fn(),
    onClearFolder: vi.fn(),
    selectedSkillName: null,
    onOpenSettings: vi.fn(),
    connectorsSubmenuOpen: false,
    onToggleConnectorsSubmenu: vi.fn(),
    connectorsLoading: false,
    connectors: [
      {
        id: 'gmail',
        label: 'Gmail',
        name: 'Gmail',
        iconBg: 'from-red-500 to-red-600',
        iconText: 'G',
        description: 'email search, reading, sending, and drafts',
      },
      {
        id: 'notion',
        label: 'Notion',
        name: 'Notion',
        iconBg: 'from-neutral-500 to-neutral-600',
        iconText: 'N',
        description: 'page and database reads and writes',
      },
    ],
    disabledConnectorIds: [],
    onSetConnectorEnabled: vi.fn(),
    webSearchEnabled: true,
    showScopeRow: false,
    scopeOpen: false,
    scopeDisabled: false,
    onToggleScope: vi.fn(),
    runAsTask: null,
    onToggleRunAsTask: vi.fn(),
    researchEnabled: false,
    researchDisabled: false,
    onToggleResearch: vi.fn(),
    codeExecutionEnabled: false,
    codeExecutionDisabled: false,
    onToggleCodeExecution: vi.fn(),
    officeOutputFormat: null,
    officeCreationDisabled: false,
    onSelectOfficeOutput: vi.fn(),
    memoryEnabled: true,
    memoryDisabled: false,
    onToggleMemory: vi.fn(),
    showTemporaryChat: false,
    temporaryChatSaving: false,
    isIncognito: false,
    canToggleIncognito: true,
    onToggleIncognito: vi.fn(),
    canEndTemporaryChat: false,
    onEndTemporaryChat: vi.fn(),
    skills: [
      { name: 'brand-voice', description: 'Rewrite copy in the house voice', source: 'personal' },
      { name: 'sql-review', description: 'Review a query plan', source: 'personal' },
      { name: 'ads', description: 'Plan a paid campaign', source: 'bundled' },
    ],
    onSelectSkill: vi.fn(),
    folders: [
      { id: 'proj-1', name: 'Website Redesign' },
      { id: 'proj-2', name: 'Pricing Study' },
    ],
    onSelectFolder: vi.fn(),
  };
}

function Harness(props: Omit<ComposerPlusMenuProps, 'anchorRef' | 'contentRef'>) {
  const anchorRef = useRef<HTMLButtonElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  return (
    <>
      <button type="button" ref={anchorRef}>
        {TRIGGER_LABEL}
      </button>
      <ComposerPlusMenu {...props} anchorRef={anchorRef} contentRef={contentRef} />
    </>
  );
}

function renderMenu(
  overrides: Partial<ComposerPlusMenuProps> = {},
  { expandMore = true }: { expandMore?: boolean } = {},
) {
  const props = { ...baseProps(), ...overrides };
  const instance = createInstance();
  void instance.use(initReactI18next).init({ ...baseInitOptions, lng: 'en' });
  const utils = render(
    <I18nextProvider i18n={instance}>
      <Harness {...props} />
    </I18nextProvider>,
  );
  const more = screen.queryByRole('button', { name: 'More' });
  if (expandMore && more?.getAttribute('aria-expanded') === 'false') fireEvent.click(more);
  return { ...utils, props };
}

function palette() {
  return screen.getByRole('menu', { name: `${PRODUCT_NAMES.work} tools` });
}

describe('ComposerPlusMenu, chat mode', () => {
  it('keeps the Skills, Connectors and Plugins entries and shows no search field', () => {
    renderMenu();

    expect(screen.getByRole('button', { name: 'Skills' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Connectors' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Plugins' })).toBeInTheDocument();
    expect(
      screen.queryByRole('menu', { name: `${PRODUCT_NAMES.work} tools` }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText(`Search the ${PRODUCT_NAMES.work} palette`),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Attach from local folder' }),
    ).not.toBeInTheDocument();
  });

  it('lists the rows in the design revision 2 order (D-5)', () => {
    renderMenu();
    const names = [
      /add photos/i,
      /add from library/i,
      /^connectors$/i,
      /^skills$/i,
      /^deep research$/i,
      /^create image$/i,
    ].map((name) => screen.getAllByRole('button', { name })[0]!);
    names.slice(1).forEach((row, index) => {
      expect(
        names[index]!.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });
  });

  it('opens the study surface from a Study row placed after Deep Research', () => {
    const { props } = renderMenu();

    const study = screen.getByRole('link', { name: 'Study' });
    expect(study).toHaveAttribute('href', '/chat/study');
    const research = screen.getByRole('button', { name: interactionMode('research').label });
    expect(research.compareDocumentPosition(study) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(study);
    expect(props.closeMenu).toHaveBeenCalled();
  });

  it(`keeps the Study row out of the ${PRODUCT_NAMES.work} palette`, () => {
    renderMenu({ workPalette: true });

    expect(screen.queryByRole('link', { name: 'Study' })).not.toBeInTheDocument();
  });

  it('toggles per-chat memory from its own row', () => {
    const { props } = renderMenu();

    const row = screen.getByRole('button', { name: 'Memory' });
    expect(row).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(row);
    expect(props.onToggleMemory).toHaveBeenCalledOnce();
  });

  it('keeps the first level short and opens the rest under More', () => {
    renderMenu({}, { expandMore: false });

    expect(screen.queryByRole('button', { name: 'Memory' })).toBeNull();
    const more = screen.getByRole('button', { name: 'More' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('group', { name: 'More' })).toContainElement(
      screen.getByRole('button', { name: 'Memory' }),
    );
  });

  it('disables the memory row and keeps its reason when the capability is off', () => {
    const { props } = renderMenu({
      memoryEnabled: false,
      memoryDisabled: true,
      memoryTitle: 'Turn on Memory in Settings.',
    });

    const row = screen.getByRole('button', { name: 'Memory' });
    expect(row).toBeDisabled();
    expect(row).toHaveAttribute('aria-pressed', 'false');
    expect(row).toHaveAttribute('title', 'Turn on Memory in Settings.');
    expect(screen.getByTestId('menu-row-reason')).toHaveTextContent('Turn on Memory in Settings.');
    fireEvent.click(row);
    expect(props.onToggleMemory).not.toHaveBeenCalled();
  });

  it('WEB-FREE-DEEP-RESEARCH-DISABLED-NO-REASON-01: offers Upgrade from Deep Research when the plan lacks it', () => {
    const onResearchUpgrade = vi.fn();
    const { props } = renderMenu({
      researchDisabled: true,
      researchTitle: 'Upgrade to use Deep Research',
      onResearchUpgrade,
    });

    const label = interactionMode('research').label;
    const row = screen.getByRole('button', { name: new RegExp(`^${label}`) });
    expect(row).toBeEnabled();
    expect(row).not.toHaveAttribute('aria-pressed');
    expect(within(row).getByText('Upgrade')).toBeInTheDocument();
    fireEvent.click(row);
    expect(onResearchUpgrade).toHaveBeenCalledTimes(1);
    expect(props.onToggleResearch).not.toHaveBeenCalled();
  });

  it('retries the plan check from Deep Research when the plan could not be verified', () => {
    const onResearchRetryPlan = vi.fn();
    const { props } = renderMenu({
      researchDisabled: true,
      researchTitle: "Couldn't verify your plan.",
      onResearchRetryPlan,
    });

    const label = interactionMode('research').label;
    const row = screen.getByRole('button', { name: new RegExp(`^${label}`) });
    expect(row).toBeEnabled();
    expect(within(row).getByText('Retry')).toBeInTheDocument();
    fireEvent.click(row);
    expect(onResearchRetryPlan).toHaveBeenCalledTimes(1);
    expect(props.onToggleResearch).not.toHaveBeenCalled();
  });

  it('prints why Deep Research is off when no upgrade answers it', () => {
    const reason = 'Deep Research is not available for this model.';
    const { props } = renderMenu({ researchDisabled: true, researchTitle: reason });

    const row = screen.getByRole('button', { name: interactionMode('research').label });
    expect(row).toBeDisabled();
    expect(screen.getByTestId('menu-row-reason')).toHaveTextContent(reason);
    fireEvent.click(row);
    expect(props.onToggleResearch).not.toHaveBeenCalled();
  });

  it('lists connected connectors only once the Connectors row is expanded', () => {
    renderMenu({ connectorsSubmenuOpen: true });

    expect(screen.getByRole('group', { name: 'Connectors' })).toBeInTheDocument();
    expect(screen.queryByRole('menu', { name: 'Connectors' })).not.toBeInTheDocument();
    const row = screen.getByRole('menuitemcheckbox', { name: 'Gmail' });
    expect(row).toBeInTheDocument();
    // The same fragment the AGI Work bar popover asserts: one row component.
    expect(row.className).toContain('items-center gap-3 rounded-lg py-2 pe-3');
    expect(screen.getByRole('menuitem', { name: 'Manage connectors' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Browse connectors' })).toBeNull();
    expect(screen.getByRole('menuitem', { name: 'Add custom connector' })).toBeInTheDocument();
  });

  it('marks the Connectors row Upgrade when the plan does not include connectors', () => {
    const { unmount } = renderMenu({ connectorsNeedUpgrade: true });
    const locked = screen.getByRole('button', { name: /^Connectors/ });
    expect(within(locked).getByText('Upgrade')).toBeInTheDocument();
    unmount();
    renderMenu();
    const open = screen.getByRole('button', { name: /^Connectors/ });
    expect(within(open).queryByText('Upgrade')).not.toBeInTheDocument();
  });

  it('lists the skills under the Skills row and selects one', () => {
    const { props } = renderMenu();

    fireEvent.click(screen.getByRole('button', { name: 'Skills' }));
    expect(screen.getByRole('group', { name: 'Skills' })).toBeInTheDocument();
    expect(screen.queryByRole('menu', { name: 'Skills' })).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'ads' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem', { name: 'brand-voice' }));

    expect(props.onSelectSkill).toHaveBeenCalledWith('brand-voice');
    expect(props.closeMenu).toHaveBeenCalled();
  });

  it('makes the Skills settings bookmarkable from the Manage skills row', () => {
    window.location.hash = '';
    const { props } = renderMenu();

    fireEvent.click(screen.getByRole('button', { name: 'Skills' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Manage skills' }));

    expect(window.location.hash).toBe('#settings/customize-skills');
    expect(props.onOpenSettings).toHaveBeenCalledWith('skills');
    expect(props.closeMenu).toHaveBeenCalled();
    window.location.hash = '';
  });

  it('lists the installed plugins with the skills they carry', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string) => {
        if (input.includes('marketplace-installations')) {
          return Promise.resolve({ ok: true, json: () => Promise.resolve({ installations: [] }) });
        }
        if (input.endsWith('/installations')) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({ installations: [{ pluginId: 'data-pack', enabled: true }] }),
          });
        }
        if (input.endsWith('/data-pack')) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                entry: {
                  id: 'data-pack',
                  name: 'Data Pack',
                  source: 'builtin',
                  publisher: { kind: 'builtin' },
                  webInstallable: true,
                  declaredSkills: ['sql-review', 'not-installed'],
                },
              }),
          });
        }
        return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({}) });
      }),
    );
    const { props } = renderMenu();

    fireEvent.click(screen.getByRole('button', { name: 'Plugins' }));
    expect(screen.getByRole('group', { name: 'Plugins' })).toBeInTheDocument();
    expect(screen.queryByRole('menu', { name: 'Plugins' })).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Data Pack' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'sql-review' }));

    expect(props.onSelectSkill).toHaveBeenCalledWith('sql-review');
    expect(screen.queryByRole('menuitem', { name: 'not-installed' })).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('makes the Plugins settings bookmarkable from the Manage plugins row', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({ ok: true, json: () => Promise.resolve({ installations: [] }) }),
      ),
    );
    window.location.hash = '';
    const { props } = renderMenu();

    fireEvent.click(screen.getByRole('button', { name: 'Plugins' }));
    expect(await screen.findByText('No plugins installed yet.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Manage plugins' }));

    expect(window.location.hash).toBe('#settings/customize-plugins');
    expect(props.onOpenSettings).toHaveBeenCalledWith('plugins');
    expect(props.closeMenu).toHaveBeenCalled();
    window.location.hash = '';
    vi.unstubAllGlobals();
  });

  it('opens connector settings from Manage connectors', () => {
    window.location.hash = '';
    const { props } = renderMenu({ connectorsSubmenuOpen: true });

    fireEvent.click(screen.getByRole('menuitem', { name: 'Manage connectors' }));

    expect(window.location.hash).toBe('#settings/customize-connectors');
    expect(props.onOpenSettings).toHaveBeenCalledWith('connectors');
    expect(props.closeMenu).toHaveBeenCalled();
    window.location.hash = '';
  });

  it('makes the settings it opens bookmarkable by setting the hash', () => {
    window.location.hash = '';
    const { props } = renderMenu({ connectorsSubmenuOpen: true });

    fireEvent.click(screen.getByRole('menuitem', { name: 'Manage connectors' }));

    expect(window.location.hash).toBe('#settings/customize-connectors');
    expect(props.onOpenSettings).toHaveBeenCalledWith('connectors');
    expect(props.closeMenu).toHaveBeenCalled();
    window.location.hash = '';
  });

  it('addresses the custom connector form itself, not the pane behind it', () => {
    window.location.hash = '';
    const { props } = renderMenu({ connectorsSubmenuOpen: true });

    fireEvent.click(screen.getByRole('menuitem', { name: 'Add custom connector' }));

    expect(window.location.hash).toBe('#settings/customize-connectors/new');
    expect(props.onOpenSettings).toHaveBeenCalledWith('connectors');
    expect(props.closeMenu).toHaveBeenCalled();
    window.location.hash = '';
  });
});

describe(`ComposerPlusMenu, ${PRODUCT_NAMES.work} palette`, () => {
  beforeEach(() => {
    invalidatePalettePlugins();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          entries: [
            { id: 'research-pack', name: 'Research Pack', description: 'Desk research routines' },
            { id: 'writing-pack', name: 'Writing Pack', description: 'Long-form drafting' },
          ],
        }),
      })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('flattens the menu into one palette with no Skills, Connectors or Plugins submenus', () => {
    renderMenu({ workPalette: true });

    const menu = palette();
    expect(within(menu).getByRole('menuitem', { name: /Add photos & files/ })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: 'Create image' })).toBeInTheDocument();
    expect(
      within(menu).getByRole('menuitem', { name: interactionMode('research').label }),
    ).toBeInTheDocument();
    expect(within(menu).queryByRole('button', { name: 'Connectors' })).not.toBeInTheDocument();
    expect(within(menu).queryByRole('button', { name: 'Plugins' })).not.toBeInTheDocument();
    expect(within(menu).queryByText('Web search')).not.toBeInTheDocument();
    expect(within(menu).queryByText('Run code')).not.toBeInTheDocument();
    expect(within(menu).queryByText('Memory')).not.toBeInTheDocument();
  });

  it('gives every connected connector a row with its capability line and its mark', () => {
    renderMenu({ workPalette: true });

    const row = screen.getByTestId('composer-palette-connector-gmail');
    expect(row).toHaveAttribute('role', 'menuitemcheckbox');
    expect(row).toHaveAttribute('aria-checked', 'true');
    expect(within(row).getByText('email search, reading, sending, and drafts')).toBeInTheDocument();
    expect(screen.getByTestId('composer-palette-connector-notion')).toBeInTheDocument();
  });

  it('reads a connector disabled for this conversation as unchecked and toggles it back on', () => {
    const { props } = renderMenu({ workPalette: true, disabledConnectorIds: ['gmail'] });

    const row = screen.getByTestId('composer-palette-connector-gmail');
    expect(row).toHaveAttribute('aria-checked', 'false');

    fireEvent.click(row);
    expect(props.onSetConnectorEnabled).toHaveBeenCalledWith('gmail', true);
  });

  it('shows a spinner while the connector list is still loading', () => {
    renderMenu({ workPalette: true, connectorsLoading: true, connectors: [] });

    expect(screen.getByRole('status', { name: 'Loading connected apps' })).toBeInTheDocument();
    expect(screen.queryByTestId('composer-palette-connector-gmail')).not.toBeInTheDocument();
  });

  it('filters the rows above the search field as the query is typed', () => {
    renderMenu({ workPalette: true });

    fireEvent.change(screen.getByLabelText(`Search the ${PRODUCT_NAMES.work} palette`), {
      target: { value: 'gmail' },
    });

    expect(screen.getByTestId('composer-palette-connector-gmail')).toBeInTheDocument();
    expect(screen.queryByTestId('composer-palette-connector-notion')).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Create image' })).not.toBeInTheDocument();
  });

  it('reaches the skill, folder and plugin catalogs from the same query', async () => {
    const { props } = renderMenu({ workPalette: true });

    fireEvent.change(screen.getByLabelText(`Search the ${PRODUCT_NAMES.work} palette`), {
      target: { value: 're' },
    });

    expect(screen.getByRole('menuitem', { name: /brand-voice/ })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Website Redesign/ })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('menuitem', { name: /Research Pack/ })).toBeInTheDocument(),
    );

    fireEvent.click(screen.getByRole('menuitem', { name: /Website Redesign/ }));
    expect(props.onSelectFolder).toHaveBeenCalledWith('proj-1');
  });

  it('sends the typed term to the plugin route once, after the debounce', async () => {
    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>;
    renderMenu({ workPalette: true });
    const field = screen.getByLabelText(`Search the ${PRODUCT_NAMES.work} palette`);

    for (const value of ['a', 'ad', 'ado', 'adob', 'adobe']) {
      fireEvent.change(field, { target: { value } });
    }

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('search=adobe');
  });

  it('asks the route again for a different term rather than filtering one page', async () => {
    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>;
    renderMenu({ workPalette: true });
    const field = screen.getByLabelText(`Search the ${PRODUCT_NAMES.work} palette`);

    fireEvent.change(field, { target: { value: 'adobe' } });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    fireEvent.change(field, { target: { value: 'figma' } });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('search=figma');
  });

  it('asks for nothing while the field is empty', async () => {
    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>;
    renderMenu({ workPalette: true });

    fireEvent.change(screen.getByLabelText(`Search the ${PRODUCT_NAMES.work} palette`), {
      target: { value: '   ' },
    });

    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sets the same hash from the palette Manage in Settings row', () => {
    window.location.hash = '';
    const { props } = renderMenu({ workPalette: true });

    fireEvent.click(screen.getByRole('menuitem', { name: 'Manage in Settings' }));

    expect(window.location.hash).toBe('#settings/customize-connectors');
    expect(props.onOpenSettings).toHaveBeenCalledWith('connectors');
    window.location.hash = '';
  });

  it('says so when nothing matches the query', async () => {
    renderMenu({ workPalette: true });

    fireEvent.change(screen.getByLabelText(`Search the ${PRODUCT_NAMES.work} palette`), {
      target: { value: 'zzzzz' },
    });

    await waitFor(() => expect(screen.getAllByText('No matches').length).toBeGreaterThan(0));
  });

  it('keeps the search field as the last item arrow navigation reaches', async () => {
    renderMenu({ workPalette: true });

    const menu = palette();
    const items = Array.from(
      menu.querySelectorAll<HTMLElement>(
        '[role="menuitem"], [role="menuitemcheckbox"], [data-composer-palette-search]',
      ),
    );
    expect(items.at(-1)).toBe(screen.getByLabelText(`Search the ${PRODUCT_NAMES.work} palette`));

    await waitFor(() => expect(document.activeElement).toBe(items[0]));

    fireEvent.keyDown(document, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(items.at(-1));
  });

  it('closes on Escape and puts focus back on the plus button', async () => {
    const { props } = renderMenu({ workPalette: true });

    await waitFor(() => expect(palette().contains(document.activeElement)).toBe(true));

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(props.onRequestClose).toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: TRIGGER_LABEL }));
  });
});

describe('ComposerPlusMenu, working folder row', () => {
  const FOLDER = 'acme-repo';
  const CLEAR = 'Clear working folder';
  const folderRow = { showWorkingFolderRow: true, canPickFolder: true, folderName: FOLDER };

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders the clear control beside the picker, never inside it', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { props } = renderMenu(folderRow);

    const clear = screen.getByRole('button', { name: CLEAR });
    const picker = screen.getByRole('button', { name: FOLDER });

    expect(clear.parentElement?.closest('button')).toBeNull();
    expect(picker).not.toHaveAccessibleName(/Clear working folder/);
    expect(
      consoleError.mock.calls.some((call) => String(call[0]).includes('cannot be a descendant of')),
    ).toBe(false);

    fireEvent.click(clear);
    expect(props.onClearFolder).toHaveBeenCalledTimes(1);
    expect(props.onPickFolder).not.toHaveBeenCalled();

    fireEvent.click(picker);
    expect(props.onPickFolder).toHaveBeenCalledTimes(1);
    expect(props.onClearFolder).toHaveBeenCalledTimes(1);
  });

  it('moves focus to the picker after clearing, so it does not fall to the page', () => {
    renderMenu(folderRow);

    const clear = screen.getByRole('button', { name: CLEAR });
    clear.focus();
    fireEvent.click(clear);

    expect(document.activeElement).toBe(screen.getByRole('button', { name: FOLDER }));
  });

  it('keeps the clear control usable when this browser cannot pick a folder', () => {
    const { props } = renderMenu({ ...folderRow, canPickFolder: false });

    expect(screen.getByRole('button', { name: new RegExp(FOLDER) })).toBeDisabled();
    const clear = screen.getByRole('button', { name: CLEAR });
    expect(clear).toBeEnabled();

    fireEvent.click(clear);
    expect(props.onClearFolder).toHaveBeenCalledTimes(1);
  });

  it('makes the clear control its own palette item that arrow keys reach', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({ entries: [] }) })),
    );
    invalidatePalettePlugins();
    renderMenu({ ...folderRow, workPalette: true });

    const menu = palette();
    await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));
    const picker = within(menu).getByRole('menuitem', { name: FOLDER });
    const clear = within(menu).getByRole('menuitem', { name: CLEAR });
    expect(clear.parentElement?.closest('[role="menuitem"]')).toBeNull();

    picker.focus();
    fireEvent.keyDown(document, { key: 'ArrowDown' });

    expect(document.activeElement).toBe(clear);
  });
});

describe('ComposerPlusMenu, image and video rows by plan', () => {
  const mediaRows = {
    hostCanGenerateVideo: true,
    videoModelsAvailable: true,
    canUseImageGeneration: false,
    canUseVideoGeneration: false,
  };

  it('shows Upgrade by itself on a plan without the capability, and offers no free or limited mark', () => {
    renderMenu(mediaRows);

    const image = screen.getByText('Create image').closest('button')!;
    expect(image).toHaveTextContent(/upgrade/i);
    expect(image).toHaveAttribute(
      'title',
      `Image generation is available on ${billingPlanCapabilityPlanLabels('image_generation')}.`,
    );
    const video = screen.getByText('Create video').closest('button')!;
    expect(video).toHaveTextContent(/upgrade/i);
    expect(video).toHaveAttribute(
      'title',
      expect.stringMatching(/^Video generation is available on /),
    );
    expect(screen.queryByText('Limited')).not.toBeInTheDocument();
    expect(screen.queryByText(/free limit/i)).not.toBeInTheDocument();
  });

  it('adds no label to a plan that includes the capability', () => {
    renderMenu({ ...mediaRows, canUseImageGeneration: true });

    const image = screen.getByText('Create image').closest('button')!;
    expect(image).not.toHaveTextContent(/upgrade|limited|checking/i);
    expect(image).not.toHaveAttribute('title');
  });
});

describe('ComposerPlusMenu, desktop host', () => {
  it('offers the local folder row on desktop and reports the choice', () => {
    const { props } = renderMenu({ showLocalFolderRow: true });

    fireEvent.click(screen.getByRole('button', { name: 'Attach from local folder' }));

    expect(props.onAttachFromLocalFolder).toHaveBeenCalledTimes(1);
  });
});

describe('ComposerPlusMenu while connectors are coming soon', () => {
  beforeEach(() => {
    connectorRelease.released = false;
  });
  afterEach(() => {
    connectorRelease.released = true;
  });

  it('shows Connectors as a disabled, locked row that opens nothing', () => {
    const { props } = renderMenu({ connectorsSubmenuOpen: true });

    const row = screen.getByRole('button', { name: 'Connectors, Coming soon' });
    expect(row).toBeDisabled();
    fireEvent.click(row);
    expect(props.onToggleConnectorsSubmenu).not.toHaveBeenCalled();
    expect(screen.queryByRole('menuitem', { name: 'Manage connectors' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('menuitem', { name: 'Add custom connector' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitemcheckbox', { name: 'Gmail' })).not.toBeInTheDocument();
  });

  it(`shows the ${PRODUCT_NAMES.work} palette a locked connectors item and no manage link`, () => {
    const { props } = renderMenu({ workPalette: true });

    const item = within(palette()).getByRole('menuitem', { name: 'Connectors, Coming soon' });
    expect(item).toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryByTestId('composer-palette-connector-gmail')).not.toBeInTheDocument();
    expect(
      within(palette()).queryByRole('menuitem', { name: 'Manage in Settings' }),
    ).not.toBeInTheDocument();
    fireEvent.click(item);
    expect(props.onOpenSettings).not.toHaveBeenCalled();
  });
});

describe('ComposerPlusMenu, adding a file from the library', () => {
  const CAP_REASON =
    'Free accounts can download 25 MB of files a day, and today’s allowance is used up. Download more after midnight UTC, or upgrade for a higher limit.';

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  // Fails on 6fd29cc4b9: this menu still swapped every refusal for
  // "That file could not be added. Try again."
  it('names the download cap and when it resets when the file read is refused', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-10-14T19:00:00.000Z') });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        if (input.startsWith('/api/library')) {
          return Response.json({
            items: [
              {
                id: 'mug',
                file_name: 'mug.pdf',
                mime_type: 'application/pdf',
                kind: 'file',
                byte_count: 10,
                uri: '/api/files/mug',
                surface: 'file',
                previewable: false,
                origin: 'uploaded',
                source_surface: null,
                provider: null,
                model: null,
                prompt: null,
                created_at: '2026-09-05T00:00:00.000Z',
              },
            ],
            has_more: false,
            next_offset: null,
          });
        }
        return Response.json(
          {
            error: {
              code: 'RATE_LIMIT_EXCEEDED',
              message: CAP_REASON,
              details: {
                code: 'free_daily_download_limit_reached',
                resetsAt: '2026-10-15T00:00:00.000Z',
              },
            },
          },
          { status: 429 },
        );
      }),
    );
    const { props } = renderMenu();

    fireEvent.click(screen.getByRole('button', { name: 'Add from library' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Attach mug.pdf' }));

    expect(await screen.findByText(`${CAP_REASON} Resets in 5 hours.`)).toBeInTheDocument();
    expect(screen.queryByText('That file could not be added. Try again.')).not.toBeInTheDocument();
    expect(props.onAttachLibraryFile).not.toHaveBeenCalled();
  });
});

describe('ComposerPlusMenu with selective release', () => {
  beforeEach(() => {
    connectorRelease.released = false;
    connectorRelease.selective = true;
  });
  afterEach(() => {
    connectorRelease.released = true;
    connectorRelease.selective = false;
  });
  const withUnreleased = [
    {
      id: 'slack',
      label: 'Slack',
      name: 'Slack',
      iconBg: 'from-neutral-500 to-neutral-600',
      iconText: 'S',
      description: 'message posting and channel reads',
    },
    {
      id: 'notion',
      label: 'Notion',
      name: 'Notion',
      iconBg: 'from-neutral-500 to-neutral-600',
      iconText: 'N',
      description: 'page and database reads and writes',
    },
  ];
  it('offers only the released connector while keeping custom setup locked', () => {
    const { props } = renderMenu({ connectorsSubmenuOpen: true, connectors: withUnreleased });
    expect(screen.queryByRole('menuitemcheckbox', { name: 'Slack' })).toBeNull();
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Notion' }));
    expect(props.onSetConnectorEnabled).toHaveBeenCalledWith('notion', false);
    expect(screen.getByRole('menuitem', { name: 'Manage connectors' })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: 'Add custom connector' })).toBeNull();
  });
  it('filters unreleased connectors out of the work palette', () => {
    renderMenu({ workPalette: true, connectors: withUnreleased });
    expect(screen.queryByTestId('composer-palette-connector-slack')).toBeNull();
    expect(screen.getByTestId('composer-palette-connector-notion')).toBeTruthy();
    expect(within(palette()).getByRole('menuitem', { name: 'Manage in Settings' })).toBeTruthy();
  });
});

describe('ComposerPlusMenu, Style row', () => {
  beforeEach(() => {
    useStyleStore.setState({
      style: 'default',
      length: 'brief',
      activeCustomStyleId: null,
      customStyles: [],
    });
  });

  it('sits in More between Study and Output, and opens the style list', () => {
    const onOpenStyle = vi.fn();
    renderMenu({ onOpenStyle });

    const group = screen.getByRole('group', { name: 'More' });
    const style = within(group).getByRole('button', { name: 'Style' });
    const study = within(group).getByRole('link', { name: 'Study' });
    const output = within(group).getByRole('button', { name: 'Output' });
    expect(study.compareDocumentPosition(style) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(style.compareDocumentPosition(output) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.click(style);
    expect(onOpenStyle).toHaveBeenCalledOnce();
  });

  it('is absent where a response style does not apply, so no control is dead', () => {
    renderMenu();

    expect(screen.queryByRole('button', { name: /^Style/ })).toBeNull();
  });

  it('names the active style on the row', () => {
    useStyleStore.getState().setStyle('concise');
    renderMenu({ onOpenStyle: vi.fn() });

    expect(screen.getByRole('button', { name: 'Style: Concise' })).toBeInTheDocument();
  });

  it(`is reachable from the ${PRODUCT_NAMES.work} palette and by searching for it`, () => {
    const onOpenStyle = vi.fn();
    renderMenu({ workPalette: true, onOpenStyle });

    fireEvent.click(within(palette()).getByRole('menuitem', { name: 'Style' }));
    expect(onOpenStyle).toHaveBeenCalledOnce();
  });
});
