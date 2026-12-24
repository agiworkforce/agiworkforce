import { PRODUCT_NAMES } from '@agiworkforce/types';
import { Window } from '@/features/site/components/Window';
import { EditorScene } from '../EditorScene';
import { Composer, Row, StatusLine, Term, ToolRow } from '../Term';
import type { RunFrame } from './RunStrip';
import styles from './run-frames.module.css';

const FILE = 'src/greet.ts';
const TEST_FILE = 'src/greet.test.ts';
const label = (what: string) => `Authored example of the ${PRODUCT_NAMES.cli} ${what}`;

function Ask() {
  return <Row kind="user">Greet people whose name is empty, and cover it with a test.</Row>;
}

function Reads() {
  return (
    <>
      <ToolRow tool="read_file" target={FILE} />
      <ToolRow tool="read_file" target={TEST_FILE} />
    </>
  );
}

function Counts({ added, removed }: { added: number; removed: number }) {
  return (
    <>
      <span className={styles['plus']}>+{added}</span>{' '}
      <span className={styles['minus']}>-{removed}</span>
    </>
  );
}

/** What already happened stays on screen, quieter than what is new. */
function Earlier({ children }: { children: React.ReactNode }) {
  return <div className={styles['earlier']}>{children}</div>;
}

function Now({ children }: { children: React.ReactNode }) {
  return <div className={styles['now']}>{children}</div>;
}

export const RUN_FRAMES: readonly RunFrame[] = [
  {
    id: 'read',
    name: 'Reads',
    caption: 'It opens the files the task needs before it proposes anything.',
    scene: (
      <Term
        fill
        shared
        label={label('reading a repository')}
        status={<StatusLine access="Your key" />}
      >
        <div className={styles['log']}>
          <Now>
            <Ask />
            <Reads />
            <Row kind="reply">
              greet puts the name straight into the string, so an empty name gives &ldquo;Hello,
              &rdquo; with nothing after it. I will trim the name first, fall back to a plain Hello,
              and add a test for both.
            </Row>
          </Now>
        </div>
        <Composer />
      </Term>
    ),
  },
  {
    id: 'edit',
    name: 'Edits',
    caption: 'Each edit prints what changed, line by line, as it lands.',
    scene: (
      <Term fill label={label('editing a file')} status={<StatusLine access="Your key" />}>
        <div className={styles['log']}>
          <Earlier>
            <Ask />
            <Reads />
          </Earlier>
          <Now>
            <ToolRow tool="edit_file" target={FILE} tail={<Counts added={2} removed={1} />} />
            <Row indent={2}>└ Updated {FILE} with 2 additions and 1 removal</Row>
            <Row kind="remove" indent={4}>
              {'  return `Hello, ${name}`;'}
            </Row>
            <Row kind="add" indent={4}>
              {'  const trimmed = name.trim();'}
            </Row>
            <Row kind="add" indent={4}>
              {"  return trimmed ? `Hello, ${trimmed}` : 'Hello';"}
            </Row>
          </Now>
        </div>
        <Composer />
      </Term>
    ),
  },
  {
    id: 'test',
    name: 'Tests in a sandbox',
    caption: 'Commands run inside an OS sandbox, with network access denied by default.',
    scene: (
      <Term fill label={label('running tests')} status={<StatusLine access="Your key" />}>
        <div className={styles['log']}>
          <Earlier>
            <Ask />
            <Reads />
            <ToolRow tool="edit_file" target={FILE} tail={<Counts added={2} removed={1} />} />
          </Earlier>
          <Now>
            <ToolRow tool="edit_file" target={TEST_FILE} tail={<Counts added={4} removed={0} />} />
            <ToolRow
              tool="run_command"
              target="$ pnpm test"
              tail={
                <>
                  (1.4s) <span className={styles['plus']}>exit 0</span>
                </>
              }
            />
            <Row kind="reply">The tests pass, including the new one for an empty name.</Row>
          </Now>
        </div>
        <Composer />
      </Term>
    ),
  },
  {
    id: 'diff',
    name: 'Shows the diff',
    caption: 'You read the whole change before you commit it.',
    scene: (
      <Term
        fill
        label={label('showing a diff')}
        title="Workspace · changes since the last commit"
        status={<StatusLine access="Your key" />}
      >
        <div className={styles['log']}>
          <div className={styles['now']}>
            <Row>Changes since the last commit (2 files changed, +6 -1):</Row>
            <Row indent={2}>
              M {FILE} <Counts added={2} removed={1} />
            </Row>
            <Row indent={2}>
              M {TEST_FILE} <Counts added={4} removed={0} />
            </Row>
          </div>
          <div className={styles['now']}>
            <Row kind="soft">@@ -1,3 +1,4 @@</Row>
            <Row indent={2}>{'export function greet(name: string): string {'}</Row>
            <Row kind="remove">{'  return `Hello, ${name}`;'}</Row>
            <Row kind="add">{'  const trimmed = name.trim();'}</Row>
            <Row kind="add">{"  return trimmed ? `Hello, ${trimmed}` : 'Hello';"}</Row>
            <Row indent={2}>{'}'}</Row>
          </div>
        </div>
        <Composer />
      </Term>
    ),
  },
  {
    id: 'editor',
    name: 'Picks up in VS Code',
    caption: `“${PRODUCT_NAMES.code}: Continue CLI Session Here” opens the same session beside your code.`,
    scene: (
      <Window className={styles['editor']}>
        <EditorScene
          file="greet.ts"
          symbol="greet"
          chat="panel"
          lines={[
            { text: '/** Greets by name, or says Hello. */', change: 'add' },
            { text: 'export function greet(name: string): string {' },
            { text: '  const trimmed = name.trim();' },
            { text: "  return trimmed ? `Hello, ${trimmed}` : 'Hello';" },
            { text: '}' },
          ]}
        >
          <p className="agi-app-view-user">Now document it.</p>
          <p>
            One line above the function says what an empty name does. It is ready for your review.
          </p>
          <div className="agi-app-approval">
            <span className="agi-app-approval-title">Approval needed</span>
            <span className="agi-app-approval-file">
              <code>edit_file</code>
              greet.ts
              <span className="agi-app-diffstat">
                <b>+1</b>
                <i>-0</i>
              </span>
            </span>
            <span className="agi-app-approval-actions">
              <span>Review change</span>
              <span data-primary="true">Approve once</span>
              <span>Approve for session</span>
              <span>Deny</span>
            </span>
          </div>
        </EditorScene>
      </Window>
    ),
  },
];
