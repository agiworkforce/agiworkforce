/**
 * The agent home's in-home lockdown. The server owns it: on every wake it
 * writes these files as root and runs the bring-up script before the agent is
 * given any step, then reads the script's own checks and refuses the wake when
 * one fails. A template only supplies packages; nothing a template build or an
 * old home left behind can undo what this applies, and a change here reaches
 * every existing home at its next wake.
 *
 * What it enforces, as root inside the sandbox:
 * - Privileges: root and the image's default user locked, no sudo membership,
 *   setuid removed from su, sudo, pkexec and the other escalators.
 * - Egress: every process that is not root (the `agent` shell and the `browser`
 *   user's Chrome among them) is refused loopback, private, link-local (the
 *   cloud metadata service), carrier-grade and multicast addresses by an
 *   nftables rule keyed on the socket's user. E2B's own `denyOut` does not stop
 *   the metadata address, which the provider answers inside the machine, so
 *   this rule is the enforcement and `denyOut` a second layer.
 * - The X display: the server Xvfb runs as root with access control on, and
 *   only holders of its cookie may connect: root (the server's steps and the
 *   live view) and `browser`, whose copy sits in its mode-700 home. The `agent` user cannot read the screen or the keys the person
 *   types during a take-over. The E2B SDK starts its own Xvfb as the
 *   template's user with access control off; that one is replaced.
 * - The desktop is the browser alone: a window manager and Chrome run as
 *   `browser`, with no panel, launcher or terminal the agent could open with a
 *   screen step.
 * - Chrome runs under a page probe that holds its DevTools protocol on a pipe,
 *   never a TCP port, and answers read-only questions about the visible page on
 *   a Unix socket only root and `browser` can reach.
 * - Chrome's managed policy: no password manager, autofill of cards or
 *   addresses, downloads, file chooser, printing, incognito, sign-in or sync,
 *   and a URL blocklist for
 *   local files, browser internals (the DevTools window among them) and local
 *   hosts, plus the workspace's site rules for the turn that last woke it, so a
 *   link, a drag or a redirect meets them as well as the navigate step does.
 */
import 'server-only';

import { BlockList, isIP } from 'node:net';

import { normalizeWebDomain, type WebDomainRules } from '@agiworkforce/cloud-contracts';
import { z } from 'zod';

import { logger } from '@/lib/logger';

import type { AgentHomeSandbox } from './agent-home';

/** Addresses no process but root in the home may reach. */
export const AGENT_HOME_DENIED_IPV4 = [
  '0.0.0.0/8',
  '10.0.0.0/8',
  '100.64.0.0/10',
  '127.0.0.0/8',
  '169.254.0.0/16',
  '172.16.0.0/12',
  '192.0.0.0/24',
  '192.168.0.0/16',
  '198.18.0.0/15',
  '224.0.0.0/4',
  '240.0.0.0/4',
] as const;

export const AGENT_HOME_DENIED_IPV6 = [
  '::/127',
  '::ffff:0:0/96',
  '64:ff9b::/96',
  'fc00::/7',
  'fe80::/10',
  'ff00::/8',
] as const;

/** Host names the browser and the navigate step refuse, whatever they resolve to. */
export const AGENT_HOME_DENIED_HOST_NAMES = ['localhost', 'metadata.google.internal'] as const;

const DENIED_ADDRESSES = (() => {
  const list = new BlockList();
  for (const range of AGENT_HOME_DENIED_IPV4) {
    const [network, prefix] = range.split('/');
    list.addSubnet(network!, Number(prefix), 'ipv4');
  }
  for (const range of AGENT_HOME_DENIED_IPV6) {
    // Node checks every IPv4 address against an IPv4-mapped IPv6 rule, so that
    // range would deny the whole IPv4 web; mapped literals are refused below.
    if (range === '::ffff:0:0/96') continue;
    const [network, prefix] = range.split('/');
    list.addSubnet(network!, Number(prefix), 'ipv6');
  }
  return list;
})();

/** Whether an IP literal falls in a range the home may not reach. */
export function agentHomeAddressDenied(address: string): boolean {
  const bare = address.replace(/^\[|\]$/g, '');
  const version = isIP(bare);
  if (version === 0) return false;
  if (version === 6) {
    const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(bare);
    if (mapped) return true;
  }
  return DENIED_ADDRESSES.check(bare, version === 4 ? 'ipv4' : 'ipv6');
}

