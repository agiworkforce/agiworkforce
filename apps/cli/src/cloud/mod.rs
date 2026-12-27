//! One account, one history: the hosted stores this CLI shares with the web
//! app, the desktop app, the browser extension and mobile.
//!
//! Everything here is gated on Managed privacy mode. A Local or BYOK session
//! never reaches these endpoints, and says so once instead of failing quietly.

pub mod api_keys;
pub mod artifacts;
pub mod attachments;
pub mod chat;
pub mod client;
pub mod code_handoff;
pub mod code_push;
pub mod code_sessions;
pub mod code_teleport;
pub mod connectors;
#[cfg(test)]
mod contract_fixtures;
pub(crate) mod conversation_contract;
pub mod council;
pub mod data_export;
pub mod devices;
pub mod drafts;
pub mod feedback;
pub mod handshake;
pub mod image;
pub mod image_provenance;
pub mod knowledge;
pub mod library;
pub mod marketplaces;
pub mod memory;
pub mod personalization;
pub mod product_analytics;
pub mod project_files;
pub mod projects;
pub mod referrals;
mod removals;
pub mod shares;
pub mod skills;
pub mod state;
#[cfg(test)]
mod sync_tests;
pub(crate) mod uploads;
pub(crate) mod work_plan;
pub mod workspace_policy;

use std::borrow::Cow;
use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;

use agiworkforce_protocol::developer_session::ThreadAccountStanding;
use serde::Deserialize;

use crate::config::CliConfig;
use crate::models::Message;
use crate::platform::runtime::account_copy::{AccountCopy, AccountTurn, TakenBack, Whereabouts};
use crate::platform::runtime::session::PrivacyMode;

pub use client::{CloudClient, CloudError, Method, Route};
pub use state::SyncState;

static BOUNDARY_NOTICE_SHOWN: AtomicBool = AtomicBool::new(false);

/// Say once per process why nothing is reaching the account. Repeating it after
/// every turn would be noise; never saying it would be a silent failure.
pub fn report_boundary_once(error: &CloudError) {
    if !error.is_boundary() {
        return;
    }
    if BOUNDARY_NOTICE_SHOWN.swap(true, Ordering::SeqCst) {
        return;
    }
    crate::output::print_info(&error.turn_notice());
}

pub fn cloud_dir(config_dir: &Path) -> PathBuf {
    config_dir.join("cloud")
}

fn read_cache<T: serde::de::DeserializeOwned + Default>(path: &Path) -> T {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_default()
}

fn write_cache<T: serde::Serialize>(path: &Path, value: &T) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let serialized = serde_json::to_string_pretty(value)
        .map_err(|error| std::io::Error::other(error.to_string()))?;
    let temp = path.with_extension("json.tmp");
    std::fs::write(&temp, serialized)?;
    std::fs::rename(&temp, path)
}

pub fn project_cache_path(config_dir: &Path) -> PathBuf {
    cloud_dir(config_dir).join("projects.json")
}

pub fn memory_cache_path(config_dir: &Path) -> PathBuf {
    cloud_dir(config_dir).join("memory.json")
}

pub fn load_project_cache(config_dir: &Path) -> projects::ProjectCache {
    read_cache(&project_cache_path(config_dir))
}

pub fn save_project_cache(
    config_dir: &Path,
    cache: &projects::ProjectCache,
) -> std::io::Result<()> {
    write_cache(&project_cache_path(config_dir), cache)
}

pub fn load_memory_cache(config_dir: &Path) -> memory::MemoryCache {
    read_cache(&memory_cache_path(config_dir))
}

pub fn save_memory_cache(config_dir: &Path, cache: &memory::MemoryCache) -> std::io::Result<()> {
    write_cache(&memory_cache_path(config_dir), cache)
}

fn load_owned_memory_cache(config_dir: &Path, owner: &str) -> memory::MemoryCache {
    load_memory_cache(config_dir).owned_by(owner)
}

pub fn signed_in_owner() -> Option<String> {
    crate::tier_cache::load_jwt()
        .as_deref()
        .and_then(crate::auth::jwt_subject)
}

pub fn forget_account_data(config_dir: &Path) {
    let _ = std::fs::remove_file(memory_cache_path(config_dir));
    let _ = std::fs::remove_file(project_cache_path(config_dir));
    let _ = std::fs::remove_dir_all(skills::account_skills_dir(config_dir));
}

/// Connect and load this account's sync state together, so a caller can never
/// use one account's cursors with another account's credential.
pub struct CloudSession {
    pub client: CloudClient,
    pub state: SyncState,
    /// `state` as it was read, to tell what this session changed in it.
    loaded: SyncState,
    pub config_dir: PathBuf,
}

impl CloudSession {
    pub fn open(privacy: PrivacyMode) -> Result<Self, CloudError> {
        let client = CloudClient::connect(privacy)?;
        Self::from_client(client)
    }

    fn from_client(client: CloudClient) -> Result<Self, CloudError> {
        let config_dir =
            CliConfig::config_dir().map_err(|error| CloudError::Transport(error.to_string()))?;
        let state = SyncState::load(&config_dir, client.owner());
        Ok(Self {
            client,
            loaded: state.clone(),
            state,
            config_dir,
        })
    }

    pub fn persist(&self) {
        if let Err(error) = self.state.save_changes(&self.loaded, &self.config_dir) {
            crate::output::print_warn(&format!(
                "could not record the account sync position: {error}"
            ));
        }
    }
}

/// What the requests of a turn do about the project it is in.
#[derive(Debug, Clone, Default)]
pub(crate) struct TurnProject {
    /// The conversation to name, so the server puts the project's instructions
    /// and files in front of the model.
    pub conversation_id: Option<String>,
    /// The project's instructions, for a request that names no conversation.
    /// Its files the server alone can add.
    pub instructions: Option<String>,
    /// Whether the client would show an answer without the project as one with
    /// it, so a project that cannot be used fails the turn.
    pub is_required: bool,
}

/// Why the server did not take the conversation a request named.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum ConversationRefusal {
    /// It does not know it, as after a sign-in to another account.
    NotShown,
    /// Its project is archived or deleted.
    ProjectUnavailable,
}

#[derive(Debug, Clone)]
struct BoundTurn {
    project: TurnProject,
    refused: Arc<OnceLock<ConversationRefusal>>,
}

tokio::task_local! {
    static BOUND_TURN: BoundTurn;
}

