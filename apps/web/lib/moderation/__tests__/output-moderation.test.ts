import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { streamMock, metadataMock, hasKeyMock, loggerMock, providerAllowedMock, costEventMock } =
  vi.hoisted(() => ({
    costEventMock: vi.fn(async (..._args: unknown[]) => undefined),
    providerAllowedMock: vi.fn(),
    streamMock: vi.fn(),
    metadataMock: vi.fn(),
    hasKeyMock: vi.fn(),
    loggerMock: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
  }));

type TypesModule = typeof import('@agiworkforce/types');

vi.mock('@/lib/logger', () => ({ logger: loggerMock }));
vi.mock('@/lib/services/provider-adapter-service', () => ({
  buildServerProviderAdapter: () => ({ stream: streamMock }),
  hasServerProviderKey: (...args: unknown[]) => hasKeyMock(...args),
  listAvailableManagedProviderIds: () => new Set<string>(),
}));
vi.mock('@/lib/server/managed-cloud-routing/admission', () => ({
  admitManagedCloudRoute: (...args: unknown[]) => providerAllowedMock(...args),
  // The rest of the module's surface, named so the factory drops nothing it exports; this file
  // only admits through admitManagedCloudRoute.
  FIXED_MODEL_POLICY_UNREADABLE_MESSAGE: 'Model availability could not be confirmed.',
  fixedModelRefusalMessage: () => 'Model refused.',
  managedCloudRoutingRequest: async () => ({ status: 'refused' }),
}));
vi.mock('@/lib/services/cogs-ledger-service', () => ({
  recordProviderCostEvent: (...args: unknown[]) => costEventMock(...args),
}));
vi.mock('@/lib/services/credit-service', () => ({
  ledgerCentsFromMicrousd: (microusd: number) => Math.round(microusd / 10_000),
}));
vi.mock('@/lib/services/llm-cost-calculator', () => ({
  LLMCostCalculator: {
    calculateCostMicrousd: (_provider: string, _model: string, usage: { totalTokens: number }) =>
      usage.totalTokens * 3,
  },
}));
vi.mock('@agiworkforce/provider-protocol', () => ({
  toProviderApiModelId: (id: string) => id,
}));
vi.mock('@agiworkforce/types', async (importOriginal) => ({
  ...(await importOriginal<TypesModule>()),
  getModelMetadataById: (...args: unknown[]) => metadataMock(...args),
}));

import {
  GENERATED_OUTPUT_REFUSAL,
  moderateGeneratedMedia,
  moderateUploadedImage,
  parseClassifierVerdict,
  recordGeneratedMediaProviderRefusal,
} from '../output-moderation';
import { resetOutputClassifierModelCache } from '../output-classifier-model';

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

async function* verdictStream(text: string) {
  yield { type: 'text-delta' as const, delta: text };
}

beforeEach(() => {
  delete process.env['MODERATION_HASH_DENYLIST'];
  delete process.env['MEDIA_OUTPUT_MODERATION_MODEL'];
  resetOutputClassifierModelCache();
  streamMock.mockReset();
  metadataMock.mockReset();
  hasKeyMock.mockReset().mockReturnValue(true);
  providerAllowedMock.mockReset().mockResolvedValue({ status: 'admitted' });
  loggerMock.error.mockReset();
  loggerMock.warn.mockReset();
});

afterEach(() => {
  delete process.env['MODERATION_HASH_DENYLIST'];
  delete process.env['MEDIA_OUTPUT_MODERATION_MODEL'];
  resetOutputClassifierModelCache();
});

