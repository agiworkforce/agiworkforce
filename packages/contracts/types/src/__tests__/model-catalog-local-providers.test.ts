import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getProviderSurface } from '../model-catalog';

type ModelRegistryModule = typeof import('@agiworkforce/model-registry');

// DESKTOP-LOCAL-PROVIDER-TRUST-CLASSIFICATION-DRIFT-01: the local provider list
// was once a hardcoded ['ollama'] and went stale when LM Studio was added. It is
// now derived from the harnesses the registry marks as local. The expectations
// below read the catalog file itself, never the module under test, so a list
// that drifts from the catalog fails here.

const HARNESS_CATALOG = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../ai/model-registry/catalog/harnesses.json',
);

interface CatalogHarness {
  provider: string;
  trustModes: string[];
}

function readCatalogHarnesses(): CatalogHarness[] {
  const catalog = JSON.parse(fs.readFileSync(HARNESS_CATALOG, 'utf8')) as {
    harnesses: Record<string, CatalogHarness>;
  };
  return Object.values(catalog.harnesses);
}

function providersWhere(predicate: (harness: CatalogHarness) => boolean): string[] {
  return [
    ...new Set(
      readCatalogHarnesses()
        .filter(predicate)
        .map((harness) => harness.provider),
    ),
  ];
}

afterEach(() => {
  vi.doUnmock('@agiworkforce/model-registry');
  vi.resetModules();
});

describe('local provider classification follows the registry harness trust modes', () => {
  it('reads at least the two local runtimes the product ships harnesses for', () => {
    const local = providersWhere((harness) => harness.trustModes.includes('local'));
    expect(local).toEqual(expect.arrayContaining(['ollama', 'lmstudio']));
  });

  it('resolves every provider with a local harness to the local surface', () => {
    for (const provider of providersWhere((harness) => harness.trustModes.includes('local'))) {
      expect(getProviderSurface(provider), `${provider} must resolve to local`).toBe('local');
    }
  });

  it('resolves a local provider whatever the case of the name it is asked for', () => {
    expect(getProviderSurface('LMStudio')).toBe('local');
    expect(getProviderSurface('Ollama')).toBe('local');
  });

  it('never resolves a provider that only runs locally to a cloud surface', () => {
    const localOnly = providersWhere(
      (harness) => harness.trustModes.length === 1 && harness.trustModes[0] === 'local',
    );
    expect(localOnly.length).toBeGreaterThan(0);
    for (const provider of localOnly) {
      expect(['managed_cloud', 'byok']).not.toContain(getProviderSurface(provider));
    }
  });

  it('never resolves a provider that has a cloud harness to the local surface', () => {
    const cloud = providersWhere(
      (harness) =>
        !harness.trustModes.includes('local') &&
        (harness.trustModes.includes('managed_cloud') || harness.trustModes.includes('byok')),
    );
    const alsoLocal = new Set(providersWhere((harness) => harness.trustModes.includes('local')));
    for (const provider of cloud.filter((id) => !alsoLocal.has(id))) {
      expect(getProviderSurface(provider), `${provider} is not local`).not.toBe('local');
    }
  });

  it('resolves the local runtimes the desktop serves to the local surface', () => {
    // The desktop serves llama.cpp and vLLM through its OpenAI-compatible adapter; without a
    // registered harness they resolved to hidden.
    for (const provider of ['llamacpp', 'vllm']) {
      expect(getProviderSurface(provider), `${provider} must resolve to local`).toBe('local');
    }
  });

  it('picks up a newly registered local harness without any list being edited', async () => {
    const actual = await vi.importActual<ModelRegistryModule>('@agiworkforce/model-registry');
    vi.resetModules();
    vi.doMock('@agiworkforce/model-registry', () => ({
      ...actual,
      modelRegistry: {
        ...actual.modelRegistry,
        harnesses: {
          ...actual.modelRegistry.harnesses,
          'fixture-runtime/chat': {
            provider: 'fixture_runtime',
            apiFamily: 'chat_completions',
            trustModes: ['local'],
          },
        },
      },
    }));

    const catalog = await import('../model-catalog');

    expect(catalog.getProviderSurface('fixture_runtime')).toBe('local');
    expect(catalog.getProviderSurface('ollama')).toBe('local');
  });

  it('keeps an unregistered provider hidden, never local', () => {
    expect(getProviderSurface('fixture_runtime')).toBe('hidden');
  });
});