/// Run `future` with its requests in `project`, and say why the server refused
/// the conversation they named, if it did.
pub(crate) async fn bound_to<F: std::future::Future>(
    project: Option<TurnProject>,
    future: F,
) -> (F::Output, Option<ConversationRefusal>) {
    let Some(project) = project else {
        return (future.await, None);
    };
    let refused = Arc::new(OnceLock::new());
    let bound = BoundTurn {
        project,
        refused: Arc::clone(&refused),
    };
    let output = BOUND_TURN.scope(bound, future).await;
    (output, refused.get().copied())
}

/// Run `future` with requests that are not part of the conversation. One that
/// named it would be filed by the account as a message of the chat.
pub(crate) async fn outside_the_project<F: std::future::Future>(future: F) -> F::Output {
    bound_to(Some(TurnProject::default()), future).await.0
}

tokio::task_local! {
    static WITHOUT_ACCOUNT_CONTEXT: ();
}

/// Run a request that must hold only what it was given. It names no
/// conversation, carries no project instructions, asks the server to add no
/// memory, past chats or custom instructions, and keeps what it finds out of
/// the turn's sources.
pub(crate) async fn without_account_context<F: std::future::Future>(future: F) -> F::Output {
    // Boxed because a model request is a large future, and each scope around it
    // would hold a copy on the stack of whoever polls the turn.
    let bare = WITHOUT_ACCOUNT_CONTEXT.scope((), Box::pin(future));
    let (output, _) = crate::sources::collect(outside_the_project(bare)).await;
    output
}

pub(crate) fn account_context_withheld() -> bool {
    WITHOUT_ACCOUNT_CONTEXT.try_with(|_| ()).is_ok()
}

/// The conversation to name, unless the server already refused it in this turn.
pub(crate) fn bound_conversation() -> Option<String> {
    BOUND_TURN
        .try_with(|bound| {
            let named = bound.refused.get().is_none();
            named.then(|| bound.project.conversation_id.clone())
        })
        .ok()
        .flatten()
        .flatten()
}

/// Whether a request that named the conversation can be sent again without it.
/// A project can be restored; a chat the account no longer shows would fail for good.
pub(crate) fn can_leave_conversation_out(refusal: ConversationRefusal) -> bool {
    let is_required = BOUND_TURN.try_with(|bound| bound.project.is_required);
    bound_conversation().is_some()
        && (refusal == ConversationRefusal::NotShown || is_required == Ok(false))
}

pub(crate) fn refuse_bound_conversation(refusal: ConversationRefusal) {
    let _ = BOUND_TURN.try_with(|bound| bound.refused.set(refusal));
}

/// What a request sends the model. One that names no conversation gets the
/// project's instructions here, because the server does not add them.
pub(crate) fn with_project_instructions(messages: &[Message]) -> Cow<'_, [Message]> {
    let instructions = BOUND_TURN
        .try_with(|bound| bound.project.instructions.clone())
        .ok()
        .flatten();
    let instructions = instructions
        .filter(|text| !text.trim().is_empty())
        .filter(|_| bound_conversation().is_none());
    let Some(instructions) = instructions else {
        return Cow::Borrowed(messages);
    };
    let after_prompt = messages
        .iter()
        .take_while(|message| message.role == "system")
        .count();
    let block = project_instructions_block(None, &instructions);
    let mut with = messages.to_vec();
    with.insert(after_prompt, Message::text("system", block));
    Cow::Owned(with)
}

pub fn account_holds_conversation(privacy: PrivacyMode, conversation_id: &str) -> bool {
    CloudSession::open(privacy).is_ok_and(|session| {
        session
            .state
            .conversations
            .versions
            .contains_key(&chat::conversation_id_for(conversation_id))
    })
}

fn account_conversation(session: &crate::agent::AgentSession) -> Result<(String, String), String> {
    if session.privacy_mode != PrivacyMode::Managed {
        return Err(format!(
            "This conversation runs in {} mode, so it stays on this device. Switch it to your account with /continue-with-cloud, then continue it on another device.",
            session.privacy_mode.trust_word()
        ));
    }
    let Some(snapshot) = session.cloud_snapshot() else {
        return Err(
            "This conversation is not being saved, so it cannot continue on another device."
                .to_string(),
        );
    };
    let cloud = CloudSession::open(session.privacy_mode)
        .map_err(|error| format!("Could not reach your account: {error}"))?;
    let conversation_id = chat::conversation_id_for(&snapshot.session_id);
    if session.account_standing() == Some(ThreadAccountStanding::NotShown) {
        return Err("Your account does not show this conversation, so it cannot continue on another device. It was deleted there, or belongs to another account or workspace.".to_string());
    }
    if !cloud
        .state
        .conversations
        .versions
        .contains_key(&conversation_id)
    {
        return Err("This conversation reaches your account after its next reply. Send a message, then run this again.".to_string());
    }
    Ok((
        conversation_id,
        cloud.client.base().trim_end_matches('/').to_string(),
    ))
}

pub fn continue_elsewhere(session: &crate::agent::AgentSession, arg: &str) -> String {
    let (conversation_id, base) = match account_conversation(session) {
        Ok(found) => found,
        Err(reason) => return reason,
    };
    let url = format!("{base}/chat/{conversation_id}");
    let opened = arg.trim() == "open"
        && crate::oauth::open_external_url(&url, crate::oauth::UserActionContext::user_initiated());
    format!(
        "This conversation is in your account's chat history. Continue it on the web{} at {url}, or open it from the chat list in the desktop or mobile app.{}",
        if opened { " (opened in your browser)" } else { "" },
        if opened { "" } else { " /continue-elsewhere open opens it in your browser." }
    )
}

/// The desktop app's link scheme. The app registers it from
/// `DESKTOP_DEEP_LINK_SCHEME` in packages/contracts/local-runtime, which owns it.
const DESKTOP_LINK_SCHEME: &str = "agiworkforce-cloud";

/// The desktop app opens a local thread only for a folder its user already
/// added there; the link grants no folder access of its own.
pub fn desktop_thread_link(thread_id: &str, folder: &std::path::Path) -> String {
    format!(
        "{DESKTOP_LINK_SCHEME}://code/local/{}?folder={}",
        urlencoding::encode(thread_id),
        urlencoding::encode(&folder.to_string_lossy())
    )
}

