# Making the source repository private

Status: Current
Owner: Release owner
Last updated: 2026-12-26

How `agiworkforce/agiworkforce` goes private without breaking downloads, checks or deploys, and
without a new bill. Decisions: `docs/decisions/2026-12-24-private-repository-own-machines.md` and, for the
date, D-2026-12-25-02 in `docs/decisions/2026-12-25-zero-infrastructure-cost.md`: **by 2027-01-01**.

**State on 2026-12-26: not done.** The repository is public. The `main-protection` ruleset is active, checks run
on GitHub's machines, and downloads come from GitHub releases. Everything below is written and switched off until
you do it.

**You** means the founder. **Engineering** means an agent session you ask. Read "Know before you
switch" first: one of its points needs your decision.

## Know before you switch

1. **Release keys stop reaching the release jobs.** On the Free plan GitHub ignores environment
   secrets and environment rules in a private repository, so those releases stop with a "secret is
   required" message. They do not ship unsigned. You decided to stay on Free
   (`docs/decisions/2026-12-25-zero-infrastructure-cost.md`), so releases are signed on the Mac:
   "Releases without GitHub's secrets" below. Never add the keys as repository secrets: any pushed
   branch could read them.
2. **Nothing forces a pull request to be green before it merges.** The `main-protection` and
   `release-tags` rules and the merge queue stop on Free. Merge only when "CI complete" is green.
3. **CodeQL and GitHub's secret scanning stop.** They need a paid licence in a private repository.
   Semgrep, the secret check, the dependency audits, `cargo deny` and `cargo audit` keep running.
4. **Checks need your Mac to be on.** While it is off they wait, for up to 24 hours, then fail.
5. **What was public stays copied.** Public forks stay public and are detached.
6. **Whatever reads the repository without signing in stops.** `pnpm remote:verify` clones it that way
   (`docs/development/remote-jobs.md`), and links from public pages to its files answer 404.

## Part 1: downloads, any time before the switch

AGI Desktop installers and updates, and the CLI, come from this repository's releases today. A
private repository answers 404 to everyone else, so they move to Cloudflare first.

### Set up Cloudflare (you, about 15 minutes)

1. Open <https://dash.cloudflare.com>, **R2 object storage**, **Create bucket**. Name it
   `agi-downloads`, location automatic, storage class **Standard**. Make a new bucket: never use the
   one that holds customers' files.
2. In the bucket: **Settings**, **Custom Domains**, **Add**. Type `downloads.agiworkforce.com`,
   **Continue**, **Connect Domain**. Wait until it says **Active**. Leave the **Public Development
   URL** (`r2.dev`) off.
3. Back on **R2 object storage**, under **Account Details**, choose **Manage** next to **API
   Tokens**, then **Create Account API token**.
   - Permission: **Object Read & Write**. That is the only one it needs.
   - Buckets: **Apply to specific buckets only**, `agi-downloads`.
   - Create it and keep the page open: the secret is shown once.
4. On GitHub open the repository's **Settings**, **Secrets and variables**, **Actions**.
   - **Secrets**, **New repository secret**: `AGI_DOWNLOADS_ACCESS_KEY_ID` with the Access Key ID,
     then `AGI_DOWNLOADS_SECRET_ACCESS_KEY` with the Secret Access Key.
   - **Variables**, **New repository variable**: `AGI_DOWNLOADS_BUCKET` with `agi-downloads`, then
     `AGI_DOWNLOADS_ENDPOINT` with the address Cloudflare shows, which looks like
     `https://<account id>.r2.cloudflarestorage.com`.

From now on each AGI Desktop and CLI release is also copied there. People still download from GitHub.

### Copy what is already published (you, two minutes)

1. **Actions**, **Publish Downloads**, **Run workflow**. Type `v-cli-0.0.1`, **Run workflow**.
2. It must end green. The log lists each file with its checksum, and `offered: v-cli-0.0.1` last.

It checks the release signature and every checksum before uploading, reads each file back and
compares it, and writes the list that offers the version only at the end. AGI Desktop has no
published version yet; its first release copies itself.

### Switch the address (engineering, when you ask)

1. Prove the store serves what the installer accepts:

   ```sh
   node scripts/release/publish-downloads.mjs --tag v-cli-0.0.1 --verify https://downloads.agiworkforce.com
   ```

