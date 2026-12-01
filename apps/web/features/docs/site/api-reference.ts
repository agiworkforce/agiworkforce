import openapi from '@/public/openapi.json';
import { headingAnchor } from '@/lib/support/doc-topics';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };

const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;
const SCHEMA_TABLE_DEPTH = 2;
const SECURITY_LABELS: Readonly<Record<string, string>> = {
  BearerAuth: 'session token',
  ApiKeyAuth: 'AGI API key',
  WorkspaceApiKeyAuth: 'workspace API key',
};

export interface ApiReferenceOperation {
  method: string;
  path: string;
  summary: string;
  anchor: string;
}

export interface ApiReferenceTag {
  slug: string;
  name: string;
  operations: readonly ApiReferenceOperation[];
  markdown: string;
}

const spec = openapi as unknown as JsonObject;

function isObject(value: Json | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: Json | undefined): string {
  return typeof value === 'string' ? value : '';
}

function resolveRef(value: Json | undefined, seen: ReadonlySet<string> = new Set()): JsonObject {
  if (!isObject(value)) return {};
  const ref = text(value['$ref']);
  if (!ref.startsWith('#/') || seen.has(ref)) return value;
  let target: Json | undefined = spec;
  for (const part of ref.slice(2).split('/')) target = isObject(target) ? target[part] : undefined;
  return resolveRef(target, new Set([...seen, ref]));
}

function refName(value: Json | undefined): string | null {
  const ref = isObject(value) ? text(value['$ref']) : '';
  return ref ? (ref.split('/').at(-1) ?? null) : null;
}

function mergedSchema(value: Json | undefined): JsonObject {
  const schema = resolveRef(value);
  const parts = schema['allOf'];
  if (!Array.isArray(parts)) return schema;
  const properties: JsonObject = {};
  const required: Json[] = [];
  for (const part of parts) {
    const resolved = mergedSchema(part);
    if (isObject(resolved['properties'])) Object.assign(properties, resolved['properties']);
    if (Array.isArray(resolved['required'])) required.push(...resolved['required']);
  }
  return { ...schema, type: 'object', properties, required };
}

function typeLabel(value: Json | undefined): string {
  const name = refName(value);
  const schema = mergedSchema(value);
  const variants = schema['oneOf'] ?? schema['anyOf'];
  if (Array.isArray(variants)) return variants.map((variant) => typeLabel(variant)).join(' or ');
  if (Array.isArray(schema['enum'])) {
    return schema['enum'].map((entry) => `\`${JSON.stringify(entry)}\``).join(', ');
  }
  const type = Array.isArray(schema['type'])
    ? schema['type'].map(String).join(' or ')
    : text(schema['type']);
  if (type === 'array') return `array of ${typeLabel(schema['items'])}`;
  if (name && (type === 'object' || !type)) return name;
  const format = text(schema['format']);
  return [type || 'object', format ? `(${format})` : ''].filter(Boolean).join(' ');
}

function inline(value: string): string {
  return value.replace(/\s*\n\s*/g, ' ').trim();
}

function propertyRows(value: Json | undefined, prefix: string, depth: number): string[] {
  const schema = mergedSchema(value);
  const properties = schema['properties'];
  if (!isObject(properties)) return [];
  const required = new Set(Array.isArray(schema['required']) ? schema['required'].map(String) : []);
  const rows: string[] = [];
  for (const [name, property] of Object.entries(properties)) {
    const resolved = mergedSchema(property);
    const field = `${prefix}${name}`;
    rows.push(
      fieldLine(field, typeLabel(property), required.has(name), text(resolved['description'])),
    );
    if (depth + 1 < SCHEMA_TABLE_DEPTH) {
      const nested =
        text(resolved['type']) === 'array' ? mergedSchema(resolved['items']) : resolved;
      const suffix = text(resolved['type']) === 'array' ? '[].' : '.';
      rows.push(...propertyRows(nested, `${field}${suffix}`, depth + 1));
    }
  }
  return rows;
}

function fieldLine(name: string, type: string, required: boolean, description: string): string {
  const detail = [type, required ? 'required' : 'optional'].join(', ');
  const tail = description ? ` ${inline(description)}` : '';
  return `- \`${name}\` (${inline(detail)}).${tail}`;
}

function schemaTable(value: Json | undefined): string {
  const rows = propertyRows(value, '', 0);
  return rows.length === 0 ? `Type: ${typeLabel(value)}.` : rows.join('\n');
}

