// Builds the E2B template behind the agent home: E2B's public desktop image
// (Ubuntu 22.04, XFCE, x11vnc, noVNC, Google Chrome) plus two unprivileged
// users. The shell and the XFCE session run as `agent`; Chrome runs as
// `browser` with a mode-700 profile, so nothing the agent runs can read the
// browser's cookies. Neither user can sudo.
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

// Chrome enterprise policy. Passwords never live in this browser, incognito is
// off so every page the agent opens is in the one profile the user can see,
// and the last session is restored after a cold boot.
const CHROME_POLICY = {
  PasswordManagerEnabled: false,
  IncognitoModeAvailability: 1,
  RestoreOnStartup: 1,
  BrowserSignin: 0,
  SyncDisabled: true,
  DefaultBrowserSettingEnabled: false,
  MetricsReportingEnabled: false,
  PromotionalTabsEnabled: false,
  URLBlocklist: ['file://*', 'chrome://settings/passwords'],
};

// Brings the desktop up as root. Idempotent: after a memory resume everything
// is still running and it does nothing; after a filesystem-only resume (a cold
// boot) it starts X, the agent's session and the browser again.
//
// It also re-applies the privilege lockdown on every wake. E2B's build finalize
// step puts its default user back in the sudo group and leaves root and that
// user with empty passwords, so `su` from the agent's shell reached root
// (observed in the spike, 2026-11-30). Hardening the image alone is undone;
// hardening here runs before the agent is given any step.
const SETUID_TO_STRIP = [
  '/usr/bin/su',
  '/usr/bin/sudo',
  '/usr/bin/pkexec',
  '/usr/bin/newgrp',
  '/usr/bin/chsh',
  '/usr/bin/chfn',
  '/usr/bin/gpasswd',
  '/usr/bin/passwd',
  '/usr/bin/mount',
  '/usr/bin/umount',
  '/usr/bin/fusermount3',
  '/usr/sbin/mount.nfs',
  '/usr/lib/xorg/Xorg.wrap',
  '/usr/libexec/polkit-agent-helper-1',
  '/usr/lib/openssh/ssh-keysign',
];

const DESKTOP_UP = `#!/bin/bash
set -u
export DISPLAY=:0
passwd -q -l root >/dev/null 2>&1
passwd -q -l user >/dev/null 2>&1
gpasswd -d user sudo >/dev/null 2>&1
chmod u-s,g-s ${SETUID_TO_STRIP.join(' ')} 2>/dev/null
W="\${AGI_SCREEN_W:-1280}"; H="\${AGI_SCREEN_H:-800}"
if ! xdpyinfo -display :0 >/dev/null 2>&1; then
  rm -f /tmp/.X0-lock /tmp/.X11-unix/X0
  setsid nohup Xvfb :0 -ac -screen 0 "\${W}x\${H}x24" -retro -dpi 96 -nolisten tcp </dev/null >/var/log/agi-xvfb.log 2>&1 &
  for _ in $(seq 1 60); do xdpyinfo -display :0 >/dev/null 2>&1 && break; sleep 0.25; done
fi
if ! pgrep -u agent -x xfce4-session >/dev/null; then
  setsid runuser -u agent -- env DISPLAY=:0 HOME=/home/agent nohup dbus-launch --exit-with-session startxfce4 </dev/null >/var/log/agi-xfce.log 2>&1 &
  for _ in $(seq 1 120); do pgrep -u agent -x xfwm4 >/dev/null && break; sleep 0.25; done
fi
if ! pgrep -u browser -f 'user-data-dir=/home/browser/profile' >/dev/null; then
  rm -f /home/browser/profile/SingletonLock /home/browser/profile/SingletonSocket /home/browser/profile/SingletonCookie
  # A cold boot kills Chrome uncleanly, and then it asks before restoring tabs
  # instead of following RestoreOnStartup. Marking the last exit clean lets it
  # reopen the previous session by itself.
  if [ -f /home/browser/profile/Default/Preferences ]; then
    runuser -u browser -- sed -i 's/"exit_type":"[A-Za-z]*"/"exit_type":"Normal"/; s/"exited_cleanly":false/"exited_cleanly":true/' /home/browser/profile/Default/Preferences
  fi
  if [ -f "/home/browser/profile/Local State" ]; then
    runuser -u browser -- sed -i 's/"exited_cleanly":false/"exited_cleanly":true/' "/home/browser/profile/Local State"
  fi
  setsid runuser -u browser -- env DISPLAY=:0 HOME=/home/browser nohup google-chrome --user-data-dir=/home/browser/profile \\
    --no-first-run --no-default-browser-check --start-maximized --password-store=basic \\
    --disable-dev-shm-usage </dev/null >/var/log/agi-chrome.log 2>&1 &
  for _ in $(seq 1 120); do
    runuser -u browser -- env DISPLAY=:0 xdotool search --onlyvisible --class google-chrome >/dev/null 2>&1 && break
    sleep 0.25
  done
fi
xdpyinfo -display :0 >/dev/null 2>&1 && pgrep -u browser -f 'user-data-dir=/home/browser/profile' >/dev/null
`;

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
        writeRootFile(
          '/etc/opt/chrome/policies/managed/agi-agent-home.json',
          JSON.stringify(CHROME_POLICY, null, 2),
          '644',
        ),
        writeRootFile('/usr/local/sbin/agi-desktop-up', DESKTOP_UP, '700'),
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
