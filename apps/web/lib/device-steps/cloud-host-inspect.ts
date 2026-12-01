import 'server-only';

import { z } from 'zod';

import { AGENT_HOME_PROBE_PATH } from '@/lib/e2b/agent-home-lockdown';
import type { AgentHomeSandbox } from '@/lib/e2b/agent-home';

const FormFactsSchema = z.object({
  actionOrigin: z.string().nullable(),
  method: z.string(),
  role: z.string(),
  hasPassword: z.boolean(),
  hasPayment: z.boolean(),
  fieldTypes: z.array(z.string()),
  fieldCount: z.number(),
});

const ElementFactsSchema = z.object({
  tag: z.string(),
  type: z.string(),
  role: z.string(),
  autocomplete: z.string(),
  name: z.string(),
  text: z.string(),
  href: z.string().nullable(),
  editable: z.boolean(),
  frameOrigin: z.string().nullable(),
  captchaFrame: z.boolean(),
  form: FormFactsSchema.nullable(),
});

/**
 * What the agent home's page probe (`AGENT_HOME_PAGE_PROBE_JS`) reads from the
 * page in front. Every text field is page-provided: the probe runs in an
 * isolated world, so page scripts cannot redefine the DOM methods it calls, but
 * the page writes the DOM itself.
 */
export const PageFactsSchema = z.object({
  url: z.string(),
  origin: z.string(),
  title: z.string(),
  viewport: z.object({ left: z.number(), top: z.number(), zoom: z.number() }),
  pointInViewport: z.boolean(),
  pointAboveViewport: z.boolean(),
  pageHasFocus: z.boolean(),
  target: ElementFactsSchema.nullable(),
  focused: ElementFactsSchema.nullable(),
  captchaOnPage: z.boolean(),
  filledPassword: z.boolean(),
});

export type ElementFacts = z.infer<typeof ElementFactsSchema>;
export type PageFacts = z.infer<typeof PageFactsSchema>;

export type PageInspection = { ok: true; facts: PageFacts } | { ok: false; reason: string };

const INSPECT_TIMEOUT_MS = 20_000;
const ProbeReplySchema = z.union([
  z.object({ ok: z.literal(true), facts: z.unknown() }),
  z.object({ ok: z.literal(false), error: z.string() }),
]);

/**
 * Reads the page in front at a screen point, or at the focus when the point is
 * null. Anything short of a well-formed answer is `ok: false`, which the
 * caller treats as a page it could not read: the step asks, never runs.
 */
export async function inspectCloudHostPage(
  sandbox: AgentHomeSandbox,
  point: { x: number; y: number } | null,
): Promise<PageInspection> {
  const x = point ? String(Math.trunc(point.x)) : '-';
  const y = point ? String(Math.trunc(point.y)) : '-';
  let stdout: string;
  try {
    const result = await sandbox.commands.run(
      `/usr/bin/python3 -I -S ${AGENT_HOME_PROBE_PATH} inspect ${x} ${y}`,
      { user: 'root', timeoutMs: INSPECT_TIMEOUT_MS },
    );
    if (result.exitCode !== 0) return { ok: false, reason: 'probe_unavailable' };
    stdout = result.stdout;
  } catch {
    return { ok: false, reason: 'probe_unavailable' };
  }
  let reply: z.infer<typeof ProbeReplySchema>;
  try {
    reply = ProbeReplySchema.parse(JSON.parse(stdout));
  } catch {
    return { ok: false, reason: 'probe_unreadable' };
  }
  if (!reply.ok) return { ok: false, reason: reply.error };
  const facts = PageFactsSchema.safeParse(reply.facts);
  return facts.success
    ? { ok: true, facts: facts.data }
    : { ok: false, reason: 'probe_unreadable' };
}