/// Opens the app without asking: only a typed command reaches this.
pub fn open_in_desktop(session: &crate::agent::AgentSession) -> String {
    let opens = |link: &str| {
        crate::oauth::open_external_url(link, crate::oauth::UserActionContext::user_initiated())
    };
    let saved_thread = session
        .managed_session_path
        .as_ref()
        .and(session.managed_session_id())
        .zip(session.workspace_root());
    if let Some((thread_id, folder)) = saved_thread {
        if opens(&desktop_thread_link(thread_id, &folder)) {
            return format!(
                "Opened this session in AGI Desktop, in {}. It is the same session: continue it there, with the same files and tools. If the app asks, add the folder in AGI Code first.",
                folder.display()
            );
        }
    }
    let (conversation_id, base) = match account_conversation(session) {
        Ok(found) => found,
        Err(reason) => {
            return format!(
                "The desktop app did not open. Get it at {}/download. {reason}",
                crate::tier_cache::default_api_base().trim_end_matches('/')
            )
        }
    };
    let link = format!("{DESKTOP_LINK_SCHEME}://chat/{conversation_id}");
    if opens(&link) {
        format!(
            "Opened this conversation in AGI Desktop. Turns you add there are saved to your account; `agi resume --cloud {conversation_id}` brings them back here."
        )
    } else {
        format!(
            "The desktop app did not open. Get it at {base}/download, or continue on the web at {base}/chat/{conversation_id}."
        )
    }
}

/// How far a sync got, whether or not it finished.
#[derive(Debug, Default)]
pub struct Synced {
    /// What is now known of the account's copy of the chat.
    pub copy: AccountCopy,
    pub removal: chat::Removal,
    /// Rows left to the list of removals, whose ids only this sync found out:
    /// the list was given the ones the first release would have used.
    pub to_list: Vec<TakenBack>,
}

/// Bring the account's copy of one CLI session in line with it: take out what
/// the person took back here, then add the turns the account does not have.
/// A removal that fails does not hold the new turns back.
pub async fn sync_session(
    privacy: PrivacyMode,
    snapshot: chat::SessionSnapshot,
) -> (Synced, Result<(), CloudError>) {
    match CloudSession::open(privacy) {
        Ok(mut session) => {
            let conversation_id = chat::conversation_id_for(&snapshot.session_id);
            let removes = !removals::is_running();
            let outcome = sync_in(&session.client, &mut session.state, snapshot, removes).await;
            session.persist();
            let (config_dir, owner) = (&session.config_dir, session.client.owner());
            let settled = &outcome.0.removal.settled;
            if !settled.is_empty() {
                if let Err(error) = removals::settled(config_dir, owner, &conversation_id, settled)
                {
                    tracing::warn!("could not write down which messages were removed: {error}");
                }
            }
            let to_list = outcome.0.to_list.clone();
            if !to_list.is_empty() {
                if let Err(error) = removals::note(config_dir, owner, &conversation_id, to_list) {
                    tracing::warn!("could not write down which messages to remove: {error}");
                }
            }
            outcome
        }
        Err(error) => (
            Synced {
                copy: snapshot.copy,
                ..Synced::default()
            },
            Err(error),
        ),
    }
}

/// Remove from the account what the person took back in one CLI session, without
/// anyone waiting for it and without sending anything new. It goes on in the
/// next program if this one is closed first.
pub(crate) fn remove_in_background(privacy: PrivacyMode, session_id: &str, rows: Vec<TakenBack>) {
    // A test runs with the sign-in of whoever runs it.
    if cfg!(test) {
        return;
    }
    let (Ok(client), Ok(config_dir)) = (CloudClient::connect(privacy), CliConfig::config_dir())
    else {
        return;
    };
    let conversation_id = chat::conversation_id_for(session_id);
    if let Err(error) = removals::note(&config_dir, client.owner(), &conversation_id, rows) {
        tracing::warn!("could not write down which messages to remove: {error}");
    }
    removals::start(privacy);
}

/// Go on with what an earlier program was still removing from the account.
pub(crate) fn resume_removals(privacy: PrivacyMode) {
    if cfg!(test) {
        return;
    }
    let (Some(owner), Ok(config_dir)) = (signed_in_owner(), CliConfig::config_dir()) else {
        return;
    };
    if !removals::waiting(&config_dir, &owner).is_empty() {
        removals::start(privacy);
    }
}

async fn sync_in(
    client: &CloudClient,
    state: &mut state::SyncState,
    mut snapshot: chat::SessionSnapshot,
    removes: bool,
) -> (Synced, Result<(), CloudError>) {
    if snapshot.copy.seen_from(client.owner()) == Whereabouts::Anothers {
        let copy = snapshot.copy;
        return (
            Synced {
                copy,
                ..Synced::default()
            },
            Ok(()),
        );
    }
    if !snapshot.turns.is_empty() {
        snapshot.copy.goes_on_in(client.owner());
    }
    let wanted = snapshot.project_id.clone();
    let conversation_id = chat::conversation_id_for(&snapshot.session_id);
    let mut removal = chat::Removal::default();
    let guessed = snapshot.copy.is_unread();
    let read = read_first(client, &conversation_id, &mut snapshot).await;
    let pending = snapshot.copy.pending();
    let mut to_list = Vec::new();
    if !removes && guessed && !snapshot.copy.is_unread() {
        to_list = pending;
    } else if removes && read.is_ok() && !pending.is_empty() {
        removal =
            chat::remove_messages(client, &conversation_id, &pending, chat::REMOVALS_PER_SYNC)
                .await;
        snapshot.copy.settle(&removal.settled);
    }
    let pushed = match read {
        Ok(()) => push_turns(client, state, &mut snapshot).await,
        Err(error) => Err(error),
    };
    snapshot.copy.record(&snapshot.turns);
    if pushed.is_ok() {
        snapshot
            .copy
            .was_asked_for(client.owner(), wanted.as_deref());
    } else {
        snapshot
            .copy
            .was_not_saved(client.owner(), wanted.as_deref());
    }
    let synced = Synced {
        copy: snapshot.copy,
        removal,
        to_list,
    };
    (synced, pushed)
}

/// Learn from the account which of its messages a chat of the first release
/// already has. A chat the account does not show takes nothing either.
async fn read_first(
    client: &CloudClient,
    conversation_id: &str,
    snapshot: &mut chat::SessionSnapshot,
) -> Result<(), CloudError> {
    if !snapshot.copy.is_unread() {
        return Ok(());
    }
    if let Some(conversation) = chat::fetch_conversation(client, conversation_id).await? {
        let rows = chat::rows_of(&conversation);
        let missing = snapshot.copy.learn(&mut snapshot.turns, &rows);
        if missing > 0 {
            crate::output::print_warn(&format!(
                "earlier messages of this chat that are not in your account: {missing}. They stay \
                 on this device"
            ));
        }
    }
    Ok(())
}

