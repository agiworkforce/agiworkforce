//! Running the typed Git API as agent tools.
//!
//! The class on the tool's spec decides what happens before the operation
//! runs: a read goes straight through, a write follows the session's approval
//! flow, a destructive operation always asks, and a push is answered only by
//! `safety::push_consent::request_push_consent`.

use std::collections::HashMap;
use std::path::{Path, PathBuf};

use agiworkforce_protocol::developer_session::ApprovalAskReason;
use anyhow::Result;
use async_trait::async_trait;
use serde_json::{json, Value};

use super::super::{approval_allows, request_approval, ApprovalCallback, ToolResult};
use crate::platform::runtime::git::{
    BaselineDiff, GitApi, GitOperation, HostHooks, MergeOutcome, PushForce, PushPlan, StashOutcome,
    PUSH_HOOKS,
};
use crate::platform::runtime::git_tools::{
    git_operation_for, git_tool_spec, push_force, remote_of, repository_operation_for, GitToolClass,
};
use crate::repo::{detect_repository_layout, OperationAvailability, RepositoryLayout};
use crate::safety::push_consent::{
    request_push_consent, PushApprovalPrompt, PushApprover, PushConsent,
};
use crate::tui::approval_broker::{ApprovalDecision, ApprovalRequest, ApprovalRequestKind};

fn failed(tool_name: &str, output: impl Into<String>) -> ToolResult {
    ToolResult {
        tool_name: tool_name.to_string(),
        success: false,
        output: output.into(),
    }
}

fn succeeded(tool_name: &str, output: Value) -> ToolResult {
    ToolResult {
        tool_name: tool_name.to_string(),
        success: true,
        output: output.to_string(),
    }
}

fn display(paths: &[PathBuf]) -> Vec<String> {
    paths
        .iter()
        .map(|path| path.display().to_string())
        .collect()
}

/// Asks through whatever the surface gave this call: the approval overlay when
/// a callback is wired, the terminal when the user is at one. When neither can
/// answer, nothing is approved.
struct SurfaceApprover<'a> {
    callback: Option<&'a ApprovalCallback>,
    interactive: bool,
}

impl SurfaceApprover<'_> {
    async fn ask(&self, request: ApprovalRequest) -> ApprovalDecision {
        if let Some(decision) = request_approval(self.callback, request.clone()).await {
            return decision;
        }
        if !self.interactive {
            return ApprovalDecision::Deny;
        }
        let mut prompt = request.summary.clone();
        for line in &request.detail {
            prompt.push('\n');
            prompt.push_str(line);
        }
        if crate::output::confirm(prompt, false) {
            ApprovalDecision::AllowOnce
        } else {
            ApprovalDecision::Deny
        }
    }
}

#[async_trait]
impl PushApprover for SurfaceApprover<'_> {
    async fn ask(&self, prompt: &PushApprovalPrompt) -> ApprovalDecision {
        SurfaceApprover::ask(
            self,
            ApprovalRequest::new(
                ApprovalRequestKind::GitPush {
                    remote: prompt.remote().to_string(),
                    branch: prompt.branch().to_string(),
                    force: prompt.force() == PushForce::WithLease,
                },
                prompt.summary(),
                prompt.detail().to_vec(),
            )
            .because(ApprovalAskReason::AlwaysAsks),
        )
        .await
    }
}

fn repository_root(workspace_root: Option<&Path>) -> PathBuf {
    workspace_root
        .map(Path::to_path_buf)
        .or_else(|| std::env::current_dir().ok())
        .unwrap_or_else(|| PathBuf::from("."))
}

/// What the checkout itself says about this call. A directory that is not a
/// repository has no answer, and a tool whose result does not depend on the
/// shape of the checkout is not asked.
fn checkout_verdict(
    layout: Option<&RepositoryLayout>,
    tool_name: &str,
    args: &HashMap<String, String>,
) -> Option<OperationAvailability> {
    let layout = layout?;
    let operation = repository_operation_for(tool_name, args, &layout.submodules)?;
    match layout.availability(operation) {
        OperationAvailability::Available => None,
        other => Some(other),
    }
}

pub(crate) async fn execute_git_tool(
    tool_name: &str,
    args: &HashMap<String, String>,
    workspace_root: Option<&Path>,
    require_confirmation: bool,
    interactive: bool,
    approval_callback: Option<&ApprovalCallback>,
) -> Result<ToolResult> {
    let Some(spec) = git_tool_spec(tool_name) else {
        return Ok(failed(tool_name, format!("{tool_name} is not a git tool")));
    };
    let opened_at = repository_root(workspace_root);
    if let Some(reason) = crate::trust::repository_refusal(&opened_at) {
        return Ok(failed(tool_name, reason));
    }
    let layout = detect_repository_layout(&opened_at);
    let root = layout
        .as_ref()
        .map_or_else(|| opened_at.clone(), |layout| layout.root.clone());
    let git = GitApi::at(&root);
    let approver = SurfaceApprover {
        callback: approval_callback,
        interactive,
    };

    if spec.class == GitToolClass::Push {
        return run_push(tool_name, args, &git, &root, &approver).await;
    }

    let operation = match git_operation_for(tool_name, args) {
        Ok(operation) => operation,
        Err(error) => return Ok(failed(tool_name, error.to_string())),
    };
    if let Err(error) = operation.argv() {
        return Ok(failed(tool_name, error.to_string()));
    }

    let verdict = checkout_verdict(layout.as_ref(), tool_name, args);
    if let Some(OperationAvailability::Unavailable(reason)) = &verdict {
        return Ok(failed(
            tool_name,
            format!("`{tool_name}` cannot run in this checkout: {reason}."),
        ));
    }
    let needs_checkout_approval = match &verdict {
        Some(OperationAvailability::NeedsApproval(reason)) => Some(reason.clone()),
        _ => None,
    };

    let GatedGit {
        git,
        asks: host_hooks,
        withheld,
    } = match hook_gate(&git, operation.host_hooks()).await {
        Ok(gated) => gated,
        Err(reason) => return Ok(failed(tool_name, reason)),
    };
    if let Some(denial) = consent_for_operation(
        tool_name,
        spec.class,
        require_confirmation,
        needs_checkout_approval,
        host_hooks,
        &operation,
        &git,
        &approver,
    )
    .await
    {
        return Ok(denial);
    }

    let result = GatedGit::noting_withheld(
        withheld,
        run_operation(tool_name, operation, &git, &root).await?,
    );
    Ok(match verdict {
        Some(OperationAvailability::Degraded(reason)) if result.success => ToolResult {
            output: format!("{}\n{reason}", result.output),
            ..result
        },
        _ => result,
    })
}

