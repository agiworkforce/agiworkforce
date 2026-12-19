import { presignedUrlExpiresAt } from '@agiworkforce/object-storage/presign';
import { readPersistedInteractiveCards } from '@agiworkforce/cloud-contracts';
import {
  PRODUCT_COPYRIGHT_NAME,
  weatherCardView,
  weatherSourceSegments,
  type InteractiveCard,
} from '@agiworkforce/types';
import { sameSourceUrl } from '@/lib/web-search/source-url-key';
import type { ChatSession, ChatMessage } from '../types';
import {
  collectMessageResearchSources,
  type MessageResearchSourceMetadata,
} from '@agiworkforce/unified-chat/message-sources';
import { sourceDisplayHost } from '../utils/research-sources';
import { withoutSandboxLinks } from '../lib/conversation-markdown';

export interface ExportContentOptions {
  includeTimestamps?: boolean;
  includeMetadata?: boolean;
}

export const EXPIRING_LINK_PLACEHOLDER = '[expiring link removed from export]';

/**
 * A downloaded export is a file handed to whoever ends up with it. A signed
 * storage link inside it grants the bytes to the holder until it expires,
 * without asking who they are, so it is stripped rather than shipped.
 */
function withoutExpiringLinks(value: unknown): unknown {
  if (typeof value === 'string') {
    return presignedUrlExpiresAt(value) === null ? value : EXPIRING_LINK_PLACEHOLDER;
  }
  if (Array.isArray(value)) return value.map(withoutExpiringLinks);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, entry]) => [
        key,
        withoutExpiringLinks(entry),
      ]),
    );
  }
  return value;
}

interface ExportedSource {
  marker: number | null;
  title: string;
  url: string | null;
}

const WEB_URL = /^https?:\/\//i;

function exportedSources(message: ChatMessage): ExportedSource[] {
  if (message.role === 'user') return [];
  const { searchSources, citationsByMarker } = collectMessageResearchSources(
    message.metadata as MessageResearchSourceMetadata | undefined,
    message.content,
  );
  const numbered = citationsByMarker.map((source) => ({
    source,
    marker: source.citationIndex ?? null,
  }));
  const unnumbered = searchSources
    .filter((source) => !citationsByMarker.some((cited) => sameSourceUrl(cited.url, source.url)))
    .map((source) => ({ source, marker: null }));
  return [...numbered, ...unnumbered].flatMap(({ source, marker }) => {
    const url = source.url.trim();
    if (!WEB_URL.test(url)) return [];
    const expiring = presignedUrlExpiresAt(url) !== null;
    return [
      {
        marker,
        title: source.title.replace(/\s+/g, ' ').trim() || sourceDisplayHost(url),
        url: expiring ? null : url,
      },
    ];
  });
}