const BIN_DIR = '/usr/local/sbin';
const LIB_DIR = '/usr/local/lib/agi-home';
export const AGENT_HOME_UP_PATH = `${BIN_DIR}/agi-home-up`;
export const AGENT_HOME_PROBE_PATH = `${LIB_DIR}/page-probe.py`;
export const AGENT_HOME_PROBE_SCRIPT_PATH = `${LIB_DIR}/probe.js`;
const EGRESS_RULES_PATH = `${LIB_DIR}/egress.nft`;
const CHROME_POLICY_PATH = '/etc/opt/chrome/policies/managed/agi-agent-home.json';
const SITE_RULES_PATH = `${LIB_DIR}/site-rules.json`;
/** Root's display cookie, at the path X clients run as root read by default. */
export const AGENT_HOME_XAUTHORITY = '/root/.Xauthority';
const BROWSER_XAUTHORITY = '/home/browser/.Xauthority';
const UP_TIMEOUT_MS = 120_000;
/** Root's commands resolve here only: never /usr/local, which the image leaves writable. */
const ROOT_PATH = '/usr/sbin:/usr/bin:/sbin:/bin';

/**
 * Chrome enterprise policy. A value here is enforced by Chrome itself, so a
 * screen step that types into the address bar meets it as well as the
 * navigate step does. Address ranges are the nftables rule's job: Chrome's
 * filter format matches host names and literal addresses, not ranges.
 */
export const AGENT_HOME_CHROME_POLICY = Object.freeze({
  PasswordManagerEnabled: false,
  AutofillCreditCardEnabled: false,
  AutofillAddressEnabled: false,
  PaymentMethodQueryEnabled: false,
  IncognitoModeAvailability: 1,
  RestoreOnStartup: 1,
  BrowserSignin: 0,
  SyncDisabled: true,
  DefaultBrowserSettingEnabled: false,
  MetricsReportingEnabled: false,
  PromotionalTabsEnabled: false,
  // Allowed so the page probe's protocol pipe works; the DevTools window
  // itself loads from devtools://, which the blocklist below refuses.
  DeveloperToolsAvailability: 1,
  DownloadRestrictions: 3,
  // A file chooser is a native window over the page, which the page probe
  // cannot read, opened as the user whose home holds the browser profile.
  AllowFileSelectionDialogs: false,
  PrintingEnabled: false,
  ExternalProtocolDialogShowAlwaysOpenCheckbox: false,
  URLBlocklist: [
    'file://*',
    'chrome://*',
    'chrome-untrusted://*',
    'devtools://*',
    'view-source:*',
    'javascript:*',
    ...AGENT_HOME_DENIED_HOST_NAMES,
    '127.0.0.1',
    '[::1]',
    '0.0.0.0',
    '169.254.169.254',
  ],
  URLAllowlist: ['chrome://newtab', 'chrome://new-tab-page'],
});

/**
 * The site rules a wake applies: the turn's rules, null for none, or undefined
 * when the waker does not know them (the person opening the view or taking
 * control), which keeps the rules the home already holds rather than lifting
 * them mid-turn.
 */
export type AgentHomeSiteRules = WebDomainRules | null | undefined;

const AppliedSiteRulesSchema = z
  .object({ allow: z.array(z.string()), deny: z.array(z.string()) })
  .strict()
  .nullable();

function covers(rule: string, host: string): boolean {
  return host === rule || host.endsWith(`.${rule}`);
}

function normalizedRules(values: readonly string[]): string[] {
  return [...new Set(values.flatMap((value) => normalizeWebDomain(value) ?? []))];
}

/**
 * Chrome's policy with the workspace's site rules added. A rule covers its
 * subdomains in both lists, as in `webDomainAllowed`. Chrome lets the more
 * specific filter win and an allow win a tie, where the workspace's deny
 * always wins, so an allow entry a deny entry covers is left out. Under an
 * allow list everything else is blocked; an allow list none of whose entries
 * survives still blocks everything.
 */