function credentialLine(operation: JsonObject): string {
  const security = Array.isArray(operation['security'])
    ? operation['security']
    : Array.isArray(spec['security'])
      ? spec['security']
      : [];
  const names = security.flatMap((entry) => (isObject(entry) ? Object.keys(entry) : []));
  const labels = names.map((name) => SECURITY_LABELS[name] ?? name);
  const anonymous = security.some((entry) => isObject(entry) && Object.keys(entry).length === 0);
  const parts = [labels.length > 0 ? `Accepts: ${labels.join(', ')}.` : ''];
  if (anonymous) parts.push('Also answers without a credential.');
  const keyScope = text(operation['x-agi-api-key-scope']);
  if (keyScope) parts.push(`API key scope: \`${keyScope}\`.`);
  const workspaceScope = text(operation['x-agi-workspace-scope']);
  if (workspaceScope) parts.push(`Workspace key scope: \`${workspaceScope}\`.`);
  return parts.filter(Boolean).join(' ');
}

function parameterTable(operation: JsonObject, pathItem: JsonObject): string | null {
  const parameters = [
    ...(Array.isArray(pathItem['parameters']) ? pathItem['parameters'] : []),
    ...(Array.isArray(operation['parameters']) ? operation['parameters'] : []),
  ].map((parameter) => resolveRef(parameter));
  if (parameters.length === 0) return null;
  return parameters
    .map((parameter) =>
      fieldLine(
        text(parameter['name']),
        `${typeLabel(parameter['schema'])} in ${text(parameter['in'])}`,
        parameter['required'] === true,
        text(parameter['description']),
      ),
    )
    .join('\n');
}

function bodyContent(container: Json | undefined): { type: string; schema: Json | undefined }[] {
  const content = isObject(container) ? container['content'] : undefined;
  if (!isObject(content)) return [];
  return Object.entries(content).map(([type, media]) => ({
    type,
    schema: isObject(media) ? media['schema'] : undefined,
  }));
}

function operationMarkdown(
  method: string,
  path: string,
  operation: JsonObject,
  pathItem: JsonObject,
): string {
  const lines = [`## ${text(operation['summary']) || `${method.toUpperCase()} ${path}`}`, ''];
  lines.push('```http', `${method.toUpperCase()} ${path}`, '```', '');
  const description = text(operation['description']);
  if (description) lines.push(description, '');
  lines.push(credentialLine(operation), '');
  const parameters = parameterTable(operation, pathItem);
  if (parameters) lines.push('### Parameters', '', parameters, '');
  const requestBody = resolveRef(operation['requestBody']);
  for (const { type, schema } of bodyContent(requestBody)) {
    lines.push(`### Request body (${type})`, '', schemaTable(schema), '');
  }
  const responses = operation['responses'];
  if (isObject(responses)) {
    lines.push('### Responses', '');
    for (const [status, raw] of Object.entries(responses)) {
      const response = resolveRef(raw);
      const body = bodyContent(response)
        .map(({ schema }) => typeLabel(schema))
        .join(', ');
      const meaning = inline(text(response['description']));
      lines.push(`- **${status}**${meaning ? ` ${meaning}.` : ''}${body ? ` Body: ${body}.` : ''}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

function tagSlug(name: string): string {
  return headingAnchor(name);
}

function buildTags(): readonly ApiReferenceTag[] {
  const paths = isObject(spec['paths']) ? spec['paths'] : {};
  const byTag = new Map<string, { operations: ApiReferenceOperation[]; sections: string[] }>();
  for (const [path, rawItem] of Object.entries(paths)) {
    if (!isObject(rawItem)) continue;
    for (const method of HTTP_METHODS) {
      const operation = rawItem[method];
      if (!isObject(operation)) continue;
      const tags = Array.isArray(operation['tags']) ? operation['tags'].map(String) : [];
      const tag = tags[0] ?? 'Other';
      const entry = byTag.get(tag) ?? { operations: [], sections: [] };
      byTag.set(tag, entry);
      const summary = text(operation['summary']) || `${method.toUpperCase()} ${path}`;
      entry.operations.push({ method, path, summary, anchor: headingAnchor(summary) });
      entry.sections.push(operationMarkdown(method, path, operation, rawItem));
    }
  }
  return [...byTag.entries()].map(([name, entry]) => ({
    slug: tagSlug(name),
    name,
    operations: entry.operations,
    markdown: entry.sections.join('\n'),
  }));
}

let cachedTags: readonly ApiReferenceTag[] | null = null;

export function apiReferenceTags(): readonly ApiReferenceTag[] {
  cachedTags ??= buildTags();
  return cachedTags;
}

export function apiReferenceServerUrl(): string {
  const servers = Array.isArray(spec['servers']) ? spec['servers'] : [];
  const first = servers[0];
  return isObject(first) ? text(first['url']) : '';
}

export function apiReferenceIndexMarkdown(tagPath: (slug: string) => string): string {
  return apiReferenceTags()
    .map((tag) =>
      [
        `## ${tag.name}`,
        '',
        ...tag.operations.map(
          (operation) =>
            `- [\`${operation.method.toUpperCase()} ${operation.path}\`](${tagPath(tag.slug)}#${operation.anchor}): ${operation.summary}`,
        ),
        '',
      ].join('\n'),
    )
    .join('\n');
}