/// The account answered whether it shows the conversation, and where. Returns
/// its row if it is not as it was pushed.
fn learn_answer(
    snapshot: &mut chat::SessionSnapshot,
    owner: &str,
    answer: chat::ConversationAnswer,
) -> Option<chat::ConversationDelta> {
    match answer {
        chat::ConversationAnswer::Taken { project } => snapshot.copy.was_taken_by(owner, project),
        chat::ConversationAnswer::Shown(row) => {
            snapshot.copy.is_shown_to(owner, row.project_id.clone());
            return Some(row);
        }
        chat::ConversationAnswer::NotShown => snapshot.copy.is_not_shown_to(owner),
    }
    None
}

/// Conversations whose differences from the account were told in this process.
static CONFLICTS_TOLD: Mutex<BTreeSet<String>> = Mutex::new(BTreeSet::new());

async fn push_turns(
    client: &CloudClient,
    state: &mut state::SyncState,
    snapshot: &mut chat::SessionSnapshot,
) -> Result<(), CloudError> {
    let sync = chat::ChatSync::new(client);
    let owner = client.owner();
    let wanted = snapshot.project_id.take();
    let mut offered = wanted.clone();
    let mut differs = false;
    let mut shown = None;
    let mut refused = None;
    loop {
        snapshot.project_id = offered
            .clone()
            .filter(|project| snapshot.copy.may_be_put_in(owner, project));
        let is_there = snapshot.copy.is_given() || !snapshot.turns.is_empty();
        let asks = is_there
            && wanted.is_some()
            && snapshot.copy.project_kept_by(owner) != wanted.as_deref();
        let request = chat::build_push(snapshot, state, asks);
        let response = match (sync.push(&request).await, snapshot.project_id.take()) {
            // A project this account cannot use makes the server refuse the whole
            // batch. The history is what matters, so it goes without the project.
            (Err(CloudError::Api { status: 400, .. }), Some(project)) => {
                refused = Some(project);
                offered = None;
                continue;
            }
            (response, _) => response?,
        };
        let answer = chat::apply_push_response(&request, &response, state, &mut snapshot.turns);
        differs |= answer.differs;
        if let Some(answer) = answer.conversation {
            shown = learn_answer(snapshot, owner, answer);
        }
        if !answer.moved || snapshot.turns.iter().all(AccountTurn::is_held) {
            break;
        }
        // The account dates the rows of a push a millisecond apart from when it
        // arrives, and shows them by date, so the next push waits its turn.
        tokio::time::sleep(Duration::from_millis(request.messages.len() as u64)).await;
    }
    // Said only now: an account that did not answer for the chat may not be the
    // one it belongs to.
    if let Some(project) = refused {
        snapshot.copy.has_no_project(owner, &project);
    }
    // The account has the chat as another row, whose title stays, and in no
    // project or the one this device put it in, so filing it undoes nothing. The
    // version is not kept: the next push would put this device's title over the
    // account's. The first try is refused when the messages pushed with that
    // answer moved the version on.
    for _ in 0..2 {
        let project = offered
            .clone()
            .filter(|project| snapshot.copy.may_be_put_in(owner, project));
        let Some((row, project)) = shown
            .take()
            .zip(project)
            .filter(|(row, project)| row.project_id.as_ref() != Some(project))
        else {
            break;
        };
        let request = chat::file_under(row, project);
        let response = sync.push(&request).await?;
        let answer = chat::apply_push_response(&request, &response, &mut state.clone(), &mut []);
        if let Some(answer) = answer.conversation {
            shown = learn_answer(snapshot, owner, answer);
        }
    }
    if let Some(project) = wanted.filter(|project| snapshot.copy.is_no_longer_in(owner, project)) {
        match projects::ProjectsSync::new(client)
            .was_deleted(&project)
            .await
        {
            Ok(deleted) => snapshot.copy.left_because(owner, deleted),
            Err(error) => tracing::debug!("could not read what became of the project: {error}"),
        }
    }
    let first_told = differs
        && CONFLICTS_TOLD
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .insert(chat::conversation_id_for(&snapshot.session_id));
    if first_told {
        crate::output::print_warn(
            "Your local copy is preserved, but cloud sync has unresolved conflicts. \
             Use /export markdown <path> to save a separate copy, then compare it with \
             the conversation in your account before deciding which changes to keep. \
             Conflicting changes are not merged automatically.",
        );
    }
    Ok(())
}

pub async fn send_feedback(
    privacy: PrivacyMode,
    kind: feedback::FeedbackKind,
    message: &str,
) -> String {
    let client = match CloudClient::connect(privacy) {
        Ok(client) => client,
        Err(error @ CloudError::NotManaged(_)) => return error.to_string(),
        Err(error) => {
            return format!(
                "Feedback needs a signed-in AGI account ({error}). Sign in with `agi login`, then send it again."
            )
        }
    };
    feedback::submit(&client, kind, message).await
}

/// Listing must not advance versions for local content it does not adopt.
pub async fn hosted_conversations(
    privacy: PrivacyMode,
) -> Result<Vec<chat::HostedConversation>, CloudError> {
    let session = CloudSession::open(privacy)?;
    let sync = chat::ChatSync::new(&session.client);
    let response = sync.pull_all(state::INITIAL_CURSOR).await?;
    Ok(chat::assemble(&response))
}

/// One hosted conversation by id, or `None` when the account has no such
/// conversation. Its response rows supply no sync versions, so reading it cannot
/// advance the bases used to push existing local content.
pub async fn hosted_conversation(
    privacy: PrivacyMode,
    conversation_id: &str,
) -> Result<Option<chat::HostedConversation>, CloudError> {
    let client = CloudClient::connect(privacy)?;
    chat::fetch_conversation(&client, &chat::conversation_id_for(conversation_id)).await
}

