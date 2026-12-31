import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SkillsPluginsSettings } from '../SkillsPluginsSettings';

if (typeof Element.prototype.hasPointerCapture === 'undefined') {
  Element.prototype.hasPointerCapture = vi.fn().mockReturnValue(false);
}
if (typeof Element.prototype.setPointerCapture === 'undefined') {
  Element.prototype.setPointerCapture = vi.fn();
}
if (typeof Element.prototype.releasePointerCapture === 'undefined') {
  Element.prototype.releasePointerCapture = vi.fn();
}

class MockResizeObserver {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}
global.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;

const mockInvoke = vi.fn();
const mockIsTauriContext = vi.fn(() => true);

vi.mock('@tauri-apps/api/path', () => ({
  homeDir: vi.fn(() => Promise.resolve('/home')),
}));

vi.mock('@/lib/tauri-mock', () => ({
  isTauri: false,
  isTauriContext: () => mockIsTauriContext(),
  invoke: (...args: unknown[]) => mockInvoke(...args),
}));

vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: vi.fn((selector: (s: { allowedDirectories: string[] }) => unknown) =>
    selector({ allowedDirectories: ['/projects/myapp'] }),
  ),
}));

vi.mock('@/stores/projectStore', () => ({
  useProjectStore: vi.fn((selector: (s: { currentFolder: string | null }) => unknown) =>
    selector({ currentFolder: '/projects/myapp' }),
  ),
  selectCurrentFolder: (s: { currentFolder: string | null }) => s.currentFolder,
}));

const PLUGINS_JSON = JSON.stringify({
  version: 2,
  plugins: {
    'code-review@claude-plugins-official': [
      {
        scope: 'local',
        installPath: '/home/.claude/plugins/cache/code-review/abc123',
        version: 'abc123',
        installedAt: '2026-01-01T00:00:00.000Z',
        projectPath: '/projects/myapp',
      },
    ],
    'hookify@claude-plugins-official': [
      {
        scope: 'user',
        installPath: '/home/.claude/plugins/cache/hookify/xyz456',
        version: 'xyz456',
        installedAt: '2026-01-02T00:00:00.000Z',
      },
    ],
  },
});

const CODE_REVIEW_MANIFEST = JSON.stringify({
  name: 'Code Review',
  description: 'Automated code review',
  version: '1.0.0',
  skills: [{ name: 'code-reviewer' }, { name: 'silent-failure-hunter' }],
  agents: [{ name: 'code-reviewer-agent' }],
});

const DIR_ENTRIES_COMMANDS = [
  {
    name: 'coderabbit-full.md',
    path: '/projects/myapp/.claude/commands/coderabbit-full.md',
    is_file: true,
    is_dir: false,
  },
  {
    name: 'self-review.md',
    path: '/projects/myapp/.claude/commands/self-review.md',
    is_file: true,
    is_dir: false,
  },
];

const DIR_ENTRIES_SKILLS = [
  {
    name: 'build-and-check',
    path: '/projects/myapp/.claude/skills/build-and-check',
    is_file: false,
    is_dir: true,
  },
  {
    name: 'fix-rust',
    path: '/projects/myapp/.claude/skills/fix-rust',
    is_file: false,
    is_dir: true,
  },
];

const DIR_ENTRIES_AGENTS = [
  {
    name: 'frontend-engineer.md',
    path: '/projects/myapp/.claude/agents/frontend-engineer.md',
    is_file: true,
    is_dir: false,
  },
];

const USER_SETTINGS_PATH = '/home/.claude/settings.json';
const PROJECT_SETTINGS_PATH = '/projects/myapp/.claude/settings.json';
const PROJECT_LOCAL_SETTINGS_PATH = '/projects/myapp/.claude/settings.local.json';

