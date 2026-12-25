'use client';

import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Download, ScrollText } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@agiworkforce/ui';
import {
  auditQueryToParams,
  useTeamMembers,
  useWorkspaceAudit,
  type AuditEventView,
  type AuditQuery,
} from '../hooks/use-settings-queries';

const cardStyle = {
  border: '1px solid var(--settings-border)',
  borderRadius: 'var(--radius-lg)',
  background: 'var(--bg-elev)',
  overflow: 'hidden',
} as const;

const headerStyle = {
  padding: 'var(--space-4) var(--space-5)',
  borderBottom: '1px solid var(--settings-border)',
} as const;

const controlStyle = {
  minHeight: 30,
  border: '1px solid var(--settings-border)',
  borderRadius: 'var(--radius-md)',
  background: 'var(--bg-base)',
  color: 'var(--text-1)',
  fontSize: 12,
  padding: 'var(--space-1) var(--space-2)',
} as const;

const OUTCOMES = ['', 'success', 'failure', 'denied'] as const;
const SEVERITIES = ['', 'info', 'warning', 'critical'] as const;

const AUDIT_COLUMNS = [
  { label: 'When', width: '22%' },
  { label: 'Actor', width: '18%' },
  { label: 'Action', width: '20%' },
  { label: 'Resource', width: '15%' },
  { label: 'Surface', width: '9%' },
  { label: 'Outcome', width: '16%' },
] as const;

const cellStyle = {
  padding: 'var(--space-2) var(--space-3)',
  borderBottom: '1px solid var(--settings-border)',
  overflow: 'hidden',
} as const;

const LONG_VALUE_CHARS = 24;

function TruncatedText({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [clipped, setClipped] = useState(false);
  const reachable = clipped || text.length > LONG_VALUE_CHARS;

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () => setClipped(node.scrollWidth > node.clientWidth);
    measure();
    const frame = requestAnimationFrame(measure);
    if (typeof ResizeObserver === 'undefined') return () => cancelAnimationFrame(frame);
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    if (node.parentElement) observer.observe(node.parentElement);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [text]);

  const content = (
    <span
      ref={ref}
      tabIndex={reachable ? 0 : undefined}
      style={{
        display: 'block',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
      }}
    >
      {text}
    </span>
  );

  return (
    <Tooltip {...(reachable ? {} : { open: false })}>
      <TooltipTrigger asChild>{content}</TooltipTrigger>
      <TooltipContent className="max-w-xs break-all">{text}</TooltipContent>
    </Tooltip>
  );
}

/**
 * Outcome carries the meaning an admin scans for, so it is encoded in form as
 * well as text, a denial has to be findable without reading every row.
 */
function OutcomeChip({ outcome }: { outcome: AuditEventView['outcome'] }) {
  const tone =
    outcome === 'success'
      ? { fg: 'var(--text-2)', bd: 'var(--settings-border)' }
      : outcome === 'denied'
        ? { fg: 'var(--settings-destructive-text)', bd: 'currentColor' }
        : { fg: 'var(--text-1)', bd: 'currentColor' };

  return (
    <span
      style={{
        fontSize: 12,
        color: tone.fg,
        border: `1px solid ${tone.bd}`,
        borderRadius: 'var(--radius-sm)',
        padding: 'var(--space-1) var(--space-2)',
        whiteSpace: 'nowrap',
      }}
    >
      {`${outcome.charAt(0).toUpperCase()}${outcome.slice(1)}`}
    </span>
  );
}

function formatWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString();
}

