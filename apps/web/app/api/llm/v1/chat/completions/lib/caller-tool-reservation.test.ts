import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { isReservedCallerToolName, stripReservedCallerTools } from './caller-tool-reservation';

const declared = (name: string) => ({
  type: 'function' as const,
  function: { name, parameters: { type: 'object', properties: {} } },
});

describe('tool names a caller may declare (S-F57)', () => {
  it.each(['web', 'desktop', 'mobile', 'chrome', 'vscode'])(
    'reserves the platform’s own tools on %s',
    (surface) => {
      for (const name of ['create_schedule', 'generate_image', 'web_search', 'execute_code']) {
        expect(isReservedCallerToolName(name, surface), name).toBe(true);
      }
    },
  );

  it('leaves a browser command and an unknown name to the caller', () => {
    expect(isReservedCallerToolName('browser_read_page', 'chrome')).toBe(false);
    expect(isReservedCallerToolName('browser_task', 'chrome')).toBe(false);
    expect(isReservedCallerToolName('read_dom', 'chrome')).toBe(false);
  });

  it.each(['cli', 'api'])(
    'reserves nothing on %s, where the caller runs its own loop',
    (surface) => {
      expect(isReservedCallerToolName('create_schedule', surface)).toBe(false);
    },
  );

  it('reserves on a surface it cannot name', () => {
    expect(isReservedCallerToolName('create_schedule', undefined)).toBe(true);
  });
});

describe('stripping reserved declarations before the caller fields are captured', () => {
  it('drops a caller-declared create_schedule on the web, so a withheld offer stays withheld', () => {
    const request = {
      tools: [declared('create_schedule'), declared('browser_read_page')],
      tool_choice: { type: 'function', function: { name: 'create_schedule' } },
    };
    expect(stripReservedCallerTools(request, 'web')).toEqual(['create_schedule']);
    expect(request.tools.map((tool) => tool.function.name)).toEqual(['browser_read_page']);
    expect(request).not.toHaveProperty('tool_choice');
  });

  it('keeps a tool_choice that names a tool still declared', () => {
    const request = {
      tools: [declared('generate_image'), declared('read_dom')],
      tool_choice: { type: 'function', function: { name: 'read_dom' } },
    };
    stripReservedCallerTools(request, 'chrome');
    expect(request.tool_choice).toEqual({ type: 'function', function: { name: 'read_dom' } });
  });

  it('changes nothing on the CLI or for a request with no reserved names', () => {
    const cli = { tools: [declared('write_file')] };
    expect(stripReservedCallerTools(cli, 'cli')).toEqual([]);
    expect(cli.tools).toHaveLength(1);
    const web = { tools: [declared('read_dom')] };
    const before = web.tools;
    expect(stripReservedCallerTools(web, 'web')).toEqual([]);
    expect(web.tools).toBe(before);
  });
});
