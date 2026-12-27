'use client';

import { useCallback, useEffect, useState } from 'react';
import { isImeComposingKey } from '@agiworkforce/ui/ime-composition';
import { X } from 'lucide-react';

import {
  fetchOwnedPreferenceNamespace,
  saveOwnedPreferenceNamespace,
  type PreferenceOwner,
} from '@/app/settings/_lib/preferences-client';
import { usePreferenceOwner, usePreferenceView } from '../hooks/use-preference-owner';
import { toUserMessage } from '@/lib/user-error-message';
import { SignInAgain } from './SignInAgain';
import { settingsRowName } from '@/features/settings/lib/settings-rows';

const PREF_NAMESPACE = 'memory';

const MAX_TERMS = 50;
const MIN_TERM_LENGTH = 3;

interface MemoryPreferences {
  excludedTerms?: unknown;
  suppressedSources?: unknown;
}

const MEMORY_SOURCES = [
  { id: 'auto', label: 'Automatically captured from chats' },
  { id: 'web', label: 'Saved on the web app' },
  { id: 'desktop', label: 'Saved on Desktop' },
  { id: 'mobile', label: 'Saved on mobile' },
] as const;

type MemorySourceId = (typeof MEMORY_SOURCES)[number]['id'];

function normalizeSources(value: unknown): MemorySourceId[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<MemorySourceId>();
  for (const entry of value) {
    if (typeof entry !== 'string') continue;
    const known = MEMORY_SOURCES.find((source) => source.id === entry.trim().toLowerCase());
    if (known) seen.add(known.id);
  }
  return [...seen];
}

function normalize(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (typeof entry !== 'string') continue;
    const term = entry.trim().toLowerCase();
    if (term.length < MIN_TERM_LENGTH) continue;
    seen.add(term);
    if (seen.size >= MAX_TERMS) break;
  }
  return [...seen];
}

export function MemoryExclusions() {
  const owner = usePreferenceOwner();
  return <OwnedMemoryExclusions key={owner?.incarnation ?? 'unavailable'} owner={owner} />;
}