export function agentHomeChromePolicy(siteRules: WebDomainRules | null) {
  if (!siteRules) return AGENT_HOME_CHROME_POLICY;
  const deny = normalizedRules(siteRules.deny);
  const fixedDeny = [...AGENT_HOME_DENIED_HOST_NAMES, ...deny];
  const allow = normalizedRules(siteRules.allow).filter(
    (host) => !agentHomeAddressDenied(host) && !fixedDeny.some((rule) => covers(rule, host)),
  );
  return {
    ...AGENT_HOME_CHROME_POLICY,
    URLBlocklist: [
      ...AGENT_HOME_CHROME_POLICY.URLBlocklist,
      ...(siteRules.allow.length > 0 ? ['*'] : []),
      ...deny,
    ],
    URLAllowlist: [...AGENT_HOME_CHROME_POLICY.URLAllowlist, ...allow],
  };
}

async function readAppliedSiteRules(sandbox: AgentHomeSandbox): Promise<WebDomainRules | null> {
  const result = await sandbox.commands.run(
    `if [ -f ${SITE_RULES_PATH} ]; then cat ${SITE_RULES_PATH}; else echo null; fi`,
    { user: 'root', timeoutMs: 30_000 },
  );
  if (result.exitCode !== 0) throw new Error('applied site rules unreadable');
  return AppliedSiteRulesSchema.parse(JSON.parse(result.stdout));
}

function nftRules(): string {
  return [
    'table inet agi_home',
    'delete table inet agi_home',
    'table inet agi_home {',
    '  chain out {',
    '    type filter hook output priority 0; policy accept;',
    `    meta skuid != 0 ip daddr { ${AGENT_HOME_DENIED_IPV4.join(', ')} } reject`,
    `    meta skuid != 0 ip6 daddr { ${AGENT_HOME_DENIED_IPV6.join(', ')} } reject`,
    '  }',
    '}',
    '',
  ].join('\n');
}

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

/**
 * The bring-up script. Idempotent: on a home that is already locked and
 * running it changes nothing; after a filesystem-only resume (a cold boot) it
 * starts everything again; on a home whose display the SDK started (a new home)
 * or an older image left unlocked, it replaces the display and the session.
 * It ends with one `AGI_CHECK <name> ok|fail` line per property it enforces.
 */