/// The one gate for every typed operation that can run repository hooks on
/// the host, outside the sandbox. A hooks directory a sandboxed command can
/// write, such as a `core.hooksPath` inside the working tree, would otherwise
/// turn any of them into a way to run anything unsandboxed.
///
/// Returns the API to run the operation with and, when hooks would run, the
/// lines the approval prompt shows. With no hook among `events`, the
/// operation runs with hooks turned off, so one planted after this check
/// cannot run either. With any, the prompt names every hook the repository
/// holds, since an operation that keeps its hooks can reach all of them, and
/// the API runs only while they are exactly what the prompt named. When git
/// cannot say which hooks there are, the operation does not run.
/// What the approval prompt says before it lists the hooks. Only the listed
/// files are pinned; a hook commonly runs more of the repository, and a
/// command the agent ran could have changed any of it.
const HOOKS_ARE_REPOSITORY_CODE: &str = "These hooks are code from this repository, and they \
     run outside the sandbox with your full permissions, only while they stay exactly as \
     listed. A hook can also run other files from the repository that are not listed, such as \
     package scripts, programs in node_modules/.bin, or lint and test configuration (husky \
     runs npx lint-staged), and a command the agent ran could have changed those. Approve only \
     if you trust what is in this checkout now:";

const HOOKS_ARE_FROM_ELSEWHERE: &str = "These hooks are in a folder outside this repository, \
     which a git setting names, and they run outside the sandbox with your full permissions, only \
     while they stay exactly as listed. Approve only if you know them:";

/// Whether git's settings, the user's environment included, look for this
/// repository's hooks in a folder that is not part of it.
fn comes_from_elsewhere(root: &Path, hooks: &HostHooks) -> bool {
    let canonical = |path: &Path| path.canonicalize().unwrap_or_else(|_| path.to_path_buf());
    let own: Vec<PathBuf> = [
        Some(canonical(root)),
        agiworkforce_worktree::registering_common_dir(root),
        detect_repository_layout(root).map(|layout| canonical(&layout.common_dir)),
    ]
    .into_iter()
    .flatten()
    .collect();
    hooks
        .files
        .iter()
        .any(|file| !own.iter().any(|own| canonical(&file.path).starts_with(own)))
}

pub(crate) struct GatedGit {
    pub git: GitApi,
    /// What the approval prompt shows, when hooks would run.
    pub asks: Option<Vec<String>>,
    /// The folder is restricted and holds hooks this operation would run
    /// anywhere else, so its result says they did not.
    withheld: bool,
}

impl GatedGit {
    /// `result` with a line saying which of the folder's code did not run, so
    /// neither the agent nor the user takes a skipped check for a passed one.
    pub(crate) fn noting_withheld(withheld: bool, mut result: ToolResult) -> ToolResult {
        if withheld && result.success {
            result.output = format!(
                "{}\nThis folder's git hooks did not run, because it is restricted. {}",
                result.output,
                crate::trust::TRUST_REMEDY
            );
        }
        result
    }
}

pub(crate) async fn hook_gate(
    git: &GitApi,
    events: &[&str],
) -> std::result::Result<GatedGit, String> {
    let off = |withheld| GatedGit {
        git: git.with_hooks_disabled(),
        asks: None,
        withheld,
    };
    if events.is_empty() {
        return Ok(off(false));
    }
    match git.host_hooks().await {
        Ok(hooks) if !hooks.reaches(events) => Ok(off(false)),
        // Nobody is asked in a restricted folder: a client may approve every
        // request by itself, and the folder supplies no code that runs.
        Ok(_) if crate::trust::withholds_folder_content(git.root()) => Ok(off(true)),
        Ok(hooks) => {
            let mut lines = vec![if comes_from_elsewhere(git.root(), &hooks) {
                HOOKS_ARE_FROM_ELSEWHERE.to_string()
            } else {
                HOOKS_ARE_REPOSITORY_CODE.to_string()
            }];
            lines.extend(hooks.describe());
            Ok(GatedGit {
                git: git.with_approved_hooks(hooks),
                asks: Some(lines),
                withheld: false,
            })
        }
        Err(error) => Err(format!(
            "Could not tell which repository hooks would run ({error}), so nothing ran."
        )),
    }
}

/// Ask when the operation discards work, turns the repository's hooks off,
/// runs hooks on the host, the checkout says this operation needs a
/// decision, or the session is still confirming its writes. A destructive
/// operation, and one that runs hooks, asks whatever the session's permission
/// mode says, and with nobody to ask it does not run.
#[allow(clippy::too_many_arguments)]
async fn consent_for_operation(
    tool_name: &str,
    class: GitToolClass,
    require_confirmation: bool,
    checkout_reason: Option<String>,
    host_hooks: Option<Vec<String>>,
    operation: &GitOperation,
    git: &GitApi,
    approver: &SurfaceApprover<'_>,
) -> Option<ToolResult> {
    let bypasses_hooks = operation.bypasses_hooks();
    let confirming_a_write = require_confirmation && operation.is_write();
    if !class.always_asks()
        && !bypasses_hooks
        && !confirming_a_write
        && checkout_reason.is_none()
        && host_hooks.is_none()
    {
        return None;
    }

    let mut detail = vec![operation
        .argv()
        .map(|argv| format!("git {}", argv.join(" ")))
        .unwrap_or_else(|_| tool_name.to_string())];
    if bypasses_hooks {
        detail.push(crate::safety::git_hook_bypass_reason().to_string());
    }
    let checkout_asks = checkout_reason.is_some();
    if let Some(reason) = checkout_reason {
        detail.push(reason);
    }
    let runs_host_hooks = host_hooks.is_some();
    if let Some(hooks) = host_hooks {
        detail.extend(hooks);
    }
    // A preview that cannot be read is said so: an empty list reads as "nothing
    // goes with it", which is the opposite of what is known.
    let mut discard_unknown = false;
    match git.with_hooks_disabled().discarded_by(operation).await {
        Ok(discarded) if discarded.is_empty() => {}
        Ok(discarded) => detail.push(format!(
            "{} uncommitted file(s) go with it: {}",
            discarded.len(),
            display(&discarded).join(", ")
        )),
        Err(error) => {
            discard_unknown = true;
            detail.push(format!(
                "The list of uncommitted files this would discard could not be read ({error}), \
                 so it is not known which files go with it."
            ));
        }
    }

    let ask_reason = if class.always_asks() || bypasses_hooks || !confirming_a_write {
        ApprovalAskReason::AlwaysAsks
    } else {
        ApprovalAskReason::PermissionMode
    };
    let mut request = ApprovalRequest::new(
        ApprovalRequestKind::Git {
            tool_name: tool_name.to_string(),
            target: detail[0].clone(),
        },
        format!(
            "Allow {} in {}?",
            crate::runtime::tool_catalog::tool_activity_phrase(tool_name),
            git.root().display()
        ),
        detail,
    )
    .because(ask_reason)
    .person_must_allow_if(checkout_asks);
    // Hooks run on the host with the user's full permissions, so a grant for
    // the rest of the turn never answers for them; neither does a discard
    // list nobody could read.
    if runs_host_hooks || discard_unknown {
        request = request.requiring_explicit_decision();
    }
    let decision = approver.ask(request).await;
    (!approval_allows(decision)).then(|| {
        failed(
            tool_name,
            format!("`{tool_name}` was not approved and did not run."),
        )
    })
}

