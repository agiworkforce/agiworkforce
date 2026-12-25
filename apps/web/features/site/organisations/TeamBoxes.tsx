import { RESEARCH_STEPS_REPORT } from '@/features/marketing/components/app-preview/ScenePreviews';
import { AppMark, CONNECTED_APPS } from '@/features/site/components/AppMark';
import { Box } from '@/features/site/components/Box';
import { CompanyMark } from '@/features/site/components/CompanyMark';
import styles from './team-boxes.module.css';

const PEOPLE = [
  ['A. Okafor', 'Owner'],
  ['J. Lindqvist', 'Can edit'],
  ['M. Ferreira', 'Can view'],
  ['S. Adeyemi', 'No access'],
] as const;

export interface PolicyProvider {
  id: string;
  name: string;
}

interface BoxWords {
  name: string;
  words: string;
  href?: string;
}

export function ProjectBox({ name, words, href }: BoxWords) {
  return (
    <Box name={name} words={words} href={href} className={styles['project']}>
      <div className={styles['panel']}>
        <p className={styles['title']}>
          Investor deck <span>People with access</span>
        </p>
        <ul>
          {PEOPLE.map(([person, access]) => (
            <li key={person}>
              <i>{person.slice(0, 1)}</i>
              <b>{person}</b>
              <span className="s-chip">{access}</span>
            </li>
          ))}
        </ul>
        <p>Everyone else in the workspace can view this project.</p>
      </div>
    </Box>
  );
}

export function ResearchBox({ name, words, href }: BoxWords) {
  return (
    <Box name={name} words={words} href={href} className={styles['research']}>
      <div className={styles['report']}>
        <p className={styles['title']}>{RESEARCH_STEPS_REPORT.title}</p>
        <p>{RESEARCH_STEPS_REPORT.summary}</p>
        <ul>
          {RESEARCH_STEPS_REPORT.findings.map(([finding, source]) => (
            <li key={finding}>
              {finding} <span>[{source}]</span>
            </li>
          ))}
        </ul>
      </div>
    </Box>
  );
}

export function PolicyBox({
  name,
  words,
  href,
  providers,
}: BoxWords & { providers: readonly PolicyProvider[] }) {
  return (
    <Box name={name} words={words} href={href} className={styles['policy']}>
      <ul className={styles['providers']}>
        {providers.map((provider) => (
          <li key={provider.id}>
            <CompanyMark company={provider.id} size={20} />
            <b>{provider.name}</b>
            <span className="s-chip" data-raised="">
              Allow
            </span>
            <span className="s-chip">Block</span>
          </li>
        ))}
      </ul>
    </Box>
  );
}

export function ConnectorsBox({ name, words, href }: BoxWords) {
  return (
    <Box name={name} words={words} href={href} className={styles['connectors']} whole>
      <ul className={styles['apps']}>
        {CONNECTED_APPS.map((app) => (
          <li key={app.id} className="s-chip" data-raised="">
            <AppMark mark={app.mark} />
            {app.name}
          </li>
        ))}
      </ul>
    </Box>
  );
}

export function OwnKeysBox({
  name,
  words,
  href,
  runtimes,
}: BoxWords & { runtimes: readonly string[] }) {
  return (
    <Box name={name} words={words} href={href} className={styles['keys']}>
      <div className={styles['terminal']}>
        <p>
          <b>$</b> agi login anthropic
        </p>
        <p>
          <b>$</b> agi --provider ollama --model &lt;model&gt;
        </p>
        <p className={styles['quiet']}># or {runtimes[1]}, on the same computer</p>
        <p>
          <b>$</b> agi models scan
        </p>
      </div>
    </Box>
  );
}
