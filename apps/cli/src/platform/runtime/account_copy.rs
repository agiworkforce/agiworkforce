//! What a saved session knows of its copy in the person's account.
//!
//! The account keeps one row for each turn a chat shows. This module says which
//! messages are such turns, which row stands for each, and which rows the person
//! took back on this device.
//!
//! A row is matched to a turn by what was said, never by its place: turns go
//! missing from the middle of a chat (a line that cannot be read, a message
//! deleted on the web, one with no words), and counting would then point every
//! later turn at another one's row.

use std::borrow::Cow;
use std::collections::HashSet;
use std::time::{Duration, Instant};

use agiworkforce_agent_core::context::UNTRUSTED_SUMMARY_MARKER;
use agiworkforce_protocol::developer_session::ThreadAccountStanding;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::models::{ContentBlock, Message, MessageContent};

/// How a turn stands with the account.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Standing {
    /// The account was never given it, as far as this device knows.
    New,
    /// The first release may have sent it under this id: it did not write down
    /// what the account answered.
    Unsure,
    /// The account has it, or had it and lost it there.
    Held,
}

/// One turn as the account keeps it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AccountTurn {
    pub id: String,
    pub role: String,
    pub words: String,
    pub standing: Standing,
    fingerprint: String,
    own_id: String,
}

impl AccountTurn {
    #[cfg(test)]
    pub fn for_test(id: &str, role: &str, words: &str) -> Self {
        Self {
            id: id.to_string(),
            role: role.to_string(),
            words: words.to_string(),
            standing: Standing::New,
            fingerprint: fingerprint(role, words),
            own_id: format!("own-{id}"),
        }
    }

    pub fn is_held(&self) -> bool {
        self.standing == Standing::Held
    }

    /// The account has another turn under the id the first release gave this one.
    pub fn use_own_id(&mut self) {
        self.id.clone_from(&self.own_id);
        self.standing = Standing::New;
    }
}

/// What tells one turn from another: who said it, and what the account keeps of
/// the words.
pub fn fingerprint(role: &str, words: &str) -> String {
    digest(&[role, &crate::cloud::chat::text_kept(words)])
}

/// The fingerprint of a row as the account gives it back, or `None` for one that
/// says nothing, such as a reply that was stopped before its first word.
pub fn row_fingerprint(role: &str, content: &str) -> Option<String> {
    let message = Message::text(role, content);
    said(&message).map(|(role, words)| fingerprint(role, &words))
}

/// A message as the account has it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AccountMessage {
    pub id: String,
    pub role: String,
    pub fingerprint: String,
}

fn digest(parts: &[&str]) -> String {
    let mut hasher = Sha256::new();
    for part in parts {
        hasher.update(part.len().to_le_bytes());
        hasher.update(part.as_bytes());
    }
    let hash: [u8; 32] = hasher.finalize().into();
    Uuid::from_slice(&hash[..16])
        .expect("16 bytes make a uuid")
        .simple()
        .to_string()
}

/// Who said `message` and in what words, or `None` for one that is no part of
/// the account's history: a system message, a tool result, a turn with no text.
/// The context the CLI puts in front of a prompt, the line that stands in for an
/// image once a summary took it out of the model's context, and the summary
/// itself are not words anyone said.
pub fn said(message: &Message) -> Option<(&str, Cow<'_, str>)> {
    if crate::agent::is_host_note(message) {
        return None;
    }
    let role = match message.role.as_str() {
        role @ ("user" | "assistant") => role,
        _ => return None,
    };
    let text: Cow<'_, str> = match &message.content {
        MessageContent::Text(text) => Cow::Borrowed(text),
        MessageContent::Blocks(blocks) => {
            let mut texts = blocks.iter().filter_map(|block| match block {
                ContentBlock::Text { text } if !super::session::is_image_note(text) => {
                    Some(text.as_str())
                }
                _ => None,
            });
            match (texts.next(), texts.next()) {
                (None, _) => return None,
                (Some(only), None) => Cow::Borrowed(only),
                (Some(first), Some(second)) => {
                    Cow::Owned([first, second].into_iter().chain(texts).collect())
                }
            }
        }
    };
    let words = match (role, text) {
        ("user", Cow::Borrowed(text)) => Cow::Borrowed(crate::agent::user_words(text)),
        ("user", Cow::Owned(text)) => Cow::Owned(crate::agent::user_words(&text).to_string()),
        (_, text) => text,
    };
    let nobodys = words.trim().is_empty() || words.starts_with(UNTRUSTED_SUMMARY_MARKER);
    (!nobodys).then_some((role, words))
}

/// A row the account was given for a turn of this chat.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
struct AccountRow {
    id: String,
    fingerprint: String,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    unsure: bool,
}

/// A row the person took back here. Reading the account leaves it out, or it
/// would undo the rewind.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TakenBack {
    pub id: String,
    pub fingerprint: String,
    /// The account may still have it, and is to lose it.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub pending: bool,
}

/// Where the chat is, as seen from one account.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Whereabouts {
    /// This account never said.
    Unknown,
    Shown,
    /// This account does not show it: it was deleted there, or belongs to
    /// another account or workspace.
    NotShown,
    /// The chat went on in another account, so nothing of it is sent to this one.
    Anothers,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