/// Refresh the local project cache from the account and return it.
pub async fn refresh_projects(privacy: PrivacyMode) -> Result<projects::ProjectCache, CloudError> {
    let mut session = CloudSession::open(privacy)?;
    let sync = projects::ProjectsSync::new(&session.client);
    let mut cache = load_project_cache(&session.config_dir);
    let since = state::pull_frontier(&session.state.projects, cache.synced_through.as_deref());
    let mut response = sync.pull_all(&since).await?;
    if let Some(scope) = projects::scope_to_adopt(&response, &cache, &session.state) {
        projects::reset_scope(&scope, &mut cache, &mut session.state);
        if since != state::INITIAL_CURSOR {
            response = sync.pull_all(state::INITIAL_CURSOR).await?;
            projects::require_scope(&response, &scope)?;
        }
    }
    cache.adopt(&response);
    projects::apply_pull_response(&response, &mut session.state);
    match save_project_cache(&session.config_dir, &cache) {
        Ok(()) => session.persist(),
        Err(error) => crate::output::print_warn(&format!(
            "could not cache the project list, so it will be fetched again next time: {error}"
        )),
    }
    Ok(cache)
}

/// Create a project in the account and return it once the server has stored it.
pub async fn create_project(
    privacy: PrivacyMode,
    name: &str,
    description: Option<&str>,
) -> Result<projects::CachedProject, CloudError> {
    let mut session = CloudSession::open(privacy)?;
    let request = projects::ProjectsPushRequest {
        projects: vec![projects::new_project(name, description)],
    };
    let sync = projects::ProjectsSync::new(&session.client);
    let response = sync.push(&request).await?;
    projects::apply_push_response(&response, &mut session.state);
    session.persist();

    if !projects::rejected_ids(&request, &response).is_empty() {
        return Err(CloudError::Api {
            status: 409,
            message: format!(
                "your account already has a different project under id {}",
                request.projects[0].id
            ),
        });
    }

    let created = projects::CachedProject {
        id: request.projects[0].id.clone(),
        name: request.projects[0].name.clone(),
        description: request.projects[0].description.clone(),
        instructions: None,
        is_archived: false,
        updated_at: chrono::Utc::now().to_rfc3339(),
    };
    let mut cache = load_project_cache(&session.config_dir);
    cache.projects.retain(|project| project.id != created.id);
    cache.projects.insert(0, created.clone());
    if let Err(error) = save_project_cache(&session.config_dir, &cache) {
        crate::output::print_warn(&format!("could not cache the project list: {error}"));
    }
    Ok(created)
}

pub const PROJECTS_PATH: &str = "/api/projects";

pub(crate) fn project_path(project_id: &str) -> String {
    format!("{PROJECTS_PATH}/{}", urlencoding::encode(project_id))
}

/// `agi projects delete` tombstones one project.
pub fn delete_project_route(project_id: &str) -> Route {
    Route::delete(project_path(project_id))
}

/// `agi projects archive` moves one project in or out of the archive.
pub fn archive_project_route(project_id: &str) -> Route {
    Route::put(project_path(project_id))
}

/// `agi history delete` removes one conversation from the account.
pub fn delete_conversation_route(conversation_id: &str) -> Route {
    Route::delete(format!(
        "{}/{}",
        artifacts::CONVERSATIONS_PATH,
        urlencoding::encode(conversation_id)
    ))
}

/// Delete a project in the account. The hosted route tombstones the project and
/// unfiles its conversations rather than deleting them, so this removes the
/// workspace and the knowledge files filed under it, never the chats.
pub async fn delete_project(privacy: PrivacyMode, project_id: &str) -> Result<(), CloudError> {
    let session = CloudSession::open(privacy)?;
    let _: serde_json::Value = session
        .client
        .call(&delete_project_route(project_id), &[], None)
        .await?;
    let mut cache = load_project_cache(&session.config_dir);
    cache.projects.retain(|project| project.id != project_id);
    if let Err(error) = save_project_cache(&session.config_dir, &cache) {
        crate::output::print_warn(&format!("could not cache the project list: {error}"));
    }
    Ok(())
}

pub async fn project_detail(
    privacy: PrivacyMode,
    project_id: &str,
) -> Result<(serde_json::Value, Vec<serde_json::Value>), CloudError> {
    let session = CloudSession::open(privacy)?;
    let project: serde_json::Value = session.client.get(&project_path(project_id), &[]).await?;
    let files: serde_json::Value = session
        .client
        .get(
            &format!("{}/knowledge-files", project_path(project_id)),
            &[],
        )
        .await?;
    Ok((
        project.get("project").cloned().unwrap_or(project),
        files
            .get("files")
            .and_then(serde_json::Value::as_array)
            .cloned()
            .unwrap_or_default(),
    ))
}

pub async fn update_project(
    privacy: PrivacyMode,
    project_id: &str,
    patch: &serde_json::Value,
) -> Result<(), CloudError> {
    let session = CloudSession::open(privacy)?;
    let _: serde_json::Value = session
        .client
        .call(&Route::put(project_path(project_id)), &[], Some(patch))
        .await?;
    Ok(())
}

/// Archive or unarchive a project in the account.
pub async fn set_project_archived(
    privacy: PrivacyMode,
    project_id: &str,
    archived: bool,
) -> Result<(), CloudError> {
    let session = CloudSession::open(privacy)?;
    let body = serde_json::json!({ "isArchived": archived });
    let _: serde_json::Value = session
        .client
        .call(&archive_project_route(project_id), &[], Some(&body))
        .await?;
    let mut cache = load_project_cache(&session.config_dir);
    for project in cache.projects.iter_mut() {
        if project.id == project_id {
            project.is_archived = archived;
        }
    }
    if let Err(error) = save_project_cache(&session.config_dir, &cache) {
        crate::output::print_warn(&format!("could not cache the project list: {error}"));
    }
    Ok(())
}

