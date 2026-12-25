import './work-scene-preview.css';
import type { ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import {
  EXECUTE_CODE_TOOL,
  LIST_FILES_TOOL,
  READ_FILE_TOOL,
  WRITE_FILE_TOOL,
} from '@/lib/e2b/execution-tools';
import { AppComposer, AppSidebar, PreviewRoot, TrafficLights } from './AppPreviews';

const WORK_SCENE_CLASS = 'agi-work';

function sceneClass(className?: string) {
  return [WORK_SCENE_CLASS, className].filter(Boolean).join(' ');
}

function WorkShell({
  scene,
  label,
  className,
  chats,
  composer,
  children,
}: {
  scene: string;
  label: string;
  className?: string;
  chats: readonly string[];
  composer: ReactNode;
  children: ReactNode;
}) {
  return (
    <PreviewRoot kind="web" scene={scene} label={label} className={sceneClass(className)}>
      <div className="agi-app-chrome">
        <TrafficLights />
        <span className="agi-app-url">agiworkforce.com/chat</span>
      </div>
      <div className="agi-app-shell">
        <AppSidebar chats={chats} />
        <div className="agi-app-main">
          <div className="agi-app-thread">{children}</div>
          {composer}
        </div>
      </div>
    </PreviewRoot>
  );
}

function ToolBar({ name, running }: { name: string; running?: boolean }) {
  return (
    <div className="agi-work-tool-bar" data-status={running ? 'running' : undefined}>
      <span className="agi-work-tool-name">{name}</span>
      <ChevronRight className="agi-work-icon" />
    </div>
  );
}

const RUN_SIDEBAR_CHATS = ['Survey summary report', 'Weekly plan', 'Release notes'];
const RUN_TASK = 'Summarize survey.csv as a one-page report.';
const RUN_ELAPSED = '42s';
const RUN_PLAN = [
  'Read the survey export and list its questions.',
  'Count the answers to each question.',
  'Write a one-page summary report.',
] as const;

type RunRow =
  | { kind: 'step'; planIndex: number; running?: boolean }
  | { kind: 'tool'; tool: string; summary: string; running?: boolean };

const RUN_ROWS: readonly RunRow[] = [
  { kind: 'tool', tool: LIST_FILES_TOOL, summary: 'Listed files' },
  { kind: 'tool', tool: READ_FILE_TOOL, summary: 'Read file' },
  { kind: 'step', planIndex: 1 },
  { kind: 'tool', tool: EXECUTE_CODE_TOOL, summary: 'Ran code' },
  { kind: 'step', planIndex: 2, running: true },
  { kind: 'tool', tool: WRITE_FILE_TOOL, summary: 'Writing file', running: true },
];

export function AgentRunScenePreview({ className }: { className?: string }) {
  return (
    <WorkShell
      scene="work-run"
      label={`Authored example of a multi-step task in ${PRODUCT_NAMES.chat}`}
      className={className}
      chats={RUN_SIDEBAR_CHATS}
      composer={<AppComposer turnActive />}
    >
      <p className="agi-app-user">{RUN_TASK}</p>
      <div className="agi-app-reply">
        <div className="agi-work-run" data-status="running">
          <div className="agi-work-run-head">
            <span className="agi-work-run-summary">Working for {RUN_ELAPSED}</span>
            <ChevronDown className="agi-work-icon" />
          </div>
          <span className="agi-work-run-plan">{RUN_PLAN[0]}</span>
          <div className="agi-work-run-rows">
            {RUN_ROWS.map((row) =>
              row.kind === 'step' ? (
                <div
                  key={`step-${row.planIndex}`}
                  className="agi-work-step"
                  data-status={row.running ? 'running' : 'completed'}
                >
                  <span className="agi-work-step-text">
                    {row.planIndex + 1}. {RUN_PLAN[row.planIndex]}
                  </span>
                </div>
              ) : (
                <div key={row.tool} className="agi-work-tool" data-tool={row.tool}>
                  <div className="agi-work-tool-card">
                    <ToolBar name={row.summary} running={row.running} />
                  </div>
                </div>
              ),
            )}
          </div>
        </div>
      </div>
    </WorkShell>
  );
}
