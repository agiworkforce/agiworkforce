'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from '@/lib/identity/client';
import {
  ChevronDown,
  CircleHelp,
  X,
  Code,
  LibraryBig,
  Plus,
  FileText,
  Globe,
  ListChecks,
  MonitorPlay,
  Palette,
  Search,
  SquarePen,
  type Icon,
} from '@agiworkforce/icons';
import {
  useArtifactsStore,
  isGeneratedFileArtifactId,
} from '@/features/chat/stores/artifacts-store';
import type { Artifact } from '@/features/chat/stores/artifacts-store';
import { useArtifactIndex } from '@/features/chat/hooks/use-artifact-index';
import { ArtifactPreview } from '@/features/chat/components/artifacts/ArtifactPreview';
import type { ArtifactData } from '@/features/chat/components/artifacts/ArtifactPreview';
import { TypeIcon } from '@/features/chat/components/artifacts/ArtifactLabels';
import styles from '@/features/site/library/gallery.module.css';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  useDialogKeyboard,
} from '@agiworkforce/ui';
import { MermaidDiagram } from '@agiworkforce/unified-chat';
import { useMounted } from '@shared/hooks/useMounted';
import { buildArtifactCspMeta, escapeHTML } from '@shared/utils/html-sanitizer';
import { buildArtifactPreviewDocument } from '@/features/chat/components/artifacts/artifact-render';
import { INSPIRATION, inspirationPath, type InspirationCard } from './inspiration';
import { useSharedWithYou } from './use-shared-with-you';

interface ArtifactCategory {
  id: string;
  label: string;
  icon: Icon;
  prompt: string;
}

const ARTIFACT_CATEGORIES: ArtifactCategory[] = [
  {
    id: 'apps',
    label: 'Apps and websites',
    icon: Globe,
    prompt: 'Build me a web app or website. ',
  },
  {
    id: 'documents',
    label: 'Documents',
    icon: FileText,
    prompt: 'Help me create a professional document. ',
  },
  {
    id: 'games',
    label: 'Games',
    icon: MonitorPlay,
    prompt: 'Build a simple browser game. ',
  },
  {
    id: 'productivity',
    label: 'Productivity tools',
    icon: ListChecks,
    prompt: 'Create a productivity tool or utility. ',
  },
  {
    id: 'creative',
    label: 'Creative projects',
    icon: Palette,
    prompt: 'Help me with a creative project. ',
  },
  {
    id: 'quiz',
    label: 'Quiz or survey',
    icon: CircleHelp,
    prompt: 'Build an interactive quiz or survey. ',
  },
  {
    id: 'scratch',
    label: 'Start from scratch',
    icon: SquarePen,
    prompt: '',
  },
];