enum Shows {
    #[default]
    NotAsked,
    Yes,
    No,
}

/// Why the chat is not in the project it is wanted in.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
enum Because {
    /// The account showed it in another project, or someone took it out of this
    /// one.
    KeptElsewhere,
    /// The account showed it in no project any more. Someone took it out, or the
    /// project was deleted, which only the account's projects say.
    NoLonger,
    /// The account did not take the chat the last time it was sent.
    NotSaved,
    /// The project is archived, or not this account's, or was refused for a
    /// reason not known here. It may be back when it is asked for again.
    Unavailable,
    /// The project was deleted, which nothing brings back.
    Deleted,
}

/// How long a refusal is taken as said, so that a person who restores a project
/// has it back soon, and one who does not is not asked for at every request.
const REFUSAL_STANDS: Duration = Duration::from_secs(60);

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
struct Apart {
    project: String,
    because: Because,
}

/// The account the chat goes on in, and what it last said of the conversation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AccountAnswer {
    /// The account, by a digest of its owner's id: session files are shared.
    account: String,
    #[serde(default)]
    shows: Shows,
    /// The project it keeps the conversation under.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    project: Option<String>,
    /// This device put it in that project, and nobody moved it since.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    put_here: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    apart: Option<Apart>,
    /// The model's side refused the conversation although the account's history
    /// takes it, as for one of another workspace. True until it is asked for
    /// again, or the account shows it again after not showing it.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    refused: bool,
    /// When the conversation or its project was last refused in this process.
    #[serde(skip)]
    refused_at: Option<Instant>,
}

impl AccountAnswer {
    fn of(owner: &str, shows: Shows) -> Self {
        Self {
            account: digest(&[owner]),
            shows,
            project: None,
            put_here: false,
            apart: None,
            refused: false,
            refused_at: None,
        }
    }

    fn is_of(&self, owner: &str) -> bool {
        self.account == digest(&[owner])
    }

    pub fn seen_from(&self, owner: &str) -> Whereabouts {
        match (self.is_of(owner), self.shows) {
            (true, Shows::NotAsked) | (false, Shows::No) => Whereabouts::Unknown,
            (true, Shows::Yes) if !self.refused => Whereabouts::Shown,
            (true, _) => Whereabouts::NotShown,
            (false, _) => Whereabouts::Anothers,
        }
    }

    /// What of the chat does not reach the account of `owner`, or does not come
    /// from it.
    pub fn standing(&self, owner: &str) -> Option<ThreadAccountStanding> {
        match self.seen_from(owner) {
            Whereabouts::NotShown | Whereabouts::Anothers => Some(ThreadAccountStanding::NotShown),
            Whereabouts::Unknown | Whereabouts::Shown => {
                let apart = self.apart.as_ref().filter(|_| self.is_of(owner))?;
                let project_id = apart.project.clone();
                Some(match apart.because {
                    Because::KeptElsewhere | Because::NoLonger => {
                        ThreadAccountStanding::NotInProject { project_id }
                    }
                    Because::NotSaved => ThreadAccountStanding::NotSaved { project_id },
                    Because::Unavailable | Because::Deleted => {
                        ThreadAccountStanding::ProjectUnavailable { project_id }
                    }
                })
            }
        }
    }

