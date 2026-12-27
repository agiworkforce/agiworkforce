import { DEVELOPER_AGENT_MODE_LABELS } from '@agiworkforce/local-runtime-contract';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { buildMetadata } from '@/lib/seo/metadata';
import { Action } from '@/features/site/components/Action';
import { SitePage } from '@/features/site/components/SitePage';
import { EditorScene } from '@/features/site/developers/EditorScene';
import { EnterpriseAccess, More } from '@/features/site/developers/Parts';
import { Composer, Row, StatusLine, Term, ToolRow } from '@/features/site/developers/Term';
import { ContextChips } from '@/features/site/developers/vscode/ContextChips';
import { DiffReview } from '@/features/site/developers/vscode/DiffReview';
import { ModelPick } from '@/features/site/developers/vscode/ModelPick';
import { SLASH_SCENES } from '@/features/site/developers/vscode/SlashScenes';
import { SlashStage } from '@/features/site/developers/vscode/SlashStage';
import styles from '@/features/site/developers/vscode/vscode.module.css';
import { SURFACE_STATUS, surfaceCta } from '@/lib/surface-status';

const vscodeCta = surfaceCta('vscode');
const EDITOR_NAME = `${PRODUCT_NAMES.code} for VS Code`;
const HANDOFF_TITLE_ID = `agi-fl-dev-title-${PRODUCT_NAMES.code
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/(^-|-$)/g, '')}`;

export const metadata = buildMetadata({
  title: 'AI coding agent for VS Code',
  description:
    'Ask @agi in VS Code with your workspace as context, or use the AGI Code panel to keep or undo what a reply changed. A preview on the Visual Studio Marketplace.',
  path: '/vscode-extension',
});

/** Each description follows the chat participant's own command list in the extension's manifest. */
const SLASH: { cmd: string; desc: string }[] = [
  { cmd: '/explain', desc: 'Explain the selected code or current file' },
  { cmd: '/fix', desc: 'Find and fix bugs or issues in the selected code' },
  { cmd: '/refactor', desc: 'Suggest refactoring improvements, each change explained' },
  { cmd: '/tests', desc: 'Generate unit tests for the selected code' },
  { cmd: '/docs', desc: 'Generate documentation comments for the selected code' },
  { cmd: '/model', desc: 'Switch the active model' },
];

const COMMANDS = SLASH.map((command) => {
  const scene = SLASH_SCENES[command.cmd];
  return {
    ...command,
    scene: scene ? (
      <EditorScene
        file={scene.file}
        symbol={scene.symbol}
        lines={scene.lines}
        overlay={command.cmd === '/model' ? <ModelPick /> : undefined}
      >
        <p className="agi-app-view-user">@agi {command.cmd}</p>
        {scene.reply}
      </EditorScene>
    ) : null,
  };
});

/** From the mode that asks most to the one that asks least. */
const MODES: readonly { name: string; does: string; asks: number }[] = [
  {
    name: DEVELOPER_AGENT_MODE_LABELS.plan,
    does: 'Proposes a plan before it edits anything.',
    asks: 1,
  },
  {
    name: DEVELOPER_AGENT_MODE_LABELS.ask,
    does: 'Asks before edits and commands that need approval.',
    asks: 0.75,
  },
  { name: 'Edit automatically', does: 'Edits files, asks before every command.', asks: 0.55 },
  {
    name: DEVELOPER_AGENT_MODE_LABELS.auto,
    does: 'The default. Edits workspace files, runs safe commands without asking and has a second model check other ordinary commands.',
    asks: 0.35,
  },
  {
    name: DEVELOPER_AGENT_MODE_LABELS.bypass,
    does: 'Works without approval questions. You confirm it before it turns on.',
    asks: 0.06,
  },
];