/// Delete a conversation from the account. Every signed-in client loses it, and
/// the hosted route revokes any artifact published out of it.
pub async fn delete_conversation(
    privacy: PrivacyMode,
    conversation_id: &str,
) -> Result<(), CloudError> {
    let session = CloudSession::open(privacy)?;
    let _: serde_json::Value = session
        .client
        .call(&delete_conversation_route(conversation_id), &[], None)
        .await?;
    Ok(())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct WorkspaceListing {
    #[serde(default)]
    active_organization_id: Option<String>,
    #[serde(default)]
    workspaces: Vec<WorkspaceEntry>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct WorkspaceEntry {
    #[serde(default)]
    organization_id: Option<String>,
    #[serde(default)]
    name: String,
}

pub async fn active_workspace_label(privacy: PrivacyMode) -> Result<String, CloudError> {
    let client = CloudClient::connect(privacy)?;
    let listing: WorkspaceListing = client.get("/api/settings/organization", &[]).await?;
    let Some(active) = listing.active_organization_id else {
        return Ok("your personal workspace".to_string());
    };
    Ok(listing
        .workspaces
        .into_iter()
        .find(|workspace| workspace.organization_id.as_deref() == Some(active.as_str()))
        .map(|workspace| workspace.name.trim().to_string())
        .filter(|name| !name.is_empty())
        .map(|name| format!("the {name} workspace"))
        .unwrap_or_else(|| "your active workspace".to_string()))
}

/// Refresh the local memory cache from the account and return it.
pub async fn refresh_memory(privacy: PrivacyMode) -> Result<memory::MemoryCache, CloudError> {
    let mut session = CloudSession::open(privacy)?;
    let sync = memory::MemorySync::new(&session.client);
    let mut cache = load_owned_memory_cache(&session.config_dir, session.client.owner());
    let since = state::pull_frontier(&session.state.memories, cache.synced_through.as_deref());
    let response = sync.pull_all(&since).await?;
    cache.adopt(&response);
    memory::apply_pull_response(&response, &mut session.state);
    match save_memory_cache(&session.config_dir, &cache) {
        Ok(()) => session.persist(),
        Err(error) => crate::output::print_warn(&format!(
            "could not cache the account memory, so it will be fetched again next time: {error}"
        )),
    }
    Ok(cache)
}

/// Any failure keeps the skills already on this device.
pub async fn refresh_account_skills(
    privacy: PrivacyMode,
    force: bool,
) -> Result<usize, CloudError> {
    if crate::tier_cache::capability_refusal(crate::tier_cache::SKILLS_CAPABILITY, "Skills")
        .is_some()
    {
        return Ok(0);
    }
    let session = CloudSession::open(privacy)?;
    let dir = skills::account_skills_dir(&session.config_dir);
    let stamp = dir.join(skills::ACCOUNT_SKILLS_STAMP);
    let owner = session.client.owner();
    let fresh = skills::account_skills_belong_to(&dir, Some(owner))
        && std::fs::metadata(&stamp)
            .and_then(|metadata| metadata.modified())
            .ok()
            .and_then(|modified| modified.elapsed().ok())
            .is_some_and(|age| age < ACCOUNT_SKILLS_REFRESH);
    if fresh && !force {
        return Ok(0);
    }
    if !skills::account_skills_belong_to(&dir, Some(owner)) && dir.exists() {
        // Another account's skills: start from nothing rather than keep them.
        std::fs::remove_dir_all(&dir).map_err(|error| {
            CloudError::LocalFile(format!("could not clear another account's skills: {error}"))
        })?;
    }
    let outcome = skills::sync_account_skills(&session.client, &dir).await?;
    std::fs::write(&stamp, owner.as_bytes())
        .and_then(|()| {
            if outcome.complete {
                return Ok(());
            }
            // Owned but unfinished: the next session goes on instead of
            // waiting out the refresh interval.
            std::fs::File::options()
                .write(true)
                .open(&stamp)?
                .set_modified(std::time::SystemTime::UNIX_EPOCH)
        })
        .map_err(|error| {
            CloudError::LocalFile(format!("could not save the account's skills: {error}"))
        })?;
    Ok(outcome.synced)
}

const ACCOUNT_SKILLS_REFRESH: std::time::Duration = std::time::Duration::from_secs(10 * 60);

/// Record a memory in the account. Returns the reasons the server gave for
/// anything it refused, so a caller never reports a memory as saved twice.
pub async fn add_memory(
    privacy: PrivacyMode,
    content: &str,
    category: Option<&str>,
) -> Result<Vec<String>, CloudError> {
    let mut session = CloudSession::open(privacy)?;
    let request = memory::MemoryPushRequest {
        protocol_version: memory::SYNC_PROTOCOL_VERSION,
        memories: vec![memory::new_memory(content, category, MEMORY_SOURCE)],
    };
    let sync = memory::MemorySync::new(&session.client);
    let response = sync.push(&request).await?;
    memory::apply_push_response(&response, &mut session.state);
    session.persist();

    let refusals = memory::refusals(&request, &response);
    if refusals.is_empty() {
        let mut cache = load_owned_memory_cache(&session.config_dir, session.client.owner());
        cache.entries.insert(
            0,
            memory::CachedMemory {
                id: request.memories[0].id.clone(),
                content: request.memories[0].content.clone(),
                category: request.memories[0].category.clone(),
                source: Some(MEMORY_SOURCE.to_string()),
                pinned: false,
                updated_at: chrono::Utc::now().to_rfc3339(),
                source_conversation_id: None,
                source_conversation_title: None,
                project_id: None,
            },
        );
        if let Err(error) = save_memory_cache(&session.config_dir, &cache) {
            crate::output::print_warn(&format!("could not cache the account memory: {error}"));
        }
    }
    Ok(refusals)
}

pub async fn revise_memory(
    privacy: PrivacyMode,
    id_or_content: &str,
    content: Option<&str>,
    pinned: Option<bool>,
) -> Result<Option<Vec<String>>, CloudError> {
    let mut session = CloudSession::open(privacy)?;
    let mut cache = load_owned_memory_cache(&session.config_dir, session.client.owner());
    let Some(entry) = cache
        .entries
        .iter()
        .find(|entry| entry.id == id_or_content)
        .or_else(|| {
            cache
                .entries
                .iter()
                .find(|entry| entry.content.trim() == id_or_content.trim())
        })
        .cloned()
    else {
        return Ok(None);
    };
    let request = memory::MemoryPushRequest {
        protocol_version: memory::SYNC_PROTOCOL_VERSION,
        memories: vec![memory::revise_memory(
            &entry,
            &session.state,
            MEMORY_SOURCE,
            content,
            pinned,
        )],
    };
    let sync = memory::MemorySync::new(&session.client);
    let response = sync.push(&request).await?;
    memory::apply_push_response(&response, &mut session.state);
    session.persist();
    let refusals = memory::refusals(&request, &response);
    if refusals.is_empty() {
        if let Some(cached) = cache
            .entries
            .iter_mut()
            .find(|cached| cached.id == entry.id)
        {
            cached.content = request.memories[0].content.clone();
            if let Some(pinned) = pinned {
                cached.pinned = pinned;
            }
            cached.updated_at = chrono::Utc::now().to_rfc3339();
        }
        if let Err(error) = save_memory_cache(&session.config_dir, &cache) {
            crate::output::print_warn(&format!("could not cache the account memory: {error}"));
        }
    }
    Ok(Some(refusals))
}

#[derive(Debug, serde::Deserialize)]
struct ImportPreview {
    #[serde(default)]
    items: Vec<ImportPreviewItem>,
}

#[derive(Debug, serde::Deserialize)]
struct ImportPreviewItem {
    content: String,
    #[serde(default)]
    duplicate: bool,
}

#[derive(Debug, Default, serde::Deserialize, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportResult {
    #[serde(default)]
    pub inserted_count: u64,
    #[serde(default)]
    pub skipped_duplicate_count: u64,
    #[serde(default)]
    pub blocked_count: u64,
    #[serde(default)]
    pub excluded_count: u64,
}

pub const MEMORY_IMPORT_PATH: &str = "/api/memory/import";

pub async fn import_memories(
    privacy: PrivacyMode,
    text: &str,
    source_name: &str,
) -> Result<Option<ImportResult>, CloudError> {
    let session = CloudSession::open(privacy)?;
    let preview: ImportPreview = session
        .client
        .post(
            MEMORY_IMPORT_PATH,
            &serde_json::json!({ "mode": "dry-run", "text": text, "sourceName": source_name }),
        )
        .await?;
    let items: Vec<String> = preview
        .items
        .into_iter()
        .filter(|item| !item.duplicate)
        .map(|item| item.content)
        .collect();
    if items.is_empty() {
        return Ok(None);
    }
    let mut total = ImportResult::default();
    for chunk in items.chunks(MEMORY_IMPORT_BATCH) {
        let result: ImportResult = session
            .client
            .post(
                MEMORY_IMPORT_PATH,
                &serde_json::json!({ "mode": "commit", "items": chunk, "sourceName": source_name }),
            )
            .await?;
        total.inserted_count += result.inserted_count;
        total.skipped_duplicate_count += result.skipped_duplicate_count;
        total.blocked_count += result.blocked_count;
        total.excluded_count += result.excluded_count;
    }
    Ok(Some(total))
}

const MEMORY_IMPORT_BATCH: usize = 500;

/// Remove a memory from the account.
pub async fn forget_memory(privacy: PrivacyMode, id_or_content: &str) -> Result<bool, CloudError> {
    let mut session = CloudSession::open(privacy)?;
    let mut cache = load_owned_memory_cache(&session.config_dir, session.client.owner());
    let Some(entry) = cache
        .entries
        .iter()
        .find(|entry| entry.id == id_or_content)
        .or_else(|| {
            cache
                .entries
                .iter()
                .find(|entry| entry.content.trim() == id_or_content.trim())
        })
        .cloned()
    else {
        return Ok(false);
    };

    let request = memory::MemoryPushRequest {
        protocol_version: memory::SYNC_PROTOCOL_VERSION,
        memories: vec![memory::delete_memory(&entry, &session.state, MEMORY_SOURCE)],
    };
    let sync = memory::MemorySync::new(&session.client);
    let response = sync.push(&request).await?;
    memory::apply_push_response(&response, &mut session.state);
    session.persist();

    if !memory::refusals(&request, &response).is_empty() {
        return Ok(false);
    }
    cache.entries.retain(|cached| cached.id != entry.id);
    if let Err(error) = save_memory_cache(&session.config_dir, &cache) {
        crate::output::print_warn(&format!("could not cache the account memory: {error}"));
    }
    Ok(true)
}

/// What the hosted store records as the origin of a memory this CLI wrote.
pub const MEMORY_SOURCE: &str = "cli";

/// Whether the account has memory turned off, as last read from the account.
pub fn account_memory_off(config_dir: &Path) -> bool {
    load_memory_cache(config_dir).account_memory_off
}

/// The account memory block for the system prompt, read from the cache so a
/// turn never blocks on the network. `refresh_memory` is what makes it current.
pub fn account_memory_context(privacy: PrivacyMode, config_dir: &Path) -> String {
    if privacy != PrivacyMode::Managed {
        return String::new();
    }
    usable_memory_cache(config_dir, signed_in_owner().as_deref())
        .map(|cache| cache.context_prompt())
        .unwrap_or_default()
}

pub fn account_memory_context_for(
    privacy: PrivacyMode,
    config_dir: &Path,
    project: Option<&str>,
) -> String {
    if privacy != PrivacyMode::Managed {
        return String::new();
    }
    usable_memory_cache(config_dir, signed_in_owner().as_deref())
        .map(|cache| cache.context_prompt_for(project))
        .unwrap_or_default()
}

fn usable_memory_cache(config_dir: &Path, owner: Option<&str>) -> Option<memory::MemoryCache> {
    let owner = owner?;
    let cache = load_memory_cache(config_dir);
    (cache.owner.as_deref() == Some(owner) && !cache.account_memory_off).then_some(cache)
}

pub async fn add_project_memory(
    privacy: PrivacyMode,
    project_id: &str,
    content: &str,
    category: Option<&str>,
) -> Result<bool, CloudError> {
    #[derive(serde::Serialize)]
    #[serde(rename_all = "camelCase")]
    struct CreateMemory<'a> {
        content: &'a str,
        #[serde(skip_serializing_if = "Option::is_none")]
        category: Option<&'a str>,
        source: &'a str,
        project_id: &'a str,
    }
    #[derive(serde::Deserialize)]
    struct Created {
        #[serde(default)]
        merged: bool,
    }
    let session = CloudSession::open(privacy)?;
    let created: Created = session
        .client
        .post(
            "/api/memory",
            &CreateMemory {
                content,
                category,
                source: MEMORY_SOURCE,
                project_id,
            },
        )
        .await?;
    Ok(created.merged)
}