function relativeTime(date: Date): string {
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60_000);
  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHrs = Math.floor(diffMins / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  const diffDays = Math.floor(diffHrs / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function languageLabel(lang: string): string {
  const map: Record<string, string> = {
    ts: 'TypeScript',
    tsx: 'TypeScript',
    typescript: 'TypeScript',
    js: 'JavaScript',
    jsx: 'JavaScript',
    javascript: 'JavaScript',
    py: 'Python',
    python: 'Python',
    rust: 'Rust',
    go: 'Go',
    java: 'Java',
    rb: 'Ruby',
    ruby: 'Ruby',
    css: 'CSS',
    html: 'HTML',
    json: 'JSON',
    yaml: 'YAML',
    sql: 'SQL',
    sh: 'Shell',
    bash: 'Shell',
    swift: 'Swift',
    kotlin: 'Kotlin',
    dart: 'Dart',
    cpp: 'C++',
    csharp: 'C#',
    cs: 'C#',
    php: 'PHP',
    md: 'Markdown',
    markdown: 'Markdown',
    svg: 'SVG',
    mermaid: 'Mermaid',
    graphql: 'GraphQL',
  };
  return map[lang.toLowerCase()] ?? lang.charAt(0).toUpperCase() + lang.slice(1);
}

type TypeFilter = 'all' | ArtifactData['type'];
type DateFilter = 'all' | '7d' | '30d';

const DATE_WINDOW_MS: Record<Exclude<DateFilter, 'all'>, number> = {
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
};

const DATE_FILTER_OPTIONS: { value: DateFilter; label: string }[] = [
  { value: 'all', label: 'Any time' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
];

function matchesSearch(query: string, fields: (string | undefined)[]): boolean {
  if (!query) return true;
  return fields.some((field) => field?.toLowerCase().includes(query));
}

const SKELETON_CARDS = 3;

function NoMatchesState({ onClear }: { onClear: () => void }) {
  return (
    <div className={styles['notice']}>
      <LibraryBig size={28} aria-hidden="true" />
      <p className={styles['noticeTitle']}>No artifacts match your search.</p>
      <button type="button" onClick={onClear} className="s-btn" data-kind="line" data-size="small">
        Clear filters
      </button>
    </div>
  );
}

function SkeletonCard() {
  return (
    <div className={styles['skeleton']} aria-hidden="true">
      <span />
      <span />
      <span />
    </div>
  );
}

type ThumbnailKind = 'frame' | 'excerpt' | 'diagram' | 'icon';

const FRAMED_THUMBNAIL_TYPES: ReadonlyArray<ArtifactData['type']> = ['html', 'svg'];
const VIEWER_RENDERED_DOCUMENT_LANGUAGES = new Set(['md', 'mdx', 'markdown', 'pdf', 'docx', 'doc']);
const THUMBNAIL_SOURCE_LIMIT = 1200;
const EXCERPT_STYLE =
  'margin:0;overflow:hidden;font-family:ui-monospace,monospace;font-size:12px;line-height:1.5';

const SCALED_FRAME_STYLE: React.CSSProperties = {
  pointerEvents: 'none',
  width: '200%',
  height: '200%',
  transform: 'scale(0.5)',
  transformOrigin: 'top left',
  border: 'none',
  colorScheme: 'light',
  backgroundColor: 'Canvas',
};

const EXCERPT_FRAME_STYLE: React.CSSProperties = {
  pointerEvents: 'none',
  display: 'block',
  width: '100%',
  height: '100%',
  border: 'none',
};

function showsSourceInViewer(type: ArtifactData['type'], label: string): boolean {
  if (type === 'code') return true;
  if (type !== 'document') return false;
  const language = label.toLowerCase();
  const labelledByTypeAlone = language === type;
  return !labelledByTypeAlone && !VIEWER_RENDERED_DOCUMENT_LANGUAGES.has(language);
}

function thumbnailKind(
  type: ArtifactData['type'],
  label: string,
  content: string | undefined,
): ThumbnailKind {
  if (!content) return 'icon';
  if (FRAMED_THUMBNAIL_TYPES.includes(type)) return 'frame';
  if (type === 'mermaid') return 'diagram';
  return showsSourceInViewer(type, label) ? 'excerpt' : 'icon';
}

function excerptDocument(body: string): string {
  return `<html><head><meta charset="UTF-8">${buildArtifactCspMeta()}<style>body{margin:0;padding:6px;font-size:8px;overflow:hidden;background:#ffffff;color:#0d0d0d}*{max-width:100%}</style></head><body>${body}</body></html>`;
}

function excerptMarkup(source: string): string {
  return `<pre style="${EXCERPT_STYLE}">${escapeHTML(source)}</pre>`;
}

function ThumbnailIcon({ type }: { type: ArtifactData['type'] }) {
  return (
    <div data-testid="artifact-card-thumbnail-icon" className={styles['icon']}>
      <TypeIcon type={type} className="h-6 w-6" />
    </div>
  );
}

function DiagramThumbnail({ source }: { source: string }) {
  const mounted = useMounted();
  const [drawn, setDrawn] = useState(false);

  return (
    <>
      {drawn ? null : <ThumbnailIcon type="mermaid" />}
      {mounted ? (
        <div
          className={styles['diagram']}
          data-testid="artifact-card-thumbnail-diagram"
          style={{ visibility: drawn ? 'visible' : 'hidden' }}
        >
          <MermaidDiagram
            source={source}
            interactive={false}
            className="mermaid-block"
            onRenderResult={(result) => setDrawn(result !== null && 'svg' in result)}
          />
        </div>
      ) : null}
    </>
  );
}

interface ArtifactCardProps {
  title: string;
  language: string;
  subtitle: string;
  type: ArtifactData['type'];
  content?: string;
  onClick: () => void;
}

function ArtifactCard({ title, language, subtitle, type, content, onClick }: ArtifactCardProps) {
  const mounted = useMounted();
  const kind = thumbnailKind(type, language, content);
  const source = (content ?? '').slice(0, THUMBNAIL_SOURCE_LIMIT);
  const framed = kind === 'frame' && mounted;

  return (
    <button type="button" onClick={onClick} className={styles['card']}>
      <span
        aria-hidden="true"
        data-testid="artifact-card-thumbnail"
        className={styles['thumbnail']}
        style={{ pointerEvents: 'none' }}
        data-kind={kind}
      >
        {framed || kind === 'excerpt' ? (
          <iframe
            title={`${title} preview`}
            // An aria-hidden, pointer-events-none thumbnail of the first 1200
            // characters. It has no reason to execute anything, and allowing
            // scripts meant every HTML artifact logged a CSP violation from
            // about:srcdoc, the srcdoc document inherits the script-src of the
            // page, which is 'self' plus a nonce this frame cannot carry.
            sandbox=""
            srcDoc={
              framed
                ? buildArtifactPreviewDocument(type, source)
                : excerptDocument(excerptMarkup(source))
            }
            style={framed ? SCALED_FRAME_STYLE : EXCERPT_FRAME_STYLE}
            aria-hidden="true"
          />
        ) : null}
        {kind === 'diagram' ? <DiagramThumbnail source={content ?? ''} /> : null}
        {kind === 'icon' || (kind === 'frame' && !mounted) ? <ThumbnailIcon type={type} /> : null}
      </span>

      <span className={styles['words']}>
        <span>
          <span className={styles['name']}>{title}</span>{' '}
          <span className={styles['about']}>{subtitle}</span>
        </span>
        <span className="s-chip">{languageLabel(language)}</span>
      </span>
    </button>
  );
}

interface CategoryPickerProps {
  onClose: () => void;
  onSelect: (category: ArtifactCategory) => void;
}

function CategoryPicker({ onClose, onSelect }: CategoryPickerProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  useDialogKeyboard({ open: true, onClose, panelRef });

  return (
    <>
      <div onClick={onClose} className={styles['shade']} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Choose artifact type"
        className={styles['dialog']}
      >
        <div>
          <h2 className="s-h2">What do you want to create?</h2>
          <p>Pick a starting point. You can describe the details next.</p>
        </div>

        <div className={styles['starts']}>
          {ARTIFACT_CATEGORIES.map((cat) => (
            <button key={cat.id} type="button" onClick={() => onSelect(cat)}>
              <cat.icon size={20} aria-hidden="true" />
              <span>{cat.label}</span>
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

const WIZARD_STEPS = [
  {
    step: 1,
    label: 'Describe your idea',
    placeholder: 'What should it do? Be as specific or brief as you like.',
  },
  { step: 2, label: 'Who is it for?', placeholder: 'e.g. just me, my team, end users...' },
  {
    step: 3,
    label: 'Any extra requirements?',
    placeholder: 'e.g. dark theme, no external libraries, mobile-friendly...',
  },
];

interface CreationWizardProps {
  category: ArtifactCategory;
  onClose: () => void;
  onLaunch: (prompt: string) => void;
}

function CreationWizard({ category, onClose, onLaunch }: CreationWizardProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [currentStep, setCurrentStep] = useState(0);
  const [answers, setAnswers] = useState<string[]>(['', '', '']);
  useDialogKeyboard({ open: true, onClose, panelRef });

  const step = WIZARD_STEPS[currentStep]!;
  const isLast = currentStep === WIZARD_STEPS.length - 1;

  const handleNext = () => {
    if (isLast) {
      const parts = [
        category.prompt,
        answers[0] ? answers[0] : '',
        answers[1] ? `For: ${answers[1]}` : '',
        answers[2] ? `Requirements: ${answers[2]}` : '',
      ].filter(Boolean);
      onLaunch(parts.join(' ').trim());
    } else {
      setCurrentStep((s) => s + 1);
    }
  };

  const handleSkip = () => {
    onLaunch(category.prompt.trim() || 'Start a new artifact.');
  };

  const updateAnswer = (val: string) => {
    setAnswers((prev) => {
      const next = [...prev];
      next[currentStep] = val;
      return next;
    });
  };

  return (
    <>
      <div onClick={onClose} className={styles['shade']} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Create artifact"
        className={styles['dialog']}
      >
        <div className={styles['step']}>
          <div>
            <p className={styles['place']}>
              Step {currentStep + 1} of {WIZARD_STEPS.length}, {category.label}
            </p>
            <h2 className="s-h2" id="gallery-wizard-step">
              {step.label}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close wizard"
            className={styles['close']}
          >
            <X size={16} />
          </button>
        </div>

        <div className={styles['progress']} aria-hidden="true">
          {WIZARD_STEPS.map((entry, i) => (
            <span key={entry.step} data-done={i <= currentStep || undefined} />
          ))}
        </div>

        <textarea
          value={answers[currentStep] ?? ''}
          onChange={(e) => updateAnswer(e.target.value)}
          placeholder={step.placeholder}
          aria-labelledby="gallery-wizard-step"
          rows={4}
          autoFocus
          className="s-input"
        />

        <div className={styles['ends']}>
          <button type="button" onClick={handleSkip} className={styles['plain']}>
            Skip and start now
          </button>
          <button type="button" onClick={handleNext} className="s-btn">
            {isLast ? 'Create' : 'Next'}
          </button>
        </div>
      </div>
    </>
  );
}

interface ArtifactDrawerProps {
  artifact: Artifact | InspirationCard | null;
  onClose: () => void;
}

function ArtifactDrawer({ artifact, onClose }: ArtifactDrawerProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  useDialogKeyboard({ open: artifact !== null, onClose, panelRef });

  if (!artifact) return null;

  const sourceConversationId = 'conversationId' in artifact ? artifact.conversationId : undefined;
  const previewArtifact = {
    id: artifact.id,
    type: artifact.type,
    language: artifact.language,
    title: artifact.title,
    content: artifact.content,
  };

  return (
    <>
      <div onClick={onClose} className={styles['shade']} aria-hidden="true" />
      <div
        ref={panelRef}
        className={styles['drawer']}
        role="dialog"
        aria-modal="true"
        aria-label={artifact.title ?? 'Artifact detail'}
      >
        <div className={styles['drawerBar']}>
          <Code size={15} aria-hidden="true" />
          <span className={styles['drawerTitle']}>{artifact.title}</span>
          <span className="s-chip">{languageLabel(artifact.language)}</span>
          {INSPIRATION.some((card) => card.id === artifact.id) ? (
            <Link href={inspirationPath(artifact.id)} className="s-link">
              Open page
            </Link>
          ) : null}
          {sourceConversationId ? (
            <Link href={`/chat/${sourceConversationId}`} className="s-link">
              Open chat
            </Link>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close artifact panel"
            className={styles['close']}
          >
            <X size={16} />
          </button>
        </div>
        <div className={styles['drawerBody']}>
          <ArtifactPreview artifact={previewArtifact} />
        </div>
      </div>
    </>
  );
}

function ScopeButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick} className="s-seg-item">
      {children}
    </button>
  );
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return <h2 className={`s-h2 ${styles['heading']}`}>{children}</h2>;
}

type ScopeId = 'all' | 'yours' | 'shared';

const SHARED_KIND_TYPES: Record<string, ArtifactData['type']> = {
  html: 'html',
  react: 'react',
  svg: 'svg',
  mermaid: 'mermaid',
  code: 'code',
  markdown: 'document',
  text: 'document',
};

interface SharedGalleryArtifact {
  token: string;
  title: string;
  type: ArtifactData['type'];
  updatedAt: Date;
}

function SharedArtifactGrid({
  artifacts,
  onOpen,
}: {
  artifacts: SharedGalleryArtifact[];
  onOpen: (token: string) => void;
}) {
  return (
    <div className={styles['grid']}>
      {artifacts.map((artifact) => (
        <ArtifactCard
          key={artifact.token}
          title={artifact.title}
          language={artifact.type}
          subtitle={`Updated ${relativeTime(artifact.updatedAt)}`}
          type={artifact.type}
          onClick={() => onOpen(artifact.token)}
        />
      ))}
    </div>
  );
}

function SharedNotice({
  title,
  detail,
  action,
}: {
  title: string;
  detail?: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div role="status" className={styles['notice']}>
      <LibraryBig size={28} aria-hidden="true" />
      <p className={styles['noticeTitle']}>{title}</p>
      {detail ? <p>{detail}</p> : null}
      {action ? (
        <button
          type="button"
          onClick={action.onClick}
          className="s-btn"
          data-kind="line"
          data-size="small"
        >
          {action.label}
        </button>
      ) : null}
    </div>
  );
}
type OverlayState =
  { kind: 'none' } | { kind: 'category' } | { kind: 'wizard'; category: ArtifactCategory };

/**
 * One row in the gallery grid: either a locally-derived artifact (has `content`
 * and a `local` handle, so it can open in the preview panel) or an index-only
 * row from another device's conversation (metadata only, opens the source
 * conversation, which re-derives it).
 */
interface GalleryArtifact {
  id: string;
  title: string;
  type: Artifact['type'];
  language?: string | undefined;
  content?: string | undefined;
  createdAt: Date;
  conversationId?: string | undefined;
  /** Present only when this device has the artifact derived locally. */
  local?: Artifact;
}

export interface GalleryClientProps {
  /** Inside the signed-in app the search takes focus on load; on the public page it does not. */
  chrome?: 'marketing' | 'app';
}

export function GalleryClient({ chrome = 'marketing' }: GalleryClientProps) {
  const router = useRouter();
  const [scope, setScope] = useState<ScopeId>('all');
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
  const [mounted, setMounted] = useState(false);
  const [selectedArtifact, setSelectedArtifact] = useState<Artifact | InspirationCard | null>(null);
  const [overlay, setOverlay] = useState<OverlayState>({ kind: 'none' });
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (chrome !== 'app') return;
    if (typeof window.matchMedia !== 'function') return;
    if (!window.matchMedia('(pointer: fine)').matches) return;
    searchInputRef.current?.focus();
  }, [chrome]);

  const { isLoaded: authLoaded, isSignedIn } = useSession();
  const artifacts = useArtifactsStore((s) => s.artifacts);
  const { artifacts: indexedArtifacts, loaded: indexLoaded } = useArtifactIndex();

  /**
   * The gallery's set = locally-derived artifacts ⊕ the account-wide index.
   *
   * Web derives artifacts from message markdown at render time, so the local
   * store only covers conversations THIS device has opened. The index
   * (migration 0120) covers the account. They share the same deterministic ids,
   * so merging is by identity, no reconciliation.
   *
   * Local wins on collision: it carries real `content`, which is what lets a
   * card render a live thumbnail and open in the preview panel. An index-only
   * row has no content by design (the index stores none), so it renders as a
   * card without a thumbnail and opens its source conversation, where it is
   * re-derived in full.
   */
  const sortedArtifacts = useMemo(() => {
    const byId = new Map<string, GalleryArtifact>();
    for (const a of indexedArtifacts) {
      byId.set(a.id, {
        id: a.id,
        title: a.title ?? 'Untitled artifact',
        type: a.type as Artifact['type'],
        language: a.language ?? undefined,
        content: undefined,
        createdAt: new Date(a.createdAt),
        conversationId: a.conversationId,
      });
    }
    for (const a of artifacts) {
      // `genfile-<assetId>` rows are tool-generated FILES that Library already
      // lists under `<assetId>`. Listing them here too would put one file in
      // two places under two ids that can never dedupe.
      if (isGeneratedFileArtifactId(a.id)) continue;
      byId.set(a.id, {
        id: a.id,
        title: a.title,
        type: a.type,
        language: a.language,
        content: a.content,
        createdAt: a.createdAt,
        conversationId: a.conversationId,
        local: a,
      });
    }
    return [...byId.values()].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }, [artifacts, indexedArtifacts]);

  const shared = useSharedWithYou();
  const activeScope: ScopeId = scope === 'shared' && isSignedIn !== true ? 'all' : scope;

  const sharedArtifacts = useMemo<SharedGalleryArtifact[]>(
    () =>
      shared.items.map((item) => ({
        token: item.token,
        title: item.title || 'Untitled artifact',
        type: SHARED_KIND_TYPES[item.kind] ?? 'document',
        updatedAt: new Date(item.updatedAt),
      })),
    [shared.items],
  );

  const yoursLoading = !mounted || !authLoaded || (isSignedIn === true && !indexLoaded);

  const normalizedQuery = query.trim().toLowerCase();

  const visibleArtifacts = useMemo(() => {
    const window = dateFilter === 'all' ? null : DATE_WINDOW_MS[dateFilter];
    const cutoff = window === null ? null : Date.now() - window;
    return sortedArtifacts.filter((artifact) => {
      if (typeFilter !== 'all' && artifact.type !== typeFilter) return false;
      if (cutoff !== null && artifact.createdAt.getTime() < cutoff) return false;
      return matchesSearch(normalizedQuery, [artifact.title, artifact.language, artifact.type]);
    });
  }, [sortedArtifacts, normalizedQuery, typeFilter, dateFilter]);

  const visibleShared = useMemo(() => {
    const window = dateFilter === 'all' ? null : DATE_WINDOW_MS[dateFilter];
    const cutoff = window === null ? null : Date.now() - window;
    return sharedArtifacts.filter((artifact) => {
      if (typeFilter !== 'all' && artifact.type !== typeFilter) return false;
      if (cutoff !== null && artifact.updatedAt.getTime() < cutoff) return false;
      return matchesSearch(normalizedQuery, [artifact.title, artifact.type]);
    });
  }, [sharedArtifacts, normalizedQuery, typeFilter, dateFilter]);

  const visibleInspiration = useMemo(
    () =>
      INSPIRATION.filter((card) => {
        if (dateFilter !== 'all') return false;
        if (typeFilter !== 'all' && card.type !== typeFilter) return false;
        return matchesSearch(normalizedQuery, [
          card.title,
          card.language,
          card.type,
          card.description,
        ]);
      }),
    [normalizedQuery, typeFilter, dateFilter],
  );

  const typesInScope = (target: ScopeId): ArtifactData['type'][] => {
    const source: ArtifactData['type'][] = [];
    if (target !== 'shared') source.push(...sortedArtifacts.map((a) => a.type));
    if (target === 'all') source.push(...INSPIRATION.map((c) => c.type));
    if (target !== 'yours') source.push(...sharedArtifacts.map((a) => a.type));
    return [...new Set(source)].sort();
  };

  const typeOptions = typesInScope(activeScope);

  const filterSummary =
    [
      typeFilter === 'all' ? null : languageLabel(typeFilter),
      dateFilter === 'all'
        ? null
        : (DATE_FILTER_OPTIONS.find((option) => option.value === dateFilter)?.label ?? null),
    ]
      .filter(Boolean)
      .join(', ') || 'All';

  const filtersActive = normalizedQuery !== '' || typeFilter !== 'all' || dateFilter !== 'all';

  const clearFilters = () => {
    setQuery('');
    setTypeFilter('all');
    setDateFilter('all');
  };

  const selectScope = (next: ScopeId) => {
    setScope(next);
    if (typeFilter !== 'all' && !typesInScope(next).includes(typeFilter)) {
      setTypeFilter('all');
    }
  };

  const handleCategorySelect = (category: ArtifactCategory) => {
    if (category.id === 'scratch') {
      router.push('/chat');
      return;
    }
    setOverlay({ kind: 'wizard', category });
  };

  const openShared = (token: string) => {
    router.push(`/shared-artifact/${encodeURIComponent(token)}`);
  };

  const handleLaunch = (prompt: string) => {
    const encoded = encodeURIComponent(prompt);
    router.push(`/chat?starterPrompt=${encoded}`);
  };

  const own =
    activeScope === 'shared' ? (
      !shared.loaded ? (
        <div className={styles['grid']}>
          {Array.from({ length: SKELETON_CARDS }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      ) : shared.error && sharedArtifacts.length === 0 ? (
        <SharedNotice title={shared.error} action={{ label: 'Try again', onClick: shared.retry }} />
      ) : !shared.emailVerified ? (
        <SharedNotice
          title="Verify your email to see artifacts shared with you."
          detail="Sharing matches the confirmed email on your account."
        />
      ) : sharedArtifacts.length === 0 ? (
        <SharedNotice
          title="Artifacts people share with you will appear here."
          detail="When someone invites your email to a published artifact, it shows up here."
        />
      ) : visibleShared.length === 0 && !shared.hasMore ? (
        <NoMatchesState onClear={clearFilters} />
      ) : (
        <>
          <SharedArtifactGrid artifacts={visibleShared} onOpen={openShared} />
          {shared.error && (
            <p role="alert" className={styles['more']}>
              {shared.error}
            </p>
          )}
          {shared.hasMore && (
            <div className={styles['more']}>
              <button
                type="button"
                onClick={shared.loadMore}
                disabled={shared.loadingMore}
                aria-busy={shared.loadingMore}
                className="s-btn"
                data-kind="line"
              >
                {shared.loadingMore ? 'Loading...' : 'Load more'}
              </button>
            </div>
          )}
        </>
      )
    ) : yoursLoading ? (
      <div className={styles['grid']}>
        {Array.from({ length: SKELETON_CARDS }).map((_, i) => (
          <SkeletonCard key={i} />
        ))}
      </div>
    ) : sortedArtifacts.length === 0 && !filtersActive ? (
      <div className={styles['notice']}>
        <LibraryBig size={28} aria-hidden="true" />
        <p className={styles['noticeTitle']}>
          Artifacts you create in conversations will appear here.
        </p>
        <p>Try asking AGI to build an HTML component, write a script, or create a diagram.</p>
        <button
          type="button"
          onClick={() => setOverlay({ kind: 'category' })}
          className="s-btn"
          data-kind="line"
          data-size="small"
          data-testid="gallery-empty-new-artifact"
        >
          New artifact
        </button>
      </div>
    ) : visibleArtifacts.length === 0 &&
      (activeScope === 'yours' ||
        (visibleInspiration.length === 0 && visibleShared.length === 0)) ? (
      <NoMatchesState onClear={clearFilters} />
    ) : visibleArtifacts.length > 0 ? (
      <div className={styles['grid']}>
        {visibleArtifacts.map((artifact) => (
          <ArtifactCard
            key={artifact.id}
            title={artifact.title}
            language={artifact.language ?? artifact.type}
            subtitle={`Created ${relativeTime(artifact.createdAt)}`}
            type={artifact.type}
            content={artifact.content}
            onClick={() => {
              if (artifact.local) {
                setSelectedArtifact(artifact.local);
                return;
              }
              if (artifact.conversationId) {
                router.push(`/chat/${artifact.conversationId}`);
              }
            }}
          />
        ))}
      </div>
    ) : null;

  const examples =
    activeScope === 'all' && visibleInspiration.length > 0 ? (
      <section aria-label="Inspiration">
        <SectionHeading>Inspiration</SectionHeading>
        <div className={styles['sheet']}>
          {visibleInspiration.map((card) => (
            <ArtifactCard
              key={card.id}
              title={card.title}
              language={card.language}
              subtitle={card.description}
              type={card.type}
              content={card.content}
              onClick={() => setSelectedArtifact(card)}
            />
          ))}
        </div>
      </section>
    ) : null;

  // A visitor with nothing of their own came for the examples, so those are what the page opens on.
  const examplesFirst = sortedArtifacts.length === 0;

  return (
    <>
      <div className={`s-wrap ${styles['head']}`}>
        <div className={styles['titles']}>
          <h1 className="s-hero">Artifacts</h1>
          <p className="s-lead">
            Browse artifacts you have built in conversations, or explore curated examples to spark
            your next idea.
          </p>
        </div>
        <div className={styles['bar']}>
          <div role="group" aria-label="Show artifacts" className="s-seg">
            <ScopeButton active={activeScope === 'all'} onClick={() => selectScope('all')}>
              All
            </ScopeButton>
            <ScopeButton active={activeScope === 'yours'} onClick={() => selectScope('yours')}>
              Yours
            </ScopeButton>
            {isSignedIn === true && (
              <ScopeButton active={activeScope === 'shared'} onClick={() => selectScope('shared')}>
                Shared with you
              </ScopeButton>
            )}
          </div>
          <div className={styles['search']}>
            <Search aria-hidden="true" />
            <input
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search artifacts..."
              aria-label="Search artifacts"
            />
          </div>
          {filtersActive && (
            <button type="button" onClick={clearFilters} className={styles['plain']}>
              Clear filters
            </button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="s-btn" data-kind="line">
                <span>
                  <span className="s-soft">Filter by:</span> <span>{filterSummary}</span>
                </span>
                <ChevronDown size={14} aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[200px]">
              <DropdownMenuLabel>Type</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={typeFilter}
                onValueChange={(value) => setTypeFilter(value as TypeFilter)}
              >
                <DropdownMenuRadioItem value="all">All types</DropdownMenuRadioItem>
                {typeOptions.map((type) => (
                  <DropdownMenuRadioItem key={type} value={type}>
                    {languageLabel(type)}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Created</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={dateFilter}
                onValueChange={(value) => setDateFilter(value as DateFilter)}
              >
                {DATE_FILTER_OPTIONS.map((option) => (
                  <DropdownMenuRadioItem key={option.value} value={option.value}>
                    {option.label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <button
            type="button"
            onClick={() => setOverlay({ kind: 'category' })}
            className="s-btn"
            data-variant="primary"
          >
            <Plus size={14} aria-hidden="true" />
            New artifact
          </button>
        </div>
      </div>

      <div className={`s-wrap ${styles['body']}`}>
        {examplesFirst ? examples : null}
        {own}

        {activeScope === 'all' && visibleShared.length > 0 && (
          <section aria-label="Shared with you">
            <SectionHeading>Shared with you</SectionHeading>
            <SharedArtifactGrid artifacts={visibleShared} onOpen={openShared} />
          </section>
        )}

        {examplesFirst ? null : examples}
      </div>

      {/* Artifact detail drawer */}
      {selectedArtifact && (
        <ArtifactDrawer artifact={selectedArtifact} onClose={() => setSelectedArtifact(null)} />
      )}

      {/* Category picker */}
      {overlay.kind === 'category' && (
        <CategoryPicker
          onClose={() => setOverlay({ kind: 'none' })}
          onSelect={handleCategorySelect}
        />
      )}

      {/* Creation wizard */}
      {overlay.kind === 'wizard' && (
        <CreationWizard
          category={overlay.category}
          onClose={() => setOverlay({ kind: 'none' })}
          onLaunch={handleLaunch}
        />
      )}
    </>
  );
}
