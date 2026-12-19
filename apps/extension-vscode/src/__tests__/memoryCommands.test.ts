import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  ManagedMemoryCommandRequest,
  ManagedMemoryCommandResponse,
} from '@agiworkforce/types';
import { Config } from '../platform/config';
import { runTurnMemoryCommand, type MemoryCommandUi } from '../memory/memoryCommands';

function ui(confirm = true): MemoryCommandUi & {
  confirmForget: ReturnType<typeof vi.fn>;
  notify: ReturnType<typeof vi.fn>;
} {
  return { confirmForget: vi.fn(async () => confirm), notify: vi.fn() };
}

function store(...responses: Array<ManagedMemoryCommandResponse | undefined | Error>) {
  const runCommand = vi.fn(async (_request: ManagedMemoryCommandRequest) => {
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return next;
  });
  return { runCommand };
}

const stored: ManagedMemoryCommandResponse = {
  command: { kind: 'remember', subject: 'I prefer tabs' },
  status: 'stored',
  message: 'Saved to memory: I prefer tabs',
  turnNote: 'The user asked you to remember "I prefer tabs", and the app has already handled it.',
};

afterEach(() => vi.restoreAllMocks());

describe('typed memory commands in VS Code (MEMORY-COMMANDS-VSCODE-01)', () => {
  it('runs a remember before the turn and passes the server note as turn input', async () => {
    const memory = store(stored);
    const view = ui();

    const input = await runTurnMemoryCommand('Remember that I prefer tabs.', memory, { ui: view });

    expect(memory.runCommand).toHaveBeenCalledWith({
      message: 'Remember that I prefer tabs.',
      conversationId: null,
      projectId: null,
    });
    expect(input).toEqual({ type: 'text', text: stored.turnNote, text_elements: [] });
    expect(view.notify).toHaveBeenCalledWith('Saved to memory: I prefer tabs', 'info');
  });

  it('does nothing for text without a command, while memory is off, or signed out', async () => {
    const memory = store(stored);
    expect(
      await runTurnMemoryCommand('Explain this function.', memory, { ui: ui() }),
    ).toBeUndefined();
    expect(memory.runCommand).not.toHaveBeenCalled();

    vi.spyOn(Config, 'memoryEnabled').mockReturnValue(false);
    expect(
      await runTurnMemoryCommand('Remember that I prefer tabs.', memory, { ui: ui() }),
    ).toBeUndefined();
    expect(memory.runCommand).not.toHaveBeenCalled();
    vi.restoreAllMocks();

    expect(
      await runTurnMemoryCommand('Remember that I prefer tabs.', store(undefined), { ui: ui() }),
    ).toBeUndefined();
    expect(await runTurnMemoryCommand('Remember that I prefer tabs.', undefined)).toBeUndefined();
  });

  it('asks before a forget, naming what is lost, and deletes only on confirmation', async () => {
    const ask: ManagedMemoryCommandResponse = {
      command: { kind: 'forget', subject: 'tabs' },
      status: 'confirmation_required',
      requiresConfirmation: true,
      memories: [{ id: 'm1', content: 'I prefer tabs' }],
      turnNote: 'nothing deleted yet',
    };
    const done: ManagedMemoryCommandResponse = {
      command: { kind: 'forget', subject: 'tabs' },
      status: 'forgotten',
      message: 'Forgot 1 memory',
      turnNote: 'deleted',
    };
    const memory = store(ask, done);
    const view = ui(true);

    const input = await runTurnMemoryCommand('Forget that I prefer tabs.', memory, { ui: view });

    expect(view.confirmForget).toHaveBeenCalledWith(['I prefer tabs']);
    expect(memory.runCommand).toHaveBeenLastCalledWith(
      expect.objectContaining({ confirmed: true }),
    );
    expect(input).toMatchObject({ text: 'deleted' });

    const declined = store(ask);
    const declinedInput = await runTurnMemoryCommand('Forget that I prefer tabs.', declined, {
      ui: ui(false),
    });
    expect(declined.runCommand).toHaveBeenCalledTimes(1);
    expect(declinedInput).toMatchObject({ text: 'nothing deleted yet' });
  });

  it('says so when memory does not answer, and adds no note', async () => {
    const view = ui();
    const input = await runTurnMemoryCommand(
      'Remember that I prefer tabs.',
      store(new Error('offline')),
      { ui: view },
    );

    expect(input).toBeUndefined();
    expect(view.notify).toHaveBeenCalledWith(expect.stringContaining('offline'), 'warning');
  });

  it('sends a project only when it is a real project id', async () => {
    const memory = store(stored, stored);
    await runTurnMemoryCommand('Remember that I prefer tabs.', memory, {
      ui: ui(),
      projectId: '0f8fad5b-d9cb-469f-a165-70867728950e',
    });
    await runTurnMemoryCommand('Remember that I prefer tabs.', memory, {
      ui: ui(),
      projectId: 'not-a-uuid',
    });

    expect(memory.runCommand.mock.calls[0]?.[0].projectId).toBe(
      '0f8fad5b-d9cb-469f-a165-70867728950e',
    );
    expect(memory.runCommand.mock.calls[1]?.[0].projectId).toBeNull();
  });
});