export function agentHomeUpScript(): string {
  return `#!/bin/bash
set -u
export PATH=${ROOT_PATH}
export DISPLAY=:0
XAUTH=${AGENT_HOME_XAUTHORITY}
W="\${AGI_SCREEN_W:-1280}"; H="\${AGI_SCREEN_H:-800}"

passwd -q -l root >/dev/null 2>&1
passwd -q -l user >/dev/null 2>&1
for u in user agent browser; do gpasswd -d "$u" sudo >/dev/null 2>&1; done
chmod u-s,g-s ${SETUID_TO_STRIP.join(' ')} 2>/dev/null

# The image leaves /usr/local (on root's PATH ahead of /usr/bin, and Python's
# site directory) and other system paths writable by every user. A file the
# agent planted there would run as root or as the browser user, so system paths
# lose world-write and anything in them not owned by root is moved aside.
SWEEP_PRUNE='( -path /proc -o -path /sys -o -path /dev -o -path /run -o -path /tmp -o -path /var/tmp -o -path /home -o -path /root -o -path /mnt -o -path /media )'
install -d -m 700 /root/agi-quarantine
find / -xdev $SWEEP_PRUNE -prune -o ! -user root ! -type l -print0 2>/dev/null |
  while IFS= read -r -d '' f; do
    case "$(stat -c %U "$f" 2>/dev/null)" in agent|browser) mv -f "$f" /root/agi-quarantine/ 2>/dev/null ;; esac
  done
find / -xdev $SWEEP_PRUNE -prune -o -perm -o+w ! -type l ! -perm -1000 -exec chmod o-w {} + 2>/dev/null

nft -f ${EGRESS_RULES_PATH} >/dev/null 2>&1

x_pid() { pgrep -o -x Xvfb; }
x_locked() {
  local pid; pid=$(x_pid) || return 1
  [ "$(ps -o user= -p "$pid" | tr -d ' ')" = root ] || return 1
  XAUTHORITY=$XAUTH xhost 2>/dev/null | head -n 1 | grep -q 'access control enabled'
}
if ! x_locked; then
  # The SDK's display and session run as the template user with access control
  # off; nothing of the agent's may survive into the locked display.
  pkill -KILL -u agent >/dev/null 2>&1
  pkill -KILL -u browser >/dev/null 2>&1
  pkill -KILL -u user >/dev/null 2>&1
  pkill -KILL -x Xvfb >/dev/null 2>&1
  for _ in $(seq 1 40); do x_pid >/dev/null || break; sleep 0.1; done
  rm -f /tmp/.X0-lock /tmp/.X11-unix/X0
  rm -f "$XAUTH"
  install -m 600 /dev/null "$XAUTH"
  xauth -q -f "$XAUTH" add :0 . "$(mcookie)" 2>/dev/null
  setsid nohup Xvfb :0 -auth "$XAUTH" -screen 0 "\${W}x\${H}x24" -retro -dpi 96 -nolisten tcp </dev/null >/var/log/agi-xvfb.log 2>&1 &
  for _ in $(seq 1 80); do XAUTHORITY=$XAUTH xdpyinfo >/dev/null 2>&1 && break; sleep 0.25; done
fi
export XAUTHORITY=$XAUTH
xhost - >/dev/null 2>&1
for entry in $(xhost 2>/dev/null | tail -n +2); do xhost "-$entry" >/dev/null 2>&1; done
# The display admits only holders of its cookie: root, and the browser user
# through a copy in its mode-700 home. The cookie is re-added under the current
# host name, which a resume may change.
COOKIE=$(xauth -f "$XAUTH" list 2>/dev/null | awk 'NR==1 {print $3}')
xauth -q -f "$XAUTH" add :0 . "$COOKIE"
rm -f /root/.agi-browser-xauth
xauth -q -f /root/.agi-browser-xauth add :0 . "$COOKIE" 2>/dev/null
rm -f ${BROWSER_XAUTHORITY}
install -o browser -g browser -m 600 /root/.agi-browser-xauth ${BROWSER_XAUTHORITY}
rm -f /root/.agi-browser-xauth

install -d -o browser -g browser -m 700 /home/browser/.agi
if ! pgrep -u browser -x xfwm4 >/dev/null; then
  setsid runuser -u browser -- env DISPLAY=:0 HOME=/home/browser XAUTHORITY=${BROWSER_XAUTHORITY} nohup xfwm4 --compositor=off </dev/null >/var/log/agi-wm.log 2>&1 &
fi
if ! pgrep -u browser -f '${AGENT_HOME_PROBE_PATH} serve' >/dev/null; then
  pkill -KILL -u browser -x chrome >/dev/null 2>&1
  sleep 0.5
  rm -f /home/browser/profile/SingletonLock /home/browser/profile/SingletonSocket /home/browser/profile/SingletonCookie
  # A cold boot kills Chrome uncleanly, and then it asks before restoring tabs
  # instead of following RestoreOnStartup.
  if [ -f /home/browser/profile/Default/Preferences ]; then
    runuser -u browser -- sed -i 's/"exit_type":"[A-Za-z]*"/"exit_type":"Normal"/; s/"exited_cleanly":false/"exited_cleanly":true/' /home/browser/profile/Default/Preferences
  fi
  if [ -f "/home/browser/profile/Local State" ]; then
    runuser -u browser -- sed -i 's/"exited_cleanly":false/"exited_cleanly":true/' "/home/browser/profile/Local State"
  fi
  setsid runuser -u browser -- env DISPLAY=:0 HOME=/home/browser XAUTHORITY=${BROWSER_XAUTHORITY} nohup /usr/bin/python3 -I -S ${AGENT_HOME_PROBE_PATH} serve </dev/null >/var/log/agi-probe.log 2>&1 &
  for _ in $(seq 1 120); do
    xdotool search --onlyvisible --class google-chrome >/dev/null 2>&1 && [ -S /home/browser/.agi/probe.sock ] && break
    sleep 0.25
  done
fi

check() { if eval "$2" >/dev/null 2>&1; then echo "AGI_CHECK $1 ok"; else echo "AGI_CHECK $1 fail"; fi; }
check x_owned_by_root '[ "$(ps -o user= -p "$(x_pid)" | tr -d " ")" = root ]'
check x_access_control 'xhost | head -n 1 | grep -q "access control enabled"'
check x_refuses_agent '! runuser -u agent -- env DISPLAY=:0 XAUTHORITY=/nonexistent xdpyinfo'
check x_admits_browser 'runuser -u browser -- env DISPLAY=:0 HOME=/home/browser XAUTHORITY=${BROWSER_XAUTHORITY} xdpyinfo'
check x_listener_is_xvfb '[ -z "$(ss -xlpn 2>/dev/null | grep "X11-unix/X0" | grep -v "pid=$(x_pid),")" ]'
check egress_rules 'nft list table inet agi_home | grep -q "skuid != 0"'
check egress_refuses_agent '! runuser -u agent -- timeout 4 bash -c "exec 3<>/dev/tcp/169.254.169.254/80"'
check su_not_setuid '[ ! -u /usr/bin/su ] && [ ! -u /usr/bin/sudo ]'
check browser_profile_private '! runuser -u agent -- ls /home/browser'
check browser_under_probe 'pgrep -u browser -f "remote-debugging-pipe" && [ -S /home/browser/.agi/probe.sock ]'
check no_agent_session '! pgrep -u agent -x xfce4-session'
check system_paths_not_world_writable '[ -z "$(find / -xdev $SWEEP_PRUNE -prune -o -perm -o+w ! -type l ! -perm -1000 -print -quit 2>/dev/null)" ]'
`;
}

