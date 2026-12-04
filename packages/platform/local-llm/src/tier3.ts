import type { GenerateOptions, GenerateResult } from './types';
import { getModelById } from './catalog';
import { buildMultimodalMessages, type LlamaMessage } from './multimodal';
import { RunawayOutputGuard } from './runaway';

interface LlamaContext {
  completion: (
    params: {
      messages: LlamaMessage[];
      stop: string[];
    },
    onToken?: (data: { token: string }) => void,
  ) => Promise<{ text?: string; content?: string }>;
  initMultimodal?: (params: { path: string; use_gpu?: boolean }) => Promise<boolean>;
  stopCompletion?: () => Promise<void>;
  release: () => Promise<void>;
}

type InitLlamaFn = (opts: {
  model: string;
  n_ctx?: number;
  n_threads?: number;
  n_gpu_layers?: number;
  ctx_shift?: boolean;
}) => Promise<LlamaContext>;

async function getLlamaRnModule(): Promise<InitLlamaFn | null> {
  if (_llamaModuleOverride) return _llamaModuleOverride;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('llama.rn') as { initLlama?: InitLlamaFn };
    return mod.initLlama ?? null;
  } catch {
    return null;
  }
}

let _llamaContext: LlamaContext | null = null;
let _loadedModelPath: string | null = null;
let _loadedContextTokens: number | null = null;
let _loadedMmprojPath: string | null = null;
let _multimodalReady = false;
let _llamaModuleOverride: InitLlamaFn | null = null;
let _loadPromise: Promise<void> | null = null;

const DEFAULT_CONTEXT_TOKENS = 4096;
const MAX_MOBILE_CONTEXT_TOKENS = 8192;

const STOP_WORDS = [
  '</s>',
  '<|end|>',
  '<|eot_id|>',
  '<|end_of_text|>',
  '<|im_end|>',
  '<|EOT|>',
  '<|END_OF_TURN_TOKEN|>',
  '<|end_of_turn|>',
  '<|endoftext|>',
];

export function _setLlamaModuleForTesting(initLlama: InitLlamaFn | null): void {
  _llamaModuleOverride = initLlama;
}

export function tier3LoadedModelPath(): string | null {
  return _llamaContext ? _loadedModelPath : null;
}

export function tier3IsMultimodalReady(): boolean {
  return Boolean(_llamaContext) && _multimodalReady;
}

function resolveContextTokens(modelId: string | undefined): number {
  const catalogContext = modelId ? getModelById(modelId)?.contextWindow : undefined;
  if (!catalogContext || !Number.isFinite(catalogContext)) return DEFAULT_CONTEXT_TOKENS;
  return Math.max(DEFAULT_CONTEXT_TOKENS, Math.min(catalogContext, MAX_MOBILE_CONTEXT_TOKENS));
}

function isLoaded(modelPath: string, contextTokens: number, mmprojPath: string | null): boolean {
  return (
    _loadedModelPath === modelPath &&
    _loadedContextTokens === contextTokens &&
    _loadedMmprojPath === (mmprojPath ?? null) &&
    !!_llamaContext
  );
}

async function loadContext(
  modelPath: string,
  contextTokens: number,
  mmprojPath: string | null,
): Promise<void> {
  const initLlama = await getLlamaRnModule();
  if (!initLlama) throw new Error('llama.rn not installed');

  _loadPromise = (async () => {
    if (_llamaContext) {
      await _llamaContext.release();
      _llamaContext = null;
      _loadedModelPath = null;
      _loadedMmprojPath = null;
      _multimodalReady = false;
    }

    const context = await initLlama({
      model: modelPath,
      n_ctx: contextTokens,
      ...(mmprojPath ? { ctx_shift: false, n_gpu_layers: 99 } : {}),
    });

    let multimodalReady = false;
    if (mmprojPath) {
      if (typeof context.initMultimodal !== 'function') {
        console.warn(
          '[local-llm] llama.rn build lacks initMultimodal, vision disabled, text still works.',
        );
      } else {
        try {
          multimodalReady =
            (await context.initMultimodal({ path: mmprojPath, use_gpu: true })) === true;
          if (!multimodalReady) {
            console.warn(
              '[local-llm] initMultimodal returned false, mmproj not loaded, vision off.',
            );
          }
        } catch (error) {
          console.warn('[local-llm] initMultimodal threw, vision off:', error);
          multimodalReady = false;
        }
      }
    }

    _llamaContext = context;
    _loadedModelPath = modelPath;
    _loadedContextTokens = contextTokens;
    _loadedMmprojPath = mmprojPath ?? null;
    _multimodalReady = multimodalReady;
  })();

  try {
    await _loadPromise;
  } finally {
    _loadPromise = null;
  }
}

