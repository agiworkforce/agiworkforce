# Repository rulesets and environment protection

GitHub does not read configuration from the repository. `main.json` and
`environments.json` are the intended state; applying them is an API call by a
repository admin. Nothing in `.github/workflows/` enforces them.

**What is live (read through the API on 2026-12-26).** The `main-protection` ruleset is active on
`main`: a pull request with resolved review threads, the check `CI complete` and the merge queue. It
requires no approving review. `main.json` declares one, on purpose: that is the state for the day a
second maintainer exists ("One maintainer", below). The environments were not read again on that day.

## Apply the branch ruleset

The ruleset exists on GitHub as `main-protection`, so a change to it is a `PUT`
to its id, not a new `POST`. GitHub's reference does not say whether a `PUT`
keeps rules it omits, so send the whole rule list: build the body from the live
ruleset and change only what the commit changes; the merge queue change
of 2026-12-04 is the worked example under "Merge queue" below. The first-time
form, for a repository with no branch ruleset (on 2026-09-17 this one had none):

```bash
gh api --method POST repos/:owner/:repo/rulesets --input .github/rulesets/main.json
```

### One maintainer

`main.json` requires one approving review. GitHub does not let the author of a
pull request approve it, so on a repository with a single maintainer that rule
blocks every merge and the only way out is the break-glass window below. So until a
second maintainer exists, the live ruleset keeps the count at zero: the pull
request, the green `CI complete`, the merge queue and the resolved review
threads are all still required, and nothing is bypassable. The first-time form
with the count at zero:

```bash
jq '(.rules[] | select(.type == "pull_request") | .parameters.required_approving_review_count) = 0' \
  .github/rulesets/main.json \
  | gh api --method POST repos/:owner/:repo/rulesets --input -
```

Raise it to one the day a second maintainer can review:

```bash
RULESET_ID=$(gh api repos/:owner/:repo/rulesets --jq '.[] | select(.name=="main-protection") | .id')
gh api --method PUT "repos/:owner/:repo/rulesets/$RULESET_ID" --input .github/rulesets/main.json
```

## Apply environment protection

`environments.json` carries one entry per environment a workflow names. This
walks it: it creates the environment if it is absent, sets the protection rules,
resolves each reviewer login to the numeric id the API wants, and replaces the
deployment branch policies with the declared list.

```bash
REPO=$(gh repo view --json nameWithOwner --jq .nameWithOwner)

jq -c '.environments[]' .github/rulesets/environments.json | while read -r env; do
  name=$(jq -r '.name' <<<"$env")

  reviewers=$(jq -r '.protection.reviewers[].login' <<<"$env" \
    | while read -r login; do gh api "users/$login" --jq '{type: "User", id: .id}'; done \
    | jq -sc '.')

  jq -n --argjson env "$env" --argjson reviewers "$reviewers" '{
    wait_timer: $env.protection.wait_timer,
    prevent_self_review: $env.protection.prevent_self_review,
    reviewers: $reviewers,
    deployment_branch_policy: $env.protection.deployment_branch_policy
  }' | gh api --method PUT "repos/$REPO/environments/$name" --input - --silent

  # 404s until the PUT above turns custom policies on, which is why it runs
  # after it and why a miss here is not fatal.
  gh api "repos/$REPO/environments/$name/deployment-branch-policies" \
    --jq '.branch_policies[].id' 2>/dev/null \
    | while read -r id; do
        gh api --method DELETE "repos/$REPO/environments/$name/deployment-branch-policies/$id" --silent
      done

  jq -c '.branch_policies[]' <<<"$env" | while read -r policy; do
    gh api --method POST "repos/$REPO/environments/$name/deployment-branch-policies" \
      --input - --silent <<<"$policy"
  done

  printf '%s protected\n' "$name"
done
```

Every reviewer in the file is a user; a team reviewer would need
`orgs/{org}/teams/{slug}` and `type: "Team"` instead.

The branch policies are custom (`main` for deploys, the release tag pattern
alone for the store and CLI release environments) rather than
`protected_branches: true`, so they hold whether or not the ruleset above
has been applied yet and the two can be applied in either order.

