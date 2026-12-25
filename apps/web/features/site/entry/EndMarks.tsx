import { siCursor, siGithub, siGooglechrome, siWindsurf, type SimpleIcon } from 'simple-icons';
import { Code, Monitor, Smartphone, Terminal } from 'lucide-react';
import { AgiMark } from '@shared/components/agi/AgiMark';
import type { ReactNode } from 'react';

function Logo({ icon, ink = false }: { icon: SimpleIcon; ink?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill={ink ? 'currentColor' : `#${icon.hex}`}>
      <path d={icon.path} />
    </svg>
  );
}

/** What can stand at either end of a connection. Black logos take the ink of the page. */
export const AGI_END = <AgiMark size={28} />;
export const GITHUB_END = <Logo icon={siGithub} ink />;
export const CHROME_END = <Logo icon={siGooglechrome} />;
export const PHONE_END = <Smartphone strokeWidth={1.75} />;
export const DESKTOP_END = <Monitor strokeWidth={1.75} />;

const DEVICE_ENDS: Record<string, ReactNode> = {
  cursor: <Logo icon={siCursor} ink />,
  windsurf: <Logo icon={siWindsurf} ink />,
  cli: <Terminal strokeWidth={1.75} />,
  vscode: <Code strokeWidth={1.75} />,
  antigravity: <Code strokeWidth={1.75} />,
};

export function deviceEnd(deviceType: string): ReactNode {
  return DEVICE_ENDS[deviceType.toLowerCase()] ?? DESKTOP_END;
}
