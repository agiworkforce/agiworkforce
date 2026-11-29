import { describe, it, expect } from 'vitest';
import { toolStatusEvent } from './tool-loop';

function parseSse(line: string): Record<string, unknown> {
  const stripped = line.replace(/^data: /, '').trim();
  return JSON.parse(stripped) as Record<string, unknown>;
}

function extractStatus(parsed: Record<string, unknown>): Record<string, unknown> {
  const choices = parsed['choices'] as Array<Record<string, unknown>>;
  const delta = choices[0]?.['delta'] as Record<string, unknown>;
  return delta['x_tool_status'] as Record<string, unknown>;
}

describe('toolStatusEvent', () => {
  const MODEL = 'test-model';
  const CALL = { id: 'call_exec_1', name: 'execute_code' };

  it('includes args in the running event when args are provided', () => {
    const args = { language: 'python', code: 'print("hello")' };
    const line = toolStatusEvent(CALL, 'running', MODEL, args);
    const status = extractStatus(parseSse(line));
    expect(status['args']).toEqual(args);
  });

  it('does not include args in completed events', () => {
    const args = { language: 'python', code: 'print("hello")' };
    const line = toolStatusEvent(CALL, 'completed', MODEL, args);
    const status = extractStatus(parseSse(line));
    expect(status['args']).toBeUndefined();
  });

  it('does not include args in failed events', () => {
    const args = { language: 'python', code: 'print("hello")' };
    const line = toolStatusEvent(CALL, 'failed', MODEL, args);
    const status = extractStatus(parseSse(line));
    expect(status['args']).toBeUndefined();
  });

  it('does not include args when args is empty object', () => {
    const line = toolStatusEvent(CALL, 'running', MODEL, {});
    const status = extractStatus(parseSse(line));
    expect(status['args']).toBeUndefined();
  });

  it('does not include args when args is omitted', () => {
    const line = toolStatusEvent(CALL, 'running', MODEL);
    const status = extractStatus(parseSse(line));
    expect(status['args']).toBeUndefined();
  });

  it('always includes type, name, and status fields', () => {
    const line = toolStatusEvent(CALL, 'running', MODEL, { code: 'x = 1' });
    const status = extractStatus(parseSse(line));
    expect(status['type']).toBe('mcp_tool_use');
    expect(status['name']).toBe('execute_code');
    expect(status['status']).toBe('running');
  });

  it('args flow enables detectCodeBlock to extract language and code', () => {
    const args = { language: 'python', code: 'import numpy as np' };
    const line = toolStatusEvent(CALL, 'running', MODEL, args);
    const status = extractStatus(parseSse(line));
    const parameters = status['args'] as Record<string, unknown>;
    expect(typeof parameters['language']).toBe('string');
    expect(typeof parameters['code']).toBe('string');
    expect(parameters['language']).toBe('python');
    expect(parameters['code']).toBe('import numpy as np');
  });

  it('names its call on every status, so parallel calls of one tool stay apart', () => {
    for (const status of ['running', 'completed', 'failed'] as const) {
      const first = extractStatus(
        parseSse(toolStatusEvent({ id: 'call_a', name: 'web_search' }, status, MODEL)),
      );
      const second = extractStatus(
        parseSse(toolStatusEvent({ id: 'call_b', name: 'web_search' }, status, MODEL)),
      );
      expect(first['tool_call_id']).toBe('call_a');
      expect(second['tool_call_id']).toBe('call_b');
    }
  });
});
