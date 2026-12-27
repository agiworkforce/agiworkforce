//! Following a council, the way `followCouncil` in
//! `packages/client/client-runtime/src/council.ts` does for the other apps.

use std::future::Future;
use std::time::Duration;

use super::wire::{Poll, Run};
use super::{poll, CloudClient, CloudError};

const POLL: Duration = Duration::from_millis(1_500);
/// A council that is quiet is looked at less often, and a server that fails less still.
const SLOWEST_POLL: Duration = Duration::from_secs(15);
const QUIET_POLLS_PER_STEP: u32 = 10;
const MOST_FAILURES: u32 = 8;

fn wait_after(quiet: u32, failures: u32) -> Duration {
    let slower = (quiet / QUIET_POLLS_PER_STEP).max(failures).min(4);
    (POLL * 2u32.pow(slower)).min(SLOWEST_POLL)
}

/// Whether looking again could give another answer. A signed-out account, a
/// council that is not there or a build the server no longer serves cannot.
fn may_pass(error: &CloudError) -> bool {
    match error {
        CloudError::Transport(_) | CloudError::ServiceFailed(_) | CloudError::Decode(_) => true,
        CloudError::Api { status, .. } => matches!(status, 408 | 425 | 429 | 500..),
        _ => false,
    }
}

/// Looks at a council until it ends or waits for a person, and returns it as it
/// is then. Dropping this stops the looking, never the council.
pub async fn follow<W: Future<Output = ()>>(
    client: &CloudClient,
    run_id: &str,
    mut on_change: impl FnMut(&Run),
    wait: impl Fn(Duration) -> W,
) -> Result<Run, CloudError> {
    let mut revision = None;
    let mut quiet = 0;
    let mut failures = 0;
    loop {
        match poll(client, run_id, revision).await {
            Ok(Poll::Changed(run)) => {
                failures = 0;
                quiet = 0;
                revision = Some(run.revision);
                on_change(&run);
                if run.waits_or_ended() {
                    return Ok(*run);
                }
            }
            Ok(Poll::Unchanged) => {
                failures = 0;
                quiet += 1;
            }
            Err(error) => {
                failures += 1;
                if failures >= MOST_FAILURES || !may_pass(&error) {
                    return Err(error);
                }
            }
        }
        wait(wait_after(quiet, failures)).await;
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Mutex;

    use serde_json::{json, Value};

    use super::super::fixtures::{
        account, changed, ended_value, held_value, refused, working_value, RUN_ID,
    };
    use super::*;

    /// Follows without waiting, and gives the waits it asked for.
    async fn followed(client: &CloudClient) -> (Result<Run, CloudError>, Vec<u64>, Vec<Duration>) {
        let mut revisions = Vec::new();
        let waits = Mutex::new(Vec::new());
        let result = follow(
            client,
            RUN_ID,
            |run| revisions.push(run.revision),
            |time| {
                waits.lock().expect("waits").push(time);
                std::future::ready(())
            },
        )
        .await;
        (result, revisions, waits.into_inner().expect("waits"))
    }

    #[tokio::test]
    async fn each_look_sends_the_last_revision_until_the_council_ends() {
        let (client, asked) = account(|_, turn| match turn {
            1 => changed(working_value(2, "plan", &["working"])),
            2 => (200, json!({ "changed": false, "revision": 2 })),
            3 => changed(working_value(5, "respond", &["done"])),
            _ => changed(ended_value()),
        })
        .await;

        let (run, revisions, waits) = followed(&client).await;

        assert_eq!(
            run.expect("the council").outcome.as_deref(),
            Some("partial")
        );
        assert_eq!(revisions, [2, 5, 9]);
        assert_eq!(waits, [POLL; 3]);
        let asked = asked.lock().expect("notes");
        let queries: Vec<&str> = asked.iter().map(|request| request.query.as_str()).collect();
        assert_eq!(queries, ["", "since=2", "since=2", "since=5"]);
        assert!(asked
            .iter()
            .all(|request| request.path == format!("/api/council/runs/{RUN_ID}")));
    }

    #[tokio::test]
    async fn a_council_that_waits_for_a_person_is_not_looked_at_again() {
        let (client, asked) =
            account(|_, _| changed(held_value("plan_approval", "The plan is ready."))).await;

        let (run, _, waits) = followed(&client).await;

        assert_eq!(
            run.expect("the council").hold.expect("a hold").reason,
            "plan_approval"
        );
        assert!(waits.is_empty());
        assert_eq!(asked.lock().expect("notes").len(), 1);
    }

    #[tokio::test]
    async fn a_quiet_council_is_looked_at_less_often() {
        let (client, _) = account(|_, turn| match turn {
            1 => changed(working_value(2, "work", &[])),
            2..=45 => (200, json!({ "changed": false, "revision": 2 })),
            _ => changed(ended_value()),
        })
        .await;

        let (_, _, waits) = followed(&client).await;

        assert_eq!(waits[0], POLL);
        assert_eq!(waits[9], POLL);
        assert_eq!(waits[10], POLL * 2);
        assert_eq!(waits[20], POLL * 4);
        assert_eq!(waits[30], POLL * 8);
        assert_eq!(waits[44], SLOWEST_POLL);
    }

    #[tokio::test]
    async fn a_failing_server_is_asked_again_and_given_up_after_eight_failures_in_a_row() {
        let (client, asked) = account(|_, turn| match turn {
            1..=7 => refused(503, "Try again."),
            8 => changed(working_value(2, "work", &[])),
            _ => refused(503, "Try again."),
        })
        .await;

        let (run, revisions, waits) = followed(&client).await;

        assert!(matches!(run, Err(CloudError::Api { status: 503, .. })));
        assert_eq!(revisions, [2]);
        assert_eq!(asked.lock().expect("notes").len(), 16);
        assert_eq!(waits[..4], [POLL * 2, POLL * 4, POLL * 8, SLOWEST_POLL]);
    }

    #[tokio::test]
    async fn a_council_that_is_not_there_is_not_asked_for_again() {
        let (client, asked) = account(|_, _| refused(404, "Council not found")).await;

        let (run, _, _) = followed(&client).await;

        assert!(matches!(run, Err(CloudError::Api { status: 404, .. })));
        assert_eq!(asked.lock().expect("notes").len(), 1);
    }

    #[tokio::test]
    async fn words_and_fields_of_a_newer_server_are_followed() {
        let newer = |mut run: Value| {
            run["stage"] = json!("rehearse");
            run["agents"][0]["status"] = json!("dreaming");
            run["agents"][1] = json!(7);
            run["spent"] = json!("much");
            run["mood"] = json!({ "new": true });
            run
        };
        let (client, _) = account(move |_, turn| match turn {
            1 => changed(newer(working_value(2, "plan", &[]))),
            _ => changed(newer(ended_value())),
        })
        .await;

        let (run, _, _) = followed(&client).await;
        let run = run.expect("the council");

        assert_eq!(run.stage, "rehearse");
        assert_eq!(run.agents.len(), 4, "only the unreadable agent is left out");
        assert_eq!(run.spent, super::super::wire::Amount::default());
        assert_eq!(run.raw["mood"]["new"], json!(true));
    }
}