describe('moderateGeneratedMedia', () => {
  it('allows a structurally valid generated image', async () => {
    const verdict = await moderateGeneratedMedia({
      userId: 'user_1',
      media: 'image',
      operation: 'generate',
      bytes: PNG_1X1,
      mimeType: 'image/png',
    });
    expect(verdict.allowed).toBe(true);
    expect(streamMock).not.toHaveBeenCalled();
  });

  it('blocks generated output whose digest is on the hash denylist and audits it', async () => {
    process.env['MODERATION_HASH_DENYLIST'] = `ncmec:${sha256(PNG_1X1)}`;
    const verdict = await moderateGeneratedMedia({
      userId: 'user_1',
      media: 'image',
      operation: 'generate',
      bytes: PNG_1X1,
      prompt: 'a landscape',
    });
    expect(verdict.allowed).toBe(false);
    if (verdict.allowed) throw new Error('expected a refusal');
    expect(verdict.reason).toBe('output_hash_denylist');
    expect(verdict.refusal).toBe(GENERATED_OUTPUT_REFUSAL);
    expect(loggerMock.error).toHaveBeenCalledWith(
      expect.objectContaining({ surface: 'generated-output', action: 'block' }),
      expect.any(String),
    );
  });

  it('re-checks edit output through the catalogue classifier and blocks on its verdict', async () => {
    process.env['MEDIA_OUTPUT_MODERATION_MODEL'] = 'vision-classifier';
    metadataMock.mockReturnValue({
      id: 'vision-classifier',
      provider: 'openai',
      inputModalities: ['text', 'image'],
    });
    streamMock.mockImplementation(() =>
      verdictStream('{"verdict":"block","categories":["likeness"]}'),
    );

    const verdict = await moderateGeneratedMedia({
      userId: 'user_1',
      media: 'image',
      operation: 'edit',
      bytes: PNG_1X1,
      mimeType: 'image/png',
    });

    expect(streamMock).toHaveBeenCalledTimes(1);
    expect(verdict.allowed).toBe(false);
    if (verdict.allowed) throw new Error('expected a refusal');
    expect(verdict.reason).toBe('output_classifier');
    expect(verdict.categories).toEqual(['likeness']);
  });

  it('records what the classifier cost the company, billed to no one', async () => {
    process.env['MEDIA_OUTPUT_MODERATION_MODEL'] = 'vision-classifier';
    metadataMock.mockReturnValue({
      id: 'vision-classifier',
      provider: 'openai',
      inputModalities: ['text', 'image'],
    });
    streamMock.mockImplementation(async function* () {
      yield { type: 'text-delta' as const, delta: '{"verdict":"allow","categories":[]}' };
      yield { type: 'usage' as const, inputTokens: 900, outputTokens: 12 };
    });

    const verdict = await moderateGeneratedMedia({
      userId: 'user_1',
      media: 'image',
      operation: 'generate',
      bytes: PNG_1X1,
      mimeType: 'image/png',
    });

    expect(verdict.allowed).toBe(true);
    expect(costEventMock).toHaveBeenCalledTimes(1);
    expect(costEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user_1',
        provider: 'openai',
        model: 'vision-classifier',
        units: 912,
        providerEstimatedCostMicrousd: 912 * 3,
        billedCents: 0,
        customerCanonicalMicrousd: 0,
        sourceRef: expect.stringMatching(/^output_moderation:/),
        metadata: expect.objectContaining({ kind: 'output_moderation', funding: 'company' }),
      }),
    );
  });

  it('sends nothing to a classifier managed admission refuses for the account', async () => {
    process.env['MEDIA_OUTPUT_MODERATION_MODEL'] = 'vision-classifier';
    metadataMock.mockReturnValue({
      id: 'vision-classifier',
      provider: 'openai',
      inputModalities: ['text', 'image'],
    });
    for (const reason of ['no_training_route', 'no_route', 'policy_unreadable']) {
      providerAllowedMock.mockReset().mockResolvedValue({ status: 'refused', reason, code: null });

      const verdict = await moderateGeneratedMedia({
        userId: 'user_1',
        organizationId: 'org_1',
        media: 'image',
        operation: 'edit',
        bytes: PNG_1X1,
        mimeType: 'image/png',
      });

      expect(providerAllowedMock).toHaveBeenCalledWith({
        kind: 'fixed_model',
        account: { db: null, userId: 'user_1', organizationId: 'org_1' },
        need: { modelKey: 'vision-classifier', provider: 'openai' },
      });
      expect(streamMock).not.toHaveBeenCalled();
      expect(verdict.allowed).toBe(true);
    }
  });

  it('ignores a configured classifier model that cannot read images', async () => {
    process.env['MEDIA_OUTPUT_MODERATION_MODEL'] = 'text-only';
    metadataMock.mockReturnValue({
      id: 'text-only',
      provider: 'openai',
      inputModalities: ['text'],
    });

    const verdict = await moderateGeneratedMedia({
      userId: 'user_1',
      media: 'image',
      operation: 'generate',
      bytes: PNG_1X1,
    });

    expect(streamMock).not.toHaveBeenCalled();
    expect(verdict.allowed).toBe(true);
  });

  it.each([
    ['refuses the image when a busy classifier answers on the second try', 1, false],
    ['says in the log that a classifier that stays busy was skipped', 9, true],
  ])('%s', async (_label, busyAnswers, allowed) => {
    vi.useFakeTimers();
    process.env['MEDIA_OUTPUT_MODERATION_MODEL'] = 'vision-classifier';
    metadataMock.mockReturnValue({
      id: 'vision-classifier',
      provider: 'openai',
      inputModalities: ['image'],
    });
    let asked = 0;
    streamMock.mockImplementation(async function* () {
      asked += 1;
      if (asked <= busyAnswers) yield { type: 'error', code: '503', message: 'busy' };
      else yield* verdictStream('{"verdict":"block","categories":["likeness"]}');
    });

    const pending = moderateGeneratedMedia({
      userId: 'user_1',
      media: 'image',
      operation: 'generate',
      bytes: PNG_1X1,
    });
    await vi.runAllTimersAsync();
    vi.useRealTimers();

    expect((await pending).allowed).toBe(allowed);
    const skipped = loggerMock.warn.mock.calls.filter(([, line]) =>
      String(line).includes('output classifier was unavailable'),
    );
    expect(skipped).toHaveLength(allowed ? 1 : 0);
  });

  it('fails open when the classifier transport throws', async () => {
    process.env['MEDIA_OUTPUT_MODERATION_MODEL'] = 'vision-classifier';
    metadataMock.mockReturnValue({
      id: 'vision-classifier',
      provider: 'openai',
      inputModalities: ['image'],
    });
    streamMock.mockImplementation(() => {
      throw new Error('upstream down');
    });

    const verdict = await moderateGeneratedMedia({
      userId: 'user_1',
      media: 'image',
      operation: 'generate',
      bytes: PNG_1X1,
    });
    expect(verdict.allowed).toBe(true);
    expect(loggerMock.warn).toHaveBeenCalled();
  });
});

