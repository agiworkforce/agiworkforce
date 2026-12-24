# The source repository goes private and its checks move to our own machines

Status: Current
Owner: Founder
Last updated: 2026-12-24

- **D-2026-12-24-08 `agiworkforce/agiworkforce` becomes private once its checks run elsewhere.** The
  founder kept it public only because GitHub runs the checks of a public repository for free: "if
  there is anything that we can make it run in our own local mac studio or laptop or cloud containers
  you can make it private". Going private is approved on that condition, and no new recurring cost is.

## What was measured on 2026-12-24

- The last 300 workflow runs cover three days. Two sampled runs of each workflow put that at about
  12,700 Linux, 1,000 macOS and 1,000 Windows minutes. At GitHub's list prices ($0.006, $0.062 and
  $0.010 a minute) that is about $150 for the three days, so roughly $1,500 a month at this pace.
- GitHub Free for organizations includes $12 of runner use a month on private repositories.
  Self-hosted runners are free; a charge announced for 2026 was postponed and has no new date.
- With no payment method on file, use stops when the included amount is spent.

## Order, and why

1. **The checks learn to run on our own machines** while the repository is still public. No machine of
   ours is attached yet: GitHub's own guidance is that self-hosted runners "should almost never be used
   for public repositories", because anyone can open a pull request that runs code on them.
2. **Downloads move first.** `apps/web/public/install.sh`, the Homebrew formula and the release
   workflows fetch from this repository's releases, which answer 404 to the public once it is private.
   They move to Cloudflare, the founder's suggestion the same day: an R2 bucket of its own at
   `downloads.agiworkforce.com`, where downloads are free and 10 GB is included. The domain already
   uses Cloudflare's name servers.
3. **The founder limits GitHub-hosted use to the included amount**, then the repository goes private.
4. **The Mac Studio joins**, with the Linux jobs inside a virtual machine: jobs with service
   containers need Linux, and a check must not be able to read the founder's own files.

## Timing and priority

- The founder postponed the switch the same day ("i will do that later"). Nothing is pushed while the
  repository is public.
- A pause in new CLI installs is accepted: "when people will have AGI Code of Desktop they wont need
  anything like AGI CLI so its fine". AGI Desktop carries its own copy of `agi`, so its installers and
  updates move to Cloudflare first. The CLI follows, because the VS Code extension installs it.

## What private costs on the Free plan

- The `main-protection` and `release-tags` rulesets, and the required reviewers on the production
  environments, are features of public repositories on this plan. A deploy needs another gate.
- Environment secrets are ignored in a private repository on GitHub Free, so signing, store and
  deploy keys are missing and those jobs stop. GitHub Team brings them, the rulesets and protected
  branches back. The free way, repository secrets, lets anyone who can push read the keys. The
  recommendation is Team for the one seat; it is a new monthly cost, so the founder decides.
- Public forks stay public and are detached. One is known. What was already copied stays copied.
- Windows checks have no machine of ours; they run for releases, within the included amount.

## Sources, read 2026-12-24

- <https://docs.github.com/en/billing/reference/actions-runner-pricing>
- <https://docs.github.com/en/billing/reference/product-usage-included>
- <https://docs.github.com/en/billing/concepts/product-billing/github-actions>
- <https://docs.github.com/en/actions/reference/security/secure-use>
- <https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/managing-repository-settings/setting-repository-visibility>
- <https://github.blog/changelog/2025-12-16-coming-soon-simpler-pricing-and-a-better-experience-for-github-actions/>
- <https://developers.cloudflare.com/r2/pricing/>
- <https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments>
- <https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets>