function setupSuccessfulLoad({
  commands = DIR_ENTRIES_COMMANDS,
  skills = DIR_ENTRIES_SKILLS,
  agents = DIR_ENTRIES_AGENTS,
  hookifyManifestFails = true,
  pluginsJson = PLUGINS_JSON,
  userSettings = '{}',
  projectSettings = '{}',
  projectLocalSettings = '{}',
}: {
  commands?: typeof DIR_ENTRIES_COMMANDS;
  skills?: typeof DIR_ENTRIES_SKILLS;
  agents?: typeof DIR_ENTRIES_AGENTS;
  hookifyManifestFails?: boolean;
  pluginsJson?: string;
  userSettings?: string;
  projectSettings?: string;
  projectLocalSettings?: string;
} = {}) {
  mockInvoke.mockImplementation((cmd: string, args?: Record<string, unknown>) => {
    if (cmd === 'get_home_directory') return Promise.resolve('/home');
    if (cmd === 'file_write') return Promise.resolve(null);
    if (cmd === 'file_read') {
      const filePath = args?.['path'] as string;
      if (filePath === USER_SETTINGS_PATH) return Promise.resolve(userSettings);
      if (filePath === PROJECT_SETTINGS_PATH) return Promise.resolve(projectSettings);
      if (filePath === PROJECT_LOCAL_SETTINGS_PATH) return Promise.resolve(projectLocalSettings);
      if (filePath.endsWith('installed_plugins.json')) return Promise.resolve(pluginsJson);
      if (filePath.includes('code-review') && filePath.endsWith('plugin.json'))
        return Promise.resolve(CODE_REVIEW_MANIFEST);
      if (filePath.includes('hookify') && filePath.endsWith('plugin.json') && hookifyManifestFails)
        return Promise.reject(new Error('not found'));
      return Promise.resolve('{}');
    }
    if (cmd === 'dir_list') {
      const dirPath = args?.['path'] as string;
      if (dirPath.endsWith('/commands')) return Promise.resolve(commands);
      if (dirPath.endsWith('/skills')) return Promise.resolve(skills);
      if (dirPath.endsWith('/agents')) return Promise.resolve(agents);
      return Promise.resolve([]);
    }
    return Promise.reject(new Error(`Unexpected invoke: ${cmd}`));
  });
}