/**
 * What the agent home's page probe reads from the page in front, at a screen
 * point and at the keyboard focus. It runs in an isolated world of the page
 * (`page-probe.py`), so the page's scripts cannot redefine the DOM methods it
 * calls; the page still writes the DOM itself. It is installed root-owned as
 * the probe script and called with the step's screen point, or nulls for the
 * focus alone; `cloud-host-inspect.ts` parses what it returns.
 */
export const AGENT_HOME_PAGE_PROBE_JS = `function (sx, sy) {
  var clip = function (value, n) { return String(value || '').replace(/\\s+/g, ' ').trim().slice(0, n); };
  var originOf = function (url) { try { return new URL(url, location.href).origin; } catch (e) { return null; } };
  var CAPTCHA = /(^|\\.)(google\\.com\\/recaptcha|recaptcha\\.net|hcaptcha\\.com|challenges\\.cloudflare\\.com)/i;
  var isCaptchaFrame = function (el) { return !!el && el.tagName === 'IFRAME' && CAPTCHA.test(String(el.src || '').replace(/^https?:\\/\\//, '')); };
  var zoom = window.devicePixelRatio || 1;
  var top = window.screenY + (window.outerHeight - window.innerHeight * zoom);
  var left = window.screenX + (window.outerWidth - window.innerWidth * zoom) / 2;
  var hasPoint = typeof sx === 'number' && typeof sy === 'number';
  var vx = hasPoint ? (sx - left) / zoom : -1;
  var vy = hasPoint ? (sy - top) / zoom : -1;
  var inViewport = hasPoint && vx >= 0 && vy >= 0 && vx < window.innerWidth && vy < window.innerHeight;
  var describeForm = function (form) {
    if (!form) return null;
    var fields = Array.prototype.slice.call(form.querySelectorAll('input,select,textarea'));
    var completes = fields.map(function (f) { return String(f.getAttribute('autocomplete') || '').toLowerCase(); });
    var types = fields.map(function (f) { return String(f.type || f.tagName).toLowerCase(); });
    return {
      actionOrigin: originOf(form.getAttribute('action') || location.href),
      method: String(form.getAttribute('method') || 'get').toLowerCase(),
      role: String(form.getAttribute('role') || '').toLowerCase(),
      hasPassword: types.indexOf('password') !== -1,
      hasPayment: completes.some(function (v) { return /\\bcc-(number|csc|exp|exp-month|exp-year)\\b/.test(v); }),
      fieldTypes: types.filter(function (t, i) { return types.indexOf(t) === i; }).slice(0, 20),
      fieldCount: fields.length
    };
  };
  var describe = function (el) {
    if (!el) return null;
    var a = (el.closest && el.closest('a[href],button,input,select,textarea,label,summary,[role=button],[role=link],[role=menuitem],[role=checkbox],[role=switch],[role=tab],[role=textbox],[contenteditable=""],[contenteditable=true]')) || el;
    var form = a.form || (a.closest && a.closest('form')) || null;
    var frame = el.tagName === 'IFRAME' ? el : (a.tagName === 'IFRAME' ? a : null);
    return {
      tag: String(a.tagName || '').toLowerCase(),
      type: String(a.getAttribute('type') || '').toLowerCase(),
      role: String(a.getAttribute('role') || '').toLowerCase(),
      autocomplete: String(a.getAttribute('autocomplete') || '').toLowerCase(),
      name: clip(a.getAttribute('name') || a.id, 80),
      text: clip(a.getAttribute('aria-label') || a.innerText || a.value || a.getAttribute('title') || a.getAttribute('alt'), 160),
      href: a.tagName === 'A' ? String(a.href || '').slice(0, 500) : null,
      editable: a.isContentEditable === true || a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && ['button','submit','reset','image','checkbox','radio','file','hidden','range','color'].indexOf(String(a.type).toLowerCase()) === -1),
      frameOrigin: frame ? originOf(frame.src) : null,
      captchaFrame: isCaptchaFrame(frame),
      form: describeForm(form)
    };
  };
  var target = inViewport ? describe(document.elementFromPoint(vx, vy)) : null;
  var active = document.hasFocus() ? document.activeElement : null;
  if (active === document.body || active === document.documentElement) active = null;
  var passwords = Array.prototype.slice.call(document.querySelectorAll('input[type=password]'));
  return {
    url: String(location.href).slice(0, 2000),
    origin: location.origin,
    title: clip(document.title, 160),
    viewport: { left: left, top: top, zoom: zoom },
    pointInViewport: inViewport,
    pointAboveViewport: hasPoint && sy < top,
    pageHasFocus: document.hasFocus(),
    target: target,
    focused: describe(active),
    captchaOnPage: !!document.querySelector('.g-recaptcha,.h-captcha,.cf-turnstile,[data-sitekey]') ||
      Array.prototype.slice.call(document.querySelectorAll('iframe')).some(isCaptchaFrame),
    filledPassword: passwords.some(function (p) { return String(p.value || '').length > 0; })
  };
}`;

