export const DYNAMIC_PAGE_ROUTES = [
  '/admin/staff/[role]',
  '/blog/[slug]',
  '/compare/[slug]',
  '/chat/[sessionId]',
  '/chat/agents/[id]',
  '/chat/agents/[id]/edit',
  '/chat/computer/[agentId]',
  '/chat/from-share/[token]',
  '/chat/projects/[id]',
  '/chat/sites/[token]',
  '/code/[sessionId]',
  '/code/[sessionId]/security',
  '/code/shared/[token]',
  '/connect/[deviceType]',
  '/connectors/mcp-directory/[...id]',
  '/docs/[...slug]',
  '/gallery/[templateId]',
  '/help/[slug]',
  '/help/collections/[id]',
  '/legal/archive/[policy]',
  '/legal/archive/[policy]/[date]',
  '/open/[target]/[id]',
  '/pair/[code]',
  '/plugins/[id]',
  '/quick-ask/[sessionId]',
  '/release-notes/[slug]',
  '/settings/[section]',
  '/share/[token]',
  '/share/schedules/[token]',
  '/shared-artifact/[token]',
  '/upgrade/[plan]',
  '/use-cases/[slug]',
] as const;

export const STATIC_SEGMENTS_BESIDE_PARAMS: Readonly<Record<string, readonly string[]>> = {
  '/blog': ['multi-model-ai-vs-separate-subscriptions'],
  '/chat': [
    'agents',
    'artifacts',
    'chats',
    'code',
    'computer',
    'customize',
    'finance',
    'from-share',
    'health',
    'images',
    'library',
    'live-artifacts',
    'projects',
    'schedules',
    'sites',
    'study',
  ],
  '/chat/agents': ['new'],
  '/code': ['computer', 'shared'],
  '/docs': ['byok-env', 'llms-full.txt', 'llms.txt', 'search-index.json'],
  '/help': ['collections'],
  '/quick-ask': ['dictate'],
  '/share': ['schedules'],
  '/settings': [
    'account',
    'ads',
    'archived',
    'billing',
    'capabilities',
    'connections',
    'deleted-chats',
    'general',
    'memory',
    'notifications',
    'privacy',
    'profile',
    'referrals',
    'reflect',
    'safety',
    'security',
    'shared-links',
    'team',
    'time-focus',
    'usage',
    'voice',
  ],
};

export const UNMATCHED_SEGMENTS = '[unmatched]';

const isParam = (segment: string) => /^\[[^\]]+\]$/.test(segment);
const isCatchAll = (segment: string | undefined) =>
  segment !== undefined && /^\[\.\.\.[^\]]+\]$/.test(segment);

const TEMPLATES = DYNAMIC_PAGE_ROUTES.map((route) => route.split('/').slice(1)).sort(
  (a, b) => b.length - a.length,
);

function segmentsOf(pathname: string): string[] {
  return pathname.split(/[?#]/u)[0]!.split('/').filter(Boolean);
}

function matchesPrefix(template: readonly string[], segments: readonly string[]): boolean {
  return template.every((part, index) => {
    const segment = segments[index];
    if (segment === undefined) return false;
    if (!isParam(part)) return segment === part;
    const parent = `/${template.slice(0, index).join('/')}`;
    return !STATIC_SEGMENTS_BESIDE_PARAMS[parent]?.includes(segment);
  });
}

// The route a pathname was served by, each dynamic segment put back as its [name],
// so a share token, pairing code or conversation id is never reported as a page.
export function canonicalRoutePath(pathname: string): string {
  const segments = segmentsOf(pathname);
  const exact = TEMPLATES.find(
    (template) =>
      (template.length === segments.length ||
        (isCatchAll(template.at(-1)) && template.length < segments.length)) &&
      matchesPrefix(template, segments),
  );
  if (exact) return `/${exact.join('/')}`;
  const prefix = TEMPLATES.find(
    (template) => template.length < segments.length && matchesPrefix(template, segments),
  );
  if (prefix) return `/${[...prefix, UNMATCHED_SEGMENTS].join('/')}`;
  return `/${segments.join('/')}`;
}
