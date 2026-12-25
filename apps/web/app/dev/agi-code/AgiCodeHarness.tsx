'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { CapabilityProvider } from '@agiworkforce/unified-chat/capabilities';
import { CodeLook } from '@/features/code/CodeLook';
import { CloudCodePage } from '@/features/code';
import { LocalSessionPanel } from '@/features/code/components/LocalSessionPanel';
import styles from '@/features/code/CloudCodePage.module.css';
import { SettingsModalProvider } from '@/features/settings/components/SettingsModalProvider';
import { QueryProvider } from '@shared/stores/query-client';
import {
  EXAMPLE_GROUP,
  EXAMPLE_RUNTIME,
  EXAMPLE_SESSION,
  exampleHost,
  type ExampleTurn,
} from './example-host';

const EXAMPLE_PLAN = 'premium';
/** The Code tab as the app that opened this page has it, for a run in AGI Desktop without an account. */
const APP_VIEW = 'app';
const TURNS: readonly ExampleTurn[] = ['idle', 'running', 'question', 'approval'];

export function AgiCodeHarness() {
  const view = useSearchParams().get('view') ?? 'idle';
  return view === APP_VIEW ? <AppCodeTab /> : <ExampleSession view={view} />;
}

function AppCodeTab() {
  return (
    <CapabilityProvider platform="web" document={null}>
      <QueryProvider>
        <SettingsModalProvider>
          <CodeLook>
            <CloudCodePage />
          </CodeLook>
        </SettingsModalProvider>
      </QueryProvider>
    </CapabilityProvider>
  );
}

function ExampleSession({ view }: { view: string }) {
  const turn = TURNS.find((candidate) => candidate === view) ?? 'idle';
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const before = window.agiHost;
    window.agiHost = exampleHost(turn);
    setReady(true);
    return () => {
      if (before) window.agiHost = before;
      else delete window.agiHost;
    };
  }, [turn]);

  if (!ready) return null;
  return (
    <CapabilityProvider platform="web" document={null}>
      <QueryProvider>
        <SettingsModalProvider>
          <CodeLook>
            <main className="h-dvh" data-testid="agi-code-harness">
              <div className={styles['surface']}>
                <div className={styles['main']}>
                  <LocalSessionPanel
                    key={turn}
                    session={EXAMPLE_SESSION}
                    group={EXAMPLE_GROUP}
                    runtimeModels={EXAMPLE_RUNTIME}
                    planTier={EXAMPLE_PLAN}
                    verbose={false}
                    onNewSessionWith={() => undefined}
                    onClose={() => undefined}
                  />
                </div>
              </div>
            </main>
          </CodeLook>
        </SettingsModalProvider>
      </QueryProvider>
    </CapabilityProvider>
  );
}