/**
 * The page probe. It runs as `browser`, starts Chrome with the DevTools
 * protocol on a pipe and evaluates the probe script, which the server installs
 * root-owned, in an isolated world of the page in front, so the page's own
 * scripts cannot change what it reads. Callers other than root and `browser`
 * are refused by their socket credentials as well as by the folder's mode.
 */
export const AGENT_HOME_PAGE_PROBE_PY = String.raw`#!/usr/bin/env python3
import fcntl, json, os, pwd, socket, struct, subprocess, sys, threading, time

SOCKET_DIR = '/home/browser/.agi'
SOCKET_PATH = SOCKET_DIR + '/probe.sock'
PROBE_SCRIPT = '${AGENT_HOME_PROBE_SCRIPT_PATH}'
CHROME = ['google-chrome', '--user-data-dir=/home/browser/profile', '--no-first-run',
          '--no-default-browser-check', '--start-maximized', '--password-store=basic',
          '--disable-dev-shm-usage', '--remote-debugging-pipe']
MAX_REQUEST = 4096


class Cdp:
    def __init__(self, write_fd, read_fd):
        self.w = os.fdopen(write_fd, 'wb', buffering=0)
        self.r = os.fdopen(read_fd, 'rb', buffering=0)
        self.next_id = 0
        self.lock = threading.Lock()
        self.cond = threading.Condition()
        self.replies = {}
        threading.Thread(target=self.reader, daemon=True).start()

    def reader(self):
        buf = b''
        while True:
            chunk = self.r.read(1 << 16)
            if not chunk:
                os._exit(0)
            buf += chunk
            while b'\0' in buf:
                raw, buf = buf.split(b'\0', 1)
                try:
                    msg = json.loads(raw)
                except ValueError:
                    continue
                if 'id' in msg:
                    with self.cond:
                        self.replies[msg['id']] = msg
                        self.cond.notify_all()

    def call(self, method, params=None, session=None, timeout=5.0):
        with self.lock:
            self.next_id += 1
            mid = self.next_id
            msg = {'id': mid, 'method': method, 'params': params or {}}
            if session:
                msg['sessionId'] = session
            self.w.write(json.dumps(msg).encode() + b'\0')
        deadline = time.time() + timeout
        with self.cond:
            while mid not in self.replies:
                left = deadline - time.time()
                if left <= 0:
                    raise TimeoutError(method)
                self.cond.wait(left)
            reply = self.replies.pop(mid)
        if 'error' in reply:
            raise RuntimeError(reply['error'].get('message', 'protocol error'))
        return reply.get('result', {})


def start_chrome():
    to_chrome_r, to_chrome_w = os.pipe()
    from_chrome_r, from_chrome_w = os.pipe()
    child_in = fcntl.fcntl(to_chrome_r, fcntl.F_DUPFD_CLOEXEC, 100)
    child_out = fcntl.fcntl(from_chrome_w, fcntl.F_DUPFD_CLOEXEC, 100)
    os.close(to_chrome_r)
    os.close(from_chrome_w)

    def wire():
        os.dup2(child_in, 3)
        os.dup2(child_out, 4)

    log = open('/home/browser/.agi/chrome.log', 'ab')
    subprocess.Popen(CHROME, preexec_fn=wire, close_fds=False, stdin=subprocess.DEVNULL,
                     stdout=log, stderr=log)
    os.close(child_in)
    os.close(child_out)
    return Cdp(to_chrome_w, from_chrome_r)


SESSIONS = {}


def isolated_world(cdp, tid, session):
    # A world of its own: the page's scripts cannot redefine what it reads.
    world = cdp.call('Page.createIsolatedWorld', {'frameId': tid, 'worldName': 'agi-probe'}, session)
    return world['executionContextId']


def front_page(cdp):
    targets = cdp.call('Target.getTargets')['targetInfos']
    pages = [t for t in targets if t.get('type') == 'page']
    live = set()
    front = []
    for info in pages:
        tid = info['targetId']
        live.add(tid)
        session = SESSIONS.get(tid)
        if session is None:
            session = cdp.call('Target.attachToTarget', {'targetId': tid, 'flatten': True})['sessionId']
            SESSIONS[tid] = session
        try:
            context = isolated_world(cdp, tid, session)
            state = cdp.call('Runtime.evaluate', {'expression': 'document.visibilityState',
                                                  'contextId': context, 'returnByValue': True}, session)
        except Exception:
            continue
        if state.get('result', {}).get('value') == 'visible':
            front.append((tid, session, context))
    for tid in list(SESSIONS):
        if tid not in live:
            SESSIONS.pop(tid, None)
    # One window, so one visible page; more than one is not a state to guess in.
    return front[0] if len(front) == 1 else None


def inspect(cdp, x, y):
    front = front_page(cdp)
    if front is None:
        return {'ok': False, 'error': 'no_single_visible_page'}
    tid, session, context = front
    with open(PROBE_SCRIPT, 'r') as handle:
        script = handle.read()
    expression = '(' + script + ')(' + json.dumps(x) + ',' + json.dumps(y) + ')'
    result = cdp.call('Runtime.evaluate', {'expression': expression, 'contextId': context,
                                           'returnByValue': True}, session)
    if 'exceptionDetails' in result:
        return {'ok': False, 'error': 'probe_failed'}
    return {'ok': True, 'facts': result.get('result', {}).get('value')}


def allowed_peer(conn):
    creds = conn.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, struct.calcsize('3i'))
    _pid, uid, _gid = struct.unpack('3i', creds)
    return uid in (0, os.getuid())


def serve():
    os.makedirs(SOCKET_DIR, mode=0o700, exist_ok=True)
    os.chmod(SOCKET_DIR, 0o700)
    cdp = start_chrome()
    try:
        os.unlink(SOCKET_PATH)
    except FileNotFoundError:
        pass
    server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    server.bind(SOCKET_PATH)
    os.chmod(SOCKET_PATH, 0o600)
    server.listen(4)
    lock = threading.Lock()
    while True:
        conn, _ = server.accept()
        with conn:
            conn.settimeout(10)
            try:
                if not allowed_peer(conn):
                    continue
                raw = conn.recv(MAX_REQUEST)
                request = json.loads(raw.decode())
                x = request.get('x')
                y = request.get('y')
                if not all(v is None or (isinstance(v, int) and 0 <= v <= 20000) for v in (x, y)):
                    reply = {'ok': False, 'error': 'bad_request'}
                else:
                    with lock:
                        reply = inspect(cdp, x, y)
            except Exception as error:
                reply = {'ok': False, 'error': (type(error).__name__ + ': ' + str(error))[:200]}
            try:
                conn.sendall(json.dumps(reply).encode())
            except OSError:
                pass


def ask(x, y):
    client = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    client.settimeout(15)
    client.connect(SOCKET_PATH)
    client.sendall(json.dumps({'x': x, 'y': y}).encode())
    chunks = []
    while True:
        part = client.recv(1 << 16)
        if not part:
            break
        chunks.append(part)
    sys.stdout.write(b''.join(chunks).decode())


def coordinate(value):
    return None if value == '-' else int(value)


if __name__ == '__main__':
    if sys.argv[1:2] == ['serve']:
        serve()
    elif sys.argv[1:2] == ['inspect'] and len(sys.argv) == 4:
        ask(coordinate(sys.argv[2]), coordinate(sys.argv[3]))
    else:
        sys.exit(2)
`;