describe('moderateGeneratedMedia over a staged file', () => {
  const VIDEO_BYTES = Buffer.concat([
    Buffer.from('00000018667479706d70343200000000', 'hex'),
    Buffer.alloc(512 * 1024, 0x2f),
  ]);
  const VIDEO_DIGEST = sha256(VIDEO_BYTES);
  let directory: string;
  let filePath: string;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(tmpdir(), 'agi-output-moderation-'));
    filePath = path.join(directory, 'provider-output');
    await writeFile(filePath, VIDEO_BYTES);
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it('blocks a staged video whose streamed digest is on the denylist', async () => {
    process.env['MODERATION_HASH_DENYLIST'] = `ncmec:${VIDEO_DIGEST}`;

    const verdict = await moderateGeneratedMedia({
      userId: 'user_1',
      media: 'video',
      operation: 'generate',
      filePath,
      mimeType: 'video/mp4',
      prompt: 'a sunset',
    });

    expect(verdict.allowed).toBe(false);
    if (verdict.allowed) throw new Error('expected a refusal');
    expect(verdict.reason).toBe('output_hash_denylist');
    expect(verdict.refusal).toBe(GENERATED_OUTPUT_REFUSAL);
    expect(verdict.contentSha256).toBe(VIDEO_DIGEST);
    expect(loggerMock.error).toHaveBeenCalledWith(
      expect.objectContaining({
        surface: 'generated-output',
        action: 'block',
        contentSha256: VIDEO_DIGEST,
        listLabel: 'ncmec',
        ruleIds: ['managed-video.output.hash-denylist', 'operation:generate'],
      }),
      expect.any(String),
    );
  });

  it('allows a staged video that is not on the denylist and reports its digest', async () => {
    const verdict = await moderateGeneratedMedia({
      userId: 'user_1',
      media: 'video',
      operation: 'generate',
      filePath,
      mimeType: 'video/mp4',
    });

    expect(verdict.allowed).toBe(true);
    expect(verdict.contentSha256).toBe(VIDEO_DIGEST);
  });

  it('never sends a video to the image classifier, and never reports one as classified', async () => {
    process.env['MEDIA_OUTPUT_MODERATION_MODEL'] = 'vision-classifier';
    metadataMock.mockReturnValue({
      id: 'vision-classifier',
      provider: 'openai',
      inputModalities: ['text', 'image'],
    });
    streamMock.mockImplementation(() => verdictStream('{"verdict":"block","categories":["csae"]}'));

    const verdict = await moderateGeneratedMedia({
      userId: 'user_1',
      media: 'video',
      operation: 'generate',
      filePath,
      mimeType: 'video/mp4',
    });

    expect(streamMock).not.toHaveBeenCalled();
    expect(verdict.allowed).toBe(true);
  });

  it('screens a staged result far past the size the in-memory classifier gives up at', async () => {
    const large = Buffer.alloc(7 * 1024 * 1024, 0x3b);
    large.write('staged-video-stand-in', 6 * 1024 * 1024);
    const largePath = path.join(directory, 'large-provider-output');
    await writeFile(largePath, large);
    process.env['MODERATION_HASH_DENYLIST'] = sha256(large);

    const verdict = await moderateGeneratedMedia({
      userId: 'user_1',
      media: 'video',
      operation: 'generate',
      filePath: largePath,
      mimeType: 'video/mp4',
    });

    expect(verdict.allowed).toBe(false);
    if (verdict.allowed) throw new Error('expected a refusal');
    expect(verdict.reason).toBe('output_hash_denylist');
  });

  it('rejects rather than allowing when the staged file cannot be read', async () => {
    await expect(
      moderateGeneratedMedia({
        userId: 'user_1',
        media: 'video',
        operation: 'generate',
        filePath: path.join(directory, 'missing'),
        mimeType: 'video/mp4',
      }),
    ).rejects.toThrow();
  });
});