    fn is_apart_from(&self, project: &str) -> Option<Because> {
        let apart = self.apart.as_ref();
        apart.and_then(|apart| (apart.project == project).then_some(apart.because))
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct AccountCopy {
    /// In the order the chat shows them.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    rows: Vec<AccountRow>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    taken_back: Vec<TakenBack>,
    /// The account answered for a turn of this chat at least once, so it has the
    /// conversation, even if every turn was taken back since.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    given: bool,
    /// The first release saved this chat without saying which of its messages
    /// are which rows. The account has to be read before anything is sent, or it
    /// would be given its own messages again.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    unread: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    answer: Option<AccountAnswer>,
    #[serde(skip)]
    unrecorded: bool,
}

impl AccountCopy {
    /// For a session file that says nothing about the account, as the first
    /// release wrote them.
    pub fn unrecorded() -> Self {
        Self {
            unrecorded: true,
            ..Self::default()
        }
    }

    pub fn is_unrecorded(&self) -> bool {
        self.unrecorded
    }

    /// For a file of the first release: the id it would have given each turn, its
    /// fingerprint, and whether it came from the account. The ids are guesses
    /// until the account is read, because that release counted places and places
    /// shift.
    pub(super) fn of_first_release(
        turns: impl IntoIterator<Item = (String, String, bool)>,
        opened_from_account: bool,
    ) -> Self {
        Self {
            rows: turns
                .into_iter()
                .map(|(id, fingerprint, from_account)| AccountRow {
                    id,
                    fingerprint,
                    unsure: !from_account,
                })
                .collect(),
            given: opened_from_account,
            unread: true,
            ..Self::default()
        }
    }

    pub fn is_given(&self) -> bool {
        self.given
    }

    pub fn is_unread(&self) -> bool {
        self.unread
    }

    pub fn answer(&self) -> Option<&AccountAnswer> {
        self.answer.as_ref()
    }

    pub fn seen_from(&self, owner: &str) -> Whereabouts {
        self.answer
            .as_ref()
            .map_or(Whereabouts::Unknown, |answer| answer.seen_from(owner))
    }

    fn answer_of(&self, owner: &str) -> Option<&AccountAnswer> {
        self.answer.as_ref().filter(|answer| answer.is_of(owner))
    }

    fn answer_of_mut(&mut self, owner: &str) -> Option<&mut AccountAnswer> {
        self.answer.as_mut().filter(|answer| answer.is_of(owner))
    }

    /// The chat goes on in the account of `owner` from here, even if nothing of
    /// it gets there: another account is not to be given it unasked. A chat that
    /// some account has already is not claimed, for it may be another one's.
    pub fn goes_on_in(&mut self, owner: &str) {
        if self.answer.is_none() && !self.given && !self.unread {
            self.answer = Some(AccountAnswer::of(owner, Shows::NotAsked));
        }
    }

    /// The project the account of `owner` keeps the conversation under and adds
    /// to its turns, if it is known to.
    pub fn project_kept_by(&self, owner: &str) -> Option<&str> {
        let answer = self.answer_of(owner)?;
        let project = answer.project.as_deref()?;
        let is_refused = answer.is_apart_from(project) == Some(Because::Unavailable);
        (answer.seen_from(owner) == Whereabouts::Shown && !is_refused).then_some(project)
    }

    /// Whether to ask the account of `owner` to put the conversation in
    /// `project`: not when someone put it in another one, or took it out of this
    /// one, or this one was refused.
    pub fn may_be_put_in(&self, owner: &str, project: &str) -> bool {
        self.answer_of(owner).is_none_or(|answer| {
            (answer.project.is_none() || answer.put_here)
                && matches!(
                    answer.is_apart_from(project),
                    None | Some(Because::NotSaved)
                )
        })
    }

    /// The account of `owner` took the conversation, or a message of it. It says
    /// where it keeps it only if it was told to put it in `project`.
    pub fn was_taken_by(&mut self, owner: &str, project: Option<String>) {
        let put_here = project.is_some();
        let known = self.answer_of(owner);
        let project = project.or_else(|| known.and_then(|answer| answer.project.clone()));
        self.is_shown_to(owner, project);
        if let Some(answer) = self.answer_of_mut(owner) {
            answer.put_here |= put_here;
        }
    }

    fn take_answer_of(&mut self, owner: &str) -> AccountAnswer {
        let known = self.answer.take().filter(|answer| answer.is_of(owner));
        known.unwrap_or_else(|| AccountAnswer::of(owner, Shows::NotAsked))
    }

    /// The account of `owner` has the conversation, under `project` or none.
    pub fn is_shown_to(&mut self, owner: &str, project: Option<String>) {
        let known = self.take_answer_of(owner);
        let stayed = known.project == project;
        let because = match project {
            Some(_) => Because::KeptElsewhere,
            None => Because::NoLonger,
        };
        let left = known.project.filter(|_| !stayed);
        self.answer = Some(AccountAnswer {
            shows: Shows::Yes,
            project,
            put_here: known.put_here && stayed,
            apart: left
                .map(|project| Apart { project, because })
                .or(known.apart),
            refused: known.refused && known.shows != Shows::No,
            ..known
        });
    }

    /// The account of `owner` does not show the conversation. Where it kept it
    /// still stands: it may show it again, as after a switch to another
    /// workspace and back, without having changed anything.
    pub fn is_not_shown_to(&mut self, owner: &str) {
        let known = self.take_answer_of(owner);
        self.answer = Some(AccountAnswer {
            shows: Shows::No,
            apart: known
                .apart
                .filter(|apart| !matches!(apart.because, Because::NotSaved | Because::Unavailable)),
            refused: false,
            ..known
        });
    }

    /// The account of `owner` answered for a chat that is wanted in `project`.
    pub fn was_asked_for(&mut self, owner: &str, project: Option<&str>) {
        self.keep_apart(owner, project, true);
    }

    /// The account of `owner` did not take a chat that is wanted in `project`.
    pub fn was_not_saved(&mut self, owner: &str, project: Option<&str>) {
        self.keep_apart(owner, project, false);
    }

    /// The account of `owner` has no such project to work with. Nothing to say
    /// for an account that does not show the chat: it may be another workspace.
    pub fn has_no_project(&mut self, owner: &str, project: &str) {
        let answer = self.answer_of_mut(owner);
        if let Some(answer) = answer.filter(|answer| answer.shows != Shows::No) {
            answer.refused_at = Some(Instant::now());
            answer.apart = Some(Apart {
                project: project.to_string(),
                because: Because::Unavailable,
            });
        }
    }

    /// Whether the chat left `project` for a reason the account has not said.
    pub fn is_no_longer_in(&self, owner: &str, project: &str) -> bool {
        self.answer_of(owner)
            .is_some_and(|answer| answer.is_apart_from(project) == Some(Because::NoLonger))
    }

    /// Why the chat is no longer in its project: that was deleted, or someone
    /// took the chat out.
    pub fn left_because(&mut self, owner: &str, deleted: bool) {
        let answer = self.answer_of_mut(owner);
        if let Some(apart) = answer.and_then(|answer| answer.apart.as_mut()) {
            apart.because = if deleted {
                Because::Deleted
            } else {
                Because::KeptElsewhere
            };
        }
    }

    /// Only an account that showed the chat elsewhere keeps it elsewhere, and
    /// one that does not show it has said nothing of its projects.
    fn keep_apart(&mut self, owner: &str, project: Option<&str>, taken: bool) {
        let answer = self.answer_of_mut(owner);
        let Some((answer, project)) = answer
            .filter(|answer| answer.shows != Shows::No)
            .zip(project)
        else {
            return;
        };
        let is_there = answer.project.as_deref() == Some(project);
        let because = match answer.is_apart_from(project) {
            Some(Because::Unavailable) => Some(Because::Unavailable),
            _ if is_there => None,
            Some(because) if because != Because::NotSaved => Some(because),
            _ if taken && answer.project.is_some() && !answer.put_here => {
                Some(Because::KeptElsewhere)
            }
            _ => Some(Because::NotSaved),
        };
        answer.apart = because.map(|because| Apart {
            project: project.to_string(),
            because,
        });
    }

    /// The model's side refuses the conversation as one it does not know.
    pub fn was_refused(&mut self) {
        if let Some(answer) = &mut self.answer {
            answer.refused = true;
            answer.refused_at = Some(Instant::now());
        }
    }

    /// The chat was opened again, so what was refused before is worth asking
    /// for: the person may have restored the project.
    pub fn was_opened_again(&mut self) {
        if let Some(answer) = &mut self.answer {
            answer.refused = false;
            answer.apart = answer
                .apart
                .take()
                .filter(|apart| apart.because != Because::Unavailable);
        }
    }

    /// The chat goes on at `now`, which is as good as opening it again once a
    /// refusal is old.
    pub fn goes_on_at(&mut self, now: Instant) {
        let refused_at = self.answer.as_ref().and_then(|answer| answer.refused_at);
        if refused_at.is_none_or(|at| now.duration_since(at) >= REFUSAL_STANDS) {
            self.was_opened_again();
        }
    }

    /// Whether the person took the account's row `id` back while it said this.
    /// One that was changed in the account since is not what they took back.
    pub fn is_taken_back(&self, id: &str, fingerprint: &str) -> bool {
        self.taken_back
            .iter()
            .any(|row| row.id == id && row.fingerprint == fingerprint)
    }

    /// Rows the person took back that the account may still have.
    pub fn pending(&self) -> Vec<TakenBack> {
        self.taken_back
            .iter()
            .filter(|row| row.pending)
            .cloned()
            .collect()
    }

    /// The chat's turns, each under the id the account has it by or will be
    /// given it by.
    ///
    /// A new turn is named after what was said up to it. A push whose answer was
    /// lost then names the same rows when it is sent again, and two programs
    /// that go on with one chat at the same time name different turns
    /// differently.
    pub fn turns(
        &self,
        conversation_id: &str,
        said: impl IntoIterator<Item = (String, String)>,
    ) -> Vec<AccountTurn> {
        let mut so_far = String::new();
        let mut turns: Vec<AccountTurn> = said
            .into_iter()
            .map(|(role, words)| {
                let fingerprint = fingerprint(&role, &words);
                so_far = digest(&[&so_far, &fingerprint]);
                let own_id = self.unused_id(conversation_id, &so_far);
                AccountTurn {
                    id: own_id.clone(),
                    role,
                    words,
                    standing: Standing::New,
                    fingerprint,
                    own_id,
                }
            })
            .collect();
        let rows = same_turns(
            &fingerprints(&turns, |turn| &turn.fingerprint),
            &fingerprints(&self.rows, |row| &row.fingerprint),
        );
        for (turn, row) in turns.iter_mut().zip(rows) {
            if let Some(row) = row.map(|row| &self.rows[row]) {
                turn.id.clone_from(&row.id);
                turn.standing = if row.unsure {
                    Standing::Unsure
                } else {
                    Standing::Held
                };
            }
        }
        turns
    }

    /// The same words said again after a rewind need another name than the row
    /// that is being removed.
    fn unused_id(&self, conversation_id: &str, so_far: &str) -> String {
        (0u32..)
            .map(|again| crate::cloud::chat::turn_id_for(conversation_id, so_far, again))
            .find(|id| !self.taken_back.iter().any(|row| row.id == *id))
            .expect("some name is unused")
    }

    /// Remember what the account answered for the chat's turns.
    pub fn record(&mut self, turns: &[AccountTurn]) {
        self.rows = turns
            .iter()
            .filter(|turn| turn.standing != Standing::New)
            .map(|turn| AccountRow {
                id: turn.id.clone(),
                fingerprint: turn.fingerprint.clone(),
                unsure: turn.standing == Standing::Unsure,
            })
            .collect();
        self.given |= turns.iter().any(AccountTurn::is_held);
    }

    /// The chat shows exactly what the account has.
    pub fn adopt(&mut self, rows: Vec<AccountMessage>) {
        self.rows = rows
            .into_iter()
            .map(|row| AccountRow {
                id: row.id,
                fingerprint: row.fingerprint,
                unsure: false,
            })
            .collect();
        self.given = true;
        self.unread = false;
    }

    /// Learn which messages of the `account`, in their order, stand for the turns of a chat the first release saved, and for those taken
    /// back since. Answers how many of the turns the account does not have and is
    /// not given.
    ///
    /// A turn said since then is in no row yet, whatever it says. One that is not
    /// in the account while a later one is was deleted there, or refused, and is
    /// not sent again: it would be shown after everything that followed it.
    /// Neither is one that came from the account, unless the person rewound the
    /// chat in the first release: what was said after that got the places, and so
    /// the ids, of what it replaced, which the account still has.
    pub fn learn(&mut self, turns: &mut [AccountTurn], account: &[AccountMessage]) -> usize {
        let there: Vec<&AccountMessage> = account
            .iter()
            .filter(|row| !self.is_taken_back(&row.id, &row.fingerprint))
            .collect();
        let taken: HashSet<&str> = account.iter().map(|row| row.id.as_str()).collect();
        let mut saved: Vec<&mut AccountTurn> = turns
            .iter_mut()
            .filter(|turn| turn.standing != Standing::New)
            .collect();
        let rows = same_turns(
            &fingerprints(&saved, |turn| &turn.fingerprint),
            &fingerprints(&there, |row| &row.fingerprint),
        );
        let last = rows.iter().rposition(Option::is_some);
        let after = rows.iter().flatten().max().map_or(0, |row| row + 1);
        // A rewind goes to before something the person said, and that is what
        // comes next too. A reply with other words was changed in the account.
        let replaced = saved.iter().enumerate().position(|(index, turn)| {
            last.is_none_or(|last| index > last)
                && turn.role == "user"
                && there[after..]
                    .iter()
                    .any(|row| row.role == "user" && row.id == turn.id)
        });
        let mut missing = 0;
        for (index, (turn, row)) in saved.iter_mut().zip(&rows).enumerate() {
            if replaced.is_some_and(|replaced| index >= replaced) {
                turn.use_own_id();
                continue;
            }
            let held = turn.is_held() || last.is_some_and(|last| index <= last);
            if let Some(row) = row {
                turn.id.clone_from(&there[*row].id);
            } else {
                missing += usize::from(held);
                // The account has other words under the id this was guessed to
                // have, and sent under it, this would be written over them.
                if taken.contains(turn.id.as_str()) {
                    turn.use_own_id();
                }
            }
            if held {
                turn.standing = Standing::Held;
            }
        }

        // What was taken back came after all that is left, so it is looked for
        // there, and only among rows that stand for nothing else.
        let (mut misnamed, rest): (Vec<&mut TakenBack>, Vec<&AccountMessage>) = (
            self.taken_back
                .iter_mut()
                .filter(|row| {
                    row.pending
                        && !account
                            .iter()
                            .any(|had| row.id == had.id && row.fingerprint == had.fingerprint)
                })
                .collect(),
            there[after..].to_vec(),
        );
        let found = same_turns(
            &fingerprints(&misnamed, |row| &row.fingerprint),
            &fingerprints(&rest, |row| &row.fingerprint),
        );
        for (row, found) in misnamed.iter_mut().zip(found) {
            if let Some(found) = found {
                row.id.clone_from(&rest[found].id);
            }
        }
        self.unread = false;
        missing
    }

    /// Forget the rows of turns the chat no longer shows, such as one whose line
    /// in the file could not be read, before the same is said again and taken
    /// for it.
    pub(super) fn keep_only(&mut self, turns: &[AccountTurn]) {
        let shown: HashSet<&str> = turns.iter().map(|turn| turn.id.as_str()).collect();
        self.rows.retain(|row| shown.contains(row.id.as_str()));
    }

    /// The person took `turns` out of the chat, so the account is to lose them.
    pub(super) fn take_back(&mut self, turns: &[AccountTurn]) {
        self.leave_out(turns, true);
    }

    /// `turns` left this chat without the person taking them back: the account
    /// keeps them, and reading it does not bring them here again.
    pub fn let_go(&mut self, turns: &[AccountTurn]) {
        self.leave_out(turns, false);
    }

    fn leave_out(&mut self, turns: &[AccountTurn], pending: bool) {
        let out: HashSet<&str> = turns.iter().map(|turn| turn.id.as_str()).collect();
        self.rows.retain(|row| !out.contains(row.id.as_str()));
        for turn in turns {
            if !self.taken_back.iter().any(|row| row.id == turn.id) {
                self.taken_back.push(TakenBack {
                    id: turn.id.clone(),
                    fingerprint: turn.fingerprint.clone(),
                    pending,
                });
            }
        }
    }

    /// The account answered for `rows`: they are gone, or it is keeping them.
    pub fn settle(&mut self, rows: &[String]) {
        for row in &mut self.taken_back {
            if rows.contains(&row.id) {
                row.pending = false;
            }
        }
    }
}

/// The id of each message of `context` the first release sends, in its order, up
/// to the first the account does not have. It sends a summary like any other
/// message, so that gets an id no turn has.
pub(super) fn ids_for_first_release(
    conversation_id: &str,
    turns: &[AccountTurn],
    context: &[Message],
) -> Vec<String> {
    let sent: Vec<String> = context
        .iter()
        .filter_map(|message| {
            let text = message.text_content();
            let words = match message.role.as_str() {
                "user" => crate::agent::user_words(&text),
                "assistant" => &text,
                _ => return None,
            };
            (!words.trim().is_empty()).then(|| match said(message) {
                Some((role, words)) => fingerprint(role, &words),
                None => fingerprint(&message.role, words),
            })
        })
        .collect();
    let rows = same_turns(
        &fingerprints(&sent, |said| said),
        &fingerprints(turns, |turn| &turn.fingerprint),
    );
    sent.iter()
        .zip(rows)
        .map_while(|(said, row)| match row.map(|row| &turns[row]) {
            Some(turn) => turn.is_held().then(|| turn.id.clone()),
            None => Some(crate::cloud::chat::turn_id_for(conversation_id, said, 0)),
        })
        .collect()
}

/// How many of `turns`, from the first, `others` have in the same words. Those
/// are fingerprints.
pub fn shared<'a>(turns: &[AccountTurn], others: impl IntoIterator<Item = &'a String>) -> usize {
    turns
        .iter()
        .zip(others)
        .take_while(|(turn, other)| turn.fingerprint == **other)
        .count()
}

fn fingerprints<T>(items: &[T], fingerprint: impl Fn(&T) -> &String) -> Vec<&str> {
    items
        .iter()
        .map(|item| fingerprint(item).as_str())
        .collect()
}

/// Past this many comparisons two sequences are matched in one pass instead.
const MOST_COMPARISONS: usize = 16_000_000;

/// For each of `ours`, the one of `theirs` that says the same, so that as many as
/// possible are matched with both in order. Where the same was said more than
/// once, the latest is taken: what goes missing from a chat is its oldest part.
fn same_turns(ours: &[&str], theirs: &[&str]) -> Vec<Option<usize>> {
    let both = ours.len().min(theirs.len());
    if ours[..both] == theirs[..both] {
        return (0..ours.len())
            .map(|index| (index < both).then_some(index))
            .collect();
    }
    let mut matched = vec![None; ours.len()];
    let tail = ours
        .iter()
        .rev()
        .zip(theirs.iter().rev())
        .take_while(|(a, b)| a == b)
        .count();
    for back in 1..=tail {
        matched[ours.len() - back] = Some(theirs.len() - back);
    }
    let (ours, theirs) = (&ours[..ours.len() - tail], &theirs[..theirs.len() - tail]);

    let width = theirs.len() + 1;
    if ours.len().saturating_mul(width) > MOST_COMPARISONS {
        let mut from = 0;
        for (index, said) in ours.iter().enumerate() {
            if let Some(ahead) = theirs[from..].iter().position(|other| other == said) {
                matched[index] = Some(from + ahead);
                from += ahead + 1;
            }
        }
        return matched;
    }
    let mut longest = vec![0u32; (ours.len() + 1) * width];
    for (i, said) in ours.iter().enumerate() {
        for (j, other) in theirs.iter().enumerate() {
            longest[(i + 1) * width + j + 1] = if said == other {
                longest[i * width + j] + 1
            } else {
                longest[i * width + j + 1].max(longest[(i + 1) * width + j])
            };
        }
    }
    let (mut i, mut j) = (ours.len(), theirs.len());
    while i > 0 && j > 0 {
        if ours[i - 1] == theirs[j - 1] {
            i -= 1;
            j -= 1;
            matched[i] = Some(j);
        } else if longest[(i - 1) * width + j] >= longest[i * width + j - 1] {
            i -= 1;
        } else {
            j -= 1;
        }
    }
    matched
}

#[cfg(test)]
mod tests {
    use super::*;

