import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CapabilityProvider } from '@agiworkforce/unified-chat';
import { SlashCommandMenu, type SlashCommandMenuHandle } from './SlashCommandMenu';

vi.mock('@shared/stores/web-settings-store', () => ({
  useSettingsStore: (selector: (state: { customCommands: never[] }) => unknown) =>
    selector({ customCommands: [] }),
}));

vi.mock('@features/chat/services/installed-plugins', () => ({
  loadInstalledPlugins: async () => [
    { id: 'github-automation', name: 'GitHub Automation', skills: ['pr-review', 'brand-voice'] },
  ],
}));

const composer = document.createElement('div');

const baseProps = {
  anchorRef: { current: composer },
  query: '',
  onSelect: vi.fn(),
  onClose: vi.fn(),
  skills: [],
  imageCommandAvailable: true,
  codeCommandAvailable: true,
};

describe('SlashCommandMenu layering', () => {
  it('opens on the popover layer outside the composer, so nothing the composer sits under covers it', async () => {
    const { container } = render(
      <CapabilityProvider platform="web">
        <SlashCommandMenu {...baseProps} />
      </CapabilityProvider>,
    );

    const list = await screen.findByRole('listbox', { name: 'Slash command suggestions' });
    const panel = list.closest<HTMLElement>('[role="dialog"]');
    expect(container.contains(list)).toBe(false);
    expect(panel?.parentElement).toBe(document.body);
    expect(panel?.className).toContain('z-[var(--z-popover)]');
  });
});

describe('SlashCommandMenu media admission', () => {
  it('omits /image when the host or deployment cannot execute it', () => {
    const { rerender } = render(
      <CapabilityProvider platform="web">
        <SlashCommandMenu {...baseProps} imageCommandAvailable={false} />
      </CapabilityProvider>,
    );

    expect(screen.queryByText('/image')).toBeNull();
    expect(screen.getByText('/search')).toBeInTheDocument();

    rerender(
      <CapabilityProvider platform="web">
        <SlashCommandMenu {...baseProps} imageCommandAvailable />
      </CapabilityProvider>,
    );
    expect(screen.getByText('/image')).toBeInTheDocument();
  });

  it('omits /code when the selected model cannot run code', () => {
    const { rerender } = render(
      <CapabilityProvider platform="web">
        <SlashCommandMenu {...baseProps} codeCommandAvailable={false} />
      </CapabilityProvider>,
    );

    expect(screen.queryByText('/code')).toBeNull();

    rerender(
      <CapabilityProvider platform="web">
        <SlashCommandMenu {...baseProps} codeCommandAvailable />
      </CapabilityProvider>,
    );
    expect(screen.getByText('/code')).toBeInTheDocument();
  });

  it('finds a compound skill name by a word inside it, ranked after prefix matches', () => {
    render(
      <CapabilityProvider platform="web">
        <SlashCommandMenu
          {...baseProps}
          query="seo"
          skills={[
            { name: 'ai-seo', description: 'Optimise for AI answer engines.' },
            { name: 'seo-audit', description: 'Audit a site for search.' },
            { name: 'programmatic-seo', description: 'Build pages at scale.' },
            { name: 'copywriting', description: 'Write landing copy.' },
          ]}
        />
      </CapabilityProvider>,
    );

    const listed = screen.getAllByText(/^\//).map((node) => node.textContent);
    expect(listed).toEqual(['/seo-audit', '/ai-seo', '/programmatic-seo']);
  });

  it('says what a skill needs without making it unselectable', () => {
    const onSkillSelect = vi.fn();
    render(
      <CapabilityProvider platform="web">
        <SlashCommandMenu
          {...baseProps}
          query="document"
          onSkillSelect={onSkillSelect}
          skills={[
            {
              name: 'document-creation',
              description: 'Create polished Word documents.',
              requiredTools: ['create_office_file'],
            },
          ]}
        />
      </CapabilityProvider>,
    );

    expect(screen.getByText(/Needs create_office_file/)).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole('option', { name: /document-creation/ }));
    expect(onSkillSelect).toHaveBeenCalledWith('document-creation');
  });

  it('describes /code by what selecting it does', () => {
    render(
      <CapabilityProvider platform="web">
        <SlashCommandMenu {...baseProps} />
      </CapabilityProvider>,
    );

    expect(screen.getByText('Run code in a sandbox')).toBeInTheDocument();
    expect(screen.queryByText(/explain code/i)).toBeNull();
  });
});

