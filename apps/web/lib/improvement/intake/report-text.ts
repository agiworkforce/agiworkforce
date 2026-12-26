import 'server-only';

import { createHash } from 'node:crypto';

import type { ImprovementSurface } from '@agiworkforce/cloud-contracts/improvement';

import { cleanSlug, redactForModel } from './sanitize';
import { record, text, type ReportSourceText } from './sources';

/**
 * What the analyst reads of one report: the words with secrets and contact details taken
 * out, and facts about the app. No account, no conversation, no address and no log.
 */

export const REPORT_MESSAGE_MAX = 6_000;
const SUBJECT_MAX = 200;
const FACT_MAX = 100;
const EVENT_MAX = 200;
const EVENTS_SHOWN = 5;
/** What a search is built from: the start of a report says what it is about. */
const SEARCH_TEXT_MAX = 900;

export interface ReportForModel {
  readonly type: ReportSourceText['type'];
  readonly subject: string | null;
  readonly message: string;
  readonly app: ImprovementSurface;
  readonly app_version: string | null;
  readonly operating_system: string | null;
  readonly device: string | null;
  readonly part_of_the_product: string | null;
  readonly page: string | null;
  readonly error_messages: string[];
}

export interface PreparedReport {
  readonly forModel: ReportForModel;
  readonly searchText: string;
  readonly fingerprint: string;
}

function fact(...values: readonly unknown[]): string | null {
  const parts = values.map(text).filter((value) => value !== null);
  return parts.length > 0 ? redactForModel(parts.join(' '), FACT_MAX) || null : null;
}

const PAGE_WORD = /^[a-z]{2,20}(?:-[a-z]{2,20}){0,3}$/;

/** The part of the site only: what follows it can be an id, a token or a name the person chose. */
export function pageShape(path: unknown): string | null {
  const value = text(path);
  if (!value) return null;
  const [first, second] = (value.split(/[?#]/u)[0] ?? '').split('/').filter(Boolean);
  if (!first) return '/';
  if (!PAGE_WORD.test(first)) return null;
  return first === 'settings' && second && PAGE_WORD.test(second)
    ? `/${first}/${second}`
    : `/${first}`;
}

function errorMessages(diagnostics: Record<string, unknown>): string[] {
  const events = diagnostics['recentEvents'];
  if (!Array.isArray(events)) return [];
  return events
    .slice(-20)
    .map((event) => text(record(event)['message']))
    .filter((message) => message !== null)
    .slice(-EVENTS_SHOWN)
    .map((message) => redactForModel(message, EVENT_MAX));
}

/** The names the apps give a form. As a subject they say which button was used, not what is wrong. */
const FORM_LABEL =
  /^(?:bug(?: report)?|feature(?: request)?|general(?: feedback)?|feedback|something is broken|incorrect safety refusal|response rated (?:up|down)(?:: .{0,60})?)(?:\s*:\s*|$)/i;
const FORM_ENDING = /\s·\s(?:web|mobile|desktop|chrome)(?:\s(?:chat|app))?$/i;

/** The subject when a person wrote one: apps also send a form's name, or the first words of the message. */
function writtenSubject(subject: string | null, message: string): string | null {
  const clean = subject ? redactForModel(subject, SUBJECT_MAX) : '';
  if (FORM_ENDING.test(clean)) return null;
  const words = clean.replace(FORM_LABEL, '').trim();
  const start = words.replace(/(?:…|\.{3})$/, '').trim();
  return start && !message.startsWith(start) ? words : null;
}

/** Null when nothing readable is left, which no model needs to be asked about. */
export function prepareReport(
  source: ReportSourceText,
  facts: { readonly surface: ImprovementSurface; readonly appVersion: string | null },
): PreparedReport | null {
  const message = redactForModel(source.message, REPORT_MESSAGE_MAX);
  const subject = writtenSubject(source.subject, message);
  const words = `${subject ?? ''} ${message}`;
  if (!/[\p{L}\p{N}]{2}/u.test(words)) return null;

  const component = text(source.client['component']);
  return {
    forModel: {
      type: source.type,
      subject,
      message,
      app: facts.surface,
      app_version: facts.appVersion ? fact(facts.appVersion) : null,
      operating_system:
        fact(source.client['os'], source.client['osVersion']) ??
        fact(source.client['platform'], source.client['osVersion']),
      device: fact(source.client['deviceModel']),
      part_of_the_product: component ? cleanSlug(component) : null,
      page: pageShape(source.metadata['page_path'] ?? source.diagnostics['pagePath']),
      error_messages: errorMessages(source.diagnostics),
    },
    searchText: words.trim().slice(0, SEARCH_TEXT_MAX),
    fingerprint: fingerprintOf([facts.surface, source.type, subject ?? '', message]),
  };
}

/**
 * The same words from the same app are the same report, whoever sent them. The kind of form
 * is part of it: a wish and a fault can share one short sentence.
 */
function fingerprintOf(parts: readonly string[]): string {
  const normal = parts.map((part) =>
    part
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  );
  return createHash('sha256').update(JSON.stringify(normal), 'utf8').digest('hex');
}
