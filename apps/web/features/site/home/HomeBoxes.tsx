import { Search } from 'lucide-react';
import { AppMark, CONNECTED_APPS } from '@/features/site/components/AppMark';
import { Box } from '@/features/site/components/Box';
import { apiCodeSample, CODE_SAMPLES } from '@/lib/developer-api/code-samples';
import styles from './home-boxes.module.css';

const SERVERS = CONNECTED_APPS.filter((app) => app.server?.toolNames.length);
const TOOLS_SHOWN = 4;
const SAMPLE = 'Python';
const QUOTED = /("[^"]*")/;

export function CodeBox({ name, href, words }: { name: string; href: string; words: string }) {
  return (
    <Box name={name} href={href} words={words} className={styles['code']}>
      <div className={styles['terminal']}>
        <p className={styles['ask']}>
          <b>&gt;</b> Add a fallback for an empty name
        </p>
        <div className={styles['approval']}>
          <span className={styles['legend']}>Tool Approval</span>
          <p>Allow write_file to modify:</p>
          <p>
            example.ts <i>(+2 / -1 lines)</i>
          </p>
          <p data-diff="remove">- return `Hello, $&#123;name&#125;`;</p>
          <p data-diff="add">+ const trimmed = name.trim();</p>
          <p data-diff="add">
            + return trimmed ? `Hello, $&#123;trimmed&#125;` : &apos;Hello&apos;;
          </p>
          <p className={styles['keys']}>
            <b>[ y Yes ]</b> [ n No ] [ s Allow Session ] [ a Always allow ]
          </p>
        </div>
        <p className={styles['status']}>
          <span>Default</span> <span>main</span> <span>Shift+Tab: mode</span>
        </p>
      </div>
    </Box>
  );
}

export function AppsBox({ name, href, words }: { name: string; href: string; words: string }) {
  return (
    <Box name={name} href={href} words={words} className={styles['apps']}>
      <ul className={styles['appList']}>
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

export function ServersBox({ name, href, words }: { name: string; href: string; words: string }) {
  return (
    <Box name={name} href={href} words={words} className={styles['servers']}>
      <div className={styles['directory']}>
        <p className={styles['search']}>
          <Search aria-hidden="true" /> Search servers
        </p>
        <ul>
          {SERVERS.map((app) => (
            <li key={app.id}>
              <AppMark mark={app.mark} size={18} />
              <span className={styles['serverName']}>{app.name}</span>
              <span className={styles['tools']}>
                {(app.server?.toolNames ?? []).slice(0, TOOLS_SHOWN).map((tool) => (
                  <span key={tool} className="s-chip">
                    {tool}
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Box>
  );
}

export function ApiBox({ name, href, words }: { name: string; href: string; words: string }) {
  return (
    <Box name={name} href={href} words={words} className={styles['api']}>
      <div className={`s-chips ${styles['languages']}`}>
        {Object.keys(CODE_SAMPLES.hero).map((language) => (
          <span key={language} className="s-chip" data-raised={language === SAMPLE || undefined}>
            {language}
          </span>
        ))}
      </div>
      <pre className={styles['sample']}>
        {(apiCodeSample('hero', SAMPLE) ?? '')
          .split(QUOTED)
          .map((part, index) => (index % 2 ? <b key={index}>{part}</b> : part))}
      </pre>
    </Box>
  );
}