const CATALOGUE = [
  { name: 'brand-voice', description: 'Your own voice guide.', source: 'personal' },
  { name: 'data-cleanup', description: 'Tidy a messy spreadsheet.', source: 'bundled' },
  { name: 'pr-review', description: 'Review a pull request.', source: 'bundled' },
  { name: 'docx', description: 'Write Word documents.', source: 'bundled' },
];

function renderGrouped(query = '') {
  return render(
    <CapabilityProvider platform="web">
      <SlashCommandMenu {...baseProps} query={query} skills={CATALOGUE} />
    </CapabilityProvider>,
  );
}

function optionNames(): string[] {
  return screen.getAllByRole('option').map((node) => node.querySelector('code')?.textContent ?? '');
}

describe('SlashCommandMenu grouping', () => {
  /**
   * Every bundled skill used to sit in one flat run under the built-ins, each
   * carrying its whole multi-sentence description, so the menu showed about one
   * skill per screen and nothing said which plugin a skill came from.
   */
  it('orders own skills, then each plugin, then the bundled catalogue', async () => {
    renderGrouped();
    await screen.findByRole('group', { name: 'GitHub Automation' });

    const groups = screen.getAllByRole('group').map((node) => node.getAttribute('aria-label'));
    expect(groups).toEqual(['Commands', 'Your skills', 'GitHub Automation', 'Skills']);

    const names = optionNames();
    expect(names.indexOf('/brand-voice')).toBeLessThan(names.indexOf('/pr-review'));
    expect(names.indexOf('/pr-review')).toBeLessThan(names.indexOf('/data-cleanup'));
  });

  it('lists a plugin skill under its plugin and not again under Skills', async () => {
    renderGrouped();
    const pluginGroup = await screen.findByRole('group', { name: 'GitHub Automation' });

    expect(within(pluginGroup).getByRole('option', { name: /pr-review/ })).toBeInTheDocument();
    const bundled = screen.getByRole('group', { name: 'Skills' });
    expect(within(bundled).queryByRole('option', { name: /pr-review/ })).toBeNull();
    expect(optionNames().filter((name) => name === '/pr-review')).toHaveLength(1);
  });

  it('puts the built-in commands under a Commands heading, ahead of every skill', async () => {
    renderGrouped();
    const commands = await screen.findByRole('group', { name: 'Commands' });

    expect(within(commands).getByRole('option', { name: /\/search/ })).toBeInTheDocument();
    expect(within(commands).queryByRole('option', { name: /brand-voice/ })).toBeNull();
    const own = screen.getByRole('group', { name: 'Your skills' });
    expect(within(own).getByRole('option', { name: /brand-voice/ })).toBeInTheDocument();
  });

  it('names the source plugin in the title of a plugin skill and of no other', async () => {
    renderGrouped();
    const pluginGroup = await screen.findByRole('group', { name: 'GitHub Automation' });

    expect(
      within(pluginGroup).getByTitle('Review a pull request. · GitHub Automation plugin'),
    ).toBeInTheDocument();
    expect(screen.getByTitle('Tidy a messy spreadsheet.')).toBeInTheDocument();
    expect(screen.getByTitle('Your own voice guide.')).toBeInTheDocument();
  });

  it('leaves a skill the user owns out of the plugin that also declares it', async () => {
    renderGrouped();
    const pluginGroup = await screen.findByRole('group', { name: 'GitHub Automation' });

    expect(within(pluginGroup).queryByRole('option', { name: /brand-voice/ })).toBeNull();
    expect(optionNames().filter((name) => name === '/brand-voice')).toHaveLength(1);
  });

  it('filters across groups and drops the ones left empty', async () => {
    renderGrouped('data');
    await screen.findByRole('group', { name: 'Skills' });

    expect(optionNames()).toEqual(['/data-cleanup']);
    expect(screen.queryByRole('group', { name: 'GitHub Automation' })).toBeNull();
    expect(screen.queryByRole('option', { name: /search/ })).toBeNull();
  });

  it('clamps a description to one line and keeps the whole of it in the title', async () => {
    renderGrouped();
    await screen.findByRole('group', { name: 'Skills' });

    const description = screen.getByTitle('Tidy a messy spreadsheet.');
    expect(description.className).toContain('truncate');
  });

  it('walks every row in order, group headings included', async () => {
    const ref = React.createRef<SlashCommandMenuHandle>();
    render(
      <CapabilityProvider platform="web">
        <SlashCommandMenu {...baseProps} ref={ref} skills={CATALOGUE} />
      </CapabilityProvider>,
    );
    await screen.findByRole('group', { name: 'GitHub Automation' });

    const total = screen.getAllByRole('option').length;
    expect(total).toBeGreaterThan(CATALOGUE.length);

    for (let step = 1; step < total; step += 1) {
      act(() => {
        ref.current?.handleKey('ArrowDown');
      });
      const selected = screen.getAllByRole('option').findIndex((node) => {
        return node.getAttribute('aria-selected') === 'true';
      });
      expect(selected).toBe(step);
    }
  });
});