## Verify

Before applying, check that every context the ruleset requires is still a job
name in `ci.yml`. A required check that no job reports leaves every pull request
waiting forever, which looks identical to a stuck runner:

```bash
comm -23 \
  <(jq -r '.rules[] | select(.type=="required_status_checks")
           | .parameters.required_status_checks[].context' .github/rulesets/main.json | sort -u) \
  <(grep -E '^ {4}name: ' .github/workflows/ci.yml | sed -E 's/^[[:space:]]*name: //' | sort -u)
```

Empty output means every required context exists. As of 2026-09-18 the only
required context is `CI complete`, the aggregate `ci-complete` job in `ci.yml`.

After applying:

```bash
gh api repos/:owner/:repo/rulesets
gh api repos/:owner/:repo/environments \
  --jq '.environments[] | {name, rules: [.protection_rules[].type], policy: .deployment_branch_policy}'
```

An empty ruleset array means `main` has no protection. An environment with an
empty `deployment_branch_policy` can be deployed to from any branch, which means
its secrets are one `workflow_dispatch` away from any pushable ref.

## What the ruleset enforces

- Pull request required, review threads resolved, stale approvals dismissed on
  push.
- `CI complete` must pass on the pull request, and again on the merge group
  that the merge queue builds from it (next section). The branch need not be up
  to date with `main`: the queue tests it against the newest `main` instead. That
  check is the aggregate job in `.github/workflows/ci.yml`; it fails when
  any lane fails or is cancelled, so requiring it requires every lane. It is the
  only status check worth requiring: every other job is conditional on the change
  scope, and a required check that does not run leaves the pull request waiting
  forever. A new lane needs no change here: it joins the aggregate by being listed
  under its `needs`, which is the only place a lane has to be registered.
- Every merge goes through the merge queue, as a merge commit.
- Force-push and branch deletion denied.

Two contexts that are deliberately NOT required:

- `evals-quality`, posted by `.github/workflows/evals.yml` on every main commit.
  It reports whether every committed eval baseline met its own corpus threshold,
  and `.github/workflows/model-probe.yml` refuses a canary advance without it.
  It is a release gate, not a merge gate; requiring it would block every merge
  for as long as a baseline suite is under its threshold, which is the state
  today and is a model decision rather than a property of the branch.
- `staging-web`, posted by `.github/workflows/deploy-staging.yml`. It gates the
  production promotion of a commit that has already merged.

`.github/workflows/ci.yml` carries `paths-ignore` for `docs/**`, `*.md` and
`.github/ISSUE_TEMPLATE/**`. A pull request touching only those paths never
starts `CI`, so `CI complete` never reports and the merge button stays blocked.
Until that filter goes, docs-only work merges through the break-glass window
below.

## Merge queue

`main` merges through GitHub's merge queue, approved by the founder on
2026-12-04. Before it, the up-to-date rule made every pull request rerun about
an hour of CI after each merge ahead of it, so stacked pull requests merged one
at a time.

How it works. Once a pull request has its own green `CI complete` and resolved
threads, it can join the queue. GitHub builds a temporary merge group branch
(`gh-readonly-queue/main/...`) holding `main`, the groups ahead of it and the
pull request, and fires `merge_group` on `ci.yml`. That run reports `CI complete`
on the group's head commit. Lane selection measures the group from
`merge_group.base_sha` as a pull request is measured from its merge base, after
checking that the checkout is `merge_group.head_sha` and the base its ancestor
(otherwise every lane runs whole), and it also runs the lanes that run on every
`main` commit (`production-deploy-scope.mjs`, mode
`merge_group`). Laptop proofs are never accepted for a group. When the check
passes, the queue fast-forwards `main` to the group's merge commit, which then
gets its normal `push` run. Only that push run counts for lane baselines, the
release gate and deployments; every consumer filters on `event == push`.