export async function tier3LoadModel(modelPath: string, modelId?: string): Promise<void> {
  const contextTokens = resolveContextTokens(modelId);
  if (isLoaded(modelPath, contextTokens, null)) return;
  if (_loadPromise) {
    await _loadPromise;
    if (isLoaded(modelPath, contextTokens, null)) return;
  }
  await loadContext(modelPath, contextTokens, null);
}

export async function tier3LoadMultimodalModel(
  modelPath: string,
  mmprojPath: string,
  modelId?: string,
): Promise<void> {
  const contextTokens = resolveContextTokens(modelId);
  if (isLoaded(modelPath, contextTokens, mmprojPath)) return;
  if (_loadPromise) {
    await _loadPromise;
    if (isLoaded(modelPath, contextTokens, mmprojPath)) return;
  }
  await loadContext(modelPath, contextTokens, mmprojPath);
}

function buildMessages(opts: GenerateOptions): LlamaMessage[] {
  return buildMultimodalMessages({
    systemPrompt: opts.systemPrompt,
    messages: opts.messages,
    prompt: opts.prompt,
    images: _multimodalReady ? opts.images : undefined,
  });
}

export async function tier3Generate(
  modelPath: string,
  opts: GenerateOptions,
): Promise<GenerateResult> {
  const contextTokens = resolveContextTokens(opts.modelId);
  const wantMmproj = opts.mmprojPath ?? null;
  if (!isLoaded(modelPath, contextTokens, wantMmproj)) {
    if (wantMmproj) {
      await tier3LoadMultimodalModel(modelPath, wantMmproj, opts.modelId);
    } else {
      await tier3LoadModel(modelPath, opts.modelId);
    }
  }

  if (!_llamaContext) throw new Error('llama.rn context not initialized');

  const context = _llamaContext;
  let aborted = false;
  const stopNative = () => {
    void context.stopCompletion?.().catch((error) => {
      console.warn('[local-llm] Failed to stop llama.rn completion:', error);
    });
  };
  const abortHandler = () => {
    aborted = true;
    stopNative();
  };
  const guard = new RunawayOutputGuard();
  let stoppedRunaway = false;
  if (opts.signal?.aborted) {
    opts.onDone?.({ aborted: true, reason: 'cancel' });
    return { text: '', runtime: 'llama_rn', aborted: true };
  }
  opts.signal?.addEventListener('abort', abortHandler, { once: true });

  let result: { text?: string; content?: string };
  try {
    result = await context.completion(
      {
        messages: buildMessages(opts),
        stop: STOP_WORDS,
      },
      ({ token }) => {
        if (aborted) return;
        if (guard.accept(token)) {
          opts.onToken?.(token);
        } else if (!stoppedRunaway) {
          stoppedRunaway = true;
          stopNative();
        }
      },
    );
  } finally {
    opts.signal?.removeEventListener('abort', abortHandler);
  }
  aborted = aborted || !!opts.signal?.aborted;
  opts.onDone?.({ aborted });
  return {
    text: aborted ? '' : guard.finalText(result.text ?? result.content ?? ''),
    runtime: 'llama_rn',
    aborted,
  };
}

export async function tier3Release(): Promise<void> {
  _loadPromise = null;
  if (_llamaContext) {
    await _llamaContext.release();
    _llamaContext = null;
    _loadedModelPath = null;
    _loadedContextTokens = null;
    _loadedMmprojPath = null;
    _multimodalReady = false;
  }
}