    fn say(words: &[&str]) -> Vec<(String, String)> {
        words
            .iter()
            .enumerate()
            .map(|(index, words)| {
                let role = if index % 2 == 0 { "user" } else { "assistant" };
                (role.to_string(), words.to_string())
            })
            .collect()
    }

    /// The account's rows for `words`, named `name-0` and on.
    fn message(id: &str, role: &str, words: &str) -> AccountMessage {
        AccountMessage {
            id: id.to_string(),
            role: role.to_string(),
            fingerprint: fingerprint(role, words),
        }
    }

    fn account(name: &str, words: &[&str]) -> Vec<AccountMessage> {
        say(words)
            .iter()
            .enumerate()
            .map(|(index, (role, words))| message(&format!("{name}-{index}"), role, words))
            .collect()
    }

    fn held(copy: &mut AccountCopy, words: &[&str]) -> Vec<String> {
        let mut turns = copy.turns("chat", say(words));
        for turn in &mut turns {
            turn.standing = Standing::Held;
        }
        copy.record(&turns);
        ids(&turns)
    }

    fn ids(turns: &[AccountTurn]) -> Vec<String> {
        turns.iter().map(|turn| turn.id.clone()).collect()
    }

    fn standing(turns: &[AccountTurn]) -> Vec<Standing> {
        turns.iter().map(|turn| turn.standing).collect()
    }

