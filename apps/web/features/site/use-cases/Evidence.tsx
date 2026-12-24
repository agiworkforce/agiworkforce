import { ArrowDown, FileText, GitBranch, Ticket } from 'lucide-react';
import type { ReactNode } from 'react';
import { CLI_LOCAL_RUNTIMES } from '@/lib/marketing-constants';
import { publicModelGroups } from '@/lib/models/public-models';
import { CompanyMark } from '@/features/site/components/CompanyMark';
import { ProjectPiece } from '@/features/site/features/Boxes';
import styles from './evidence.module.css';

/*
 * One piece of the product for each fact on a use case page. The words in them are authored
 * examples; model and runtime names come from the catalogs.
 */

function ModelsPiece() {
  const models = publicModelGroups()
    .flatMap((group) => group.models.slice(0, 2))
    .slice(0, 7);
  return (
    <ul className={styles['models']}>
      {models.map((model, index) => (
        <li key={model.id} data-on={index === 2 || undefined}>
          <CompanyMark company={model.developerId} size={18} />
          {model.name}
        </li>
      ))}
    </ul>
  );
}

function PipelinePiece({ name, task }: { name: string; task: string }) {
  return (
    <div className={styles['pipeline']}>
      <p>
        <GitBranch />
        {name}
      </p>
      <pre>
        <i>$</i> agi exec --json-events \{'\n'}
        {'    '}
        <b>&quot;{task}&quot;</b>
      </pre>
    </div>
  );
}

function RoutesPiece() {
  return (
    <ul className={styles['routes']}>
      {CLI_LOCAL_RUNTIMES.names.map((runtime) => (
        <li key={runtime}>
          <b>{runtime}</b>
          <span>Local</span>
        </li>
      ))}
      <li>
        <b>Your own key</b>
        <span>Billed by the provider</span>
      </li>
    </ul>
  );
}

function AskPiece({ files, ask, reply }: { files: readonly string[]; ask: string; reply: string }) {
  return (
    <div className={styles['ask']}>
      <div>
        {files.map((file) => (
          <span key={file} className="s-chip" data-raised="">
            <FileText />
            {file}
          </span>
        ))}
      </div>
      <p>{ask}</p>
      <blockquote>{reply}</blockquote>
    </div>
  );
}

const ACCOUNT = [
  ['Filings', 'The annual filing names two new regions as priorities.'],
  ['Releases', 'A support portal for partners was announced in spring.'],
  ['Hiring', 'Open roles are mostly in customer operations.'],
  ['News', 'The new operations lead spoke about response times.'],
] as const;

function AccountPiece() {
  return (
    <div className={styles['account']}>
      <b>Example Co, before Tuesday</b>
      <dl>
        {ACCOUNT.map(([source, finding], index) => (
          <div key={source}>
            <dt>{source}</dt>
            <dd>
              {finding} <i>[{index + 1}]</i>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function TicketPiece() {
  return (
    <div className={styles['ticket']}>
      <p>
        <Ticket />
        Printer offline again on floor 2. Third time this month.
      </p>
      <ArrowDown />
      <dl>
        <div>
          <dt>Type</dt>
          <dd>Hardware, recurring</dd>
        </div>
        <div>
          <dt>Before</dt>
          <dd>Restarted twice, no root cause noted</dd>
        </div>
        <div>
          <dt>Next step</dt>
          <dd>Check the switch port before another restart</dd>
        </div>
      </dl>
    </div>
  );
}

function RunbookPiece() {
  return (
    <div className={styles['runbook']}>
      <p>Tool Approval</p>
      <span>Allow run_command:</span>
      <code>systemctl restart print-spooler</code>
      <span>
        <b>[ y Yes ]</b> [ n No ] [ s Allow Session ] [ a Always allow ]
      </span>
    </div>
  );
}

export const EVIDENCE: Record<string, readonly ReactNode[]> = {
  startups: [
    <ModelsPiece key="models" />,
    <PipelinePiece key="ci" name="GitHub Actions" task="fix the failing test" />,
    <RoutesPiece key="routes" />,
  ],
  'sales-teams': [
    <AccountPiece key="account" />,
    <AskPiece
      key="draft"
      files={['sent-march.eml', 'sent-june.eml']}
      ask="Draft a follow-up in the same voice as these two."
      reply="Hi Dana, thanks for the time on Tuesday. You asked how the pilot would start, so here are the first two weeks."
    />,
    <ModelsPiece key="models" />,
  ],
  'it-providers': [
    <TicketPiece key="ticket" />,
    <RunbookPiece key="runbook" />,
    <PipelinePiece key="ci" name="Incident workflow" task="classify this ticket" />,
  ],
  consulting: [
    <ProjectPiece key="project" />,
    <AskPiece
      key="draft"
      files={['interviews.docx', 'deck-v7.pdf']}
      ask="Write the executive summary in our house tone."
      reply="Three findings matter to the board, and the first one is about time, not cost."
    />,
    <PipelinePiece
      key="ci"
      name="Every dataset"
      task="run the same analysis and report the change"
    />,
  ],
};