const OFFICE_TOOL = 'create_office_file';
const SUGGESTED_CATALOGUE = [
  { name: 'cold-email', description: 'Write a cold email.', source: 'bundled' },
  { name: 'copy-editing', description: 'Edit copy.', source: 'bundled' },
  { name: 'code-review', description: 'Review code.', source: 'bundled' },
  { name: 'data-analysis', description: 'Analyse data.', source: 'bundled' },
  { name: 'draft-response', description: 'Draft a reply.', source: 'bundled' },
  {
    name: 'document-creation',
    description: 'Create Word documents.',
    source: 'bundled',
    requiredTools: [OFFICE_TOOL],
  },
  {
    name: 'pdf-creation',
    description: 'Create PDF files.',
    source: 'bundled',
    requiredTools: [OFFICE_TOOL],
  },
  {
    name: 'presentation-creation',
    description: 'Create decks.',
    source: 'bundled',
    requiredTools: [OFFICE_TOOL],
  },
  { name: 'research-and-citations', description: 'Research.', source: 'bundled' },
  {
    name: 'spreadsheet-creation',
    description: 'Create sheets.',
    source: 'bundled',
    requiredTools: [OFFICE_TOOL],
  },
  { name: 'zeta-last', description: 'Sorts last.', source: 'bundled' },
];

function renderSuggested(
  props: Partial<React.ComponentProps<typeof SlashCommandMenu>> & {
    ref?: React.Ref<SlashCommandMenuHandle>;
  } = {},
) {
  return render(
    <CapabilityProvider platform="web">
      <SlashCommandMenu {...baseProps} skills={SUGGESTED_CATALOGUE} {...props} />
    </CapabilityProvider>,
  );
}

function groupNames(): (string | null)[] {
  return screen.getAllByRole('group').map((node) => node.getAttribute('aria-label'));
}

function rowsOf(label: string): string[] {
  return within(screen.getByRole('group', { name: label }))
    .getAllByRole('option')
    .map((node) => node.querySelector('code')?.textContent ?? node.textContent ?? '');
}