    #[test]
    fn a_turn_keeps_its_row_whatever_is_missing_around_it() {
        let mut copy = AccountCopy::default();
        let all = held(&mut copy, &["q1", "a1", "q2", "a2", "q3", "a3"]);
        for missing in 0..6 {
            let mut said = say(&["q1", "a1", "q2", "a2", "q3", "a3"]);
            said.remove(missing);
            said.push(("user".to_string(), "new".to_string()));
            let turns = copy.turns("chat", said);
            let mut left = all.clone();
            left.remove(missing);
            assert_eq!(ids(&turns)[..5], left, "without turn {missing}");
            assert_eq!(turns[5].standing, Standing::New);
            assert!(!all.contains(&turns[5].id));
        }
    }

    #[test]
    fn what_is_left_of_a_chat_that_lost_its_beginning_is_its_end() {
        let mut copy = AccountCopy::default();
        let all = held(&mut copy, &["yes", "ok", "yes", "done"]);
        let turns = copy.turns("chat", say(&["yes", "done"]));
        assert_eq!(ids(&turns), all[2..]);
        let turns = copy.turns("chat", say(&["yes", "done", "yes"]));
        assert_eq!(ids(&turns)[..2], all[2..]);
        assert_eq!(
            turns[2].standing,
            Standing::New,
            "said for the first time now"
        );
    }