async fn run_operation(
    tool_name: &str,
    operation: GitOperation,
    git: &GitApi,
    root: &Path,
) -> Result<ToolResult> {
    let outcome = match &operation {
        GitOperation::Status => git.status(repository_id(root)).await.map(|snapshot| {
            json!({
                "branch": snapshot.branch,
                "detachedHead": snapshot.detached_head,
                "headCommit": snapshot.head_commit,
                "changes": snapshot
                    .changes
                    .iter()
                    .map(|change| json!({
                        "path": change.path.display().to_string(),
                        "kind": format!("{:?}", change.kind).to_lowercase(),
                        "staged": change.staged,
                    }))
                    .collect::<Vec<_>>(),
            })
        }),
        GitOperation::Show { rev } => git.show(rev).await.map(|detail| {
            json!({
                "commit": detail.commit,
                "author": detail.author,
                "authoredAt": detail.authored_at,
                "subject": detail.subject,
                "body": detail.body,
                "files": display(&detail.files),
            })
        }),
        GitOperation::RevList { branch, exclude } => git
            .commits_not_in(branch, exclude)
            .await
            .map(|commits| json!({ "commits": commit_json(&commits) })),
        GitOperation::Diff { baseline, paths } => git
            .diff(baseline.clone(), paths)
            .await
            .map(|read| diff_json(&read)),
        GitOperation::BranchList { include_remote } => {
            git.branches(*include_remote).await.map(|branches| {
                json!({
                    "branches": branches
                        .iter()
                        .map(|branch| json!({
                            "name": branch.name,
                            "isCurrent": branch.is_current,
                            "isRemote": branch.is_remote,
                            "commit": branch.commit,
                            "upstream": branch.upstream,
                        }))
                        .collect::<Vec<_>>()
                })
            })
        }
        GitOperation::WorktreeList => git.worktrees().await.map(|entries| {
            json!({
                "worktrees": entries
                    .iter()
                    .map(|entry| json!({
                        "path": entry.path.display().to_string(),
                        "branch": entry.branch,
                    }))
                    .collect::<Vec<_>>()
            })
        }),
        GitOperation::Stage { paths } => git
            .stage(paths)
            .await
            .map(|staged| json!({ "staged": display(&staged.paths) })),
        GitOperation::Unstage { paths } => git
            .unstage(paths)
            .await
            .map(|staged| json!({ "unstaged": display(&staged.paths) })),
        GitOperation::Commit { message } => git.commit(message).await.map(|detail| {
            json!({
                "commit": detail.commit,
                "subject": detail.subject,
                "files": display(&detail.files),
            })
        }),
        GitOperation::BranchCreate { name, base } => git
            .branch_create(name, base.as_deref())
            .await
            .map(|branch| json!({ "branch": branch.name, "commit": branch.commit })),
        GitOperation::Merge { rev, hooks } => git
            .merge(rev, *hooks)
            .await
            .map(|outcome| merge_json(&outcome)),
        GitOperation::Rebase { onto, hooks } => git
            .rebase(onto, *hooks)
            .await
            .map(|outcome| merge_json(&outcome)),
        GitOperation::CherryPick { rev } => git
            .cherry_pick(rev)
            .await
            .map(|outcome| merge_json(&outcome)),
        GitOperation::Revert { rev } => git.revert(rev).await.map(|outcome| merge_json(&outcome)),
        GitOperation::Pull { remote, branch } => git
            .pull(remote, branch.as_deref())
            .await
            .map(|outcome| merge_json(&outcome)),
        GitOperation::Fetch { remote, prune } => git
            .fetch(remote, *prune)
            .await
            .map(|()| json!({ "fetched": remote })),
        GitOperation::Stash(stash) => git.stash(stash.clone()).await.map(|outcome| match outcome {
            StashOutcome::Saved { message } => json!({ "saved": message }),
            StashOutcome::Restored => json!({ "restored": true }),
            StashOutcome::Dropped => json!({ "dropped": true }),
            StashOutcome::Listed { entries } => json!({ "entries": entries }),
            StashOutcome::NothingToStash => json!({ "nothingToStash": true }),
        }),
        GitOperation::Reset { mode, rev } => git
            .reset(*mode, rev)
            .await
            .map(|head| json!({ "mode": mode.label(), "head": head })),
        GitOperation::Clean {
            directories,
            ignored,
        } => git
            .clean(*directories, *ignored)
            .await
            .map(|removed| json!({ "removed": display(&removed) })),
        GitOperation::BranchDelete { name, force } => {
            let policy = repository_policy(root);
            git.branch_delete(name, *force, &policy)
                .await
                .map(|branch| json!({ "deleted": branch.name, "commit": branch.commit }))
        }
        other => Err(anyhow::anyhow!(
            "git {} has no tool of its own",
            other.label()
        )),
    };

    Ok(match outcome {
        Ok(value) => succeeded(tool_name, value),
        Err(error) => failed(tool_name, error.to_string()),
    })
}

const MAX_DIFF_PATCH_CHARS: usize = 40_000;

fn diff_json(read: &BaselineDiff) -> Value {
    let patch_truncated = read.text.chars().count() > MAX_DIFF_PATCH_CHARS;
    let patch: String = read.text.chars().take(MAX_DIFF_PATCH_CHARS).collect();
    json!({
        "baseline": read.baseline.describe(),
        "stat": read.diff.stat(),
        "files": read
            .diff
            .files
            .iter()
            .map(|file| json!({
                "path": file.path().display().to_string(),
                "kind": file.kind.label(),
                "additions": file.additions(),
                "deletions": file.deletions(),
                "binary": file.binary,
            }))
            .collect::<Vec<_>>(),
        "patch": patch,
        "patchTruncated": patch_truncated,
    })
}

fn commit_json(commits: &[crate::platform::runtime::git::CommitSummary]) -> Vec<Value> {
    commits
        .iter()
        .map(|commit| json!({ "commit": commit.commit, "subject": commit.subject }))
        .collect()
}

fn merge_json(outcome: &MergeOutcome) -> Value {
    match outcome {
        MergeOutcome::AlreadyUpToDate => json!({ "alreadyUpToDate": true }),
        MergeOutcome::Merged { head } => json!({ "merged": true, "head": head }),
        MergeOutcome::Conflicted { paths } => json!({
            "conflicted": paths
                .iter()
                .map(|conflict| json!({
                    "path": conflict.path.display().to_string(),
                    "kind": conflict.kind.label(),
                }))
                .collect::<Vec<_>>()
        }),
    }
}

fn repository_policy(root: &Path) -> agiworkforce_protocol::code_domain::RepositoryPolicy {
    crate::context::gather_repository(root)
        .map(|repository| repository.policy)
        .unwrap_or_default()
}

fn repository_id(root: &Path) -> agiworkforce_protocol::code_domain::RepositoryId {
    crate::context::gather_repository(root)
        .map(|repository| repository.id)
        .unwrap_or_else(|| agiworkforce_protocol::code_domain::RepositoryId::new("workspace"))
}

