# Public front repository runbook

Status: Current
Owner: Release owner
Last updated: 2026-12-24

> **Stop before step 2.** Since 2026-12-03 `agiworkforce/agiworkforce` is this source
> repository (transferred from the owner's user account), not an empty name. Do not
> rename or archive it, create a front repository under that name, or set
> `AGI_PUBLIC_EXPORT`, until the owner picks the front repository's name
> (`audit/decisions/founder-actions.md`, "Re-bind what trusts the old repository path").
> Downloads do not need this repository: they move to Cloudflare
> (`docs/runbooks/private-repository.md`).

How the owner sets up the public front repository `agiworkforce/agiworkforce`
and runs the first export into it. The front repository holds no source code
and none of this repository's history: only the files the export publishes.

## How the export works

- `public-repos/agiworkforce/` holds the front repository's own files: README,
  licence, security policy, support, code of conduct, issue forms and two
  workflows that label issues and close ones that waited on their reporter.
- `scripts/public-export/targets.json` lists each public repository, the exact
  files it may hold (`allow`), and the files generated for it: `CHANGELOG.md`
  from the web release notes and `install.sh` from `apps/web/public/install.sh`.
  The skills and cookbook repositories are listed but switched off.
- `scripts/public-export/deny-check.mjs` refuses a file that is not on the
  allowlist, that matches the never-export list in that script (application
  source, internal records, agent rules, plans, environment files, deploy
  scripts, key files, price and cost files, the model catalog curation files,
  this repository's workflows), that holds a secret, or that the secret scanner
  cannot read. `targets.json` cannot loosen that list.
- `.github/workflows/public-export.yml` runs on every release tag, and by hand
  from a release tag. It assembles each switched-on target, runs the deny check,
  then makes the public repository equal that tree (files that left the export
  are deleted there), runs the deny check again on the exact tree, and commits
  as `github-actions[bot]` with the message `Publish <tag>`. It never
  force-pushes. Only its last step can read the token.
- `pnpm check:public-export` runs the same assembly and deny check on every pull
  request, so a leak fails review long before a release.

Nothing flows back. Issues live on the front repository; fixes are made here.

## 1. Approve the public text

1. Read every file under `public-repos/agiworkforce/`, and the generated files
   from a dry run:

   ```sh
   node scripts/public-export/publish.mjs prepare --out /tmp/public-export
   ```

   The tree lands in `/tmp/public-export/front/tree`.

2. Have `LICENSE.md` and `SECURITY.md` (its safe-harbour section) reviewed by
   your lawyer. `CODE_OF_CONDUCT.md` adopts the Contributor Covenant 2.1 by
   link; if you want the full text in the file, paste it from
   contributor-covenant.org unchanged and fill in the contact.
3. When you approve, empty `pendingOwnerApproval` for the `front` target in
   `scripts/public-export/targets.json` and commit. Until then the export
   stops with "waiting for the owner to approve".

## 2. Free the name

If a repository named `agiworkforce/agiworkforce` already exists, rename or
archive it first (Settings, General, Repository name). Never change its
visibility.

## 3. Create the front repository

1. On github.com, New repository. Owner `agiworkforce`, name `agiworkforce`,
   **Public**. Do not add a README, licence or `.gitignore`: the export fills
   the empty repository.
2. Settings, General, Features: Issues on, Discussions on, Wiki off, Projects
   off. In Discussions keep the Q&A, Ideas, Show and tell and Announcements
   categories.
3. Settings, Actions, General, Workflow permissions: choose the read-only
   option (read access to contents and packages only), and leave "Allow GitHub Actions to create and
   approve pull requests" off. The two workflows ask for issue writes
   themselves and nothing more.
4. Settings, "Security and quality", Advanced Security: next to **Private
   vulnerability reporting** click **Enable**. It works only on a public
   repository. Reporters then see "Report a vulnerability" on the Security tab.
5. Issues, Labels: make sure these exist: `bug`, `enhancement`,
   `documentation`, `answer quality`, `needs info`, and `app: web`,
   `app: desktop`, `app: mobile`, `app: cli`, `app: chrome`, `app: vscode`.
6. Protect `main` (Settings, Rules, Rulesets, New branch ruleset): target the
   default branch, block force pushes and deletion. Add no bypass for people;
   the export only ever adds commits.

## 4. Create the token

1. Your account, Settings, Developer settings, Personal access tokens,
   Fine-grained tokens, Generate new token.
2. Resource owner `agiworkforce`. If the organization requires approval, the
   token stays pending until an organization owner approves it; as the owner
   yours is approved automatically.
3. Repository access: Only select repositories, `agiworkforce/agiworkforce`
   (add the skills and cookbook repositories when they are switched on).
4. Repository permissions: **Contents: Read and write**. Metadata read-only is
   added automatically. Nothing else.
5. Set an expiry and put the renewal date in your calendar. A GitHub App
   installed on those repositories is the later replacement with no expiry.

## 5. Create the protected environment

Do this first, before anything else in this runbook if a release is near:
`node scripts/release/check-release-environments.mjs`, which the CLI, Chrome
and VS Code release runbooks also run, fails until `public-repos` exists with
the protection below.

In this code repository, Settings, Environments, New environment
`public-repos`:

1. Required reviewers: you. Untick "Allow administrators to bypass configured
   protection rules".
2. Deployment branches and tags: **Selected branches and tags**, then "Add
   deployment branch or tag rule" with Ref type **Tag**, once for each of these,
   and no branch: `v-cli-*`, `v-desktop-*`, `v-cloud-desktop-*`,
   `v-mobile-*`, `v-ext-*`, `v-vscode-*`.
3. Environment secrets, Add secret: `AGI_PUBLIC_REPOS_TOKEN` with the token. Never add
   it as a repository secret: any workflow on any branch could read that.
4. Check the settings:

   ```sh
   node scripts/release/check-release-environments.mjs
   ```

   It must end with `OK` and list `public-repos`.

## 6. Run the first export

1. Settings, Secrets and variables, Actions, Variables: add the repository
   variable `AGI_PUBLIC_EXPORT` with the value `on`. Until then the workflow is
   skipped on every release tag. Set it to anything else to pause the export.
2. The first export runs on the first release tag cut after
   `public-export.yml` is on `main`: a tag runs the workflow file it points at,
   so tags made before it cannot run it. To export by hand later: Actions,
   Public export, Run workflow, "Use workflow from", **Tags**, the newest
   release tag. A branch is refused.
3. Approve the deployment when GitHub asks.
4. If the run fails at "Require a release tag and the publishing token", the
   message says which is missing. If it fails at the deny check, the log names
   each file and rule; fix the file here, never the rule.
5. On the front repository, check: one commit by `github-actions[bot]` named
   `Publish <tag>`; New issue shows the four forms and the contact links, and no
   blank issue; the Security tab offers "Report a vulnerability"; Discussions
   is open.

After this, every release tag exports on its own, after you approve the
deployment. A run with nothing new pushes nothing.

## Changing what is exported

- Add or change a file under `public-repos/agiworkforce/`, add its path to
  `allow` (sorted), and run `pnpm check:public-export`.
- Do not edit the front repository directly: the next export commits over the
  change and undoes it.
- Never loosen the never-export list to let a file through. Move what is
  public into the staging folder instead.