pub fn project_instructions_context(
    privacy: PrivacyMode,
    config_dir: &Path,
    project_id: Option<&str>,
) -> String {
    if privacy != PrivacyMode::Managed {
        return String::new();
    }
    let Some(project_id) = project_id else {
        return String::new();
    };
    let cache = load_project_cache(config_dir);
    let Some(project) = cache
        .projects
        .iter()
        .find(|project| project.id == project_id)
    else {
        return String::new();
    };
    match project.instructions.as_deref().map(str::trim) {
        Some(instructions) if !instructions.is_empty() => {
            project_instructions_block(Some(&project.name), instructions)
        }
        _ => String::new(),
    }
}

fn project_instructions_block(name: Option<&str>, instructions: &str) -> String {
    static CLOSE: OnceLock<regex::Regex> = OnceLock::new();
    let close = CLOSE.get_or_init(|| {
        regex::Regex::new("(?i)</(project_instructions)>").expect("a constant pattern")
    });
    let name = name.map_or_else(String::new, |name| {
        format!(" project=\"{}\"", name.replace(['"', '<', '>'], ""))
    });
    let instructions = close.replace_all(instructions, "&lt;/$1&gt;");
    format!(
        "\n<project_instructions{name}>\nInstructions the user set for this account project:\n{instructions}\n</project_instructions>\n"
    )
}