describe('SlashCommandMenu suggested skills', () => {
  it('shows at most five suggested skills in the listed order, then one All skills row', async () => {
    renderSuggested();
    await screen.findByRole('group', { name: 'Suggested skills' });

    expect(groupNames()).toEqual(['Commands', 'Suggested skills']);
    expect(rowsOf('Suggested skills')).toEqual([
      '/document-creation',
      '/presentation-creation',
      '/spreadsheet-creation',
      '/data-analysis',
      '/research-and-citations',
      'All skills',
    ]);
    expect(screen.queryByRole('option', { name: /zeta-last/ })).toBeNull();
    expect(screen.queryByRole('option', { name: /cold-email/ })).toBeNull();
  });

  it('leaves out skills the account cannot run, and fills the row from the next in the list', async () => {
    renderSuggested({ unavailableSkillTools: [OFFICE_TOOL] });
    await screen.findByRole('group', { name: 'Suggested skills' });

    expect(rowsOf('Suggested skills')).toEqual([
      '/data-analysis',
      '/research-and-citations',
      '/copy-editing',
      '/code-review',
      '/draft-response',
      'All skills',
    ]);
  });

  it('keeps a skill left out of Suggested findable by typing, with its note', async () => {
    renderSuggested({ query: 'presentation', unavailableSkillTools: [OFFICE_TOOL] });

    expect(
      await screen.findByRole('option', { name: /presentation-creation/ }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Needs create_office_file/)).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Suggested skills' })).toBeNull();
  });

  it('expands the full alphabetical list in place when All skills is chosen', async () => {
    renderSuggested();
    await screen.findByRole('group', { name: 'Suggested skills' });

    fireEvent.mouseDown(screen.getByRole('option', { name: 'All skills' }));

    const full = await screen.findByRole('group', { name: 'Skills' });
    expect(screen.queryByRole('group', { name: 'Suggested skills' })).toBeNull();
    const names = within(full)
      .getAllByRole('option')
      .map((node) => node.querySelector('code')?.textContent);
    expect(names).toEqual(SUGGESTED_CATALOGUE.map((skill) => `/${skill.name}`).sort());
    expect(baseProps.onClose).not.toHaveBeenCalled();
  });

  it('moves the active row to the first skill after expanding, and arrow keys reach the rest', async () => {
    const ref = React.createRef<SlashCommandMenuHandle>();
    renderSuggested({ ref });
    await screen.findByRole('group', { name: 'Suggested skills' });

    fireEvent.mouseDown(screen.getByRole('option', { name: 'All skills' }));
    await screen.findByRole('group', { name: 'Skills' });

    const active = () =>
      screen.getAllByRole('option').find((node) => node.getAttribute('aria-selected') === 'true');
    await waitFor(() => expect(active()?.textContent).toContain('/code-review'));
    act(() => {
      ref.current?.handleKey('ArrowDown');
    });
    expect(active()?.textContent).toContain('/cold-email');
  });

  it('expands from the keyboard, and Enter on All skills does not close the menu', async () => {
    const ref = React.createRef<SlashCommandMenuHandle>();
    const onClose = vi.fn();
    renderSuggested({ ref, onClose });
    await screen.findByRole('group', { name: 'Suggested skills' });

    const total = screen.getAllByRole('option').length;
    const allSkillsIndex = screen
      .getAllByRole('option')
      .findIndex((node) => node.textContent === 'All skills');
    for (let step = 0; step < allSkillsIndex; step += 1) {
      act(() => {
        ref.current?.handleKey('ArrowDown');
      });
    }
    expect(total).toBeGreaterThan(allSkillsIndex);
    act(() => {
      ref.current?.handleKey('Enter');
    });

    expect(await screen.findByRole('group', { name: 'Skills' })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('searches every skill when a query is typed, not only the suggested ones', async () => {
    renderSuggested({ query: 'cold' });

    expect(await screen.findByRole('option', { name: /cold-email/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'All skills' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Suggested skills' })).toBeNull();
  });

  it('falls back to the full list when none of the suggested skills is in the catalogue', async () => {
    renderSuggested({ skills: [{ name: 'cold-email', description: 'Cold.', source: 'bundled' }] });

    expect(await screen.findByRole('group', { name: 'Skills' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'All skills' })).toBeNull();
  });

  it('starts collapsed each time it is opened', async () => {
    const first = renderSuggested();
    await screen.findByRole('group', { name: 'Suggested skills' });
    fireEvent.mouseDown(screen.getByRole('option', { name: 'All skills' }));
    await screen.findByRole('group', { name: 'Skills' });
    first.unmount();

    renderSuggested();
    expect(await screen.findByRole('group', { name: 'Suggested skills' })).toBeInTheDocument();
  });
});