    #[test]
    fn two_programs_that_go_on_at_once_never_share_a_name() {
        let mut copy = AccountCopy::default();
        held(&mut copy, &["q1", "a1"]);
        let editor = ids(&copy.turns("chat", say(&["q1", "a1", "from the editor", "its answer"])));
        let mut both = say(&["q1", "a1", "from the editor"]);
        both.push(("user".to_string(), "from the terminal".to_string()));
        let terminal = ids(&copy.turns("chat", both));
        assert_eq!(
            editor[2], terminal[2],
            "the same turn, sent twice, is one row"
        );
        assert_ne!(editor[3], terminal[3]);
    }

    #[test]
    fn the_same_words_said_again_after_a_rewind_are_another_row() {
        let mut copy = AccountCopy::default();
        let first = held(&mut copy, &["q1", "a1", "q2", "a2"]);
        for _ in 0..3 {
            let turns = copy.turns("chat", say(&["q1", "a1", "q2", "a2"]));
            assert_eq!(standing(&turns)[..2], [Standing::Held; 2]);
            copy.take_back(&turns[2..]);
            let again = copy.turns("chat", say(&["q1", "a1", "q2", "a2"]));
            assert_eq!(ids(&again)[..2], first[..2]);
            assert_eq!(standing(&again)[2..], [Standing::New; 2]);
            for turn in &again[2..] {
                assert!(!copy.taken_back.iter().any(|row| row.id == turn.id));
            }
        }
        assert_eq!(copy.pending().len(), 6);
    }

