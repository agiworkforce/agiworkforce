# Making the source repository private

Status: Current
Owner: Release owner
Last updated: 2027-01-01

How `agiworkforce/agiworkforce` goes private without breaking downloads, checks or deploys, and
without a new bill. Decisions: `docs/decisions/2026-12-24-private-repository-own-machines.md` and, for the
moment and the checks, D-2027-01-01-02 in `docs/decisions/2027-01-01-vercel-first-private-repository.md`: **as soon as `main` is
green, and from then on every check runs on a laptop or in a cloud session, not on GitHub**.

**State on 2027-01-01: not done.** The repository is public. The `main-protection` ruleset is active and checks run
on GitHub's machines. Everything below is written and switched off until you do it.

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
   `release-tags` rules and the merge queue stop on Free. The rule "Before a merge" below replaces them, and only people and
   agents who follow it keep it.
3. **CodeQL and GitHub's secret scanning stop.** They need a paid licence in a private repository.
   Semgrep, the secret check, the dependency audits and `cargo deny` run with `pnpm checks`, and `cargo audit` with
   `pnpm checks --weekly`.
4. **GitHub checks nothing by itself any more.** A push or a pull request starts no check and costs no minute. Nobody is told
   when `main` is broken or a new advisory appears, until somebody runs `pnpm checks`. What ran on a schedule, and what of it is lost, is in
   `docs/development/ci-and-deploys.md`, "What runs on GitHub once the repository is private".
5. **What was public stays copied.** Public forks stay public and are detached.
6. **Whatever reads the repository without signing in stops.** `pnpm remote:verify` clones it that way
   (`docs/development/remote-jobs.md`), and links from public pages to its files answer 404.

## Part 1: downloads, any time before the switch

AGI Desktop installers and updates, and the CLI, come from this repository's releases today. A
private repository answers 404 to everyone else, so they move to Cloudflare first.

### Set up Cloudflare (you, about 15 minutes)

All four steps are done since 2026-12-30: `r2.dev` is off, the address has a valid certificate and refuses TLS below
1.2, and the key is in the keychain of the Mac Studio. They stay here for another Mac or another store.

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
4. In a terminal on the release Mac, in the repository, run `scripts/release/mac-release.sh store` and
   answer its four questions from that page. The store's address is the S3 endpoint for all jurisdictions, without a
   bucket name. It writes and removes one small file with them, then keeps
   them in this Mac's keychain, where macOS asks you before a program may read them: choose **Allow**,
   never **Always Allow**. They are never stored on GitHub.

### Copy what is already published (engineering, two minutes)

`scripts/release/mac-release.sh copy v-cli-0.0.1`. The output lists each file with its checksum, and
`offered: v-cli-0.0.1` last. Done on 2026-12-30: all nine files download and verify from the new address. It checks the release signature and every checksum before uploading, reads
each file back and compares it, and writes the list that offers the version only at the end. AGI Desktop
has no published version yet.

### Switch the address (engineering, when you ask)

Steps 1 and 2 are done in the code since 2026-12-30: `install.sh` of that commit installed the CLI 0.0.1 from the new
address and verified its signature. Visitors get it with the next deploy of the website; step 3 belongs to that deploy.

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
stop offering a version for good: `scripts/release/mac-release.sh withdraw <tag>`; its files stay.

**Another store:** any store with the S3 interface works. Run `scripts/release/mac-release.sh store` with
its values, copy each kept tag, then switch the address.

## Part 2: the checks without GitHub

`docs/development/ci-and-deploys.md`, "Checks without GitHub", owns how they work. In short:

- On any Mac with the repository: `pnpm checks` in the repository folder. It needs Node 24, pnpm, Python 3.12, Rust, and Postgres 16 with pgvector
  ([Postgres.app](https://postgresapp.com) has it) or Docker. `pnpm checks --list` says what this Mac can and cannot check.
- **For a change to the phone app** the Mac also needs Xcode 27 with an iOS simulator, CocoaPods and applesimutils. The checks install none of it: without
  them `pnpm checks --list` says that `ci/mobile-e2e` cannot run here. You install them once, from <https://brew.sh>:

  ```sh
  brew install cocoapods
  brew tap wix/brew && brew trust --formula wix/brew/applesimutils && brew install applesimutils
  ```

  The lane makes an iPhone simulator of its own and deletes it afterwards. It does not touch the ones you have open.

- In a cloud session: the repository prepares the machine by itself. You set up the environment once: the steps are there, under "What
  the owner sets up once". **Do step 1 of them, the Claude GitHub App, before the switch**, or no cloud session can open the repository. (`/web-setup` in a terminal does the same for your own account.)

### Before a merge

Whoever merges, a person or an agent, does this for the exact commit:

1. Brings the branch up to date with `origin/main`, commits, and runs `pnpm checks`. Native desktop, CLI or Rust changes run it on a Mac and in a cloud
   session; mobile changes on a Mac.
2. Runs `git fetch origin main`, then `pnpm checks --status`, and puts its output into the pull request. It says `GREEN`, and it lists what was not checked.
3. Has the change reviewed by somebody who did not write it, and merges. If `main` moved in between, step 1 again.

Once a week, and before a release, somebody runs `pnpm checks --weekly` on `main` in a cloud session.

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
5. **Switch off the four scheduled workflows that read production or call paid models** (engineering does it when you ask). They need
   keys GitHub no longer gives them, or spend money, and they would use the included minutes:

   ```sh
   gh workflow disable env-drift.yml
   gh workflow disable rollback-drill.yml
   gh workflow disable model-probe.yml
   gh workflow disable clerk-bot-protection.yml
   ```

   The checking workflows need no switch: each job reads the visibility from its own event and runs only when it is started by hand.

6. **Prove it:** ask engineering to open a small pull request. Under **Actions** every run of it must end as **Skipped**, with no minute used. Then a cloud
   session must open the repository and `bash scripts/cloud-session-setup.sh --wait` must end with "Cloud session ready".
7. **Lower what GitHub stores:** **Settings**, **Actions**, **General**, **Artifact and log
   retention**: 7 days.

### Go back

- **All of it:** make the repository public again. The jobs return to GitHub's machines by
  themselves, because each one reads the visibility from its own event. Run `gh workflow enable` for the four of step 5. If the Mac was linked,
  it refuses work the moment the page answers to strangers; then run `bash scripts/ci-mac-runner.sh uninstall`. GitHub
  gives back the environment rules and secrets it had stored. Anything committed while it was private
  becomes public.

## Living with it

- **To deploy** through GitHub, set the repository variable `AGI_DEPLOY_APPROVED_SHA` to the full
  commit you approve. A deploy of any other commit is refused while the repository is private. The deploy workflows also want green
  runs of the four check workflows on that commit, which a private repository no longer has, so they refuse every commit. The website is deployed by
  command; run `pnpm checks --status` on the commit first.
- **Before a CLI or Windows release:** **Actions**, **CI**, **Run workflow**, choose the release
  commit's branch, lanes **windows**. The release refuses to start until those two checks passed on
  its exact commit.

## Releases without GitHub's secrets

Signed and published on the Mac, with the keys in its keychain (D-2026-12-30-01).

| Surface              | On the Mac                                                                                                                     | State                              |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------- |
| AGI Desktop          | `scripts/release/publish-desktop-mac-local.sh <version>` (`docs/runbooks/desktop-electron-macos-release.md`)                   | built; no release made with it yet |
| CLI                  | `scripts/release/publish-cli-local.sh <version>`; GitHub builds the six archives from the tag (`docs/runbooks/cli-release.md`) | built; no release made with it yet |
| Mobile               | the EAS build run locally, iOS on the Mac and Android in the virtual machine, then submitted                                   | designed                           |
| Chrome, VS Code      | the package steps of their workflows, uploaded in the two stores by hand or with the stores' own tools                         | designed, needs no key on GitHub   |
| Windows (CLI, Tauri) | needs a Windows machine; GitHub's included minutes cover a build now and then                                                  | open                               |

**Sigstore for the CLI.** Two signatures cover `SHA256SUMS`. `install.sh` always checks the first, made
with our key whose public half it carries, and refuses without it. The second, from Sigstore, says "the
workflow `release-cli.yml` at this tag signed this", and is checked when `cosign` is installed. It needs
no secret, only the identity GitHub gives every job: the `attest` job takes the Mac's list, checks the
first signature against the pinned key, and adds the second. It proves that our repository vouched for
the Mac's list at that tag, not that GitHub built the files. It writes the repository's name and the
commit into Sigstore's public log.

## Only if GitHub should start jobs on your Mac

Not needed since D-2027-01-01-02. `scripts/ci-mac-runner.sh` turns a Mac into a machine for GitHub's jobs. It is written, tested with
stand-ins and never used. It helps only for a check that is started by hand on GitHub and should not use the included minutes.

**In your daily account, never in AGI Server**, the account the live product would run in: a check runs code from a pull request. The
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

Once the repository is private:

1. **Link the Mac:** `bash scripts/ci-mac-runner.sh connect`. It opens nothing by itself. It tells you
   which GitHub page shows a one-hour code, and you paste the code. The code is not shown, saved or
   logged. For the Mac checks it then asks for your Mac password, and says first what it does with it.
   Add `--no-macos` to leave those out.
   Check: `bash scripts/ci-mac-runner.sh status` says "Linux checks: on" and "Listening for Jobs",
   and the page <https://github.com/organizations/agiworkforce/settings/actions/runners> lists the
   Mac as **Idle**.
2. **Point the checks at the Mac:** the repository, **Settings**, **Secrets and variables**,
   **Actions**, **Variables**, **New repository variable**: name `AGI_RUNNERS`, value `own`. It has to
   be a repository variable: on Free a private repository cannot read an organization variable.
   If you left the Mac checks out, do not set it yet: tell engineering, because those jobs would wait.

To undo it, delete the variable `AGI_RUNNERS`. While it is in use:

- `bash scripts/ci-mac-runner.sh status`, `stop`, `start`. It starts by itself when you log in.
- **Once a month:** `git pull`, then `bash scripts/ci-mac-runner.sh update`. GitHub stops sending work
  to a runner program more than 63 days behind. If the rebuild fails, the checks go on with the machine there was. In the AGI Server
  account run the same `update`: there it refreshes only the machine that builds the product. `status` reminds you after 45 days. Engineering
  updates the versions and checksums at the top of the script first.

### How the Mac is protected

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

### Not proven yet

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