describe('SkillsPluginsSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsTauriContext.mockReturnValue(true);
  });

  describe('Non-Tauri context', () => {
    it('shows "requires desktop app" message', () => {
      mockIsTauriContext.mockReturnValue(false);
      render(<SkillsPluginsSettings />);

      expect(screen.getByText(/requires the desktop app/i)).toBeInTheDocument();
      expect(screen.queryByText(/loading plugins/i)).not.toBeInTheDocument();
    });
  });

  describe('Loading state', () => {
    it('shows loading spinner while data is being fetched', () => {
      mockInvoke.mockReturnValue(new Promise(() => {}));
      render(<SkillsPluginsSettings />);

      expect(screen.getByText(/loading plugins/i)).toBeInTheDocument();
    });
  });

  describe('Successful load', () => {
    it('displays plugin with display name from manifest', async () => {
      setupSuccessfulLoad();
      render(<SkillsPluginsSettings />);

      await waitFor(() => {
        expect(screen.getByText('Code Review')).toBeInTheDocument();
      });
    });

    it('humanizes plugin ID when manifest is unavailable', async () => {
      setupSuccessfulLoad({ hookifyManifestFails: true });
      render(<SkillsPluginsSettings />);

      await waitFor(() => {
        expect(screen.getByText('Hookify')).toBeInTheDocument();
      });
    });

    it('shows skill and agent names after expanding plugin row', async () => {
      setupSuccessfulLoad();
      render(<SkillsPluginsSettings />);

      await waitFor(() => {
        expect(screen.getByText('Code Review')).toBeInTheDocument();
      });

      await userEvent.click(screen.getByText('Code Review').closest('button')!);

      await waitFor(() => {
        expect(screen.getByText('code-reviewer')).toBeInTheDocument();
        expect(screen.getByText('silent-failure-hunter')).toBeInTheDocument();
        expect(screen.getByText('code-reviewer-agent')).toBeInTheDocument();
      });
    });

    it('renders slash commands without .md extension', async () => {
      setupSuccessfulLoad();
      render(<SkillsPluginsSettings />);

      await waitFor(() => {
        expect(screen.getByText('coderabbit-full')).toBeInTheDocument();
        expect(screen.getByText('self-review')).toBeInTheDocument();
      });
    });

    it('renders project skills', async () => {
      setupSuccessfulLoad();
      render(<SkillsPluginsSettings />);

      await waitFor(() => {
        expect(screen.getByText('build-and-check')).toBeInTheDocument();
        expect(screen.getByText('fix-rust')).toBeInTheDocument();
      });
    });

    it('shows agents section collapsed; expands on click to reveal agent names', async () => {
      setupSuccessfulLoad();
      render(<SkillsPluginsSettings />);

      await waitFor(() => {
        expect(screen.getByText('Project Agents')).toBeInTheDocument();
      });
      expect(screen.queryByText('frontend-engineer')).not.toBeInTheDocument();

      await userEvent.click(screen.getByText('Project Agents').closest('button')!);

      await waitFor(() => {
        expect(screen.getByText('frontend-engineer')).toBeInTheDocument();
      });
    });
  });

  describe('Remove', () => {
    const withClaudeCommand = () => {
      setupSuccessfulLoad();
      const load = mockInvoke.getMockImplementation()!;
      mockInvoke.mockImplementation((cmd: string, args?: Record<string, unknown>) =>
        cmd === 'claude_plugin_cli_available'
          ? Promise.resolve(true)
          : cmd === 'claude_plugin_change'
            ? Promise.resolve(undefined)
            : load(cmd, args),
      );
    };
    const pluginChanges = () =>
      mockInvoke.mock.calls
        .filter(([cmd]) => cmd === 'claude_plugin_change')
        .map(([, args]) => args as { action: string; plugin: string });

    it('asks before uninstalling a plugin from Claude Code and names what is lost', async () => {
      withClaudeCommand();
      render(<SkillsPluginsSettings />);

      await userEvent.click((await screen.findByText('Code Review')).closest('button')!);
      const remove = await screen.findByRole('button', { name: 'Remove' });
      await waitFor(() => expect(remove).toBeEnabled());
      await userEvent.click(remove);

      const dialog = await screen.findByRole('alertdialog');
      expect(dialog).toHaveTextContent('Remove "Code Review" from Claude Code?');
      expect(dialog).toHaveTextContent(
        'Uninstalls the plugin from Claude Code, with its skills, agents and tools. To use it again, install it again.',
      );
      expect(pluginChanges()).toEqual([]);

      await userEvent.click(within(dialog).getByRole('button', { name: 'Remove plugin' }));

      await waitFor(() =>
        expect(pluginChanges()).toEqual([
          { action: 'remove', plugin: 'code-review@claude-plugins-official' },
        ]),
      );
      expect(mockInvoke.mock.calls.map(([cmd]) => cmd)).not.toContain('execute_terminal_command');
    });

    it('shows what the host said when an install is declined, and claims no success', async () => {
      withClaudeCommand();
      const load = mockInvoke.getMockImplementation()!;
      const declined = 'The plugin was not installed. You declined it in the system dialog.';
      mockInvoke.mockImplementation((cmd: string, args?: Record<string, unknown>) =>
        cmd === 'claude_plugin_change' ? Promise.reject(declined) : load(cmd, args),
      );
      render(<SkillsPluginsSettings />);

      const input = await screen.findByPlaceholderText('plugin-name@marketplace');
      await waitFor(() => expect(input).toBeEnabled());
      await userEvent.type(input, 'formatter@claude-plugins-official');
      await userEvent.click(screen.getByRole('button', { name: 'Install plugin' }));

      expect(await screen.findByText(declined)).toBeInTheDocument();
      expect(screen.queryByText(/succeeded/)).not.toBeInTheDocument();
      expect(pluginChanges()).toEqual([
        { action: 'install', plugin: 'formatter@claude-plugins-official' },
      ]);
      expect(input).toHaveValue('formatter@claude-plugins-official');
    });

    it('leaves the plugin installed when the question is cancelled', async () => {
      withClaudeCommand();
      render(<SkillsPluginsSettings />);

      await userEvent.click((await screen.findByText('Code Review')).closest('button')!);
      const remove = await screen.findByRole('button', { name: 'Remove' });
      await waitFor(() => expect(remove).toBeEnabled());
      await userEvent.click(remove);
      await userEvent.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Cancel' }),
      );

      expect(pluginChanges()).toEqual([]);
    });
  });

  describe('Enable / disable', () => {
    const expandCodeReview = async () => {
      await waitFor(() => {
        expect(screen.getByText('Code Review')).toBeInTheDocument();
      });
      await userEvent.click(screen.getByText('Code Review').closest('button')!);
      return screen.findByRole('switch', { name: 'Enable Code Review' });
    };

    const writtenSettings = (path: string) => {
      const call = mockInvoke.mock.calls.find(
        ([cmd, args]) => cmd === 'file_write' && (args as Record<string, unknown>)['path'] === path,
      );
      expect(call, `no file_write for ${path}`).toBeDefined();
      return JSON.parse((call?.[1] as { content: string }).content) as {
        enabledPlugins: Record<string, boolean>;
      };
    };

    it('reports a plugin the host settings switch off as disabled', async () => {
      setupSuccessfulLoad({
        userSettings: JSON.stringify({
          enabledPlugins: { 'hookify@claude-plugins-official': false },
        }),
      });
      render(<SkillsPluginsSettings />);

      await waitFor(() => {
        expect(screen.getByText('Hookify')).toBeInTheDocument();
      });
      expect(screen.getByText('disabled')).toBeInTheDocument();
    });

    it('treats a plugin the host settings never mention as enabled', async () => {
      setupSuccessfulLoad();
      render(<SkillsPluginsSettings />);

      const toggle = await expandCodeReview();
      expect(toggle).toBeChecked();
      expect(screen.queryByText('disabled')).not.toBeInTheDocument();
    });

    it('records the off state in the settings file the plugin host reads', async () => {
      setupSuccessfulLoad();
      render(<SkillsPluginsSettings />);

      await userEvent.click(await expandCodeReview());

      await waitFor(() => {
        expect(
          writtenSettings(PROJECT_SETTINGS_PATH).enabledPlugins[
            'code-review@claude-plugins-official'
          ],
        ).toBe(false);
      });
    });

    it('writes into the highest-precedence file that already names the plugin', async () => {
      setupSuccessfulLoad({
        projectLocalSettings: JSON.stringify({
          enabledPlugins: { 'code-review@claude-plugins-official': true },
        }),
      });
      render(<SkillsPluginsSettings />);

      await userEvent.click(await expandCodeReview());

      await waitFor(() => {
        expect(
          writtenSettings(PROJECT_LOCAL_SETTINGS_PATH).enabledPlugins[
            'code-review@claude-plugins-official'
          ],
        ).toBe(false);
      });
      expect(
        mockInvoke.mock.calls.some(
          ([cmd, args]) =>
            cmd === 'file_write' &&
            (args as Record<string, unknown>)['path'] === PROJECT_SETTINGS_PATH,
        ),
      ).toBe(false);
    });

    it('keeps unrelated settings keys when it rewrites the file', async () => {
      setupSuccessfulLoad({
        projectSettings: JSON.stringify({ model: 'inherit', enabledPlugins: {} }),
      });
      render(<SkillsPluginsSettings />);

      await userEvent.click(await expandCodeReview());

      await waitFor(() => {
        expect(writtenSettings(PROJECT_SETTINGS_PATH)).toMatchObject({ model: 'inherit' });
      });
    });

    it('refuses to rewrite a settings file it could not parse', async () => {
      setupSuccessfulLoad({ projectSettings: 'not-json' });
      render(<SkillsPluginsSettings />);

      await userEvent.click(await expandCodeReview());

      await waitFor(() => {
        expect(screen.getByText(/Could not parse/i)).toBeInTheDocument();
      });
      expect(mockInvoke.mock.calls.some(([cmd]) => cmd === 'file_write')).toBe(false);
    });
  });

  describe('Empty states', () => {
    it('shows "no plugins installed" when plugin registry is empty', async () => {
      setupSuccessfulLoad({ pluginsJson: JSON.stringify({ version: 2, plugins: {} }) });
      render(<SkillsPluginsSettings />);

      await waitFor(() => {
        expect(screen.getByText(/has no plugins installed/i)).toBeInTheDocument();
      });
    });

    it('shows empty-state message for commands when directory is empty', async () => {
      setupSuccessfulLoad({ commands: [] });
      render(<SkillsPluginsSettings />);

      await waitFor(() => {
        expect(screen.getByText(/no slash commands found/i)).toBeInTheDocument();
      });
    });

    it('shows empty-state message for skills when directory is empty', async () => {
      setupSuccessfulLoad({ skills: [] });
      render(<SkillsPluginsSettings />);

      await waitFor(() => {
        expect(screen.getByText(/no skills found/i)).toBeInTheDocument();
      });
    });
  });

  describe('Graceful degradation', () => {
    it('does not crash when file_read fails for plugins registry', async () => {
      mockInvoke.mockImplementation((cmd: string) => {
        if (cmd === 'get_home_directory') return Promise.resolve('/home');
        if (cmd === 'file_read') return Promise.reject(new Error('permission denied'));
        return Promise.resolve([]);
      });

      render(<SkillsPluginsSettings />);

      await waitFor(() => {
        expect(screen.queryByText(/loading plugins/i)).not.toBeInTheDocument();
      });
      expect(screen.getByRole('heading', { name: 'Claude Code plugins' })).toBeInTheDocument();
    });

    it('shows "no plugins installed" when JSON parsing fails', async () => {
      setupSuccessfulLoad({ pluginsJson: 'invalid-json' });
      render(<SkillsPluginsSettings />);

      await waitFor(() => {
        expect(screen.queryByText(/loading plugins/i)).not.toBeInTheDocument();
      });
      expect(screen.getByText(/has no plugins installed/i)).toBeInTheDocument();
    });
  });

  describe('Refresh button', () => {
    it('re-triggers data loading when clicked', async () => {
      setupSuccessfulLoad();
      render(<SkillsPluginsSettings />);

      await waitFor(() => {
        expect(screen.getByText('Code Review')).toBeInTheDocument();
      });

      const callsBefore = mockInvoke.mock.calls.length;

      const refreshBtn = screen.getByRole('button', { name: /refresh/i });
      await userEvent.click(refreshBtn);

      await waitFor(() => {
        expect(mockInvoke.mock.calls.length).toBeGreaterThan(callsBefore);
      });
    });
  });
});