    #[test]
    fn a_chat_is_the_accounts_only_once_the_account_answered_for_it() {
        let mut copy = AccountCopy::default();
        let turns = copy.turns("chat", say(&["never sent"]));
        copy.take_back(&turns);
        assert!(!copy.is_given(), "a rewind says nothing about the account");

        held(&mut copy, &["sent"]);
        let turns = copy.turns("chat", say(&["sent"]));
        copy.take_back(&turns);
        copy.record(&[]);
        assert!(
            copy.is_given(),
            "nothing is left, and the account has the chat"
        );
    }

    #[test]
    fn turns_let_go_stay_in_the_account_and_out_of_the_chat() {
        let mut copy = AccountCopy::default();
        held(&mut copy, &["q1", "a1", "mine", "answer"]);
        let turns = copy.turns("chat", say(&["q1", "a1", "mine", "answer"]));
        copy.let_go(&turns[2..]);
        assert!(copy.pending().is_empty());
        let mine = &turns[2];
        assert!(copy.is_taken_back(&mine.id, &mine.fingerprint));
        assert!(
            !copy.is_taken_back(&mine.id, "changed in the account since"),
            "words the person did not take back"
        );
    }

    fn first_release(words: &[&str]) -> AccountCopy {
        first_release_from_web(words, 0)
    }

    /// The first `from_web` of `words` came with the chat from the account.
    fn first_release_from_web(words: &[&str], from_web: usize) -> AccountCopy {
        let turns = account("guess", words)
            .into_iter()
            .enumerate()
            .map(|(index, row)| (row.id, row.fingerprint, index < from_web));
        AccountCopy::of_first_release(turns, true)
    }

    #[test]
    fn a_message_from_the_account_that_it_lost_is_not_new_to_it() {
        let said = ["q1", "a1", "q2", "mine"];
        let mut copy = first_release_from_web(&said, 3);
        let mut turns = copy.turns("chat", say(&said));
        // The place the first release counted for "a1" is another row's by now.
        let there = [
            message("web-0", "user", "q1"),
            message("guess-2", "assistant", "other"),
        ];
        assert_eq!(copy.learn(&mut turns, &there), 2);
        assert_eq!(
            standing(&turns),
            [
                Standing::Held,
                Standing::Held,
                Standing::Held,
                Standing::Unsure
            ]
        );
    }