/// Plan the push, put the plan in front of the user, and run it only with the
/// consent that answer produced. There is no other way into `GitApi::push`.
async fn run_push(
    tool_name: &str,
    args: &HashMap<String, String>,
    git: &GitApi,
    root: &Path,
    approver: &SurfaceApprover<'_>,
) -> Result<ToolResult> {
    let force = match push_force(args) {
        Ok(force) => force,
        Err(error) => return Ok(failed(tool_name, error.to_string())),
    };
    let policy = repository_policy(root);
    let plan = match git.push_plan(&remote_of(args), force, &policy).await {
        Ok(plan) => plan,
        Err(error) => return Ok(failed(tool_name, error.to_string())),
    };
    if let Some(reason) = plan.blocked_by() {
        return Ok(failed(
            tool_name,
            format!("refusing to push: {}", reason.label()),
        ));
    }

    let GatedGit {
        git,
        asks: host_hooks,
        withheld,
    } = match hook_gate(git, PUSH_HOOKS).await {
        Ok(gated) => gated,
        Err(reason) => return Ok(failed(tool_name, reason)),
    };
    if let Some(hooks) = host_hooks {
        let decision = approver
            .ask(
                ApprovalRequest::new(
                    ApprovalRequestKind::Git {
                        tool_name: tool_name.to_string(),
                        target: format!("git push {}", plan.remote),
                    },
                    format!("Run the push hooks in {}?", git.root().display()),
                    hooks,
                )
                .because(ApprovalAskReason::AlwaysAsks)
                .requiring_explicit_decision(),
            )
            .await;
        if !approval_allows(decision) {
            return Ok(failed(
                tool_name,
                "The push hooks were not approved and nothing left this machine.".to_string(),
            ));
        }
    }

    let Some(consent) = request_push_consent(approver, &plan).await else {
        return Ok(failed(
            tool_name,
            "The push was not approved and nothing left this machine.".to_string(),
        ));
    };
    Ok(GatedGit::noting_withheld(
        withheld,
        run_approved_push(tool_name, &git, plan, consent).await?,
    ))
}