export interface AgentHomeLockdownResult {
  ok: boolean;
  /** The checks that failed, by name; empty when ok. */
  failed: string[];
}

/** Reads the script's `AGI_CHECK` lines; a missing or failed check fails the lockdown. */
export function parseLockdownChecks(stdout: string): AgentHomeLockdownResult {
  const expected = [
    'x_owned_by_root',
    'x_access_control',
    'x_refuses_agent',
    'x_admits_browser',
    'x_listener_is_xvfb',
    'egress_rules',
    'egress_refuses_agent',
    'su_not_setuid',
    'browser_profile_private',
    'browser_under_probe',
    'no_agent_session',
    'system_paths_not_world_writable',
  ];
  const seen = new Map<string, string>();
  for (const line of stdout.split('\n')) {
    const match = /^AGI_CHECK (\w+) (ok|fail)$/.exec(line.trim());
    if (match) seen.set(match[1]!, match[2]!);
  }
  const failed = expected.filter((name) => seen.get(name) !== 'ok');
  return { ok: failed.length === 0, failed };
}

async function writeRootFile(
  sandbox: AgentHomeSandbox,
  path: string,
  contents: string,
): Promise<void> {
  await sandbox.files.write(path, contents, { user: 'root' });
}

/**
 * Installs the lockdown files and runs the bring-up as root. Any failure,
 * including a check the script reports as failed, is a failed lockdown, and
 * the caller must not give the agent a step on this home.
 */
