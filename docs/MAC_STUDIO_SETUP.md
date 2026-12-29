# Mac Studio: from a new Mac to production

Status: Current
Owner: Platform lead
Last updated: 2026-12-29

The one description of how the Mac Studio is set up and how the product goes live on it. What happens
afterwards (updates, restore, going back) is in `docs/runbooks/self-host.md`. Decision:
`docs/decisions/2026-12-25-zero-infrastructure-cost.md`, D-2026-12-25-02.

**Where production runs today:** on Vercel and Neon, until step 11 is done (`docs/architecture/infrastructure.md`, "Where
production runs today", which is the first thing to change after the switch).

**Nothing here has run on a Mac yet.** It was proven on Linux as far as Linux can prove it; the last section
lists what the first run must confirm. Commands go into Terminal, one block at a time, in the folder
`~/agiworkforce` unless a step says otherwise. If a step shows something else than described, stop there and
ask Claude Code with the exact text you see.

**Who does what:** steps marked **You** need your accounts, your password or a decision. You also type every `live.sh`
command yourself, logged in as AGI Server (step 1.4), because no agent signs in to that account. Claude Code works in your
daily account: it prepares the commands and reads the output you paste.

## Timeline to January 1

| When                               | Steps                                             | Why then                                                                        |
| ---------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------- |
| Now                                | 1 to 5, and "Making the repository private"       | they touch nothing that is live                                                 |
| Now                                | 6 and 7, up to "the database is empty"            | proves the first Arm build, which has never run                                 |
| Now                                | read the pages that name our providers (step 9)   | they are written, and must go live with the switch, not before                  |
| When Neon answers, about January 1 | 8, 10 with one real power cut, and 11             | Neon's monthly allowance is used up; until it starts again it gives nothing out |
| The day after                      | 12, one planned restart with live data            | better found on a quiet day                                                     |
| Two calm weeks later               | the public Free launch, and the end of Vercel Pro | until then the way back is minutes long                                         |

**If the first day goes wrong:** before step 11 nothing has changed for anybody, so stop. After it, follow
"Going back to Vercel" in `docs/runbooks/self-host.md`.

## 1. The Mac itself (You, 30 minutes)

You need an Apple silicon Mac with **32 GB of memory or more** and 200 GB free. The product takes 8 GB (12 with the
malware scanner), a build 14 GB for a quarter of an hour, and macOS wants the rest. The scanner needs 40 GB or more, and the
repository's checks beside the product need 48 GB: with less, the checks stay on GitHub.

1. **Updates.** System Settings, General, Software Update: install what is there. Then the small **i** beside
   Automatic updates: turn **Install macOS updates** off. A Mac that restarts by itself at night waits for your password in the
   morning, and the product is down until then. Apple's small security fixes have their own switch: Privacy & Security, Background
   Security Improvements, **Automatically Install**. Leave it on. Some of them need a restart; write down what the screen says about
   that the first time, and give it to Claude Code.
2. **FileVault.** System Settings, Privacy & Security, FileVault, **Turn On**. Keep the recovery key in your password
   manager, not on this Mac. Without FileVault the setup refuses to go on: the disk will hold customers' data.
3. **Two accounts, both yours**, each with its own long password, used nowhere else. Nobody else logs in to this Mac.
   - **Your daily one.** You work in it, and so do Claude Code and the other agents. It never holds customers' data.
   - **AGI Server**, a new one: System Settings, Users & Groups, **Add User**, type **Administrator**. It holds only the
     product. Never sign Claude or another agent in there, and never give an agent its password. Do not sign in to iCloud there. Log
     in to it once and run this in Terminal, so the daily account cannot look inside and Time Machine never copies it:

     ```sh
     chmod 700 ~ && tmutil addexclusion ~
     ```

   - **After section 2, make your daily account Standard**: log in as AGI Server, System Settings, Users & Groups, the **i** beside
     the daily account, **Allow this user to administer this computer** off, and restart. While it is an administrator, a program in it
     can take over the other account. `live.sh check` says so.

   Go to AGI Server only through the login window or the user menu. Never type its password in the daily account's Terminal, as with
   `su` or `sudo -u`: a program there could read it.

   An agent works without asking you about every step. In one shared account a single wrong command, or one sentence in a web
   page it reads, could reach every customer's data. macOS keeps the two accounts apart.

   **Do the first half of section 2 and the sections 3, 4, 6, 7, 8, 10, 11 and 12 logged in as AGI Server.** The product runs there
   without anybody logged in, so you can go back to your daily account afterwards.

4. **Who can reach this Mac.**
   - **Remote Login**, so you can unlock the Mac from another computer at home after a power cut: System Settings, General,
     Sharing, **Remote Login** on, **Only these users**, and there only your daily account. It needs macOS 26 and a network cable.
     Section 10 proves that this account unlocks the disk. If macOS refuses it (`man apple_ssh_and_filevault`), allow AGI Server instead.
   - System Settings, Network, **Firewall** on. General, AirDrop & Handoff, **AirPlay Receiver** off.
   - In the router: no port forwarding, UPnP off, incoming IPv6 blocked, and guests, televisions and other devices in the guest
     network. Give the Mac a fixed address there and write it down: `ssh` finds it by that when the name does not work.
   - **Find My Mac**, in your daily account and before you make it Standard: System Settings, your name, iCloud, only **Find My Mac**
     on and every other iCloud service off, because agents work in that account. Look once at <https://icloud.com/find> that it is listed.
5. **Where it stands.** In the United States: every public page says that is where the data is. Elsewhere, stop and ask first.
6. **Power.** Plug the Mac and the router into a small battery (UPS), connect it to the Mac by USB, and in System Settings,
   Energy, **UPS Options**, let the Mac shut down before it runs empty. **Do not go live without it.** Postgres calls a write safe when the disk
   says so, and the virtual machine's disk says so a moment before it is: a sudden power cut can lose the last payments and
   messages, or damage the database, and the only other copy is last night's.

Check, in Terminal:

```sh
sw_vers -productVersion && uname -m && fdesetup status
```

You should see `26` or higher, `arm64`, and `FileVault is On.` While it still says it is encrypting, you can go on.

## 2. The tools (20 minutes)

**What production needs, typed as AGI Server.** Never install Homebrew in this account and never use it here. Its folder belongs to
whoever installed it, so a program in the daily account could be put in the place of one that sees every password of the product.
`live.sh` leaves such a folder out and says which tool is missing.

```sh
xcode-select --install
```

It brings Git. Then <https://nodejs.org/en/download>: version 24, macOS, Apple silicon, the **Installer (.pkg)**. Open it, then:

```sh
sudo corepack enable && command -v git node pnpm
```

You should see `/usr/bin/git`, `/usr/local/bin/node` and `/usr/local/bin/pnpm`. Everything else production needs is downloaded by our own
scripts, checked against a checksum, and stays inside one folder.

**What work and building the apps need, typed in your daily account while it is still an administrator.** Install Homebrew with the
command on <https://brew.sh>, close Terminal and open it again.

```sh
brew install git gh node@24 && brew link --overwrite --force node@24
corepack enable
```

```sh
brew install rustup cocoapods openjdk@17 minisign pgvector postgresql@17 redis gitleaks shellcheck
brew install --cask android-commandlinetools
brew tap wix/brew && brew trust --formula wix/brew/applesimutils && brew install applesimutils
```

```sh
rustup default stable
```

Then **You**: install **Xcode 27** or newer from the App Store, open it once and accept its terms. From April 2027 Apple takes only
iPhone builds made with the iOS 27 SDK, and Xcode 26 does not have it. For Android:

```sh
export JAVA_HOME="$(brew --prefix openjdk@17)/libexec/openjdk.jdk/Contents/Home" ANDROID_HOME="$HOME/Library/Android/sdk"
yes | sdkmanager --sdk_root="$ANDROID_HOME" "platform-tools" "platforms;android-37.0" "build-tools;37.0.0" "ndk;27.1.12297006" "emulator" "system-images;android-36;google_apis;arm64-v8a"
"$ANDROID_HOME/cmdline-tools/latest/bin/avdmanager" create avd --name agi --package "system-images;android-36;google_apis;arm64-v8a" || true
```

Put the two `export` values into `~/.zprofile` so every Terminal has them.

### Versions

The file is the owner. Read it there when this table and the file disagree; `pnpm check:service-inventory` fails when the
first three do.

| Tool                 | Version                                   | Owned by                                         | Needed for                                    |
| -------------------- | ----------------------------------------- | ------------------------------------------------ | --------------------------------------------- |
| Node.js              | 24, at least 24.15                        | `.nvmrc`, `package.json` engines                 | production scripts, every app                 |
| pnpm                 | 10.34.7                                   | `package.json` packageManager, taken by corepack | production scripts, every app                 |
| Rust                 | 1.100.1, installed by itself on first use | `rust-toolchain.toml`                            | CLI, crates, AGI Desktop's helpers, Tauri     |
| Xcode                | 27 or newer                               | `apps/mobile/eas.json`, ios image                | iPhone app, signing, Mac checks               |
| Java                 | 17                                        | `apps/mobile/eas.json`, android image            | Android app                                   |
| Android SDK, NDK     | 37, build tools 37.0.0, NDK 27.1.12297006 | React Native's version list, `eas.json`          | Android app                                   |
| Lima                 | with its checksum                         | `scripts/ci-mac-runner.sh`                       | the virtual machines, installed by the script |
| PostgreSQL           | 17 with pgvector                          | `infrastructure/self-host/compose.yaml`          | production inside the virtual machine         |
| Node.js for AGI Code | 26.15.1, pnpm 12.26.0                     | `package.json` in the AGI Code folder            | AGI Code only                                 |

If `node --version` does not start with `v24`, another Node is first in your PATH: run the `brew link` line again, or as AGI Server
the installer.

## 3. The code (5 minutes)

As AGI Server:

```sh
git clone https://github.com/agiworkforce/agiworkforce.git ~/agiworkforce && cd ~/agiworkforce && pnpm install --frozen-lockfile
```

Once the repository is private, Git asks for a name and a password. **You** make the password on GitHub: Settings, Developer
settings, Fine-grained tokens, only this repository, **Contents: Read-only**. This account never needs to write. In your daily account
sign in with `gh auth login` instead, and clone it there too for your work.

It ends with `Done in`. Warnings about peer dependencies are normal; a line with `ERR_PNPM` is not.

AGI Code is its own project beside this one, in `~/agi-code`. **It has no home on GitHub yet**: the founder's daily account
has it since 2026-12-29, as delivered on 2026-12-27 and with a Git history that starts there. Create its private repository
before another account needs it. AGI Desktop builds without it and leaves its Code view out.

## 4. Check that this Mac can carry it (10 minutes, plus 15 the first time)

```sh
bash scripts/ci-mac-runner.sh check --no-macos
```

It says how many checks fit, and changes nothing. Then build the Linux machine that builds the product:

```sh
bash scripts/ci-mac-runner.sh prepare --no-macos
```

It ends with `Ready.` If it stops at a download, repeat it; nothing half-finished is used. This machine only builds the product.
The repository's checks run in your daily account, never here, because a check runs code from a pull request:
`docs/runbooks/private-repository.md`.

```sh
AGI_MAC_RUNNER_TEST_SHELL=/bin/bash node --test infrastructure/self-host/*.test.mjs scripts/ci-mac-runner.test.mjs
```

The last lines must say `fail 0`.

## 5. Cloudflare (You, 20 minutes)

Open <https://dash.cloudflare.com>. The domain must be there already. Keep the pages with secrets open until step 6.

**First the account itself.** Whoever gets into it sees all traffic and could send visitors elsewhere. My Profile, Authentication:
a passkey or a security key. Manage Account, Members: only you. API Tokens: delete each one you do not know or that was ever shown in
a chat, and make a new one where it is still needed.

1. **A bucket for backups.** R2 object storage, **Create bucket**, name `agi-backups`, private. In it **Settings**, **Bucket
   lock rules**, one rule: prefix `backups/`, 7 days. Somebody who breaks in can then not delete last week. Below it
   **Object Lifecycle Rules**, one rule: prefix `backups/`, delete after 30 days. Our privacy page promises that a copy is gone
   within 35 days; the machine deletes them itself, and this is the net below it. Cloudflare may take a day longer. Both rules must name
   `backups/` and nothing wider: the list of deleted accounts lives beside it, in `erasures/`, and may not be locked or expire.
2. **Its key.** R2 object storage, **Manage** beside API Tokens, **Create Account API token**, **Object Read & Write**, only
   `agi-backups`. It shows an Access Key ID, a Secret Access Key and an address ending in `r2.cloudflarestorage.com`.
3. **The tunnel.** Networking, Tunnels, **Create a tunnel**, name `agi-live`, **Create Tunnel**, system Debian, arm64. Copy
   the long command it shows. Do not run it.
4. **A test name.** In the tunnel, **Routes**, **Add route**, **Published application**: subdomain `next`, your domain, Service URL
   `http://localhost:8080`. From section 8 on it shows the product with customers' data, so keep strangers out: the domain, Security,
   Security rules, a custom rule: hostname equals `next.agiworkforce.com` and IP source address is not in your own, action
   **Block**. Your own is the line `ip=` on <https://www.cloudflare.com/cdn-cgi/trace>, opened at home; when it has colons, take its
   first four groups and write `::/64` behind them. Then turn off Wi-Fi on the phone once: the page must be blocked.
5. **Where visitors are.** The domain, Rules, Settings, Managed Transforms, turn on **Add visitor location headers**. Without
   it the regions we must refuse are not refused.
6. **The artifact preview.** Move it to Cloudflare once, free: `docs/runbooks/artifact-sandbox-cloudflare.md`.

Nothing is live yet: `next` answers an error page until step 7.

## 6. Settings, and the machine that runs the product (30 minutes)

Fetch the settings production has today. **You** sign in to Vercel in the browser when it asks.

```sh
npx --yes vercel link && npx --yes vercel env pull ~/agi-production.env --environment=production
```

Vercel hands out settings marked Sensitive as empty. Prepare names them. Open the file, fill them in from where they were
made, in the order of "The settings" below, and save. Then:

```sh
bash infrastructure/self-host/live.sh prepare
```

It asks, in this order:

| It asks for                           | You answer                                                                              |
| ------------------------------------- | --------------------------------------------------------------------------------------- |
| where the product should run          | `mac`                                                                                   |
| the address people use                | `agiworkforce.com`                                                                      |
| the R2 address and bucket for backups | from step 5                                                                             |
| the name for Remote Control's relay   | `signaling.agiworkforce.com`                                                            |
| other names                           | `www.agiworkforce.com api.agiworkforce.com chat.agiworkforce.com next.agiworkforce.com` |
| the address that warns about backups  | nothing for now, section 10 makes it                                                    |
| your Mac password                     | for the system service that starts the product, and for never sleeping                  |
| the backup key                        | nothing the first time. After a lost Mac, the key from your password manager            |
| the settings file                     | drag `agi-production.env` into the window                                               |
| the tunnel, the R2 key and secret     | paste them; they stay invisible                                                         |

In between it builds a Linux virtual machine and the first time shows the **backup key** once. **Put that key in your password manager.** Without it no
backup can be opened if this Mac is lost.

It ends with `Ready.` Then delete the settings file and empty the Trash. You do not need it to change one setting later: that is
`live.sh setting <NAME>`, which asks for the value.

```sh
rm -P ~/agi-production.env 2>/dev/null || rm ~/agi-production.env
```

## 7. The first version (20 minutes)

Choose a commit on `main` whose checks are green.

```sh
git fetch origin main && git log -1 --format=%H origin/main
```

```sh
bash infrastructure/self-host/live.sh update <that commit>
```

It builds the app and the relay for Arm, sends them into the virtual machine and starts the database. The first time it must
stop with `the database is empty`. That is right.

If the build stops for memory, stop the checks first: `bash scripts/ci-mac-runner.sh stop`.

## 8. The data (from January 1)

**You** need Neon's **direct** address: Neon console, the project, **Connect**, turn **Connection pooling** off, copy.

```sh
bash infrastructure/self-host/live.sh move-data
```

If it was run before, it copies again. It copies, restores, and compares every table, every right and every rule. It must say `Same:` with the number of tables, rows and
migrations. If it says anything else, nothing was put in place, and Neon is unchanged. Then bring the database to the
version and start it:

```sh
bash infrastructure/self-host/live.sh migrate <that commit>
```

```sh
bash infrastructure/self-host/live.sh update <that commit>
```

It must say `is live and well`. If the version is not well it says what answered wrongly. It also says that its scheduled
jobs wait. Leave it so until step 11: the old home still runs them, and two homes would send each mail and charge each card twice.

## 9. Before customers' data depends on it (Claude, then You)

- `/subprocessors`, `/dpa`, `/security`, `/sla`, `/trust` and the privacy pages were rewritten for our own machine on
  2026-12-25 and are on `main`. The live site still prints the older versions, which describe Vercel and Neon. Both are right
  only at their own home: the new pages must not go live before step 11, and must be live on the day of it.
  `docs/compliance/policy-versions.json` says so for each page, and that the printed date becomes the day they go live. **You**
  read them before the switch. They are part of the app, so the version you start in step 11 brings them.
- **You** decide whether business customers get their notice first, and count its days: `docs/compliance/server-operator-checklist.md`.
- Look at `https://next.agiworkforce.com`: the public pages must work. Signing in needs the real address.

## 10. Check everything

```sh
bash infrastructure/self-host/live.sh check
```

One command for all of it. A healthy answer names: this Mac (encrypted, never sleeps, starts by itself, free disk), the
product and its version, each program, the tunnel, the last backup, the backup key, and the address with "forged headers
are ignored". Until step 11 it also says that the scheduled jobs wait. Everything else it says is a thing to repair, with the command.

```sh
bash infrastructure/self-host/live.sh backup && bash infrastructure/self-host/live.sh test-backup
```

The second line fetches the backup from Cloudflare, opens it with your key and restores it. It must end with `opened with your key
and restored`.

**Prove the restart now**, while the data here is only a copy that step 8 can make again. Never pull the plug once customers' data
lives here.

```sh
sudo fdesetup authrestart
```

The Mac restarts and unlocks its disk this one time without a password. Wait five minutes, do not log in, and open
`https://next.agiworkforce.com` on your phone. It must work. Then the real test: take the Mac off the battery, pull the plug, plug it
in again, type your password, and measure how long it takes. Afterwards run `check` again, and `live.sh check-data`.

**An alarm that costs nothing.** The Mac cannot tell you that it is off, so something outside must notice. **You** open the free
account and make two heartbeats and one page monitor: `docs/runbooks/incident-response.md`, "Setup (founder)", steps 2 to 4. Then give
both addresses to the machine. Each command asks for one and opens it once, and says so when it does not answer. `check` must then say
`connected` twice, with the time of the answer:

```sh
bash infrastructure/self-host/live.sh setting AGI_UPTIME_HEARTBEAT_URL
bash infrastructure/self-host/live.sh setting AGI_BACKUP_HEARTBEAT_URL
```

The product signs in every 10 minutes after checking its database, cache, sign-in and payments. When it stays silent, you get an email.
That check is one of the scheduled jobs, which wait here until step 11, so the first heartbeat can ring before then.
The backup alarm also rings when a backup was made but is much smaller than before, when the copies
outgrow the space you gave them, or when the disk of the virtual machine fills up: `live.sh check` says what to do.

## 11. The switch (You; Claude reads what you paste. Plan an hour, on a quiet morning)

Vercel stops first, then the data is copied, and only then the address moves. In that order nothing is written to the old home after
the copy. The names keep their DNS records until the end, because a name that is missing for a minute can stay unknown to a
visitor for half an hour. Cloud tasks that still run on Vercel do not come along: their state is in Vercel's own queue. Choose an
hour when none runs, and tell anybody whose task you see running to start it again.

1. **You:** Vercel, the project, Observability, Schedules, Cron Jobs, **Disable Cron Jobs**. Otherwise two homes send mail and charge
   cards.
2. **You:** the same project, Settings, General, **Pause Project**. Every address of it, also the one ending in `vercel.app`, now
   answers 503. The product is away from here on. Stripe repeats later what it cannot deliver now. Wait 15 minutes: an answer
   or a task that had begun may run on that long. Then look at the project's Logs: no new line.
3. Copy the database again, bring it to the version's migrations again, and start:

   ```sh
   bash infrastructure/self-host/live.sh move-data
   ```

   ```sh
   bash infrastructure/self-host/live.sh migrate <that commit> && bash infrastructure/self-host/live.sh update <that commit>
   ```

   `move-data` puts a new copy from Neon in place of the one of step 8, and that copy has only the migrations Neon has. So
   they run again here: `migrate` makes a backup first, lists what is missing and asks you to type `migrate`. Without it `update`
   stops with `the database is not ready`, and the app stays off, because `move-data` stopped it. This order was read in `live.sh`
   and `host.sh`; it has not run.

   If one of them stops and you cannot go on, **Resume Project** in Vercel and enable its cron jobs again. Nothing is lost.

4. **You:** Cloudflare, the domain, DNS. Write down the records of `agiworkforce.com`, `www`, `api`, `chat` and `signaling`: they
   are the way back. Then for each name, one after the other and without a pause between the two: delete its record, and in Tunnels,
   `agi-live`, Routes, add it with `http://localhost:8080`. For `agiworkforce.com` itself leave the subdomain empty. Touch no other
   record.
5. Start the scheduled jobs here. It asks whether you did number 1:

   ```sh
   bash infrastructure/self-host/live.sh start-jobs
   ```

   From now on this is the live home, and `move-data` refuses to put Neon's older data over it.

6. Take over what Stripe could not deliver while the product was away, then check, sign in, send a message, open a file and
   start a task:

   ```sh
   bash infrastructure/self-host/live.sh scheduled replay-stripe-events
   ```

   It leaves the last hour to Stripe's own repeats. The scheduled job of the same name takes what is still missing each day.

   ```sh
   bash infrastructure/self-host/live.sh check
   ```

7. **You:** in Stripe look at the webhooks: no new failures. Clerk sends us none. Leave the project in Vercel paused, not
   deleted: it is the way back.
8. **You:** Tunnels, `agi-live`, Routes: delete `next`. It served for testing and would stay a second public address that nobody
   watches. The name in our own settings can stay.
9. The same day, change the first table of `docs/architecture/infrastructure.md`, and what it lists under "After the switch".

## 12. The restart with live data (the next quiet day)

Once more the planned restart, now with everything in place. Make a backup first, and do not pull the plug again.

```sh
bash infrastructure/self-host/live.sh backup && sudo fdesetup authrestart
```

Wait five minutes and open the website on your phone.

## Restarts, sleep and updates

| What happens                                                              | What the Mac does                                                                                                                            | What you do                                                                                               |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| You restart it on purpose                                                 | with `sudo fdesetup authrestart` the product returns alone                                                                                   | nothing                                                                                                   |
| Power cut, or a restart without that command                              | it switches on again and **waits for your password**; the disk is encrypted and nothing can start before that                                | type it at the Mac                                                                                        |
| The same, and you are in another room                                     | the same                                                                                                                                     | `ssh you@<its fixed address>` and type the password there, macOS 26                                       |
| The same, and you are away                                                | the product is down until you are back or somebody at home can reach the Mac                                                                 | this is the honest price of an encrypted disk at home                                                     |
| The product's virtual machine stops                                       | the system service starts it again within a minute                                                                                           | nothing                                                                                                   |
| One program inside stops                                                  | it is started again                                                                                                                          | nothing; `check` names it if it does not stay up                                                          |
| The app runs but answers nobody                                           | it is started again after about four minutes, three times an hour at most                                                                    | `check` says how often. If it does not help: `live.sh stop`, then `live.sh start`                         |
| A disk fills up                                                           | the backup alarm rings when the virtual machine's is 80% full or too small for the nightly trial of the backup. Nobody watches the Mac's own | `live.sh enlarge 200`. On the Mac: each week `check`; stop the check machines and delete old builds first |
| Sleep                                                                     | never; prepare sets it                                                                                                                       | nothing                                                                                                   |
| A macOS update                                                            | nothing by itself                                                                                                                            | monthly: install it, restart, type the password, `check`                                                  |
| Security updates of the Linux inside                                      | by themselves at night, with a restart of the virtual machine at 09:45 UTC when one needs it, about two minutes                              | nothing                                                                                                   |
| Security fixes for the database, the cache, the gateway and the scheduler | nothing. Their versions are fixed by checksum, and Dependabot opens a pull request when there is a newer one                                 | merge it, and once a month put a version live even if nothing else changed                                |

Do not turn FileVault off to avoid this. Whoever takes the Mac would have every customer's data.

## Every program that listens

What runs on this Mac, and what the code can open. "Inside" means inside the live virtual machine: nothing there can be
reached from the Mac's network, only through the tunnel. `pnpm check:service-inventory` compares this table with the code.

| Program                                                      | Port                        | Started by                             | Who reaches it                      | Health                                 | Data                                                                     | Secrets                                 | When it stops                                          |
| ------------------------------------------------------------ | --------------------------- | -------------------------------------- | ----------------------------------- | -------------------------------------- | ------------------------------------------------------------------------ | --------------------------------------- | ------------------------------------------------------ |
| `cloudflared`                                                | none, only outwards 7844    | the virtual machine's system           | Cloudflare                          | `live.sh check`, line Tunnel           | none                                                                     | tunnel token                            | nobody reaches the product                             |
| `gateway`                                                    | 8080 inside                 | Docker inside                          | the tunnel only                     | `/.well-known/agi-gateway`             | none                                                                     | none                                    | nobody reaches the product                             |
| `web`, `apps/web`                                            | 443 inside, 3000 by default | Docker inside                          | gateway, scheduler                  | `/api/version`, `/api/health`          | volume `agi-workflows`                                                   | `/etc/agi-host/web.env`                 | everything                                             |
| `scheduler`, the 48 scheduled jobs of `vercel.json`          | none                        | Docker inside                          | nobody                              | `live.sh logs scheduler`               | `/var/lib/agi-host/schedule`                                             | schedule secret                         | clean-up, reminders, renewals and background work wait |
| `relay`, `services/signaling-server`                         | 4000 inside                 | Docker inside, when it has a name      | gateway, phones and desktops        | `/ready`                               | table `signaling_sessions`                                               | relay secret, database password         | Remote Control                                         |
| `scanner`, `services/upload-scanner`                         | 8080 inside                 | Docker inside, when switched on        | web                                 | `/health`                              | virus lists in its image                                                 | scanner token                           | uploads are refused, because it fails closed           |
| `postgres`                                                   | 5432 inside                 | Docker inside                          | web, relay, encrypted               | `live.sh check`                        | volume `agi-database`                                                    | two passwords, a certificate of its own | everything                                             |
| `redis`                                                      | 6379 inside                 | Docker inside                          | web                                 | `live.sh check`                        | volume `agi-cache`                                                       | a password                              | limited actions are refused until it is back           |
| Migration forward                                            | 55432, only while it runs   | `live.sh migrate`                      | this Mac only                       | none                                   | none                                                                     | none                                    | nothing                                                |
| Checks, one virtual machine each                             | none                        | `scripts/ci-mac-runner.sh`             | nobody                              | `ci-mac-runner.sh status`              | thrown away after each check                                             | the runner's own identity               | pull requests wait                                     |
| AGI Desktop, browser bridge                                  | 8787                        | AGI Desktop                            | this Mac only                       | the Chrome extension shows the pairing | the app's own folder                                                     | a token file per start                  | the extension cannot talk to Desktop                   |
| AGI Desktop, Code view                                       | one of its own, 20000-31999 | AGI Desktop, once a person turns it on | this Mac only                       | the view opens                         | `~/.agi-code`                                                            | its sign-in                             | the Code view                                          |
| AGI Code, the separate app                                   | 4773                        | the app                                | this Mac only                       | the window opens                       | `~/.agi-code`; only one of the two runs at a time, and the other says so | its sign-in                             | AGI Code                                               |
| AGI Desktop for Tauri, webhook triggers                      | 18923                       | the older desktop app                  | this Mac only                       | none                                   | the app's own folder                                                     | none                                    | its webhook triggers                                   |
| CLI app server                                               | 8788, or none over stdio    | `agi` when an editor asks              | this Mac only                       | the editor connects                    | `~/.agiworkforce`                                                        | the CLI's sign-in                       | editor integrations                                    |
| CLI agent to agent                                           | 7892                        | `agi`, when asked                      | this Mac only                       | none                                   | `~/.agiworkforce`                                                        | none                                    | agent to agent calls                                   |
| Local development: web                                       | 3000                        | you                                    | this Mac only                       | <http://localhost:3000/api/version>    | `apps/web/.env.local`                                                    | test keys only                          | nothing live                                           |
| Local development: `postgres`, `pgadmin`                     | 5432, 5050                  | you, `docker-compose.yml` or brew      | this Mac only                       | `pg_isready`                           | the brew or Docker folder                                                | the local default password              | nothing live                                           |
| Local development: database bridge                           | 5433                        | `scripts/dev-db-ws-proxy.mjs`          | this Mac only                       | none                                   | none                                                                     | none                                    | nothing live                                           |
| Local development: desktop window                            | 5173, 1420 for Tauri        | you                                    | this Mac only                       | none                                   | none                                                                     | none                                    | nothing live                                           |
| Local testing: stand-in model, `scripts/qa/model-server.mjs` | 1234                        | a tester                               | this Mac only                       | none                                   | none                                                                     | none                                    | nothing live                                           |
| Local development: mobile bundler                            | 8081                        | `expo start`                           | your home network, so the phone can | the app loads                          | none                                                                     | none                                    | nothing live                                           |
| In an E2B sandbox, not on this Mac: the live view            | 6080                        | the cloud computer agent               | the signed-in person                | the view opens                         | the sandbox                                                              | one per sandbox                         | the live view                                          |

## Every company the product calls

The names in `code` are those of `apps/web/lib/config/dependency-readiness.ts`.

| Name                  | Who                                           | What stops without it              | Cost today              |
| --------------------- | --------------------------------------------- | ---------------------------------- | ----------------------- |
| `database`            | this Mac, before: Neon                        | everything                         | $0                      |
| `key_value`           | this Mac, before: Upstash                     | limited actions                    | $0                      |
| `signaling`           | this Mac, before: Fly.io                      | Remote Control                     | $0                      |
| `identity`            | Clerk                                         | sign-in                            | free plan               |
| `billing`             | Stripe                                        | paying; people keep what they have | a share of each payment |
| `object_storage`      | Cloudflare R2                                 | files, generated media, backups    | free inside 10 GB       |
| `artifacts`           | Cloudflare, or Vercel until it is moved       | artifacts show in a narrower frame | $0                      |
| `code_execution`      | E2B                                           | running code, cloud tasks          | by use                  |
| `model_providers`     | OpenAI, Anthropic, Google and the gateways    | answers from their models          | by use                  |
| `web_search`          | the search providers that have a key          | web search                         | by use                  |
| `context_engine`      | nobody: our own code, inside the app          | what an answer is given to read    | $0                      |
| `connector_providers` | GitHub, Google, Slack, Microsoft and others   | that connector                     | $0                      |
| `transactional_email` | Resend                                        | mail                               | free plan               |
| `push_delivery`       | Apple, Google, Expo, the browsers             | notifications                      | $0                      |
| `observability`       | Sentry or any OTLP address, if set            | nothing a person sees              | free plan               |
| `marketing_analytics` | Google Analytics, with consent                | nothing                            | $0                      |
| `local_llm`           | Ollama or LM Studio on a person's own machine | Local mode there                   | $0                      |
| `paired_browser`      | the person's own Chrome                       | browser actions                    | $0                      |

Also: Cloudflare carries the address and the tunnel, GitHub holds the code, Apple signs and checks the Mac and iPhone apps.

## The settings

`apps/web/.env.example` is the complete list for the app, and each other program has its own: `apps/desktop`, `apps/mobile`,
`apps/extension`, `apps/cli`, `services/signaling-server`, `services/upload-scanner`. Each name there says what it does. **A line without `#` is one
production sets or decides on; a line with `#` is optional and says what happens without it.** `pnpm check:env-contract` fails when the
code reads a name that is not there or not explained.

On this Mac you never fill in the database, the cache, the relay or the scanner: the machine makes those itself, and leaves Vercel's
values behind. Fill in the others in this order, account by account:

| Account to open                 | Names                                                                                                                                                           | Without them                                                                                                                               |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| None, you make them up          | `CSRF_SECRET`, `CRON_SECRET`, `TOTP_ENCRYPTION_KEY`, `LOG_SALT`, `IP_HASH_PEPPER`, `EMAIL_HASH_PEPPER`                                                          | **the app does not start**                                                                                                                 |
| None, you make them up          | `JWT_SECRET`, `GITHUB_TOKEN_ENCRYPTION_KEY`, `CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY`                                                                            | the app starts; it warns about the two encryption keys. No sign-in tokens for the developer tools, no linked GitHub account, no connectors |
| None                            | `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SANDBOX_ORIGIN`, `CLERK_AUTHORIZED_PARTIES`, `ALLOWED_ORIGINS`, `WORKFLOW_NODE_HTTP`                 | the app does not start, or sign-in fails                                                                                                   |
| Clerk, production instance      | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`                                                                                                         | **the app does not start**                                                                                                                 |
| Stripe, live mode               | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`                                                                              | **the app does not start**                                                                                                                 |
| Cloudflare R2, the files bucket | `CLOUDFLARE_R2_ACCOUNT_ID`, `CLOUDFLARE_R2_ACCESS_KEY_ID`, `CLOUDFLARE_R2_SECRET_ACCESS_KEY`, `CLOUDFLARE_R2_PRIVATE_BUCKET_NAME`                               | no uploads, no generated media                                                                                                             |
| The model providers you use     | `OPENROUTER_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GOOGLE_API_KEY` and the rest of that section                                                      | no Cloud answers from that provider                                                                                                        |
| E2B                             | `E2B_API_KEY`, `AGI_E2B_EXECUTION`, `AGI_E2B_COMPUTE_MICROUSD_PER_SECOND`                                                                                       | no code execution                                                                                                                          |
| Resend                          | `RESEND_API_KEY`, `AGI_NOTIFICATIONS_FROM_EMAIL`; optional `AGI_SUPPORT_FROM_EMAIL` and `AGI_SUPPORT_FALLBACK_EMAIL`, which both default to the support address | no mail, and no alert mail                                                                                                                 |
| GitHub App                      | `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY_BASE64`, `GITHUB_APP_SLUG`, `GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET`, `GITHUB_WEBHOOK_SECRET`                | no GitHub connector                                                                                                                        |
| Better Stack                    | `AGI_UPTIME_HEARTBEAT_URL`                                                                                                                                      | nobody hears that the product is down                                                                                                      |

**`CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY` is also a release switch.** With it set and the public address known, every
connector in `SELECTIVELY_RELEASED_CONNECTOR_IDS` (`packages/contracts/types/src/connector-release.ts`) can be connected, on every
plan; the four Google ones also need their client settings (`apps/web/lib/connectors/oauth-setup.ts`). Leave it empty until you
have decided "[Connectors] Set the token key in production" in `audit/decisions/founder-actions.md`. If the live product has the key by
then, carry the same one over.

**Never make up a new value for a key the live product already has.** The three `..._ENCRYPTION_KEY` names open what is stored in the
database. With a new value every connection and second factor is lost. If Vercel shows one as empty and nobody kept it, stop and ask.

A new secret, for the first two rows only and only for a new installation:

```sh
openssl rand -hex 32
```

## Making the repository private

`docs/runbooks/private-repository.md` has the switch itself. Before it, in this order:

1. **What Git ignores.** `.gitignore` covers environment files, keys and certificates, signing profiles, databases and backups. `git
ls-files` must show no such file:

   ```sh
   git ls-files | grep -Ei '(^|/)\.env($|\.)|\.(p8|p12|pfx|pem|key|jks|keystore|mobileprovision)$' | grep -v -E '\.example$|tests/fixtures/'
   ```

   It must print nothing.

2. **The whole history**, not only today's files. Private does not undo what was public: whatever this finds was readable for months.

   ```sh
   gitleaks git --redact --log-opts="--all" --report-format json --report-path ~/agi-secret-report.json .
   ```

   `no leaks found` is the good answer. Otherwise give the report to Claude Code to separate real keys from test values, and
   delete the report afterwards.

3. **Rotate every real key it found**, and these, because they were on GitHub or on other machines: the GitHub Actions secrets,
   the Vercel tokens, and the Moonshot account named in `audit/decisions/founder-actions.md`. Order: make the new key,
   put it in place, check, then delete the old one. For the encryption keys follow section 3 of `docs/security/security.md`; never just
   replace them.
4. **Never rewrite the history** to hide a key. Copies exist; only rotating helps.

**Where secrets live on this Mac**

| Secret                         | Place                                                              | Who can read it                         |
| ------------------------------ | ------------------------------------------------------------------ | --------------------------------------- |
| The product's settings         | inside the virtual machine, `/etc/agi-host`, root only             | AGI Server, through the virtual machine |
| The backup key                 | AGI Server's keychain, "AGI backup key", and your password manager | you                                     |
| The downloads store's key      | your keychain, "AGI downloads store"                               | you                                     |
| Apple's signing certificate    | your keychain                                                      | you                                     |
| Apple's notarization key       | `~/.agi-release`, readable by you only                             | you                                     |
| Settings for local development | `apps/*/.env.local`, test keys only, never live ones               | you                                     |
| Backups                        | Cloudflare R2, encrypted before they leave                         | nobody without the backup key           |

The first two rows belong to the AGI Server account, the rest to your daily one. Whoever has the password of AGI Server has the
product: keep it in your password manager only. Lock the screen when you leave: System Settings, Lock Screen, require the password
immediately.

## Building the apps on this Mac

Not needed for production. One heavy job at a time on a Mac under 64 GB; `scripts/dev/heavy-job.sh` takes care of it.

| What                         | Command                                                                                                                                                                                                                                          | More                                              |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| The website locally          | `scripts/dev/heavy-job.sh pnpm --filter @agiworkforce/web dev`                                                                                                                                                                                   | `knowledge-base/70-qa/setup/web.md`               |
| Local test accounts          | `pnpm dev:accounts seed`                                                                                                                                                                                                                         | `docs/development/local-test-accounts.md`         |
| CLI                          | `scripts/dev/heavy-job.sh cargo build --release -p agiworkforce-cli`                                                                                                                                                                             | `docs/runbooks/cli-release.md`                    |
| AGI Desktop                  | `scripts/dev/heavy-job.sh pnpm --filter @agiworkforce/desktop dev:electron`                                                                                                                                                                      | `docs/runbooks/desktop-electron-macos-release.md` |
| AGI Desktop release          | `scripts/release/publish-desktop-mac-local.sh <version>`                                                                                                                                                                                         | the same                                          |
| AGI Code, inside AGI Desktop | In the app when `AGI_CODE_ARCHIVE_DIR` names its archives. They are built in `~/agi-code`, with Node 26.15.1: `pnpm install --frozen-lockfile`, then `pnpm exec vp run --filter t3 build && pnpm exec node apps/server/scripts/cli.ts build-exe` | `docs/architecture/desktop.md`, "AGI Code view"   |
| iPhone, Android              | `scripts/dev/heavy-job.sh pnpm --filter @agiworkforce/mobile ios`, or `android`                                                                                                                                                                  | `knowledge-base/70-qa/setup/mobile.md`            |
| Chrome extension             | `scripts/dev/heavy-job.sh pnpm --filter @agiworkforce/extension build`                                                                                                                                                                           | `knowledge-base/70-qa/setup/chrome.md`            |
| VS Code extension            | `scripts/dev/heavy-job.sh pnpm --filter agi-workforce build`                                                                                                                                                                                     | `knowledge-base/70-qa/setup/vscode.md`            |
| Every check                  | `pnpm typecheck:all`, `pnpm check:llm-operability`                                                                                                                                                                                               | `docs/agent-context/commands.json`                |

For local development start the database and cache once, `brew services start postgresql@17` and `brew services start redis`. They have nothing to do
with the live product, which sees neither.

## First run on the Mac must confirm

- the tools of step 2 install together, and `rustup` and the Android tools work as written
- Lima starts the live machine from a system service, before a login, after `authrestart` and after a power cut
- the images build for Arm: the app, the relay, the scanner
- Docker starts all programs together, and an update that fails goes back by itself
- the tunnel, Cloudflare's location headers, R2, a real copy from Neon, and the second copy with its migrations in step 11
- `backup`, `test-backup` and `recover` with real Docker: until now only stand-ins ran them. The first `move-data` must say
  nothing of a missing network
- that Neon lets a copy take longer than five minutes, if the database is that large
- `prepare` and `start` on a running product leave it running
- `ssh` with the daily account unlocks the disk after a power cut
- each program finds the others: the relay, the gateway and the app no longer share one network, and the app still finds names on the
  internet. `live.sh check` says `well`, and a chat answers
- the tunnel stays on with its new limits, and inside the machine `ip -6 route` shows no way to the home network
- after an update of `cloudflared` the running tunnel is the new one: `systemctl show agi-tunnel -p ExecMainStartTimestamp`
- `live.sh enlarge` before the disk is needed, and what `tmutil isexcluded ~/.agi-live` says
- the first pull request of Dependabot for `infrastructure/self-host` changes the checksum too
- how much memory the app takes under real use, and how long an update and a restart last
- sign-in, a payment, a task and AGI Code on the new home

## Sources, read 2026-12-25

- FileVault needs a password at startup: <https://support.apple.com/guide/security/sec4c6dc1b6e/web>; unlocking over SSH on macOS 26 (published 2026-01-28):
  <https://support.apple.com/guide/security/sec8447f5049/web>. `fdesetup authrestart`, `pmset autorestart`: the manual pages on the Mac, `man fdesetup`, `man pmset`
- Cloudflare: `docs/runbooks/self-host.md`, Sources
- Vercel's switch for scheduled jobs (updated 2026-12-11): <https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs>; pausing a
  project (updated 2026-12-15, read 2026-12-26): <https://vercel.com/docs/projects/managing-projects>
- The virtual machine's disk (read 2026-12-26): Lima uses the mode
  <https://developer.apple.com/documentation/virtualization/vzdiskimagesynchronizationmode/fsync>, which does not wait for permanent storage
- Free monitors: <https://betterstack.com/pricing>. History scan: <https://github.com/gitleaks/gitleaks>