export function WorkspaceAuditSection() {
  const [query, setQuery] = useState<AuditQuery>({});
  const result = useWorkspaceAudit(query);
  const data = result.data ?? null;
  const members = useTeamMembers(data?.organizationId);
  const actorName = (userId: string | null) => {
    if (userId === null) return 'system';
    const member = members.data?.find((entry) => entry.userId === userId);
    return member ? member.name || member.email : userId;
  };

  const exportHref = useMemo(() => {
    const params = auditQueryToParams(query);
    const suffix = params.toString();
    return `/api/settings/organization/audit/export${suffix ? `?${suffix}` : ''}`;
  }, [query]);

  function set(patch: Partial<AuditQuery>) {
    setQuery((current) => ({ ...current, ...patch }));
  }

  if (result.isLoading) {
    return (
      <section style={cardStyle}>
        <div style={{ padding: 'var(--space-5)', fontSize: 13, color: 'var(--text-3)' }}>
          Loading the audit trail…
        </div>
      </section>
    );
  }

  if (result.isError) {
    return (
      <section style={cardStyle}>
        <div style={{ padding: 'var(--space-5)', display: 'grid', gap: 'var(--space-3)' }}>
          <div style={{ fontSize: 13, color: 'var(--text-1)' }}>
            The audit trail could not be loaded.
          </div>
          <button
            type="button"
            style={{ ...controlStyle, cursor: 'pointer', justifySelf: 'start' }}
            onClick={() => void result.refetch()}
          >
            Try again
          </button>
        </div>
      </section>
    );
  }

  // 403, a personal account, or a member without admin. Not an error state.
  if (!data) return null;

  const events = data.events;
  const filtered = Object.values(query).some((v) => v);

  return (
    <section style={cardStyle}>
      <header
        style={{ ...headerStyle, display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
            <ScrollText size={15} aria-hidden="true" />
            <h3 style={{ margin: 0, fontSize: 14, fontWeight: 600, color: 'var(--text-1)' }}>
              Audit trail
            </h3>
          </div>
          <p style={{ margin: 'var(--space-2) 0 0', fontSize: 12, color: 'var(--text-3)' }}>
            Administrative and identity events for this workspace. Append-only, entries cannot be
            edited or removed, including by an owner. Exporting is itself recorded here.
          </p>
        </div>
        <a
          href={exportHref}
          download
          style={{
            ...controlStyle,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 'var(--space-2)',
            textDecoration: 'none',
            flex: 'none',
          }}
        >
          <Download size={13} aria-hidden="true" />
          Export JSONL
        </a>
      </header>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 'var(--space-2)',
          padding: 'var(--space-3) var(--space-5)',
          borderBottom: '1px solid var(--settings-border)',
        }}
      >
        <select
          aria-label="Filter by action"
          value={query.action ?? ''}
          onChange={(e) => set({ action: e.target.value })}
          style={controlStyle}
        >
          <option value="">All actions</option>
          {(data.facets?.actions ?? []).map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by outcome"
          value={query.outcome ?? ''}
          onChange={(e) => set({ outcome: e.target.value as AuditQuery['outcome'] })}
          style={controlStyle}
        >
          {OUTCOMES.map((o) => (
            <option key={o || 'all'} value={o}>
              {o === '' ? 'All outcomes' : o}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by severity"
          value={query.severity ?? ''}
          onChange={(e) => set({ severity: e.target.value as AuditQuery['severity'] })}
          style={controlStyle}
        >
          {SEVERITIES.map((s) => (
            <option key={s || 'all'} value={s}>
              {s === '' ? 'All severities' : s}
            </option>
          ))}
        </select>

        {filtered ? (
          <button
            type="button"
            onClick={() => setQuery({})}
            style={{ ...controlStyle, cursor: 'pointer' }}
          >
            Clear filters
          </button>
        ) : null}
      </div>

      {events.length === 0 ? (
        <div style={{ padding: 'var(--space-6) var(--space-5)', textAlign: 'center' }}>
          <div style={{ fontSize: 13, color: 'var(--text-1)', marginBottom: 'var(--space-1)' }}>
            {filtered ? 'No events match these filters' : 'No events recorded yet'}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-3)' }}>
            {filtered
              ? 'Choose other filters or clear them.'
              : 'Administrative actions, policy changes, membership, identity, appear here as they happen.'}
          </div>
        </div>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <TooltipProvider delayDuration={200}>
            <table
              style={{
                width: '100%',
                minWidth: 720,
                tableLayout: 'fixed',
                borderCollapse: 'collapse',
                fontSize: 12,
              }}
            >
              <colgroup>
                {AUDIT_COLUMNS.map((column) => (
                  <col key={column.label} style={{ width: column.width }} />
                ))}
              </colgroup>
              <thead>
                <tr>
                  {AUDIT_COLUMNS.map((column) => (
                    <th
                      key={column.label}
                      style={{
                        ...cellStyle,
                        textAlign: 'left',
                        fontSize: 12,
                        color: 'var(--text-3)',
                        fontWeight: 600,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {column.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {events.map((event) => (
                  <tr key={event.id}>
                    <td
                      style={{
                        ...cellStyle,
                        color: 'var(--text-2)',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      <TruncatedText text={formatWhen(event.createdAt)} />
                    </td>
                    <td style={{ ...cellStyle, color: 'var(--text-2)' }}>
                      <TruncatedText text={actorName(event.actorUserId)} />
                    </td>
                    <td style={{ ...cellStyle, color: 'var(--text-1)' }}>
                      <TruncatedText text={event.action} />
                    </td>
                    <td style={{ ...cellStyle, color: 'var(--text-2)' }}>
                      <TruncatedText text={event.resourceType} />
                    </td>
                    <td style={{ ...cellStyle, color: 'var(--text-3)' }}>
                      <TruncatedText text={event.surface} />
                    </td>
                    <td style={cellStyle}>
                      <OutcomeChip outcome={event.outcome} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TooltipProvider>
        </div>
      )}

      {data.nextCursor ? (
        <div
          style={{ padding: 'var(--space-3) var(--space-5)', fontSize: 12, color: 'var(--text-3)' }}
        >
          Showing the most recent {events.length}. Export to get every matching event.
        </div>
      ) : null}
    </section>
  );
}
