import { PRODUCT_NAMES } from '@agiworkforce/types';
import { buildMetadata } from '@/lib/seo/metadata';
import { Action } from '@/features/site/components/Action';
import { Reveal } from '@/features/site/components/Reveal';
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
    'Chat with @agi in VS Code using your workspace as context, review every edit as a diff and use slash commands. A developer preview on the Visual Studio Marketplace.',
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
        chat="native"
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
const MODES: readonly { text: string; asks: number }[] = [
  { text: 'Plan proposes a plan before it edits anything', asks: 1 },
  { text: 'Ask confirms edits and commands', asks: 0.7 },
  {
    text: 'Auto, the default, edits workspace files, runs safe commands without asking and has a second model check other ordinary commands',
    asks: 0.35,
  },
  { text: 'Bypass skips approval prompts once you confirm the risk', asks: 0.06 },
];

function Mode({ text }: { text: string }) {
  const [name = ''] = text.split(/[ ,]/u);
  return (
    <>
      <strong>{name}</strong>
      <span>{text}.</span>
    </>
  );
}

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
              Chat with @agi using your workspace as context, review each edit as a diff before it
              lands, and run slash commands without leaving the editor.
            </p>
            <div className="s-actions">
              <Action href={vscodeCta.href} arrow>
                {vscodeCta.label}
              </Action>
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
          note={`${EDITOR_NAME} · ${SURFACE_STATUS.vscode}`}
          heading={
            <h2 className={`s-h3 ${styles['slashTitle']}`} id="agi-vscode-slash-title">
              Six commands in the @agi chat.{' '}
              <span className="s-tone">Try them on three lines of code.</span>
            </h2>
          }
        />
      </section>

      <section className="s-wrap s-chapter" aria-labelledby="agi-fl-trust-title">
        <Reveal as="h2" className="s-h1" id="agi-fl-trust-title">
          What the Marketplace preview does
        </Reveal>
        <div className={styles['works']}>
          <div className={styles['work']}>
            <Reveal>
              <DiffReview />
            </Reveal>
            <div className={styles['workText']}>
              <h3 className="s-h3">Review changes in the diff view</h3>
              <p>
                Proposed edits open in VS Code&rsquo;s own diff view. Accept or reject per hunk, per
                file, or all at once. Restore a change you discarded.
              </p>
            </div>
          </div>
          <div className={styles['work']}>
            <Reveal order={1}>
              <ContextChips />
            </Reveal>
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
              Four modes set how much the agent does before it checks with you.{' '}
              <a className="s-link" href="/help/vscode-extension">
                Read the guide
              </a>
            </p>
          </div>
          <ul role="list">
            {MODES.map((mode) => (
              <li key={mode.text} style={{ '--asks': mode.asks } as React.CSSProperties}>
                <Mode text={mode.text} />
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
            <Reveal as="h2" className="s-h1" id={HANDOFF_TITLE_ID}>
              One session, in the editor or the terminal
            </Reveal>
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
          <Reveal>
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
          </Reveal>
        </div>
      </section>
    </SitePage>
  );
}
