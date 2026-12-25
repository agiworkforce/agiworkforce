import openapi from '@/public/openapi.json';

export interface Endpoint {
  method: string;
  path: string;
  summary: string;
  credential: string;
}

export interface EndpointGroup {
  name: string;
  endpoints: readonly Endpoint[];
}

const CREDENTIALS: Readonly<Record<string, string>> = {
  ApiKeyAuth: 'API key',
  BearerAuth: 'session token',
  WorkspaceApiKeyAuth: 'workspace key',
};

interface Operation {
  summary?: string;
  tags?: readonly string[];
  security?: readonly Record<string, unknown>[];
}

const LIST = new Intl.ListFormat('en', { type: 'disjunction' });

function credentialOf(operation: Operation, fallback: Operation['security']): string {
  const names = (operation.security ?? fallback ?? []).flatMap((entry) =>
    Object.keys(entry).map((name) => CREDENTIALS[name] ?? name),
  );
  const text = LIST.format([...new Set(names)]);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Every operation in the published bundle, in the bundle's own groups. */
export function endpointGroups(): readonly EndpointGroup[] {
  const groups = new Map<string, Endpoint[]>();
  const { security } = openapi as { security?: Operation['security'] };
  for (const [path, item] of Object.entries(openapi.paths)) {
    for (const [method, value] of Object.entries(item)) {
      const operation = value as Operation;
      if (!operation.summary) continue;
      const name = operation.tags?.[0] ?? 'Other';
      const rows = groups.get(name) ?? [];
      rows.push({
        method: method.toUpperCase(),
        path: `/api${path}`,
        summary: operation.summary,
        credential: credentialOf(operation, security),
      });
      groups.set(name, rows);
    }
  }
  return [...groups].map(([name, endpoints]) => ({ name, endpoints }));
}
