import {
  Check,
  Eye,
  Code,
  FileText,
  Globe,
  Hand,
  MessageSquare,
  X,
  Play,
  Telescope,
  Volume2,
} from 'lucide-react';
import {
  ARTIFACT_EXAMPLES,
  MEMORY_SCENE_REQUESTS,
  PROJECT_SCENE_DRAFT,
  RESEARCH_STEPS_PLAN,
  RESEARCH_STEPS_REPORT,
} from '@/features/marketing/components/app-preview/ScenePreviews';
import { WebThread } from '@/features/marketing/components/app-preview/AppPreviews';
import { TOOL_APPROVAL_ACTION_LABELS } from '@agiworkforce/types';
import { AppMark, CONNECTED_APPS } from '@/features/site/components/AppMark';
import { BoatPicture } from './BoatPicture';
import { Film } from './Film';
import kit from './kit.module.css';
import styles from './boxes.module.css';
import { Wave } from './Wave';

/*
 * Pieces of the product to stand in a box. Each is drawn at the size the app draws it, filled with
 * the same authored examples the windows use, and lets its box decide how much of it is seen.
 */

const PAGE = ARTIFACT_EXAMPLES.checklist.pages[0];

export function ChatPiece() {
  return (
    <div className={`${kit['piece']} ${styles['chat']}`}>
      <WebThread />
    </div>
  );
}

export function DocumentPiece() {
  return (
    <div className={`${kit['piece']} ${styles['document']}`}>
      <p className={styles['documentBar']}>
        <span data-on="">
          <Eye />
        </span>
        <span>
          <Code />
        </span>
        <b>{PAGE.title}</b>
        <i>v3/3</i>
      </p>
      <div className={styles['sheet']}>
        <strong>{PAGE.title}</strong>
        <p>{PAGE.body}</p>
        {PAGE.sections?.slice(0, 2).map((section) => (
          <div key={section.heading}>
            <b>{section.heading}</b>
            {section.items.map((item) => (
              <span key={item}>{item}</span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function ProjectPiece() {
  return (
    <div className={`${kit['piece']} ${styles['project']}`}>
      <b>{PROJECT_SCENE_DRAFT.name}</b>
      <p>{PROJECT_SCENE_DRAFT.instructions}</p>
      <div>
        {['market-report.pdf', 'deck-v7.pdf', 'speakers.csv'].map((file) => (
          <span key={file} className="s-chip" data-raised="">
            <FileText />
            {file}
          </span>
        ))}
      </div>
      <ul>
        {['Deck outline', 'Market size notes', 'Speaker notes'].map((chat) => (
          <li key={chat}>
            <MessageSquare />
            {chat}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function FactsPiece() {
  return (
    <ul className={`${kit['piece']} ${styles['facts']}`}>
      {MEMORY_SCENE_REQUESTS.map((fact) => (
        <li key={fact.content}>{fact.content}</li>
      ))}
    </ul>
  );
}

export function PlanPiece() {
  return (
    <div className={`${kit['piece']} ${styles['plan']}`}>
      <p>
        <Telescope />
        Research plan
      </p>
      <ol>
        {RESEARCH_STEPS_PLAN.map((step) => (
          <li key={step.id}>
            <Check />
            {step.description}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function ReportPiece() {
  return (
    <div className={`${kit['piece']} ${styles['report']}`}>
      <p>
        <Globe />
        {RESEARCH_STEPS_REPORT.counts.join(' · ')}
      </p>
      <strong>{RESEARCH_STEPS_REPORT.title}</strong>
      <ul>
        {RESEARCH_STEPS_REPORT.findings.map(([finding, source]) => (
          <li key={finding}>
            {finding} <a>[{source}]</a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function AgentFilePiece() {
  return (
    <pre className={styles['code']}>
      <i>---</i>
      {'\n'}
      <b>name</b>: reviewer{'\n'}
      <b>description</b>: Reviews a change{'\n'}
      <b>tools</b>: [read_file, run_command]{'\n'}
      <b>disallowedTools</b>: [write_file]{'\n'}
      <b>permissionMode</b>: plan{'\n'}
      <i>---</i>
      {'\n\n'}Read the diff, run the tests and{'\n'}list what should change before merge.
    </pre>
  );
}

export function PicturePiece() {
  return (
    <div className={styles['picture']}>
      <BoatPicture scene={{ ratio: [4, 5], birds: true }} title="" />
      <span>A paper boat on a calm lake</span>
    </div>
  );
}

export function FilmPiece() {
  return (
    <div className={styles['film']}>
      <Film along={0.32} />
      <span>
        <Play />
        <i />
        <Volume2 />
      </span>
    </div>
  );
}

export function VoicePiece() {
  return (
    <div className={styles['voice']}>
      <Wave count={44} seed={12} />
      <p>What should I pack for three days in Lisbon?</p>
    </div>
  );
}

/** What each connected app's tool may do, in the three answers the product offers. */
export function PermissionsPiece() {
  const { ask, alwaysAllow, deny } = TOOL_APPROVAL_ACTION_LABELS;
  const answers = [alwaysAllow, ask, deny];
  const icons = [Check, Hand, X];
  return (
    <ul className={styles['permissions']}>
      {CONNECTED_APPS.filter((app) => app.server?.toolNames.length)
        .slice(0, 4)
        .map((app, row) => (
          <li key={app.id}>
            <AppMark mark={app.mark} size={18} />
            <span>{app.server?.toolNames[0]}</span>
            <span className={styles['answers']}>
              {answers.map((answer, index) => {
                const Icon = icons[index]!;
                return (
                  <i key={answer} data-on={index === [0, 1, 1, 2][row] || undefined}>
                    <Icon />
                    {answer}
                  </i>
                );
              })}
            </span>
          </li>
        ))}
    </ul>
  );
}

export function AppsPiece() {
  return (
    <ul className={styles['apps']}>
      {CONNECTED_APPS.map((app) => (
        <li key={app.id} className="s-tile">
          <AppMark mark={app.mark} />
        </li>
      ))}
    </ul>
  );
}

export function PluginPiece() {
  return (
    <div className={styles['plugin']}>
      <pre>
        <i>$</i> agi plugin install ./my-plugin \{'\n'}
        {'    '}--integrity sha256:<b>&lt;hex&gt;</b>
      </pre>
      <div className="s-chips">
        {['Commands', 'Agents', 'Skills', 'Hooks', 'MCP servers'].map((part) => (
          <span key={part} className="s-chip">
            {part}
          </span>
        ))}
      </div>
    </div>
  );
}

export function SkillsPiece({ skills }: { skills: readonly string[] }) {
  return (
    <ul className={styles['skills']}>
      {skills.map((skill) => (
        <li key={skill}>
          <code>/</code>
          {skill}
        </li>
      ))}
    </ul>
  );
}