export default function VscodeExtensionPage() {
  return (
    <SitePage>
      <section aria-labelledby="agi-vscode-hero-title">
        <div className={`s-wrap ${styles['opening']}`}>
          <h1 className="s-hero s-arrive" id="agi-vscode-hero-title">
            An AI coding agent inside VS Code
          </h1>
          <div
            className={`${styles['pitch']} s-arrive`}
            style={{ '--s-i': 1 } as React.CSSProperties}
          >
            <p className="s-lead">
              Ask @agi in VS Code&rsquo;s chat with your workspace as context, or use the{' '}
              {PRODUCT_NAMES.code} panel to keep or undo what a reply changed.
            </p>
            <div className="s-actions">
              <Action href={vscodeCta.href}>{vscodeCta.label}</Action>
              <Action href="/agi-code" kind="line">
                Explore Code
              </Action>
            </div>
          </div>
        </div>
      </section>

      <section
        className="s-wrap s-arrive"
        style={{ '--s-i': 2 } as React.CSSProperties}
        aria-labelledby="agi-vscode-slash-title"
      >
        <SlashStage
          label="Slash commands"
          commands={COMMANDS}
          start={1}
          note={`${EDITOR_NAME}, ${SURFACE_STATUS.vscode.toLowerCase()}`}
          heading={
            <h2 className={`s-h3 ${styles['slashTitle']}`} id="agi-vscode-slash-title">
              Six commands in the @agi chat.{' '}
              <span className="s-tone">Try them on three lines of code.</span>
            </h2>
          }
        />
      </section>

      <section className="s-wrap s-chapter" aria-labelledby="agi-fl-trust-title">
        <h2 className="s-h1" id="agi-fl-trust-title">
          What the Marketplace preview does
        </h2>
        <div className={styles['works']}>
          <div className={styles['work']}>
            <div>
              <DiffReview />
            </div>
            <div className={styles['workText']}>
              <h3 className="s-h3">Review changes in the file</h3>
              <p>
                The new code opens in a comparison, with Accept and Reject above the old lines in
                the file. Answer each change or all of them at once. Restore a change you discarded.
                When a reply in the panel edits a file you already had, its new lines are marked
                with Keep and Undo.
              </p>
            </div>
          </div>
          <div className={styles['work']}>
            <div>
              <ContextChips />
            </div>
            <div className={styles['workText']}>
              <h3 className="s-h3">Ask where you&rsquo;re typing</h3>
              <p>
                Attaches the open file, your selection and that file’s problems. Every attachment is
                a chip you can remove before you send, and @ mentions any other workspace file.
              </p>
            </div>
          </div>
        </div>
        <div className={styles['modes']}>
          <div className={styles['modesHead']}>
            <h3 className="s-h2">You choose how much it asks</h3>
            <p>
              Five choices set how much the agent does before it checks with you.{' '}
              <a className="s-link" href="/help/vscode-chat">
                Read the guide
              </a>
            </p>
          </div>
          <ul role="list">
            {MODES.map(({ name, does, asks }) => (
              <li key={name} style={{ '--asks': asks } as React.CSSProperties}>
                <strong>{name}</strong>
                <span>{does}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className={`s-wrap ${styles['install']}`} aria-labelledby="agi-vscode-install-title">
        <h2 className="s-h2" id="agi-vscode-install-title">
          Bring @agi into your editor
        </h2>
        <ol className={styles['steps']}>
          <li>Install the preview from the Visual Studio Marketplace.</li>
          <li>Open {PRODUCT_NAMES.code} from the Activity Bar.</li>
          <li>If the CLI is missing, run Install AGI CLI from the Command Palette.</li>
        </ol>
        <div className={styles['installFoot']}>
          <small>{`${SURFACE_STATUS.vscode}. VS Code, VSIX distribution.`}</small>
          <EnterpriseAccess />
        </div>
      </section>

      <section className={`s-mist ${styles['handoff']}`} aria-labelledby={HANDOFF_TITLE_ID}>
        <div className={`s-wrap ${styles['handoffGrid']}`}>
          <div className={styles['handoffText']}>
            <h2 className="s-h1" id={HANDOFF_TITLE_ID}>
              One session, in the editor or the terminal
            </h2>
            <p>
              {EDITOR_NAME} runs on the {PRODUCT_NAMES.cli} on your own computer. Use the editor
              when you want context and diffs, and continue the same session in the terminal when
              you want it there.
            </p>
            <div className={styles['palette']}>
              <p>&gt; continue</p>
              <ul role="list">
                <li>{PRODUCT_NAMES.code}: Continue This Session in the Terminal</li>
                <li>{PRODUCT_NAMES.code}: Continue CLI Session Here</li>
                <li>{PRODUCT_NAMES.code}: Continue in the Cloud</li>
              </ul>
            </div>
            <More href="/cli">See the CLI</More>
          </div>
          <div>
            <Term
              label={`Authored example of the ${PRODUCT_NAMES.cli} in a terminal`}
              status={<StatusLine access="Your key" />}
            >
              <div className={styles['session']}>
                <Row kind="command">agi --resume &lt;session&gt;</Row>
                <Row kind="user">Add a fallback for an empty name.</Row>
                <ToolRow tool="read_file" target="src/greet.ts" />
                <ToolRow tool="edit_file" target="src/greet.ts" tail="+2 -1" />
                <Row kind="reply">An empty name now gets a plain Hello.</Row>
              </div>
              <Composer />
            </Term>
          </div>
        </div>
      </section>
    </SitePage>
  );
}
