//! What a saved session knows of its copy in the person's account.
//!
//! The account keeps one row for each turn a chat shows. This module says which
//! messages are such turns, what each row is called, and which rows the person
//! took back on this device.

use std::borrow::Cow;

use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::models::{ContentBlock, Message, MessageContent};

/// One turn as the account keeps it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AccountTurn {
    pub id: String,
    pub role: String,
    pub words: String,
}

/// Who said `message` and in what words, or `None` for one that is no part of
/// the account's history: a system message, a tool result, a turn with no text.
/// The context the CLI puts in front of a prompt, and the line that stands in
/// for an image once a summary took it out of the model's context, are not
/// words anyone said.
pub fn said(message: &Message) -> Option<(&str, Cow<'_, str>)> {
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
    (!words.trim().is_empty()).then_some((role, words))
}

/// New rows from turn `from` on are named with `seed`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
struct RowSeed {
    from: usize,
    seed: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct AccountCopy {
    /// Rows the person took back here. Reading the account leaves them out, or
    /// it would undo the rewind.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub taken_back: Vec<String>,
    /// Those of `taken_back` the account may still have.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub to_remove: Vec<String>,
    /// A row is named by its place in the chat, so the turn that takes a
    /// removed one's place needs another name, or it would be read as removed.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    seeds: Vec<RowSeed>,
}

impl AccountCopy {
    pub fn is_empty(&self) -> bool {
        self == &Self::default()
    }

    /// The seed that names the row of turn `ordinal`, when a cut came before it.
    pub fn seed_for(&self, ordinal: usize) -> Option<&str> {
        self.seeds
            .iter()
            .rev()
            .find(|seed| seed.from <= ordinal)
            .map(|seed| seed.seed.as_str())
    }

    /// Turns from `from` on get names no turn here has had.
    pub(super) fn rename_from(&mut self, from: usize) {
        self.seeds.retain(|seed| seed.from < from);
        self.seeds.push(RowSeed {
            from,
            seed: Uuid::new_v4().to_string(),
        });
    }

    pub(super) fn take_back(&mut self, rows: impl IntoIterator<Item = String>) {
        for row in rows {
            if !self.taken_back.contains(&row) {
                self.taken_back.push(row.clone());
                self.to_remove.push(row);
            }
        }
    }

    /// The account answered for `rows`: they are gone, or it is keeping them.
    pub fn settle(&mut self, rows: &[String]) {
        self.to_remove.retain(|row| !rows.contains(row));
    }
}