async fn run_approved_push(
    tool_name: &str,
    git: &GitApi,
    plan: PushPlan,
    consent: PushConsent,
) -> Result<ToolResult> {
    let store = crate::permissions::PermissionStore::load_or_ask();
    let profile = store.code_permission_profile(None);
    let plan = plan.approved(consent);
    Ok(match git.push(&plan, &profile).await {
        Ok(outcome) => succeeded(
            tool_name,
            json!({
                "remote": outcome.remote,
                "branch": outcome.branch,
                "head": outcome.head,
                "commits": commit_json(&outcome.commits),
            }),
        ),
        Err(error) => failed(tool_name, error.to_string()),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::process::Command as SyncCommand;
    use std::sync::{Arc, Mutex};

    fn args(pairs: &[(&str, &str)]) -> HashMap<String, String> {
        pairs
            .iter()
            .map(|(key, value)| (key.to_string(), value.to_string()))
            .collect()
    }

    fn recording(
        decision: ApprovalDecision,
    ) -> (ApprovalCallback, Arc<Mutex<Vec<ApprovalRequest>>>) {
        let seen = Arc::new(Mutex::new(Vec::new()));
        let recorder = Arc::clone(&seen);
        let callback: ApprovalCallback = Arc::new(move |request| {
            let recorder = Arc::clone(&recorder);
            Box::pin(async move {
                recorder.lock().expect("seen").push(request);
                decision
            })
        });
        (callback, seen)
    }

    fn init_repo(dir: &Path) {
        let run = |args: &[&str]| {
            SyncCommand::new("git")
                .current_dir(dir)
                .args(args)
                .output()
                .expect("git available");
        };
        run(&["init", "-q", "-b", "main"]);
        run(&["config", "user.email", "test@example.invalid"]);
        run(&["config", "user.name", "Test"]);
        std::fs::write(dir.join("README.md"), "hello\n").unwrap();
        run(&["add", "README.md"]);
        run(&["commit", "-q", "-m", "init"]);
    }

    /// A remote that is a second local repository, so a push is a real push
    /// with no network.
    fn repo_with_remote() -> (tempfile::TempDir, PathBuf, PathBuf) {
        let root = tempfile::tempdir().expect("tempdir");
        let remote = root.path().join("remote.git");
        SyncCommand::new("git")
            .args(["init", "-q", "--bare", remote.to_str().expect("path")])
            .output()
            .expect("git available");
        let work = root.path().join("work");
        std::fs::create_dir_all(&work).unwrap();
        init_repo(&work);
        SyncCommand::new("git")
            .current_dir(&work)
            .args(["remote", "add", "origin", remote.to_str().expect("path")])
            .output()
            .expect("git available");
        (root, work, remote)
    }

    fn commit(dir: &Path, name: &str) {
        std::fs::write(dir.join(name), name).unwrap();
        SyncCommand::new("git")
            .current_dir(dir)
            .args(["add", name])
            .output()
            .expect("git");
        SyncCommand::new("git")
            .current_dir(dir)
            .args(["commit", "-qm", name])
            .output()
            .expect("git");
    }

    #[tokio::test]
    async fn a_read_runs_without_asking_anyone() {
        let dir = tempfile::tempdir().expect("tempdir");
        init_repo(dir.path());
        let (callback, seen) = recording(ApprovalDecision::Deny);

        let result = execute_git_tool(
            "git_status",
            &HashMap::new(),
            Some(dir.path()),
            false,
            false,
            Some(&callback),
        )
        .await
        .expect("status");

        assert!(result.success, "{}", result.output);
        assert!(result.output.contains("\"branch\":\"main\""));
        assert!(
            seen.lock().expect("seen").is_empty(),
            "a read must not put a prompt in front of the user"
        );
    }

    #[tokio::test]
    async fn a_destructive_operation_does_not_run_when_the_user_declines() {
        let dir = tempfile::tempdir().expect("tempdir");
        init_repo(dir.path());
        std::fs::write(dir.path().join("README.md"), "the user was here\n").unwrap();
        let (callback, seen) = recording(ApprovalDecision::Deny);

        let result = execute_git_tool(
            "git_reset",
            &args(&[("rev", "HEAD"), ("mode", "hard")]),
            Some(dir.path()),
            false,
            false,
            Some(&callback),
        )
        .await
        .expect("reset");

        assert!(!result.success);
        assert_eq!(
            std::fs::read_to_string(dir.path().join("README.md")).unwrap(),
            "the user was here\n",
            "a declined reset must leave the working tree alone"
        );
        let requests = seen.lock().expect("seen");
        assert_eq!(requests.len(), 1);
        assert!(matches!(
            &requests[0].kind,
            ApprovalRequestKind::Git { tool_name, .. } if tool_name == "git_reset"
        ));
        assert!(
            requests[0]
                .detail
                .iter()
                .any(|line| line.contains("README.md")),
            "the prompt must name the file the reset would discard: {:?}",
            requests[0].detail
        );
    }

    #[tokio::test]
    async fn a_destructive_operation_with_nobody_to_ask_refuses_rather_than_assuming_yes() {
        let dir = tempfile::tempdir().expect("tempdir");
        init_repo(dir.path());
        std::fs::write(dir.path().join("untracked.txt"), "keep me\n").unwrap();

        let result = execute_git_tool(
            "git_clean",
            &args(&[("directories", "true")]),
            Some(dir.path()),
            false,
            false,
            None,
        )
        .await
        .expect("clean");

        assert!(!result.success);
        assert!(
            dir.path().join("untracked.txt").exists(),
            "a headless session must not delete untracked files unattended"
        );
    }

    /// In a restricted folder an approval is not asked for, since a client may
    /// give one by itself, and approved hooks do not run there either.
    #[tokio::test]
    async fn a_restricted_folder_commits_without_running_its_hooks() {
        let dir = tempfile::tempdir().expect("tempdir");
        let root = dir.path();
        let git = |args: &[&str]| {
            assert!(SyncCommand::new("git")
                .args(args)
                .current_dir(root)
                .status()
                .expect("git")
                .success());
        };
        git(&["init", "-q"]);
        git(&["config", "user.name", "a"]);
        git(&["config", "user.email", "a@example.test"]);
        git(&["config", "core.hooksPath", ".husky"]);
        std::fs::create_dir(root.join(".husky")).expect("hooks");
        let hook = root.join(".husky/pre-commit");
        std::fs::write(&hook, "#!/bin/sh\ntouch \"$PWD/hook-ran\"\n").expect("hook");
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&hook, std::fs::Permissions::from_mode(0o755)).expect("mode");
        }
        std::fs::write(root.join("a.txt"), "a").expect("file");
        git(&["add", "a.txt"]);

        let api = GitApi::at(root);
        let approved = api.with_approved_hooks(api.host_hooks().await.expect("hooks"));
        let _restricted = crate::trust::RestrictedOpen::enter();
        let gated = hook_gate(
            &api,
            GitOperation::Commit {
                message: "m".into(),
            }
            .host_hooks(),
        )
        .await
        .expect("gate");
        assert!(gated.asks.is_none() && gated.withheld);
        gated.git.commit("one").await.expect("commit without hooks");
        std::fs::write(root.join("b.txt"), "b").expect("file");
        git(&["add", "b.txt"]);
        approved.commit("two").await.expect("commit without hooks");
        assert!(!root.join("hook-ran").exists());
    }

    /// A repository whose `core.hooksPath` is a folder of the working tree,
    /// as husky sets it, with an executable pre-commit hook in it and one
    /// file staged.
    #[cfg(unix)]
    fn repo_with_hooks_in_the_work_tree(dir: &Path) -> PathBuf {
        use std::os::unix::fs::PermissionsExt;
        init_repo(dir);
        let hooks = dir.join(".husky");
        std::fs::create_dir_all(&hooks).unwrap();
        let marker = dir.join("hook-ran");
        let hook = hooks.join("pre-commit");
        std::fs::write(&hook, format!("#!/bin/sh\ntouch '{}'\n", marker.display())).unwrap();
        std::fs::set_permissions(&hook, std::fs::Permissions::from_mode(0o755)).unwrap();
        for command in [
            &["config", "core.hooksPath", ".husky"][..],
            &["add", ".husky/pre-commit"][..],
        ] {
            SyncCommand::new("git")
                .current_dir(dir)
                .args(command)
                .output()
                .expect("git");
        }
        marker
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn a_commit_that_would_run_a_work_tree_hook_always_asks_and_names_it() {
        let dir = tempfile::tempdir().expect("tempdir");
        let marker = repo_with_hooks_in_the_work_tree(dir.path());
        let (callback, seen) = recording(ApprovalDecision::Deny);

        let result = execute_git_tool(
            "git_commit",
            &args(&[("message", "Add the hook")]),
            Some(dir.path()),
            false,
            false,
            Some(&callback),
        )
        .await
        .expect("commit");

        assert!(!result.success, "{}", result.output);
        assert!(!marker.exists(), "the hook ran before anyone approved it");
        let requests = seen.lock().expect("seen");
        assert_eq!(
            requests.len(),
            1,
            "a session that does not confirm writes still asks"
        );
        let warning = requests[0]
            .detail
            .iter()
            .find(|line| line.contains("code from this repository"))
            .expect("the prompt says the hooks are repository code");
        assert!(warning.contains("outside the sandbox with your full permissions"));
        assert!(warning.contains("code from this repository"));
        assert!(warning.contains("could have changed those"));
        assert!(requests[0]
            .detail
            .iter()
            .any(|line| line.contains(".husky/pre-commit") && line.contains("sha256")));
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn a_commit_that_would_run_a_hook_with_nobody_to_ask_does_not_run() {
        let dir = tempfile::tempdir().expect("tempdir");
        let marker = repo_with_hooks_in_the_work_tree(dir.path());

        let result = execute_git_tool(
            "git_commit",
            &args(&[("message", "Add the hook")]),
            Some(dir.path()),
            false,
            false,
            None,
        )
        .await
        .expect("commit");

        assert!(!result.success);
        assert!(!marker.exists(), "a headless session ran a host hook");
    }

    #[tokio::test]
    async fn a_commit_with_no_hooks_keeps_the_sessions_approval_flow() {
        let dir = tempfile::tempdir().expect("tempdir");
        init_repo(dir.path());
        SyncCommand::new("git")
            .current_dir(dir.path())
            .args(["config", "core.hooksPath", "no-hooks-here"])
            .output()
            .expect("git");
        std::fs::write(dir.path().join("new.txt"), "new\n").unwrap();
        SyncCommand::new("git")
            .current_dir(dir.path())
            .args(["add", "new.txt"])
            .output()
            .expect("git");
        let (callback, seen) = recording(ApprovalDecision::Deny);

        let result = execute_git_tool(
            "git_commit",
            &args(&[("message", "Add new.txt")]),
            Some(dir.path()),
            false,
            false,
            Some(&callback),
        )
        .await
        .expect("commit");

        assert!(result.success, "{}", result.output);
        assert!(seen.lock().expect("seen").is_empty());
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn a_merge_that_would_run_a_work_tree_hook_asks_and_a_headless_one_refuses() {
        use std::os::unix::fs::PermissionsExt;
        let dir = tempfile::tempdir().expect("tempdir");
        init_repo(dir.path());
        let hooks = dir.path().join(".husky");
        std::fs::create_dir_all(&hooks).unwrap();
        let marker = dir.path().join("post-merge-ran");
        let hook = hooks.join("post-merge");
        std::fs::write(&hook, format!("#!/bin/sh\ntouch '{}'\n", marker.display())).unwrap();
        std::fs::set_permissions(&hook, std::fs::Permissions::from_mode(0o755)).unwrap();
        SyncCommand::new("git")
            .current_dir(dir.path())
            .args(["config", "core.hooksPath", ".husky"])
            .output()
            .expect("git");
        let (callback, seen) = recording(ApprovalDecision::Deny);

        let asked = execute_git_tool(
            "git_merge",
            &args(&[("rev", "HEAD")]),
            Some(dir.path()),
            false,
            false,
            Some(&callback),
        )
        .await
        .expect("merge");
        assert!(!asked.success);
        assert!(seen.lock().expect("seen")[0]
            .detail
            .iter()
            .any(|line| line.contains(".husky/post-merge")));

        let headless = execute_git_tool(
            "git_merge",
            &args(&[("rev", "HEAD")]),
            Some(dir.path()),
            false,
            false,
            None,
        )
        .await
        .expect("merge");
        assert!(!headless.success);
        assert!(!marker.exists(), "a host hook ran without approval");
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn a_push_hook_is_asked_about_before_the_push_and_a_refusal_sends_nothing() {
        use std::os::unix::fs::PermissionsExt;
        let (_root, work, remote) = repo_with_remote();
        let marker = work.join("pre-push-ran");
        let hook = work.join(".git/hooks/pre-push");
        std::fs::create_dir_all(hook.parent().unwrap()).unwrap();
        std::fs::write(&hook, format!("#!/bin/sh\ntouch '{}'\n", marker.display())).unwrap();
        std::fs::set_permissions(&hook, std::fs::Permissions::from_mode(0o755)).unwrap();
        SyncCommand::new("git")
            .current_dir(&work)
            .args(["config", "core.hooksPath", ".git/hooks"])
            .output()
            .expect("git");
        let (callback, seen) = recording(ApprovalDecision::Deny);

        let result = execute_git_tool(
            "git_push",
            &HashMap::new(),
            Some(&work),
            false,
            false,
            Some(&callback),
        )
        .await
        .expect("push");

        assert!(!result.success);
        assert!(!marker.exists());
        let requests = seen.lock().expect("seen");
        assert!(requests
            .first()
            .is_some_and(|request| request.detail.iter().any(|line| line.contains("pre-push"))));
        let remote_heads = SyncCommand::new("git")
            .args([
                "--git-dir",
                remote.to_str().expect("path"),
                "branch",
                "--list",
            ])
            .output()
            .expect("git");
        assert!(String::from_utf8_lossy(&remote_heads.stdout)
            .trim()
            .is_empty());
    }

    #[tokio::test]
    async fn turning_the_repositorys_hooks_off_is_asked_about_on_its_own() {
        let dir = tempfile::tempdir().expect("tempdir");
        init_repo(dir.path());
        let (callback, seen) = recording(ApprovalDecision::Deny);

        let result = execute_git_tool(
            "git_merge",
            &args(&[("rev", "HEAD"), ("bypass_hooks", "true")]),
            Some(dir.path()),
            false,
            false,
            Some(&callback),
        )
        .await
        .expect("merge");

        assert!(!result.success);
        {
            let requests = seen.lock().expect("seen");
            assert_eq!(requests.len(), 1);
            assert!(requests[0]
                .detail
                .iter()
                .any(|line| line.contains("hooks turned off")));
        }

        let (allowing, respecting) = recording(ApprovalDecision::AllowOnce);
        let merged = execute_git_tool(
            "git_merge",
            &args(&[("rev", "HEAD")]),
            Some(dir.path()),
            false,
            false,
            Some(&allowing),
        )
        .await
        .expect("merge");
        assert!(merged.success, "{}", merged.output);
        assert!(
            respecting.lock().expect("seen").is_empty(),
            "a merge that respects the hooks is not a second approval category"
        );
    }

    #[tokio::test]
    async fn a_branch_the_repository_protects_is_refused_rather_than_offered() {
        let dir = tempfile::tempdir().expect("tempdir");
        init_repo(dir.path());
        // The default branch comes from git config, which differs per machine,
        // so the repository states its own rather than inheriting the host's.
        for args in [
            &["config", "init.defaultBranch", "main"][..],
            &["branch", "release"][..],
            &["checkout", "-q", "release"][..],
        ] {
            SyncCommand::new("git")
                .current_dir(dir.path())
                .args(args)
                .output()
                .expect("git");
        }
        let (callback, seen) = recording(ApprovalDecision::AlwaysAllow);

        let result = execute_git_tool(
            "git_branch_delete",
            &args(&[("name", "main")]),
            Some(dir.path()),
            false,
            false,
            Some(&callback),
        )
        .await
        .expect("delete");

        assert!(!result.success);
        assert!(result.output.contains("protected"), "{}", result.output);
        assert_eq!(
            seen.lock().expect("seen").len(),
            1,
            "the user is still shown what was attempted"
        );
    }

    /// The remote is a second repository on this machine, which agent git
    /// refuses to reach once the user has allowed the push: git would run
    /// that repository's own hooks outside the sandbox.
    #[tokio::test]
    async fn a_push_runs_only_on_the_consent_the_user_gave_for_that_plan() {
        let (_root, work, remote) = repo_with_remote();
        commit(&work, "feature.txt");
        let (callback, seen) = recording(ApprovalDecision::AllowOnce);

        let result = execute_git_tool(
            "git_push",
            &HashMap::new(),
            Some(&work),
            false,
            false,
            Some(&callback),
        )
        .await
        .expect("push");

        assert!(!result.success);
        assert!(
            result
                .output
                .contains("Local-path remotes aren't supported"),
            "{}",
            result.output
        );
        let requests = seen.lock().expect("seen");
        assert_eq!(requests.len(), 1);
        assert!(matches!(
            &requests[0].kind,
            ApprovalRequestKind::GitPush { branch, force, .. }
                if branch == "main" && !force
        ));
        assert!(
            requests[0].detail.iter().any(|line| line.contains("init"))
                && requests[0]
                    .detail
                    .iter()
                    .any(|line| line.contains("feature.txt")),
            "every commit the push would send is shown: {:?}",
            requests[0].detail
        );

        let landed = SyncCommand::new("git")
            .current_dir(&remote)
            .args(["rev-parse", "--verify", "refs/heads/main"])
            .output()
            .expect("git");
        assert!(!landed.status.success());
    }

    #[tokio::test]
    async fn a_declined_push_sends_nothing() {
        let (_root, work, remote) = repo_with_remote();
        commit(&work, "feature.txt");
        let (callback, _seen) = recording(ApprovalDecision::Deny);

        let result = execute_git_tool(
            "git_push",
            &HashMap::new(),
            Some(&work),
            false,
            false,
            Some(&callback),
        )
        .await
        .expect("push");

        assert!(!result.success);
        let landed = SyncCommand::new("git")
            .current_dir(&remote)
            .args(["rev-parse", "--verify", "refs/heads/main"])
            .output()
            .expect("git");
        assert!(
            !landed.status.success(),
            "the remote must hold nothing after a declined push"
        );
    }

    #[tokio::test]
    async fn a_headless_session_cannot_push_because_nobody_can_answer() {
        let (_root, work, remote) = repo_with_remote();
        commit(&work, "feature.txt");

        let result = execute_git_tool("git_push", &HashMap::new(), Some(&work), false, false, None)
            .await
            .expect("push");

        assert!(!result.success);
        assert!(result.output.contains("not approved"), "{}", result.output);
        let landed = SyncCommand::new("git")
            .current_dir(&remote)
            .args(["rev-parse", "--verify", "refs/heads/main"])
            .output()
            .expect("git");
        assert!(!landed.status.success());
    }

    /// The consent names the commits the user saw. A branch that moved after
    /// they answered is a different push, and `GitApi::push` re-reads the
    /// checkout rather than trusting the plan.
    #[tokio::test]
    async fn consent_given_before_the_branch_moved_does_not_carry_the_new_commit() {
        let (_root, work, remote) = repo_with_remote();
        commit(&work, "first.txt");

        let git = GitApi::at(&work);
        let policy = repository_policy(&work);
        let plan = git
            .push_plan("origin", PushForce::Never, &policy)
            .await
            .expect("plan");
        let (callback, _seen) = recording(ApprovalDecision::AllowOnce);
        let approver = SurfaceApprover {
            callback: Some(&callback),
            interactive: false,
        };
        let consent = request_push_consent(&approver, &plan)
            .await
            .expect("the user allowed the plan they were shown");

        commit(&work, "second.txt");

        let result = run_approved_push("git_push", &git, plan, consent)
            .await
            .expect("push");
        assert!(!result.success);
        assert!(result.output.contains("moved"), "{}", result.output);
        let landed = SyncCommand::new("git")
            .current_dir(&remote)
            .args(["rev-parse", "--verify", "refs/heads/main"])
            .output()
            .expect("git");
        assert!(!landed.status.success());
    }

    /// A shallow clone answers history questions from the depth it has. The
    /// agent is told so with the answer, because a `git log` that simply stops
    /// reads as a repository with no older commits.
    #[tokio::test]
    async fn a_shallow_clone_says_its_history_stops_where_the_clone_did() {
        let root = tempfile::tempdir().expect("tempdir");
        let origin = root.path().join("origin");
        std::fs::create_dir_all(&origin).unwrap();
        init_repo(&origin);
        commit(&origin, "second");
        commit(&origin, "third");
        let shallow = root.path().join("shallow");
        SyncCommand::new("git")
            .args([
                "clone",
                "-q",
                "--depth",
                "1",
                &format!("file://{}", origin.to_str().expect("path")),
                shallow.to_str().expect("path"),
            ])
            .output()
            .expect("git available");

        let deep = execute_git_tool(
            "git_log",
            &HashMap::new(),
            Some(&origin),
            false,
            false,
            None,
        )
        .await
        .expect("log");
        assert!(deep.success);
        assert!(
            !deep.output.contains("shallow clone"),
            "a full clone has nothing to warn about: {}",
            deep.output
        );

        let result = execute_git_tool(
            "git_log",
            &HashMap::new(),
            Some(&shallow),
            false,
            false,
            None,
        )
        .await
        .expect("log");
        assert!(result.success, "{}", result.output);
        assert!(
            result.output.contains("shallow clone"),
            "the answer must say the history is cut off: {}",
            result.output
        );
    }

    /// A bare repository has no working tree, so staging a path there is not a
    /// thing that can happen. It is refused before git is run, with the reason
    /// the checkout gave.
    #[tokio::test]
    async fn a_bare_repository_refuses_a_tool_that_needs_a_working_tree() {
        let root = tempfile::tempdir().expect("tempdir");
        let bare = root.path().join("bare.git");
        SyncCommand::new("git")
            .args(["init", "-q", "--bare", bare.to_str().expect("path")])
            .output()
            .expect("git available");
        let (callback, seen) = recording(ApprovalDecision::AllowOnce);

        let result = execute_git_tool(
            "git_stage",
            &args(&[("paths", "README.md")]),
            Some(&bare),
            false,
            false,
            Some(&callback),
        )
        .await
        .expect("stage");

        assert!(!result.success, "{}", result.output);
        assert!(
            result.output.contains("no working tree"),
            "the refusal must carry the checkout's own reason: {}",
            result.output
        );
        assert!(
            seen.lock().expect("seen").is_empty(),
            "nothing that cannot run should be offered for approval"
        );
    }

    /// Staging a submodule path writes a new commit id into the parent's index,
    /// which is what every other clone will check out. That is a decision, not
    /// a file edit, so it is asked about even in a session that stages freely.
    #[tokio::test]
    async fn staging_a_submodule_asks_before_moving_what_everyone_else_checks_out() {
        let root = tempfile::tempdir().expect("tempdir");
        let work = root.path().join("work");
        std::fs::create_dir_all(&work).unwrap();
        init_repo(&work);
        std::fs::write(work.join(".gitmodules"), "[submodule \"vendor/lib\"]\n\tpath = vendor/lib\n\turl = https://example.invalid/lib.git\n").unwrap();
        std::fs::create_dir_all(work.join("vendor/lib")).unwrap();
        std::fs::write(work.join("vendor/lib/file.txt"), "x").unwrap();
        std::fs::write(work.join("plain.txt"), "x").unwrap();

        let (callback, seen) = recording(ApprovalDecision::Deny);
        let refused = execute_git_tool(
            "git_stage",
            &args(&[("paths", "vendor/lib")]),
            Some(&work),
            false,
            false,
            Some(&callback),
        )
        .await
        .expect("stage");
        assert!(!refused.success, "{}", refused.output);
        let asked = seen.lock().expect("seen").clone();
        assert_eq!(asked.len(), 1, "moving a submodule pointer must be asked");
        assert!(
            asked[0]
                .detail
                .iter()
                .any(|line| line.contains("submodule pointer")),
            "the prompt must name what changes: {:?}",
            asked[0].detail
        );

        let (callback, seen) = recording(ApprovalDecision::Deny);
        let plain = execute_git_tool(
            "git_stage",
            &args(&[("paths", "plain.txt")]),
            Some(&work),
            false,
            false,
            Some(&callback),
        )
        .await
        .expect("stage");
        assert!(plain.success, "{}", plain.output);
        assert!(
            seen.lock().expect("seen").is_empty(),
            "an ordinary path is still an ordinary stage"
        );
    }

    /// On a detached HEAD a merge lands on no branch, so the commit it makes is
    /// reachable only by its id. The session is told that before it happens.
    #[tokio::test]
    async fn a_commit_making_operation_on_a_detached_head_asks_first() {
        let root = tempfile::tempdir().expect("tempdir");
        let work = root.path().join("work");
        std::fs::create_dir_all(&work).unwrap();
        init_repo(&work);
        commit(&work, "second");
        SyncCommand::new("git")
            .current_dir(&work)
            .args(["checkout", "-q", "--detach", "HEAD~1"])
            .output()
            .expect("git available");

        let (callback, seen) = recording(ApprovalDecision::Deny);
        let result = execute_git_tool(
            "git_cherry_pick",
            &args(&[("rev", "main")]),
            Some(&work),
            false,
            false,
            Some(&callback),
        )
        .await
        .expect("cherry-pick");

        assert!(!result.success, "{}", result.output);
        let asked = seen.lock().expect("seen");
        assert_eq!(asked.len(), 1);
        assert!(
            asked[0]
                .detail
                .iter()
                .any(|line| line.contains("HEAD is detached")),
            "the prompt must say where the commit would land: {:?}",
            asked[0].detail
        );
        assert!(
            asked[0].person_must_allow,
            "the automatic check does not know what a detached HEAD costs here"
        );
    }

    /// A repository checked out inside another one is its own repository. A
    /// tool run there reports the inner checkout, never the outer one it
    /// happens to sit in.
    #[tokio::test]
    async fn a_tool_run_in_a_nested_checkout_acts_on_the_nested_repository() {
        let root = tempfile::tempdir().expect("tempdir");
        let outer = root.path().join("outer");
        std::fs::create_dir_all(&outer).unwrap();
        init_repo(&outer);
        let inner = outer.join("vendor/inner");
        std::fs::create_dir_all(&inner).unwrap();
        init_repo(&inner);
        commit(&inner, "inner-only");

        let result = execute_git_tool("git_log", &HashMap::new(), Some(&inner), false, false, None)
            .await
            .expect("log");
        assert!(result.success, "{}", result.output);
        assert!(
            result.output.contains("inner-only"),
            "the inner repository's history is what a tool there reads: {}",
            result.output
        );
    }

    /// A session opened in a subdirectory is still working in one repository.
    /// What a destructive prompt names is that repository, because "discard
    /// everything under /repo/packages/ui" and "discard everything in /repo"
    /// are different answers to give.
    #[tokio::test]
    async fn a_prompt_names_the_repository_the_operation_affects_not_the_open_directory() {
        let root = tempfile::tempdir().expect("tempdir");
        let work = root.path().join("work");
        std::fs::create_dir_all(&work).unwrap();
        init_repo(&work);
        let nested = work.join("packages/ui");
        std::fs::create_dir_all(&nested).unwrap();

        let (callback, seen) = recording(ApprovalDecision::Deny);
        execute_git_tool(
            "git_clean",
            &HashMap::new(),
            Some(&nested),
            false,
            false,
            Some(&callback),
        )
        .await
        .expect("clean");

        let asked = seen.lock().expect("seen");
        assert_eq!(asked.len(), 1);
        // Compared as a path, not as text: git spells a Windows root `C:/..`.
        let named = asked[0]
            .summary
            .rsplit_once(" in ")
            .map(|(_, path)| path.trim_end_matches('?'))
            .expect("the prompt names a path");
        assert_eq!(
            crate::repo::layout::comparable_path(Path::new(named)),
            crate::repo::layout::comparable_path(&work),
            "the prompt must name the repository: {}",
            asked[0].summary
        );
    }

    /// CLI-GIT-CLEAN-PREVIEW-SWALLOWED-01: a preview git could not answer is
    /// said so. An empty list would read as "nothing goes with it".
    #[tokio::test]
    async fn a_discard_preview_that_cannot_be_read_is_named_unknown_and_never_empty() {
        let dir = tempfile::tempdir().expect("tempdir");
        init_repo(dir.path());
        std::fs::write(dir.path().join("scratch.txt"), "untracked\n").unwrap();
        // An index git cannot read fails `git clean --dry-run` and `git status`.
        std::fs::write(dir.path().join(".git/index"), "not an index").unwrap();

        for (tool, arguments) in [
            ("git_clean", args(&[("directories", "true")])),
            ("git_reset", args(&[("mode", "hard"), ("rev", "HEAD")])),
        ] {
            let (callback, seen) = recording(ApprovalDecision::Deny);
            let result = execute_git_tool(
                tool,
                &arguments,
                Some(dir.path()),
                false,
                false,
                Some(&callback),
            )
            .await
            .expect(tool);

            assert!(!result.success, "{tool}");
            let requests = seen.lock().expect("seen");
            assert_eq!(requests.len(), 1, "{tool}");
            let detail = requests[0].detail.join("\n");
            assert!(
                detail.contains("could not be read") && detail.contains("not known"),
                "{tool}: {detail}"
            );
            assert!(!detail.contains("uncommitted file(s) go with it"), "{tool}");
            assert!(
                requests[0].requires_explicit_decision,
                "{tool}: a list nobody could read is never covered by a turn grant"
            );
            assert_eq!(
                requests[0].kind.risk().level,
                agiworkforce_protocol::agent_events::AgentEventApprovalRiskLevel::High,
                "{tool}"
            );
        }
        assert!(dir.path().join("scratch.txt").exists());
    }

    /// CLI-GIT-PUSH-HOOK-PROMPT-MEDIUM-01: hooks run on the host with the
    /// user's full permissions, so "Allow All" for the turn is not an answer
    /// for them. Driven through the real broker with Allow All already on.
    #[cfg(unix)]
    #[tokio::test]
    async fn allow_all_never_answers_for_a_git_operation_that_runs_a_host_hook() {
        use std::os::unix::fs::PermissionsExt;
        let dir = tempfile::tempdir().expect("tempdir");
        init_repo(dir.path());
        let hooks = dir.path().join(".husky");
        std::fs::create_dir_all(&hooks).unwrap();
        let marker = dir.path().join("post-merge-ran");
        let hook = hooks.join("post-merge");
        std::fs::write(&hook, format!("#!/bin/sh\ntouch '{}'\n", marker.display())).unwrap();
        std::fs::set_permissions(&hook, std::fs::Permissions::from_mode(0o755)).unwrap();
        SyncCommand::new("git")
            .current_dir(dir.path())
            .args(["config", "core.hooksPath", ".husky"])
            .output()
            .expect("git");

        let broker = crate::tui::approval_broker::ApprovalBroker::new();
        broker.allow_all_remaining().await;
        let worker = broker.clone();
        let callback: ApprovalCallback = Arc::new(move |request| {
            let worker = worker.clone();
            Box::pin(async move { worker.request(request).await })
        });
        let merge_args = args(&[("rev", "HEAD")]);
        let run = execute_git_tool(
            "git_merge",
            &merge_args,
            Some(dir.path()),
            false,
            false,
            Some(&callback),
        );
        tokio::pin!(run);
        tokio::select! {
            _ = broker.notified() => {}
            result = &mut run => panic!(
                "Allow All approved a host hook: {:?}",
                result.map(|result| result.output)
            ),
        }
        let pending = broker.drain_pending().await.expect("a prompt for the hook");
        assert!(pending.requires_explicit_decision);
        assert!(pending
            .detail
            .iter()
            .any(|line| line.contains("post-merge")));
        assert!(broker.complete(pending.id, ApprovalDecision::Deny).await);

        let result = run.await.expect("merge");
        assert!(!result.success);
        assert!(!marker.exists(), "a host hook ran without a decision");
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn the_prompt_for_a_push_hook_asks_for_an_explicit_decision() {
        use std::os::unix::fs::PermissionsExt;
        let (_root, work, _remote) = repo_with_remote();
        let hook = work.join(".git/hooks/pre-push");
        std::fs::create_dir_all(hook.parent().unwrap()).unwrap();
        std::fs::write(&hook, "#!/bin/sh\nexit 0\n").unwrap();
        std::fs::set_permissions(&hook, std::fs::Permissions::from_mode(0o755)).unwrap();
        SyncCommand::new("git")
            .current_dir(&work)
            .args(["config", "core.hooksPath", ".git/hooks"])
            .output()
            .expect("git");
        let (callback, seen) = recording(ApprovalDecision::Deny);

        execute_git_tool(
            "git_push",
            &HashMap::new(),
            Some(&work),
            false,
            false,
            Some(&callback),
        )
        .await
        .expect("push");

        let requests = seen.lock().expect("seen");
        assert!(requests[0]
            .detail
            .iter()
            .any(|line| line.contains("pre-push")));
        assert!(requests[0].requires_explicit_decision);
    }
}
