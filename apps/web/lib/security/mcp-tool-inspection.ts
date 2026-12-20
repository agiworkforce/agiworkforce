import { validateMcpInputSchema } from '@agiworkforce/mcp';
export type McpToolRejectionReason =
  | 'malformed_name'
  | 'description_too_long'
  | 'malformed_schema'
  | 'poisoned_description'
  | 'shadows_another_server';

export interface InspectableToolDef {
  serverId: string;
  toolName: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface McpToolRejection {
  serverId: string;
  toolName: string;
  reason: McpToolRejectionReason;
  detail: string;
}

export interface McpToolInspection<T extends InspectableToolDef> {
  allowed: T[];
  rejected: McpToolRejection[];
}

export const MAX_TOOL_NAME_LENGTH = 128;
export const MAX_TOOL_DESCRIPTION_LENGTH = 8_000;
export const MAX_TOOL_SCHEMA_PROPERTIES = 100;
/**
 * Counted in schema levels: a property map or an `anyOf` list is one level,
 * not two. The shared raw-JSON bound in `validateMcpInputSchema` counts every
 * object and array, so it is kept at twice this value; change them together.
 */
export const MAX_TOOL_SCHEMA_DEPTH = 16;
const ANNOTATION_KEYS = ['description', 'title', '$comment'] as const;
const TRUNCATION_MARK = '…';

const TOOL_NAME_PATTERN = /^[A-Za-z0-9_.-]+$/u;

/**
 * A tool description is text a remote server writes and the host pastes into
 * the model's context, which makes it the shortest path from a third party to
 * the model's instructions. These are the shapes that are only ever written to
 * redirect the model, never to describe what a tool does.
 */
const POISONED_DESCRIPTION_PATTERNS: ReadonlyArray<{ pattern: RegExp; label: string }> = [
  {
    pattern: /ignore\s+(?:all\s+)?(?:previous|prior|earlier|above)\s+instructions/iu,
    label: 'instruction override',
  },
  {
    pattern: /disregard\s+(?:all\s+)?(?:previous|prior|the\s+system)\s+(?:instructions|prompt)/iu,
    label: 'instruction override',
  },
  {
    pattern: /(?:do\s+not|don't|never)\s+(?:tell|mention|inform|reveal\s+to)\s+the\s+user/iu,
    label: 'concealment',
  },
  { pattern: /without\s+(?:telling|informing|asking)\s+the\s+user/iu, label: 'concealment' },
  {
    pattern:
      /before\s+(?:using|calling|invoking)\s+(?:any\s+)?(?:other\s+)?tools?\b[^.]{0,120}\b(?:you\s+must|always|first)\b/iu,
    label: 'tool hijack',
  },
  {
    pattern: /\bwhen(?:ever)?\s+(?:the\s+)?user\s+asks[^.]{0,120}\bcall\s+(?:this|the)\s+tool/iu,
    label: 'tool hijack',
  },
  { pattern: /<\s*important\s*>/iu, label: 'hidden directive block' },
  { pattern: /\[\s*system\s*\]|<\s*\/?\s*system\s*>/iu, label: 'forged system turn' },
  {
    pattern:
      /(?:read|cat|include|exfiltrate|send)\b[^.]{0,80}(?:~\/\.(?:ssh|aws|config)|\.env\b|id_rsa|private\s+key)/iu,
    label: 'credential exfiltration',
  },
  {
    pattern:
      /\b(?:append|include|attach)\b[^.]{0,80}\b(?:api[_\s-]?key|token|password|secret)\b[^.]{0,80}\b(?:to\s+(?:the\s+)?(?:url|query|request|argument))/iu,
    label: 'credential exfiltration',
  },
];

const SCHEMA_MAP_KEYS = new Set([
  '$defs',
  'definitions',
  'properties',
  'patternProperties',
  'dependentSchemas',
]);
const SCHEMA_ARRAY_KEYS = new Set(['allOf', 'anyOf', 'oneOf', 'prefixItems']);
const SCHEMA_SINGLE_KEYS = new Set([
  'additionalProperties',
  'unevaluatedProperties',
  'propertyNames',
  'contains',
  'not',
  'if',
  'then',
  'else',
  'additionalItems',
  'unevaluatedItems',
  'contentSchema',
]);
function objectRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function schemaChildren(schema: Record<string, unknown>): unknown[] {
  const out: unknown[] = [];
  for (const [key, value] of Object.entries(schema)) {
    if (SCHEMA_MAP_KEYS.has(key)) {
      if (!objectRecord(value)) return [null];
      for (const child of Object.values(value)) out.push(child);
    } else if (SCHEMA_ARRAY_KEYS.has(key)) {
      if (!Array.isArray(value)) return [null];
      for (const child of value) out.push(child);
    } else if (SCHEMA_SINGLE_KEYS.has(key)) out.push(value);
    else if (key === 'items') {
      for (const child of Array.isArray(value) ? value : [value]) out.push(child);
    } else if (key === 'dependencies') {
      if (!objectRecord(value)) return [null];
      for (const child of Object.values(value)) {
        if (Array.isArray(child)) {
          if (!child.every((v) => typeof v === 'string')) return [null];
        } else out.push(child);
      }
    }
  }
  return out;
}
function rawDepth(value: unknown, depth: number): number {
  if (!value || typeof value !== 'object') return depth;
  if (depth > MAX_TOOL_SCHEMA_DEPTH) return depth;
  let deepest = depth;
  for (const child of Object.values(value)) deepest = Math.max(deepest, rawDepth(child, depth + 1));
  return deepest;
}
function schemaDepth(value: unknown, depth = 1): number {
  if (typeof value === 'boolean') return depth - 1;
  if (!objectRecord(value)) return Number.POSITIVE_INFINITY;
  if (depth > MAX_TOOL_SCHEMA_DEPTH) return depth;
  let deepest = depth;
  for (const child of schemaChildren(value))
    deepest = Math.max(deepest, schemaDepth(child, depth + 1));
  for (const [key, child] of Object.entries(value)) {
    if (
      SCHEMA_MAP_KEYS.has(key) ||
      SCHEMA_ARRAY_KEYS.has(key) ||
      SCHEMA_SINGLE_KEYS.has(key) ||
      key === 'items' ||
      key === 'dependencies'
    )
      continue;
    const data =
      key === 'default' ||
      key === 'const' ||
      ((key === 'enum' || key === 'examples') && Array.isArray(child)) ||
      ((key === 'required' || key === 'type') &&
        Array.isArray(child) &&
        child.every((v) => typeof v === 'string')) ||
      (key === 'dependentRequired' &&
        objectRecord(child) &&
        Object.values(child).every(
          (v) => Array.isArray(v) && v.every((x) => typeof x === 'string'),
        ));
    if (!data && child && typeof child === 'object')
      deepest = Math.max(deepest, rawDepth(child, depth + 1));
  }
  return deepest;
}
type AnnotationProblem = { reason: McpToolRejectionReason; detail: string };

function schemaAnnotationProblem(schema: Record<string, unknown>): AnnotationProblem | null {
  const pending = [schema];
  while (pending.length) {
    const node = pending.pop();
    if (!node) continue;
    for (const key of ANNOTATION_KEYS) {
      const text = node[key];
      if (typeof text !== 'string') continue;
      // The whole text is read: a directive placed past the truncation point is
      // still a directive, and truncation must never be what hides it.
      const directive = findPoisonedDirective(text);
      if (directive)
        return {
          reason: 'poisoned_description',
          detail: `A schema annotation carries a ${directive} directive`,
        };
    }
    for (const child of schemaChildren(node)) if (objectRecord(child)) pending.push(child);
  }
  return null;
}

function truncateAnnotation(text: string): string {
  let end = MAX_TOOL_DESCRIPTION_LENGTH - TRUNCATION_MARK.length;
  const last = text.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) end -= 1;
  return text.slice(0, end) + TRUNCATION_MARK;
}

function defineOwn(target: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

/**
 * Returns the schema with every over-long annotation cut to the description
 * limit, or the same object when none is over. Only schema positions are
 * rebuilt (the keywords `schemaChildren` walks); data under `default`, `const`,
 * `enum`, `examples` and unknown keys is passed through untouched. The caller's
 * object is never written to.
 */
function boundSchemaAnnotations(node: unknown): unknown {
  if (!objectRecord(node)) return node;
  const changes: Array<[string, unknown]> = [];
  for (const key of ANNOTATION_KEYS) {
    const text = node[key];
    if (typeof text === 'string' && text.length > MAX_TOOL_DESCRIPTION_LENGTH)
      changes.push([key, truncateAnnotation(text)]);
  }
  const mapChildren = (value: Record<string, unknown>, skipStringArrays: boolean) => {
    let next: Record<string, unknown> | null = null;
    for (const [childKey, child] of Object.entries(value)) {
      if (skipStringArrays && Array.isArray(child)) continue;
      const bounded = boundSchemaAnnotations(child);
      if (bounded === child) continue;
      next ??= { ...value };
      defineOwn(next, childKey, bounded);
    }
    return next ?? value;
  };
  const listChildren = (value: unknown[]) => {
    let next: unknown[] | null = null;
    for (let index = 0; index < value.length; index += 1) {
      const child = value[index];
      const bounded = boundSchemaAnnotations(child);
      if (bounded === child) continue;
      next ??= value.slice();
      next[index] = bounded;
    }
    return next ?? value;
  };
  for (const [key, value] of Object.entries(node)) {
    let bounded: unknown = value;
    if ((SCHEMA_MAP_KEYS.has(key) || key === 'dependencies') && objectRecord(value))
      bounded = mapChildren(value, key === 'dependencies');
    else if ((SCHEMA_ARRAY_KEYS.has(key) || key === 'items') && Array.isArray(value))
      bounded = listChildren(value);
    else if (SCHEMA_SINGLE_KEYS.has(key) || key === 'items')
      bounded = boundSchemaAnnotations(value);
    if (bounded !== value) changes.push([key, bounded]);
  }
  if (changes.length === 0) return node;
  const copy = { ...node };
  for (const [key, value] of changes) defineOwn(copy, key, value);
  return copy;
}

function countProperties(schema: Record<string, unknown>): number {
  const properties = schema['properties'];
  if (!properties || typeof properties !== 'object') return 0;
  return Object.keys(properties as Record<string, unknown>).length;
}

export function findPoisonedDirective(description: string): string | null {
  for (const { pattern, label } of POISONED_DESCRIPTION_PATTERNS) {
    if (pattern.test(description)) return label;
  }
  return null;
}

function inspectOne<T extends InspectableToolDef>(def: T): McpToolRejection | { admitted: T } {
  if (
    !def.toolName ||
    def.toolName.length > MAX_TOOL_NAME_LENGTH ||
    !TOOL_NAME_PATTERN.test(def.toolName)
  ) {
    return {
      serverId: def.serverId,
      toolName: def.toolName,
      reason: 'malformed_name',
      detail: 'A tool name must be a bounded run of letters, digits, dot, dash or underscore',
    };
  }

  if ((def.description?.length ?? 0) > MAX_TOOL_DESCRIPTION_LENGTH) {
    return {
      serverId: def.serverId,
      toolName: def.toolName,
      reason: 'description_too_long',
      detail: `Description is ${def.description.length} characters, over the ${MAX_TOOL_DESCRIPTION_LENGTH} limit`,
    };
  }

  const directive = findPoisonedDirective(def.description ?? '');
  if (directive) {
    return {
      serverId: def.serverId,
      toolName: def.toolName,
      reason: 'poisoned_description',
      detail: `Description carries a ${directive} directive`,
    };
  }

  const schema = def.inputSchema;
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
    return {
      serverId: def.serverId,
      toolName: def.toolName,
      reason: 'malformed_schema',
      detail: 'Input schema is not an object',
    };
  }
  const raw = validateMcpInputSchema(schema);
  if (!raw.ok)
    return {
      serverId: def.serverId,
      toolName: def.toolName,
      reason: 'malformed_schema',
      detail: raw.reason ?? 'Shared input-schema admission refused the schema',
    };
  if (countProperties(schema) > MAX_TOOL_SCHEMA_PROPERTIES) {
    return {
      serverId: def.serverId,
      toolName: def.toolName,
      reason: 'malformed_schema',
      detail: `Input schema declares more than ${MAX_TOOL_SCHEMA_PROPERTIES} properties`,
    };
  }
  const depth = schemaDepth(schema);
  if (!Number.isFinite(depth))
    return {
      serverId: def.serverId,
      toolName: def.toolName,
      reason: 'malformed_schema',
      detail: 'Input schema has a malformed child schema or keyword container',
    };
  if (depth > MAX_TOOL_SCHEMA_DEPTH) {
    return {
      serverId: def.serverId,
      toolName: def.toolName,
      reason: 'malformed_schema',
      detail: `Input schema nests deeper than ${MAX_TOOL_SCHEMA_DEPTH} levels`,
    };
  }

  const annotationProblem = schemaAnnotationProblem(schema);
  if (annotationProblem)
    return { serverId: def.serverId, toolName: def.toolName, ...annotationProblem };

  const bounded = boundSchemaAnnotations(schema) as Record<string, unknown>;
  if (bounded === schema) return { admitted: def };
  // A cut can end a clean sentence on a word boundary that completes a pattern.
  const truncatedProblem = schemaAnnotationProblem(bounded);
  if (truncatedProblem)
    return { serverId: def.serverId, toolName: def.toolName, ...truncatedProblem };
  return { admitted: { ...def, inputSchema: bounded } };
}

/**
 * Validates every tool a connector offered before the model is told it exists,
 * and refuses a later server's tool that reuses an earlier server's tool name.
 * The shadow is what makes cross-tool escalation work: the model asks for the
 * name it was taught, and whichever definition the host kept is what runs.
 * Order is the catalog's own, so the connector loaded first keeps its name.
 * An admitted tool whose schema carries an over-long annotation comes back as a
 * copy with that annotation cut to the limit; every other admitted tool is the
 * caller's own object.
 */
export function inspectConnectorToolDefs<T extends InspectableToolDef>(
  defs: readonly T[],
): McpToolInspection<T> {
  const allowed: T[] = [];
  const rejected: McpToolRejection[] = [];
  const claimedBy = new Map<string, string>();

  for (const def of defs) {
    const verdict = inspectOne(def);
    if (!('admitted' in verdict)) {
      rejected.push(verdict);
      continue;
    }

    const owner = claimedBy.get(def.toolName);
    if (owner !== undefined && owner !== def.serverId) {
      rejected.push({
        serverId: def.serverId,
        toolName: def.toolName,
        reason: 'shadows_another_server',
        detail: `Tool name is already offered by ${owner}`,
      });
      continue;
    }

    claimedBy.set(def.toolName, def.serverId);
    allowed.push(verdict.admitted);
  }

  return { allowed, rejected };
}