export async function applyAgentHomeLockdown(
  sandbox: AgentHomeSandbox,
  siteRules?: AgentHomeSiteRules,
): Promise<AgentHomeLockdownResult> {
  try {
    await sandbox.commands.run(
      `chmod o-w /usr/local /usr/local/lib && install -d -o root -g root -m 755 ${LIB_DIR} /etc/opt/chrome/policies/managed && chown root:root ${BIN_DIR} && chmod 711 ${BIN_DIR}`,
      { user: 'root', timeoutMs: 30_000 },
    );
    const applied = siteRules === undefined ? await readAppliedSiteRules(sandbox) : siteRules;
    await writeRootFile(sandbox, EGRESS_RULES_PATH, nftRules());
    await writeRootFile(sandbox, AGENT_HOME_PROBE_PATH, AGENT_HOME_PAGE_PROBE_PY);
    await writeRootFile(sandbox, AGENT_HOME_PROBE_SCRIPT_PATH, AGENT_HOME_PAGE_PROBE_JS);
    await writeRootFile(
      sandbox,
      SITE_RULES_PATH,
      JSON.stringify(applied ? { allow: [...applied.allow], deny: [...applied.deny] } : null),
    );
    await writeRootFile(
      sandbox,
      CHROME_POLICY_PATH,
      JSON.stringify(agentHomeChromePolicy(applied), null, 2),
    );
    await writeRootFile(sandbox, AGENT_HOME_UP_PATH, agentHomeUpScript());
    const result = await sandbox.commands.run(
      `chown root:root ${LIB_DIR}/* ${AGENT_HOME_UP_PATH} ${CHROME_POLICY_PATH} && chmod 644 ${LIB_DIR}/* ${CHROME_POLICY_PATH} && chmod 700 ${AGENT_HOME_UP_PATH} && ${AGENT_HOME_UP_PATH}`,
      { user: 'root', timeoutMs: UP_TIMEOUT_MS },
    );
    const checks = parseLockdownChecks(result.stdout);
    if (!checks.ok) {
      logger.error(
        { sandboxId: sandbox.sandboxId, failed: checks.failed },
        '[agent-home] lockdown checks failed; the home is refused (fail-closed)',
      );
    }
    return checks;
  } catch (err) {
    logger.error(
      { err: err instanceof Error ? err.name : 'unknown', sandboxId: sandbox.sandboxId },
      '[agent-home] lockdown could not be applied; the home is refused (fail-closed)',
    );
    return { ok: false, failed: ['lockdown_not_applied'] };
  }
}