function OwnedMemoryExclusions({ owner }: { owner: PreferenceOwner | null }) {
  const capture = usePreferenceView(owner);
  const [terms, setTerms] = useState<string[]>([]);
  const [suppressedSources, setSuppressedSources] = useState<MemorySourceId[]>([]);
  const [draft, setDraft] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [reload, setReload] = useState(0);
  const editable = owner?.isCurrent() === true && loaded && !loadFailed && !saving;

  useEffect(() => {
    if (!owner) return;
    let cancelled = false;
    const viewCurrent = capture();
    const current = () => !cancelled && viewCurrent();
    void fetchOwnedPreferenceNamespace<MemoryPreferences>(owner, PREF_NAMESPACE)
      .then((stored) => {
        if (!current()) return;
        setTerms(normalize(stored.excludedTerms));
        setSuppressedSources(normalizeSources(stored.suppressedSources));
        setError(null);
      })
      .catch((cause) => {
        if (current()) {
          setLoadFailed(true);
          setError(toUserMessage(cause, 'Could not load exclusions'));
        }
      })
      .finally(() => {
        if (current()) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [owner, capture, reload]);

  const readAgain = () => {
    setLoaded(false);
    setLoadFailed(false);
    setError(null);
    setReload((count) => count + 1);
  };

  const persist = useCallback(
    async (next: { excludedTerms: string[]; suppressedSources: MemorySourceId[] }) => {
      if (!owner || !editable) return false;
      const current = capture();
      if (!current()) return false;
      setSaving(true);
      try {
        await saveOwnedPreferenceNamespace(owner, PREF_NAMESPACE, next);
        if (!current()) return false;
        setTerms(next.excludedTerms);
        setSuppressedSources(next.suppressedSources);
        setError(null);
        return true;
      } catch (cause) {
        if (current()) setError(toUserMessage(cause, 'Could not save exclusions'));
        return false;
      } finally {
        if (current()) setSaving(false);
      }
    },
    [owner, capture, editable],
  );

  const toggleSource = useCallback(
    (source: MemorySourceId) => {
      const next = suppressedSources.includes(source)
        ? suppressedSources.filter((existing) => existing !== source)
        : [...suppressedSources, source];
      void persist({ excludedTerms: terms, suppressedSources: next });
    },
    [persist, suppressedSources, terms],
  );

  const addTerm = useCallback(() => {
    const term = draft.trim().toLowerCase();
    if (term.length < MIN_TERM_LENGTH) {
      setError(
        `Enter at least ${MIN_TERM_LENGTH} characters, shorter terms match almost anything.`,
      );
      return;
    }
    if (terms.includes(term)) {
      setDraft('');
      return;
    }
    if (terms.length >= MAX_TERMS) {
      setError(`You can store up to ${MAX_TERMS} exclusions.`);
      return;
    }
    const typed = draft;
    setDraft('');
    void persist({ excludedTerms: [...terms, term], suppressedSources }).then((saved) => {
      if (!saved) setDraft(typed);
    });
  }, [draft, terms, suppressedSources, persist]);

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
      <div>
        <h2
          style={{
            fontSize: 15,
            fontWeight: 600,
            color: 'var(--text-1)',
            margin: '0 0 var(--space-1)',
          }}
        >
          {settingsRowName('neverRemember')}
        </h2>
        <p style={{ fontSize: 12, color: 'var(--text-3)', margin: 0 }}>
          New memories with these terms are discarded. Existing memories stay until you delete them.
        </p>
      </div>

      <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
        <input
          type="text"
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            if (error) setError(null);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !isImeComposingKey(event.nativeEvent)) {
              event.preventDefault();
              addTerm();
            }
          }}
          placeholder="e.g. my home address"
          aria-label="Term to never remember"
          disabled={!editable}
          maxLength={100}
          style={{
            flex: 1,
            height: 34,
            padding: '0 var(--space-3)',
            fontSize: 13,
            color: 'var(--text-1)',
            background: 'var(--bg-base)',
            border: '1px solid var(--settings-border)',
            borderRadius: 'var(--radius-md)',
          }}
        />
        <button
          type="button"
          onClick={addTerm}
          disabled={!editable || draft.trim().length === 0}
          style={{
            height: 34,
            padding: '0 var(--space-3)',
            fontSize: 13,
            color: 'var(--text-1)',
            background: 'transparent',
            border: '1px solid var(--settings-border)',
            borderRadius: 'var(--radius-md)',
            cursor: saving ? 'default' : 'pointer',
          }}
        >
          Add
        </button>
      </div>

      {error !== null && (
        <p
          role="alert"
          style={{ fontSize: 12, color: 'var(--settings-destructive-text)', margin: 0 }}
        >
          {error} <SignInAgain error={error} />
        </p>
      )}
      {loadFailed && (
        <button
          type="button"
          onClick={readAgain}
          className="self-start rounded-md border border-border px-2 py-1 text-xs font-medium text-foreground hover:bg-muted"
        >
          Try again
        </button>
      )}

      {loaded && !loadFailed && terms.length === 0 && (
        <p style={{ fontSize: 12, color: 'var(--text-3)', margin: 0 }}>
          No exclusions yet. Everything the assistant learns is eligible to be remembered.
        </p>
      )}

      {terms.length > 0 && (
        <ul
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 'var(--space-2)',
            listStyle: 'none',
            padding: 0,
            margin: 0,
          }}
        >
          {terms.map((term) => (
            <li key={term}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 'var(--space-2)',
                  padding: 'var(--space-1) var(--space-2) var(--space-1) var(--space-3)',
                  fontSize: 12,
                  color: 'var(--text-1)',
                  background: 'var(--bg-base)',
                  border: '1px solid var(--settings-border)',
                  borderRadius: 'var(--corner-control)',
                }}
              >
                {term}
                <button
                  type="button"
                  onClick={() =>
                    void persist({
                      excludedTerms: terms.filter((existing) => existing !== term),
                      suppressedSources,
                    })
                  }
                  disabled={!editable}
                  aria-label={`Stop excluding ${term}`}
                  style={{
                    display: 'inline-flex',
                    background: 'transparent',
                    border: 'none',
                    padding: 'var(--space-1)',
                    cursor: saving ? 'default' : 'pointer',
                    color: 'var(--text-3)',
                  }}
                >
                  <X size={12} aria-hidden="true" />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}

      <div>
        <h2
          style={{
            fontSize: 15,
            fontWeight: 600,
            color: 'var(--text-1)',
            margin: 'var(--space-3) 0 var(--space-1)',
          }}
        >
          {settingsRowName('memorySources')}
        </h2>
        <p style={{ fontSize: 12, color: 'var(--text-3)', margin: 0 }}>
          Suppressed sources stay saved but are kept out of answers.
        </p>
      </div>

      <ul
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 'var(--space-2)',
          listStyle: 'none',
          padding: 0,
          margin: 0,
        }}
      >
        {MEMORY_SOURCES.map((source) => (
          <li key={source.id}>
            <label
              className="pointer-coarse:min-h-11!"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 'var(--space-2)',
                fontSize: 13,
                color: 'var(--text-1)',
                minHeight: 24,
              }}
            >
              <input
                type="checkbox"
                checked={suppressedSources.includes(source.id)}
                disabled={!editable}
                onChange={() => toggleSource(source.id)}
              />
              Suppress: {source.label}
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default MemoryExclusions;
