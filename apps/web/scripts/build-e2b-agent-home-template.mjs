// Builds the E2B template behind the agent home: E2B's public desktop image
// (Ubuntu 22.04, XFCE, x11vnc, noVNC, Google Chrome) plus two unprivileged
// users. The shell runs as `agent`; the display, the window manager and
// Chrome run as root and `browser`, with a mode-700 profile, so nothing the
// agent runs can read the browser's cookies or see the screen. Neither user
// can sudo.
//
// Usage: node --env-file=.env.local scripts/build-e2b-agent-home-template.mjs [--dry-run]
// Then set AGI_E2B_AGENT_HOME_TEMPLATE to the alias it prints.
import { Template, defaultBuildLogger } from '@e2b/desktop';

const TEMPLATE_NAME = process.env.AGI_E2B_AGENT_HOME_BUILD_ALIAS?.trim() || 'agi-agent-home';
if (!/^[a-z0-9][a-z0-9-]{2,63}$/.test(TEMPLATE_NAME)) {
  throw new Error(
    'AGI_E2B_AGENT_HOME_BUILD_ALIAS must be a lowercase template alias (3-64 characters).',
  );
}

// The bring-up, the privilege, egress and display lockdown, the page probe and
// Chrome's managed policy are not baked in here: the server installs and runs
// them as root on every wake (apps/web/lib/e2b/agent-home-lockdown.ts), so a
// change reaches every existing home and nothing in the image can undo it.

// Starts (or restarts) the live view. The two passwords arrive in the
// environment, never on a command line another user could read in ps. x11vnc
// enforces the second one as view-only, so a viewer cannot send input by
// editing the page's URL. Restarting drops every existing viewer, which is how
// Return control takes the keyboard back. `-noshm` because X may be owned by
// `agent` (the SDK starts it) and refuses shared memory from root's x11vnc.
const STREAM_UP = `#!/bin/bash
set -eu
: "\${AGI_VNC_FULL:?}" "\${AGI_VNC_VIEW:?}"
pkill -x x11vnc || true
install -d -m 700 /root/.vnc
umask 077
printf '%s\\n__BEGIN_VIEWONLY__\\n%s\\n' "$AGI_VNC_FULL" "$AGI_VNC_VIEW" > /root/.vnc/agi-passwd
x11vnc -bg -display :0 -forever -shared -localhost -noshm -rfbport 5900 -wait 50 \\
  -passwdfile rm:/root/.vnc/agi-passwd -o /var/log/agi-x11vnc.log </dev/null >/dev/null 2>&1
if ! netstat -tln | grep -q ':6080 '; then
  setsid nohup /opt/noVNC/utils/novnc_proxy --vnc localhost:5900 --listen 6080 --web /opt/noVNC </dev/null >/var/log/agi-novnc.log 2>&1 &
fi
for _ in $(seq 1 40); do netstat -tln | grep -q ':6080 ' && exit 0; sleep 0.25; done
exit 1
`;

const STREAM_DOWN = `#!/bin/bash
pkill -x x11vnc || true
`;

function writeRootFile(path, contents, mode) {
  const encoded = Buffer.from(contents, 'utf8').toString('base64');
  return `echo '${encoded}' | base64 -d > ${path} && chmod ${mode} ${path}`;
}

async function main() {
  const template = Template()
    .fromTemplate('desktop')
    .setUser('root')
    .runCmd(
      [
        'useradd --create-home --shell /bin/bash agent',
        'useradd --create-home --shell /bin/bash browser',
        'chmod 700 /home/browser',
        'install -d -o agent -g agent -m 755 /home/agent/Uploads /home/agent/Outputs /home/agent/Desktop',
        'install -d -m 755 /etc/opt/chrome/policies/managed',
        writeRootFile('/usr/local/sbin/agi-stream-up', STREAM_UP, '700'),
        writeRootFile('/usr/local/sbin/agi-stream-down', STREAM_DOWN, '700'),
        'chmod 711 /usr/local/sbin',
      ],
      { user: 'root' },
    )
    .setUser('agent')
    .setWorkdir('/home/agent');

  if (process.argv.includes('--dry-run')) {
    console.log(await Template.toJSON(template));
    return;
  }

  if (!process.env.E2B_API_KEY) {
    console.error('E2B_API_KEY is not set. Set it in the environment (never in chat / git).');
    process.exit(2);
  }

  const started = Date.now();
  const build = await Template.build(template, TEMPLATE_NAME, {
    cpuCount: 2,
    memoryMB: 4096,
    onBuildLogs: defaultBuildLogger(),
  });
  console.log(
    `Built ${TEMPLATE_NAME} (${build.templateId}) in ${Math.round((Date.now() - started) / 1000)} s. Set AGI_E2B_AGENT_HOME_TEMPLATE=${TEMPLATE_NAME}.`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