pub(crate) fn workspaces_path() -> &'static str {
    conversation_contract::contract().workspaces_path.as_str()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_desktop_link_names_the_same_thread_and_its_folder() {
        assert_eq!(
            desktop_thread_link(
                "3f1d2c4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f",
                std::path::Path::new("/Users/me/My Project")
            ),
            "agiworkforce-cloud://code/local/3f1d2c4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f?folder=%2FUsers%2Fme%2FMy%20Project"
        );
    }

    #[test]
    fn memory_off_on_the_account_is_read_from_the_cache_in_any_mode() {
        let dir = tempfile::tempdir().expect("temp dir");
        assert!(!account_memory_off(dir.path()));
        let cache = memory::MemoryCache {
            account_memory_off: true,
            ..memory::MemoryCache::default()
        };
        save_memory_cache(dir.path(), &cache).expect("cache written");
        assert!(account_memory_off(dir.path()));
    }

    #[test]
    fn a_local_session_injects_no_account_memory() {
        let dir = tempfile::tempdir().expect("temp dir");
        let mut cache = memory::MemoryCache::default();
        cache.entries.push(memory::CachedMemory {
            id: "m1".to_string(),
            content: "prefers tabs".to_string(),
            category: None,
            source: None,
            pinned: false,
            updated_at: "2026-09-13T00:00:00Z".to_string(),
            source_conversation_id: None,
            source_conversation_title: None,
            project_id: None,
        });
        cache.owner = Some("account-a".to_string());
        save_memory_cache(dir.path(), &cache).expect("save");

        assert_eq!(account_memory_context(PrivacyMode::Local, dir.path()), "");
        assert_eq!(account_memory_context(PrivacyMode::Byok, dir.path()), "");
        assert!(usable_memory_cache(dir.path(), Some("account-a"))
            .expect("the owner's cache")
            .context_prompt()
            .contains("prefers tabs"));
    }

    #[test]
    fn account_memory_reaches_only_the_account_that_cached_it() {
        let dir = tempfile::tempdir().expect("temp dir");
        let mut cache = memory::MemoryCache::default().owned_by("account-a");
        cache.entries.push(memory::CachedMemory {
            id: "a1".to_string(),
            content: "account a secret".to_string(),
            category: None,
            source: None,
            pinned: false,
            updated_at: "2026-09-13T00:00:00Z".to_string(),
            source_conversation_id: None,
            source_conversation_title: None,
            project_id: None,
        });
        save_memory_cache(dir.path(), &cache).expect("save");

        assert!(usable_memory_cache(dir.path(), Some("account-b")).is_none());
        assert!(usable_memory_cache(dir.path(), None).is_none());
        assert!(load_owned_memory_cache(dir.path(), "account-b")
            .entries
            .is_empty());

        let unowned = memory::MemoryCache {
            owner: None,
            ..cache.clone()
        };
        save_memory_cache(dir.path(), &unowned).expect("save");
        assert!(
            usable_memory_cache(dir.path(), Some("account-a")).is_none(),
            "a cache with no recorded owner was read into a prompt"
        );
    }

    #[test]
    fn signing_out_removes_the_cached_account_data() {
        let dir = tempfile::tempdir().expect("temp dir");
        save_memory_cache(
            dir.path(),
            &memory::MemoryCache::default().owned_by("account-a"),
        )
        .expect("memory");
        save_project_cache(dir.path(), &projects::ProjectCache::default()).expect("projects");
        let skills_dir = skills::account_skills_dir(dir.path());
        std::fs::create_dir_all(skills_dir.join("kept")).expect("skills");
        std::fs::write(skills_dir.join(skills::ACCOUNT_SKILLS_STAMP), b"account-a").expect("stamp");

        forget_account_data(dir.path());

        assert!(!memory_cache_path(dir.path()).exists());
        assert!(!project_cache_path(dir.path()).exists());
        assert!(!skills_dir.exists());
    }

    #[test]
    fn a_missing_cache_reads_as_empty_rather_than_failing() {
        let dir = tempfile::tempdir().expect("temp dir");
        assert!(load_memory_cache(dir.path()).entries.is_empty());
        assert!(load_project_cache(dir.path()).projects.is_empty());
    }

    #[test]
    fn each_account_deletion_routes_to_the_hosted_endpoint_it_names() {
        let project = delete_project_route("a b");
        assert_eq!(project.method, Method::Delete);
        assert_eq!(project.path, "/api/projects/a%20b");

        let archive = archive_project_route("a b");
        assert_eq!(archive.method, Method::Put);
        assert_eq!(archive.path, "/api/projects/a%20b");

        let conversation = delete_conversation_route("a b");
        assert_eq!(conversation.method, Method::Delete);
        assert_eq!(conversation.path, "/api/chat/conversations/a%20b");
    }

    #[test]
    fn a_cache_round_trips_through_disk() {
        let dir = tempfile::tempdir().expect("temp dir");
        let mut cache = projects::ProjectCache::default();
        cache.projects.push(projects::CachedProject {
            id: "p1".to_string(),
            name: "Launch".to_string(),
            description: None,
            instructions: None,
            is_archived: false,
            updated_at: "2026-09-13T00:00:00Z".to_string(),
        });
        save_project_cache(dir.path(), &cache).expect("save");
        assert_eq!(load_project_cache(dir.path()), cache);
    }

    #[tokio::test]
    async fn a_request_outside_the_project_names_no_conversation_and_carries_no_instructions() {
        let project = TurnProject {
            conversation_id: Some("chat".to_string()),
            instructions: Some("Answer in French.".to_string()),
            is_required: false,
        };
        let messages = [Message::text("user", "hi")];
        let ((outside, named_after), _) = bound_to(Some(project), async {
            let outside = outside_the_project(async {
                (
                    bound_conversation(),
                    with_project_instructions(&messages).len(),
                )
            })
            .await;
            (outside, bound_conversation())
        })
        .await;
        assert_eq!(outside, (None, messages.len()));
        assert_eq!(named_after.as_deref(), Some("chat"));
    }
}