    #[test]
    fn the_accounts_ids_are_learned_by_what_was_said() {
        let said = ["q1", "gone", "q2", "a2", "not sent"];
        let mut copy = first_release(&said);
        let mut turns = copy.turns("chat", say(&said));
        assert_eq!(standing(&turns), [Standing::Unsure; 5]);

        let mut there = account("web", &said[..4]);
        there.remove(1);
        assert_eq!(copy.learn(&mut turns, &there), 1);
        assert_eq!(
            ids(&turns),
            ["web-0", "guess-1", "web-2", "web-3", "guess-4"]
        );
        assert_eq!(
            standing(&turns)[..4],
            [Standing::Held; 4],
            "deleted there is not new here"
        );
        assert_eq!(standing(&turns)[4], Standing::Unsure);
        assert!(!copy.is_unread());
    }

    #[test]
    fn a_guessed_id_that_is_another_turns_row_is_given_up() {
        let said = ["q1", "a1", "q2", "new"];
        let mut copy = first_release(&said);
        let mut turns = copy.turns("chat", say(&said));
        let mut there = account("guess", &["q1", "q2"]);
        there[1] = message("guess-1", "user", "q2");
        there.push(message("guess-3", "user", "someone else's"));
        copy.learn(&mut turns, &there);
        assert_eq!(ids(&turns)[2], "guess-1");
        assert!(!ids(&turns)[1].starts_with("guess"));
        assert_eq!(standing(&turns)[..3], [Standing::Held; 3]);
        assert!(
            !ids(&turns)[3].starts_with("guess"),
            "sent under it, this would be written over someone else's words"
        );
        assert_eq!(standing(&turns)[3], Standing::New);
    }

    #[test]
    fn what_was_taken_back_before_the_account_was_read_is_found_in_it() {
        let said = ["yes", "ok", "yes", "ok"];
        let mut copy = first_release(&said);
        let turns = copy.turns("chat", say(&said));
        copy.take_back(&turns[2..]);
        let mut turns = copy.turns("chat", say(&said[..2]));

        copy.learn(&mut turns, &account("web", &said));

        assert_eq!(ids(&turns), ["web-0", "web-1"]);
        let pending: Vec<String> = copy.pending().into_iter().map(|row| row.id).collect();
        assert_eq!(pending, ["web-2", "web-3"]);
    }

    #[test]
    fn a_very_long_chat_with_a_line_missing_is_still_matched() {
        let words: Vec<String> = (0..5_000).map(|index| format!("said {index}")).collect();
        let theirs: Vec<&str> = words.iter().map(String::as_str).collect();
        let mut ours = theirs.clone();
        ours.remove(1);
        ours.push("new");
        let matched = same_turns(&ours, &theirs);
        assert_eq!(matched[..2], [Some(0), Some(2)]);
        assert_eq!(matched[4_998..], [Some(4_999), None]);
    }

    #[test]
    fn a_refused_project_is_asked_for_again_once_the_refusal_is_old() {
        let mut copy = AccountCopy::default();
        copy.is_shown_to("me", Some("work".to_string()));
        copy.has_no_project("me", "work");
        let refused = Instant::now();
        assert_eq!(copy.project_kept_by("me"), None);
        copy.goes_on_at(refused + REFUSAL_STANDS / 2);
        assert_eq!(copy.project_kept_by("me"), None);
        copy.goes_on_at(refused + REFUSAL_STANDS);
        assert_eq!(copy.project_kept_by("me"), Some("work"));

        copy.was_refused();
        assert_eq!(copy.project_kept_by("me"), None);
        copy.goes_on_at(Instant::now() + REFUSAL_STANDS);
        assert_eq!(copy.project_kept_by("me"), Some("work"));
    }

    #[test]
    fn an_account_that_showed_the_chat_nowhere_else_does_not_keep_it_elsewhere() {
        let standing = |copy: &AccountCopy| copy.answer().unwrap().standing("me");
        let mut copy = AccountCopy::default();
        copy.is_shown_to("me", None);
        copy.was_asked_for("me", Some("work"));
        assert_eq!(
            standing(&copy),
            Some(ThreadAccountStanding::NotSaved {
                project_id: "work".to_string()
            })
        );
        assert!(copy.may_be_put_in("me", "work"));

        copy.is_not_shown_to("me");
        copy.was_asked_for("me", Some("work"));
        copy.is_shown_to("me", None);
        assert_eq!(standing(&copy), None);

        copy.is_shown_to("me", Some("home".to_string()));
        copy.was_asked_for("me", Some("work"));
        assert_eq!(
            standing(&copy),
            Some(ThreadAccountStanding::NotInProject {
                project_id: "work".to_string()
            })
        );
        assert!(!copy.may_be_put_in("me", "work"));
    }

    #[test]
    fn a_chat_this_device_filed_is_offered_again_after_a_lost_race() {
        let mut copy = AccountCopy::default();
        copy.was_taken_by("me", Some("work".to_string()));
        copy.was_asked_for("me", Some("home"));

        assert_eq!(
            copy.answer().unwrap().standing("me"),
            Some(ThreadAccountStanding::NotSaved {
                project_id: "home".to_string()
            })
        );
        assert!(copy.may_be_put_in("me", "home"));
    }
}