function markdownSourceLine(source: ExportedSource): string {
  const marker = source.marker === null ? '' : `[${source.marker}] `;
  const title = source.title.replace(/([[\]\\])/g, '\\$1');
  if (source.url === null) return `- ${marker}${title} ${EXPIRING_LINK_PLACEHOLDER}\n`;
  const destination = source.url.replace(
    /[()\s]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`,
  );
  return `- ${marker}[${title}](${destination})\n`;
}

const USER_LABEL = 'You';
const ASSISTANT_LABEL = PRODUCT_COPYRIGHT_NAME;

function roleLabel(message: ChatMessage): string {
  return message.role === 'user' ? USER_LABEL : ASSISTANT_LABEL;
}

interface ExportedCard {
  title: string;
  text: string;
  source: string | null;
  time: string | null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function exportableUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !WEB_URL.test(value.trim())) return null;
  return presignedUrlExpiresAt(value) === null ? value.trim() : null;
}

const MAX_EXPORTED_CARD_SOURCES = 5;
const MAX_SOURCE_SEARCH_DEPTH = 4;

/**
 * The sources a card cites, wherever its kind nests them (a product's or a
 * stop's own list), each once and in the order the card lists them.
 */
function nestedCardSources(value: unknown, found: Map<string, string>, depth = 0): void {
  if (depth > MAX_SOURCE_SEARCH_DEPTH || found.size >= MAX_EXPORTED_CARD_SOURCES) return;
  if (Array.isArray(value)) {
    for (const entry of value) nestedCardSources(entry, found, depth + 1);
    return;
  }
  const record = asRecord(value);
  if (!record) return;
  for (const entry of Array.isArray(record['sources']) ? record['sources'] : []) {
    const source = asRecord(entry);
    const url = exportableUrl(source?.['url']);
    if (!url || found.has(url) || found.size >= MAX_EXPORTED_CARD_SOURCES) continue;
    found.set(url, typeof source?.['title'] === 'string' ? `${source['title']} (${url})` : url);
  }
  for (const [key, entry] of Object.entries(record)) {
    if (key !== 'sources') nestedCardSources(entry, found, depth + 1);
  }
}

/** Where the card's data came from, as the card itself names it. */
function cardSource(card: InteractiveCard, body: Record<string, unknown> | null): string | null {
  const weather = card.recognized && card.kind === 'answer-ui.v1' ? weatherCardView(card) : null;
  if (weather?.source.trim()) {
    return weatherSourceSegments(weather.source)
      .map((segment) => (segment.url ? `${segment.text} (${segment.url})` : segment.text))
      .join('')
      .trim();
  }
  if (!body) return null;
  const source = asRecord(body['source']);
  if (source && typeof source['name'] === 'string') {
    const url = exportableUrl(source['url']);
    return url ? `${source['name']} (${url})` : source['name'];
  }
  const cited = new Map<string, string>();
  nestedCardSources(body, cited);
  if (cited.size > 0) return [...cited.values()].join('; ');
  return typeof body['attribution'] === 'string' && body['attribution'].trim()
    ? body['attribution'].trim()
    : null;
}

function readableTime(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleString();
}

/**
 * A card is written as the text its producer gave it, so an export reads the
 * same answer the chat showed. Data the card quotes carries its source and the
 * time it is true for when the card holds them.
 */
function exportedCards(message: ChatMessage): ExportedCard[] {
  if (message.role === 'user') return [];
  return readPersistedInteractiveCards(message.metadata).flatMap((card: InteractiveCard) => {
    const title = card.fallback.headline.trim();
    const text = card.fallback.text.trim();
    if (!title && !text) return [];
    const body = card.recognized ? asRecord(card.body) : null;
    return [
      {
        title,
        text,
        source: cardSource(card, body),
        time:
          readableTime(body?.['asOf']) ??
          readableTime(body?.['checkedAt']) ??
          readableTime(card.createdAt),
      },
    ];
  });
}

function markdownCard(card: ExportedCard): string {
  let block = card.title ? `**${card.title}**\n\n` : '';
  if (card.text) block += `${card.text}\n\n`;
  const provenance = [
    card.source ? `Source: ${card.source}` : null,
    card.time ? `As of ${card.time}` : null,
  ].filter((part): part is string => part !== null);
  if (provenance.length > 0) block += `*${provenance.join(' · ')}*\n\n`;
  return block;
}

export class ChatExportService {
  exportAsMarkdown(
    session: ChatSession,
    messages: ChatMessage[],
    options: ExportContentOptions = {},
  ): string {
    const includeTimestamps = options.includeTimestamps !== false;
    let markdown = '';
    if (options.includeMetadata !== false) {
      markdown += `# ${session.title}\n\n`;
      markdown += `**Created:** ${session.createdAt.toLocaleString()}\n`;
      markdown += `**Last Updated:** ${session.updatedAt.toLocaleString()}\n`;
      markdown += `**Messages:** ${messages.length}\n\n`;
      markdown += `---\n\n`;
    }

    for (const message of messages) {
      markdown += `## ${roleLabel(message)}\n`;
      if (includeTimestamps) {
        markdown += `*${message.createdAt.toLocaleString()}*\n\n`;
      }
      markdown += `${withoutSandboxLinks(message.content)}\n\n`;
      markdown += exportedCards(message).map(markdownCard).join('');

      const attachments = message.metadata?.attachments as
        Array<{ name: string; size: number }> | undefined;
      if (attachments && attachments.length > 0) {
        markdown += `**Attachments:**\n`;
        for (const attachment of attachments) {
          markdown += `- ${attachment.name} (${this.formatFileSize(attachment.size)})\n`;
        }
        markdown += `\n`;
      }

      const sources = exportedSources(message);
      if (sources.length > 0) {
        markdown += `**Sources:**\n${sources.map(markdownSourceLine).join('')}\n`;
      }

      markdown += `---\n\n`;
    }

    return markdown;
  }

  exportAsJSON(session: ChatSession, messages: ChatMessage[]): string {
    const data = {
      session: {
        id: session.id,
        title: session.title,
        createdAt: new Date(session.createdAt).toISOString(),
        updatedAt: new Date(session.updatedAt).toISOString(),
        messageCount: session.messageCount,
        tags: session.tags,
      },
      messages: messages.map((msg) => ({
        id: msg.id,
        role: msg.role,
        content: msg.content,
        createdAt: new Date(msg.createdAt).toISOString(),
        attachments: withoutExpiringLinks(msg.metadata?.attachments),
        metadata: withoutExpiringLinks(msg.metadata),
      })),
      exportedAt: new Date().toISOString(),
    };

    return JSON.stringify(data, null, 2);
  }

  exportAsHTML(
    session: ChatSession,
    messages: ChatMessage[],
    options: ExportContentOptions = {},
  ): string {
    const includeTimestamps = options.includeTimestamps !== false;
    let html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${this.escapeHtml(session.title)}</title>
  <style>
    :root {
      --export-rule: #ddd;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      max-width: 800px;
      margin: 0 auto;
      padding: 20px;
      background: #f5f5f5;
    }
    .header {
      background: white;
      padding: 20px;
      border-radius: 8px;
      margin-bottom: 20px;
      box-shadow: 0 1px 3px rgba(0,0,0,0.1);
    }
    .message {
      background: white;
      padding: 15px;
      border-radius: 8px;
      margin-bottom: 15px;
      box-shadow: 0 1px 3px rgba(0,0,0,0.1);
    }
    .message.user {
      background: #e3f2fd;
    }
    .role {
      font-weight: bold;
      margin-bottom: 5px;
    }
    .timestamp {
      font-size: 0.9em;
      color: #666;
      margin-bottom: 10px;
    }
    .content {
      white-space: pre-wrap;
      line-height: 1.6;
    }
    .card {
      margin-top: 10px;
      padding: 10px;
      border: 1px solid var(--export-rule);
      border-radius: 8px;
    }
    .card-title {
      font-weight: bold;
      margin-bottom: 5px;
    }
    .attachments {
      margin-top: 10px;
      padding-top: 10px;
      border-top: 1px solid var(--export-rule);
    }
  </style>
</head>
<body>
  <div class="header">
    <h1>${this.escapeHtml(session.title)}</h1>
    <p><strong>Created:</strong> ${session.createdAt.toLocaleString()}</p>
    <p><strong>Messages:</strong> ${messages.length}</p>
  </div>
`;

    for (const message of messages) {
      const roleClass = message.role === 'user' ? 'user' : 'assistant';
      html += `  <div class="message ${roleClass}">
    <div class="role">${this.escapeHtml(roleLabel(message))}</div>
`;
      if (includeTimestamps) {
        html += `    <div class="timestamp">${message.createdAt.toLocaleString()}</div>\n`;
      }
      html += `    <div class="content">${this.escapeHtml(message.content)}</div>
`;
      html += exportedCards(message)
        .map((card) => this.htmlCard(card))
        .join('');

      const htmlAttachments = message.metadata?.attachments as
        Array<{ name: string; size: number }> | undefined;
      if (htmlAttachments && htmlAttachments.length > 0) {
        html += `    <div class="attachments">
      <strong>Attachments:</strong>
      <ul>
`;
        for (const attachment of htmlAttachments) {
          html += `        <li>${this.escapeHtml(attachment.name)} (${this.formatFileSize(attachment.size)})</li>\n`;
        }
        html += `      </ul>
    </div>
`;
      }

      const sources = exportedSources(message);
      if (sources.length > 0) {
        html += `    <div class="attachments">
      <strong>Sources:</strong>
      <ul>
${sources.map((source) => this.htmlSourceItem(source)).join('')}      </ul>
    </div>
`;
      }

      html += `  </div>\n`;
    }

    html += `  <div class="header">
    <p><small>Exported on ${new Date().toLocaleString()}</small></p>
  </div>
</body>
</html>`;

    return html;
  }

  downloadFile(content: string, filename: string, mimeType: string): void {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  private htmlCard(card: ExportedCard): string {
    const provenance = [
      card.source ? `Source: ${card.source}` : null,
      card.time ? `As of ${card.time}` : null,
    ].filter((part): part is string => part !== null);
    return `    <div class="card">
${card.title ? `      <div class="card-title">${this.escapeHtml(card.title)}</div>\n` : ''}${
      card.text ? `      <div class="content">${this.escapeHtml(card.text)}</div>\n` : ''
    }${
      provenance.length > 0
        ? `      <div class="timestamp">${this.escapeHtml(provenance.join(' · '))}</div>\n`
        : ''
    }    </div>
`;
  }

  private htmlSourceItem(source: ExportedSource): string {
    const marker = source.marker === null ? '' : `[${source.marker}] `;
    const title = this.escapeHtml(source.title);
    const body =
      source.url === null
        ? `${title} ${this.escapeHtml(EXPIRING_LINK_PLACEHOLDER)}`
        : `<a href="${this.escapeHtml(source.url)}" rel="noopener noreferrer">${title}</a>`;
    return `        <li>${marker}${body}</li>\n`;
  }

  private formatFileSize(bytes: number): string {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
  }

  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
}