2. Change the one setting, commit, and deploy the website:

   ```sh
   node scripts/release/downloads-base.mjs set https://downloads.agiworkforce.com
   ```

   It writes `apps/web/lib/releases/downloads.json` and the copies `install.sh` and the Homebrew
   formula must carry. `pnpm check:ci-guardrails` fails if they ever differ.

3. In Vercel, Production: remove `DESKTOP_GITHUB_OWNER`, `DESKTOP_GITHUB_REPO`,
   `DESKTOP_CLOUD_GITHUB_OWNER` and `DESKTOP_CLOUD_GITHUB_REPO` if they are set. Nothing reads them
   any more.

**Check it worked:** the desktop download button on the website starts a download from
`downloads.agiworkforce.com`; <https://agiworkforce.com/api/releases/cli/latest> names links on that
address; `curl -fsSL https://agiworkforce.com/install.sh | bash -s -- --version 0.0.1` installs.

**Go back:** run the same `set` command with
`https://github.com/agiworkforce/agiworkforce/releases/download`, commit and deploy. That works only
while the repository is public.

### What the store keeps

`scripts/config/release-downloads.json` owns this. Downloads cost nothing and 10 GB is free
(<https://developers.cloudflare.com/r2/pricing/>, read 2026-12-24).

| Product                             | Size of one version                                | Kept                                                | Limit  |
| ----------------------------------- | -------------------------------------------------- | --------------------------------------------------- | ------ |
| AGI Desktop                         | about 550 to 650 MB (two installers, two archives) | newest 8                                            | 6.5 GB |
| CLI                                 | 130 MB, measured on 0.0.1                          | newest 8, and 0.0.1 for as long as that name exists | 1.3 GB |
| Older Tauri desktop (not published) | not measured                                       | newest 3                                            | 1.2 GB |

Together at most 9 GB. AGI Desktop alone would fit 15 to 18 versions in 10 GB. The desktop size is
an estimate from the 136 MB Intel test build of 2026-10-17; the first release measures it. Older
versions are deleted after the list no longer offers them, and a version that would break the limit
is refused.

A released file is never replaced: the upload refuses a name that exists with other content. To
withdraw a version, publish a newer one.

**Another store:** any store with the S3 interface works. Set the two `AGI_DOWNLOADS_*` variables and
the two secrets to it, run **Publish Downloads** for each kept tag, then switch the address.

## Part 2: prepare the Mac, any time before the switch

**In your daily account, never in AGI Server**, the account the live product runs in: a check runs code from a pull request. The
script still counts the product's memory there.

You need an Apple silicon Mac with at least 32 GB of memory, 48 GB when the live product runs on it too, and 80 GB of free disk for one check at
a time or 40 GB more for each further one. For the Mac checks also install Xcode from the App Store,
open it once, and run:

```sh
brew tap wix/brew && brew trust --formula wix/brew/applesimutils && brew install applesimutils minisign
```

In Terminal, in the repository folder:

```sh
bash scripts/ci-mac-runner.sh check
bash scripts/ci-mac-runner.sh prepare
```

`check` changes nothing and says how many checks fit. `prepare` downloads two free and open programs
(Lima and GitHub's runner), compares each with a checksum in the script, and builds a Linux virtual
machine. It takes about 15 minutes. Nothing runs yet, and neither asks for your password.

| Memory of the Mac | Linux checks at once | Beside the live product          |
| ----------------- | -------------------- | -------------------------------- |
| 32 GB             | 1                    | none: leave the checks on GitHub |
| 48 GB             | 2                    | 1                                |
| 64 GB             | 3                    | 2                                |
| 96 GB or more     | 4 to 6, by cores     | 4 to 6, by cores                 |

A new version of the product is built in the AGI Server account, which cannot see these checks and takes 14 GB more for a quarter of
an hour. That fits beside them, except on a 96 GB Mac with five: there use `--jobs 4`.

## Part 3: the switch (you, about 30 minutes)

Do these in order, at a moment when no check is running.

1. **Set the spending limit.** GitHub, the `agiworkforce` organization, **Settings**, **Billing &
   Licensing**, **Budgets and alerts**, **New budget**. Product-level budget, product **Actions**,
   scope the organization, amount **0**, and tick **Stop usage when budget limit is reached**. GitHub
   then uses the $12 a month that is included and stops. Do not add a payment method.
2. **Disconnect Git in Vercel**, if it is connected: the project, **Settings**, **Git**,
   **Disconnect**. Production is deployed by command, and with it connected a pushed change to
   `vercel.json` could deploy by itself.
3. **Make it private.** The repository, **Settings**, bottom of **General**, **Change visibility**,
   **Change to private**. GitHub asks you to confirm twice. Stars and watchers are erased.
   Check: open <https://github.com/agiworkforce/agiworkforce> in a private browser window. It must
   say 404.
4. **Turn off forks:** the same page, **Features**, and check that nobody but you is listed under
   **Collaborators and teams**.
5. **Link the Mac:** `bash scripts/ci-mac-runner.sh connect`. It opens nothing by itself. It tells you
   which GitHub page shows a one-hour code, and you paste the code. The code is not shown, saved or
   logged. For the Mac checks it then asks for your Mac password, and says first what it does with it.
   Add `--no-macos` to leave those out.
   Check: `bash scripts/ci-mac-runner.sh status` says "Linux checks: on" and "Listening for Jobs",
   and the page <https://github.com/organizations/agiworkforce/settings/actions/runners> lists the
   Mac as **Idle**.
6. **Point the checks at the Mac:** the repository, **Settings**, **Secrets and variables**,
   **Actions**, **Variables**, **New repository variable**: name `AGI_RUNNERS`, value `own`. It has to
   be a repository variable: on Free a private repository cannot read an organization variable.
   If you left the Mac checks out, do not set it yet: tell engineering, because those jobs would wait.
7. **Prove it:** ask engineering to open a small pull request. Every Linux job must name your Mac
   under "Set up job", and "CI complete" must be green. Expect some checks to fail the first time:
   see "Not proven yet".
8. **Lower what GitHub stores:** **Settings**, **Actions**, **General**, **Artifact and log
   retention**: 7 days.

### Go back

- **Checks only:** delete the variable `AGI_RUNNERS`. The next run uses GitHub's machines, inside the
  $12, then stops.
- **All of it:** make the repository public again. The jobs return to GitHub's machines by
  themselves, because each one reads the visibility from its own event, and the Mac refuses work the
  moment the page answers to strangers. Then run `bash scripts/ci-mac-runner.sh uninstall`. GitHub
  gives back the environment rules and secrets it had stored. Anything committed while it was private
  becomes public.

## Living with it

- `bash scripts/ci-mac-runner.sh status`, `stop`, `start`. It starts by itself when you log in.
- **Once a month:** `git pull`, then `bash scripts/ci-mac-runner.sh update`. GitHub stops sending work
  to a runner program more than 63 days behind. If the rebuild fails, the checks go on with the machine there was. In the AGI Server
  account run the same `update`: there it refreshes only the machine that builds the product. `status` reminds you after 45 days. Engineering
  updates the versions and checksums at the top of the script first.
- **To deploy** through GitHub, set the repository variable `AGI_DEPLOY_APPROVED_SHA` to the full
  commit you approve. A deploy of any other commit is refused while the repository is private.
- **Before a CLI or Windows release:** **Actions**, **CI**, **Run workflow**, choose the release
  commit's branch, lanes **windows**. The release refuses to start until those two checks passed on
  its exact commit.

## Releases without GitHub's secrets

Built, signed and uploaded on the Mac, with the keys in its keychain. The checks are those of the
release workflow; only the machine and the last step differ.

| Surface              | On the Mac                                                                                                                                          | State                            |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| AGI Desktop          | `scripts/release/publish-desktop-mac-local.sh <version>` (`docs/runbooks/desktop-electron-macos-release.md`)                                        | built, not run on a Mac yet      |
| CLI                  | the macOS archives on the Mac and the Linux ones in the runner's virtual machine, `SHA256SUMS` signed with the pinned key from the keychain, upload | designed, see below              |
| Mobile               | the EAS build run locally, iOS on the Mac and Android in the virtual machine, then submitted                                                        | designed                         |
| Chrome, VS Code      | the package steps of their workflows, uploaded in the two stores by hand or with the stores' own tools                                              | designed, needs no key on GitHub |
| Windows (CLI, Tauri) | needs a Windows machine; GitHub's included minutes cover a build now and then                                                                       | open                             |

**What replaces Sigstore for the CLI.** Two signatures cover `SHA256SUMS`. `install.sh` always checks
the first, made with our key whose public half it carries, and refuses without it. That one moves to
the Mac unchanged. The second, from Sigstore, says "the workflow `release-cli.yml` at this tag signed
this", and is checked when `cosign` is installed. It needs no secret, only the identity GitHub gives
every job. So it stays: a small job of the same `release-cli.yml` takes `SHA256SUMS` from the store,
checks the Mac's signature against the pinned key, and adds the Sigstore one. The installers do not
change and stay as strict. What the second signature then proves is less: that our repository vouched
for the Mac's list at that tag, no longer that GitHub built the files. It writes the repository's name
and the commit into Sigstore's public log, as today.

**Before the first CLI release from the Mac:** split the signing job of `release-cli.yml` that way, move
the key into the keychain, and run it once as a pre-release. Until then the CLI has no release path on
Free.

**Do not let GitHub race the Mac.** A pushed `v-cloud-desktop-*` tag also starts the workflow, which
stops at the missing keys and deletes its draft. Turn it off once: **Actions**, **Release Desktop Cloud
Shell**, the three dots, **Disable workflow**.

## How the Mac is protected

- Each Linux check gets its own copy of the virtual machine, deleted when the check ends. No folder of
  the Mac is visible inside, and Lima blocks connections to programs on the Mac itself. It can still
  reach the internet and other devices on your home network.
- Mac checks cannot run in that virtual machine. They run under a hidden account that cannot log in
  and cannot open your home folder; the script refuses to go on if it can. Everything a check leaves
  behind is deleted before the next one. This is a weaker wall than the virtual machine: a check
  could use the Mac's processor and network like any program.
- Three separate things keep strangers out: the workflow expression sends a public repository's jobs
  to GitHub (`scripts/lib/ci-runners.mjs`), the Mac asks GitHub as an anonymous visitor before every
  job and stops unless the answer is 404, and a hook on the Mac refuses any job whose event is not
  from the private repository. GitHub's default runner group also refuses public repositories.
- **One deliberate difference from GitHub's advice.** GitHub's `--ephemeral` registration ends after
  one job, and renewing it needs an administrator key stored on the Mac. No such key is stored here.
  Each runner keeps its own small identity and takes one job per fresh machine (`--once`). Code in a
  check could copy that identity and pose as this runner until you run `connect` again. It could not
  administer anything.

## Not proven yet

No Mac was available when this was written. Tested on Linux on 2026-12-24: the commands with stand-ins
for the Mac's programs, also under bash 3.2.57, the version macOS ships; the virtual machine definition
with Lima 2.3.2's own validator; the package names against Ubuntu's arm64 archive; the runner checksums
against the real downloads. Not tested, and the first `prepare`, `connect` and pull request will show it:

- starting the virtual machine on macOS, the 15 minutes, and the memory numbers
- the hidden account, the start files, and the iOS simulator running without a logged-in user
- the checks themselves on arm64 Linux, above all the Desktop screenshots, which were taken on x64
- how fast the Mac is. The estimates in `docs/development/ci-and-deploys.md` assume GitHub's speed.

## Sources, read 2026-12-24

- Environments, secrets and reviewers by plan:
  <https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments>
- What changes with visibility:
  <https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/managing-repository-settings/setting-repository-visibility>
- Runners, the 24 hour queue and the 63 days:
  <https://docs.github.com/en/actions/reference/runners/self-hosted-runners>
- Organization variables on Free:
  <https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-variables>
- Runner groups refuse public repositories by default:
  <https://docs.github.com/en/actions/how-tos/manage-runners/self-hosted-runners/manage-access>
- Prices, included use and plans:
  <https://docs.github.com/en/billing/reference/actions-runner-pricing>,
  <https://docs.github.com/en/billing/reference/product-usage-included>, <https://github.com/pricing>
- R2 public buckets, tokens and conditional writes:
  <https://developers.cloudflare.com/r2/buckets/public-buckets/>,
  <https://developers.cloudflare.com/r2/api/tokens/>, <https://developers.cloudflare.com/r2/api/s3/api/>
- Lima's network settings: <https://lima-vm.io/docs/config/network/user/>
