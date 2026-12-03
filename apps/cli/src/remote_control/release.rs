//! The Remote Control release state, read from the shared contract so the CLI
//! never keeps its own copy. While the state is not `released`, every entry
//! point refuses before it signs in or reaches the network.

use anyhow::{bail, Result};

const CONTRACT: &str =
    include_str!("../../../../packages/contracts/types/src/remote-control-release.ts");

/// The first single-quoted literal assigned to `export const <name>`.
fn string_constant(source: &str, name: &str) -> Option<String> {
    let declaration = [
        format!("export const {name}:"),
        format!("export const {name} "),
    ]
    .iter()
    .find_map(|prefix| source.find(prefix.as_str()))?;
    let assigned = &source[declaration..];
    let assigned = &assigned[assigned.find('=')? + 1..];
    let start = assigned.find('\'')? + 1;
    let length = assigned[start..].find('\'')?;
    Some(assigned[start..start + length].to_string())
}

fn released_in(source: &str) -> bool {
    string_constant(source, "REMOTE_CONTROL_RELEASE_STATE").as_deref() == Some("released")
}

/// An unreadable state counts as not released, so a broken contract refuses.
pub fn released() -> bool {
    released_in(CONTRACT)
}

pub fn coming_soon_label() -> String {
    string_constant(CONTRACT, "REMOTE_CONTROL_COMING_SOON_LABEL")
        .unwrap_or_else(|| "Coming soon".to_string())
}

pub fn coming_soon_message() -> String {
    string_constant(CONTRACT, "REMOTE_CONTROL_COMING_SOON_MESSAGE")
        .unwrap_or_else(|| "Remote Control is coming soon.".to_string())
}

pub fn require_released() -> Result<()> {
    if released() {
        return Ok(());
    }
    bail!("{}", coming_soon_message())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_state_and_copy_from_the_shared_contract() {
        assert_eq!(
            string_constant(CONTRACT, "REMOTE_CONTROL_RELEASE_STATE").as_deref(),
            Some("coming_soon")
        );
        assert_eq!(
            string_constant(CONTRACT, "REMOTE_CONTROL_COMING_SOON_LABEL").as_deref(),
            Some("Coming soon")
        );
        assert_eq!(
            string_constant(CONTRACT, "REMOTE_CONTROL_COMING_SOON_MESSAGE").as_deref(),
            Some("Remote Control is coming soon.")
        );
        assert!(!released());
    }

    #[test]
    fn only_an_explicit_released_state_counts_as_released() {
        let released =
            "export const REMOTE_CONTROL_RELEASE_STATE: RemoteControlReleaseState = 'released';";
        assert!(released_in(released));
        assert!(!released_in(
            "export const REMOTE_CONTROL_RELEASE_STATES = ['released', 'coming_soon'] as const;"
        ));
        assert!(!released_in(
            "export const REMOTE_CONTROL_RELEASE_STATE = 'coming_soon';"
        ));
        assert!(!released_in("nothing here"));
    }

    #[test]
    fn refuses_with_the_shared_message_while_coming_soon() {
        let refusal = require_released().expect_err("Remote Control is not released");
        assert_eq!(refusal.to_string(), coming_soon_message());
    }
}