| Setting                             | Value      | Why                                                                                     |
| ----------------------------------- | ---------- | --------------------------------------------------------------------------------------- |
| `merge_method`                      | `MERGE`    | Policy publication records must reach `main` as merge commits                           |
| `grouping_strategy`                 | `ALLGREEN` | Every pull request in a group must pass on its own; a failure never rides in on another |
| `max_entries_to_build`              | 2          | Each group starts the native lanes (macOS, Windows); one maintainer rarely stacks more  |
| `max_entries_to_merge`              | 2          | Matches the build limit                                                                 |
| `min_entries_to_merge`              | 1          | A lone pull request merges without waiting for company                                  |
| `min_entries_to_merge_wait_minutes` | 1          | Short wait                                                                              |
| `check_response_timeout_minutes`    | 180        | Successful `ci.yml` runs from 2026-11-17 to 2026-12-04: p95 111 minutes, max 119        |

Enqueue a pull request:

```bash
gh pr merge <number> --auto --merge
```

With the queue rule active this enqueues the pull request as soon as its own
checks pass; the web UI's button reads "Merge when ready". Remove a pull request
from the queue in the web UI.

A failed group. When `CI complete` fails, or has not reported within 180
minutes, the queue removes that pull request, records the reason on its
timeline and rebuilds the groups behind it without it. Nothing reaches `main`. Fix the branch
and enqueue again. A group's run never cancels another (`ci.yml` concurrency).

Documentation-only pull requests still start no `CI` run (`paths-ignore`), so
they never get the `CI complete` they need to join the queue. They still merge
only through the break-glass window below.

Applying the queue. Merge the `ci.yml` change that adds the `merge_group`
trigger first; a queue rule applied before it waits for a check no run reports
and ejects every pull request at the timeout. Then apply the ruleset from the
live one, so live-only fields and the review count of zero survive:

```bash
gh api repos/:owner/:repo/rulesets/<id> \
  | jq --argjson mq "$(jq '.rules[] | select(.type == "merge_queue")' .github/rulesets/main.json)" \
      '{name, target, enforcement, conditions, bypass_actors,
        rules: ([.rules[] | if .type == "required_status_checks"
                 then .parameters.strict_required_status_checks_policy = false else . end] + [$mq])}' \
  | gh api --method PUT repos/:owner/:repo/rulesets/<id> --input -
```

## Break glass

`bypass_actors` is empty by design, so there is no actor who can quietly merge
past a red gate. To land an emergency fix, open the window, land the change,
close the window, and record it.

The organization is on GitHub's Free plan, and the REST reference reserves
`enforcement: evaluate` for GitHub Enterprise, so the window is `disabled`:

```bash
RULESET_ID=$(gh api repos/:owner/:repo/rulesets --jq '.[] | select(.name=="main-protection") | .id')
gh api --method PUT "repos/:owner/:repo/rulesets/$RULESET_ID" -f enforcement=disabled
# land the change: gh pr merge <number> --merge
gh api --method PUT "repos/:owner/:repo/rulesets/$RULESET_ID" -f enforcement=active
gh api "repos/:owner/:repo/rulesets/$RULESET_ID" --jq '.enforcement, [.rules[].type]'
```

A disabled ruleset enforces nothing, the merge queue included, so the change
merges directly instead of joining the queue. The last command confirms the
ruleset is active again with every rule still present. This window has not been
exercised since the queue was added.

The reason is not optional. A disabled ruleset records nothing in GitHub's rule
insights, so the record is the incident log: every window gets an entry naming
the reason, the pull request, the merge commit and the times the window opened
and closed. A merge commit on `main` with no merge group run of `CI` and no such
entry is the thing to go and ask about:

```bash
gh run list -w ci.yml -e merge_group --json headSha,conclusion --limit 100
```

## Signed tags

Tag signing is not enforced here. It needs a separate `tag`-target ruleset and a
signing key on every release machine; until that key exists, an enforced rule
would block releases rather than secure them. The release tag patterns are
instead constrained on the environment side, in `environments.json`: a
`v-desktop-*` or `v-cloud-desktop-*` tag can reach the macOS signing secrets, an arbitrary branch
cannot.
