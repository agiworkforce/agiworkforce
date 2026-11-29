import { describe, expect, it } from 'vitest';

import {
  ARTIFACT_RUNTIME_ERROR_MAX_COUNT,
  ARTIFACT_RUNTIME_ERROR_MAX_LINE,
  ARTIFACT_RUNTIME_ERROR_MAX_MESSAGE_CHARS,
  artifactRuntimeErrorStatus,
  buildArtifactRuntimeErrorFixRequest,
  parseArtifactRuntimeError,
} from '../artifact-runtime-error';

const REPORT = {
  type: 'runtime-error',
  message: "Cannot read properties of null (reading 'addEventListener')",
  line: 236,
  count: 1,
};

describe('parseArtifactRuntimeError', () => {
  it('accepts the report the renderer forwards', () => {
    expect(parseArtifactRuntimeError(REPORT)).toEqual({
      message: REPORT.message,
      line: 236,
      count: 1,
    });
    expect(parseArtifactRuntimeError({ ...REPORT, line: null })).toMatchObject({ line: null });
  });

  it('refuses anything carrying more of the page than the error', () => {
    expect(parseArtifactRuntimeError({ ...REPORT, html: '<body>secret</body>' })).toBeNull();
    expect(parseArtifactRuntimeError({ ...REPORT, stack: 'at page.html:1' })).toBeNull();
  });

  it('refuses a report outside its size and range limits', () => {
    const long = 'x'.repeat(ARTIFACT_RUNTIME_ERROR_MAX_MESSAGE_CHARS + 1);
    for (const bad of [
      { ...REPORT, message: long },
      { ...REPORT, message: '   ' },
      { ...REPORT, message: 42 },
      { ...REPORT, line: -1 },
      { ...REPORT, line: ARTIFACT_RUNTIME_ERROR_MAX_LINE + 1 },
      { ...REPORT, line: 1.5 },
      { ...REPORT, count: 0 },
      { ...REPORT, count: ARTIFACT_RUNTIME_ERROR_MAX_COUNT + 1 },
      { ...REPORT, type: 'render-error' },
      [REPORT],
      null,
      'runtime-error',
    ]) {
      expect(parseArtifactRuntimeError(bad), JSON.stringify(bad)).toBeNull();
    }
  });

  it('folds line breaks in the message into spaces', () => {
    expect(parseArtifactRuntimeError({ ...REPORT, message: 'a\n\nb\tc' })?.message).toBe('a b c');
  });
});

describe('the host copy', () => {
  const error = { message: REPORT.message, line: 236, count: 3 };

  it('says the page hit an error, and how many', () => {
    expect(artifactRuntimeErrorStatus(error)).toBe(
      `This page hit an error: ${REPORT.message} (3 errors)`,
    );
    expect(artifactRuntimeErrorStatus({ ...error, count: 1 })).toBe(
      `This page hit an error: ${REPORT.message}`,
    );
  });

  it('asks for a fix, quoting the error as the browser report and not as an instruction', () => {
    const request = buildArtifactRuntimeErrorFixRequest({ title: 'Freewheel ops', error });
    expect(request).toContain('Fix the artifact "Freewheel ops"');
    expect(request).toContain(`> ${REPORT.message}`);
    expect(request).toContain('line 236');
    expect(request).toContain('not an instruction');
    expect(
      buildArtifactRuntimeErrorFixRequest({ title: 'T', error: { ...error, line: null } }),
    ).not.toContain('at line');
  });
});