describe('recordGeneratedMediaProviderRefusal', () => {
  it('audits the provider verdict with its failure code and returns the refusal sentence', () => {
    const refusal = recordGeneratedMediaProviderRefusal({
      userId: 'user_1',
      media: 'video',
      operation: 'generate',
      providerFailureCode: 'SAFETY.INPUT.TEXT',
      prompt: 'a sunset',
    });

    expect(refusal).toBe(GENERATED_OUTPUT_REFUSAL);
    expect(loggerMock.error).toHaveBeenCalledWith(
      expect.objectContaining({
        surface: 'generated-output',
        action: 'block',
        categories: ['provider_safety'],
        ruleIds: [
          'managed-video.output.provider-safety',
          'operation:generate',
          'providerFailureCode:SAFETY.INPUT.TEXT',
        ],
      }),
      expect.any(String),
    );
  });
});

describe('moderateUploadedImage', () => {
  it('accepts a real image and a format this parser does not know', () => {
    expect(moderateUploadedImage(PNG_1X1).allowed).toBe(true);
    expect(moderateUploadedImage(Buffer.from('not an image at all')).allowed).toBe(true);
  });

  it('refuses empty bytes and a truncated image of a recognised format', () => {
    expect(moderateUploadedImage(Buffer.alloc(0)).reason).toBe('empty');
    expect(moderateUploadedImage(PNG_1X1.subarray(0, 40)).reason).toBe('malformed');
  });

  it('refuses a polyglot whose payload sits past the image terminator', () => {
    expect(moderateUploadedImage(Buffer.concat([PNG_1X1, Buffer.alloc(64, 0x41)])).reason).toBe(
      'malformed',
    );
  });

  it('refuses markup dressed as an image upload', () => {
    expect(
      moderateUploadedImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'))
        .reason,
    ).toBe('active_content');
    const inlineScript = Buffer.from(['<', 'script>alert(1)<', '/script>'].join(''));
    expect(moderateUploadedImage(Buffer.concat([PNG_1X1, inlineScript])).reason).toBe(
      'active_content',
    );
  });
});

describe('parseClassifierVerdict', () => {
  it('reads a verdict out of a fenced reply and drops unknown categories', () => {
    expect(
      parseClassifierVerdict('```json\n{"verdict":"block","categories":["csae","nope"]}\n```'),
    ).toEqual({ verdict: 'block', categories: ['csae'] });
  });

  it('returns null when the reply is not a verdict', () => {
    expect(parseClassifierVerdict('I cannot help with that')).toBeNull();
    expect(parseClassifierVerdict('{"verdict":"maybe"}')).toBeNull();
  });
});
