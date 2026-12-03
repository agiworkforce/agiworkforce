import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getDefaultModelFor } from '@agiworkforce/types';

const WEB_APP = join(__dirname, '..', '..');
const REPO_ROOT = join(WEB_APP, '..', '..', '..');

interface RegistryRoute {
  modelKey: string;
  provider: string;
  developer: string;
  gateway: string | null;
  isDefault: boolean;
  trustModes: readonly string[];
  availability: string;
  selectable: boolean;
  commercialStatus: string;
  qualification?: { status: string };
}

interface Registry {
  developers: Record<string, { label: string }>;
  routes: Record<string, RegistryRoute>;
  policies: {
    auto: {
      tierAllowedSlots: Record<string, string[]>;
      slots: Record<string, { modelKey: string }>;
    };
  };
}

interface ProviderCatalog {
  providers: Record<string, { label: string }>;
}

function collapsed(source: string): string {
  return source.replace(/\s+/gu, ' ').replace(/&rsquo;/gu, '’');
}

const privacy = collapsed(readFileSync(join(WEB_APP, 'privacy', 'page.tsx'), 'utf8'));
const registry = JSON.parse(
  readFileSync(
    join(REPO_ROOT, 'packages', 'ai', 'model-registry', 'generated', 'registry.json'),
    'utf8',
  ),
) as Registry;
const providerCatalog = JSON.parse(
  readFileSync(join(REPO_ROOT, 'packages', 'contracts', 'types', 'src', 'models.json'), 'utf8'),
) as ProviderCatalog;

/**
 * A route that can carry a managed Free chat at all, by the dimensions route
 * admission refuses on whatever the request: a held or unqualified transport, an
 * experimental or blocked route, or one that is not live. The default route of a
 * model is not the one served when its transport is held.
 */
function servesManagedTraffic(route: RegistryRoute): boolean {
  return (
    route.trustModes.includes('managed_cloud') &&
    route.availability === 'live' &&
    route.selectable &&
    route.commercialStatus !== 'experimental_only' &&
    route.commercialStatus !== 'blocked' &&
    (route.qualification === undefined || route.qualification.status === 'qualified')
  );
}

interface ServedFreeModel {
  developer: string;
  route: RegistryRoute;
}

function servedFreeModelsBesidesTheDefault(): ServedFreeModel[] {
  const auto = registry.policies.auto;
  const defaultModel = getDefaultModelFor('free', 'chat');
  const pickable = [
    ...new Set((auto.tierAllowedSlots['free'] ?? []).map((slot) => auto.slots[slot]?.modelKey)),
  ].filter((model): model is string => Boolean(model) && model !== defaultModel);
  return pickable.map((model) => {
    const served = Object.values(registry.routes).filter(
      (candidate) => candidate.modelKey === model && servesManagedTraffic(candidate),
    );
    expect(served.length, `${model} has no route that can serve a Free chat`).toBeGreaterThan(0);
    const route = served.find((candidate) => candidate.isDefault) ?? served[0]!;
    const developer = registry.developers[route.developer]?.label;
    expect(developer, `${route.developer} has no display label`).toBeDefined();
    return { developer: developer!, route };
  });
}

describe('/privacy, the Free plan models', () => {
  it('says AGI chooses only the default model and the person may pick another, with no size for the allowance', () => {
    expect(privacy).toContain(
      'On the Free plan, AGI chooses the default model and you may pick another model the plan includes, within a usage allowance.',
    );
    expect(privacy).not.toMatch(
      /runs on a model AGI chooses|small usage allowance|paid plans with more capacity/u,
    );
  });

  it('names who receives a chat on every Free model a person may pick, by the route that serves it', () => {
    const models = servedFreeModelsBesidesTheDefault();
    expect(models.length).toBeGreaterThan(0);
    const developers = [...new Set(models.map(({ developer }) => developer))].join(' or ');
    expect(privacy).toContain(`A Free account may also pick a model from ${developers}.`);
    for (const { developer, route } of models) {
      const recipient = route.gateway
        ? `goes through ${providerCatalog.providers[route.gateway]?.label}`
        : `goes to ${registry.developers[route.provider]?.label}`;
      expect(privacy.toLowerCase(), `${developer} via ${route.provider}`).toContain(
        `a chat on the ${developer} model ${recipient}`.toLowerCase(),
      );
    }
  });
});
