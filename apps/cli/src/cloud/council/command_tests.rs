use serde_json::json;

use super::super::fixtures::{
    account, changed, ended, ended_value, held, held_value, overview, refused, with, working_value,
    RUN_ID,
};
use super::*;

fn acted(run: Value) -> (u16, Value) {
    (200, json!({ "run": run }))
}

#[tokio::test]
async fn a_start_opens_a_chat_and_asks_with_fresh_ids() {
    let (client, asked) = account(|request, _| match request.path.as_str() {
        "/api/chat/conversations" => (201, conversation(&request.body["id"])),
        _ => (201, json!({ "run": working_value(1, "plan", &[]) })),
    })
    .await;
    let config = overview().presets[0].config.clone();

    let run = start(&client, "Which one?", Some(&config))
        .await
        .expect("a council");

    assert_eq!(run.id, RUN_ID);
    let asked = asked.lock().expect("notes");
    assert_eq!(asked.len(), 2);
    let sent = &asked[1].body;
    assert_eq!(asked[1].path, "/api/council/runs");
    assert_eq!(sent["conversationId"], asked[0].body["id"]);
    assert_eq!(sent["objective"], "Which one?");
    assert_eq!(sent["surface"], "cli");
    assert_eq!(sent["config"], config);
    let mut ids: Vec<&str> = [
        "requestId",
        "conversationId",
        "userMessageId",
        "assistantMessageId",
    ]
    .iter()
    .map(|key| sent[key].as_str().expect("an id"))
    .collect();
    assert!(ids.iter().all(|id| uuid::Uuid::parse_str(id).is_ok()));
    ids.sort_unstable();
    ids.dedup();
    assert_eq!(ids.len(), 4);
}

fn conversation(id: &Value) -> Value {
    json!({ "conversation": {
        "id": id, "title": "New chat", "model": null, "archived": false, "pinned": false,
        "updated_at": "2026-12-26T09:00:00.000Z",
    } })
}

#[tokio::test]
async fn a_start_whose_answer_was_lost_is_asked_again_under_the_same_id() {
    let (client, asked) = account(|request, turn| match (request.path.as_str(), turn) {
        ("/api/chat/conversations", _) => (201, conversation(&request.body["id"])),
        (_, 2) => refused(502, "Bad gateway"),
        _ => (201, json!({ "run": working_value(1, "plan", &[]) })),
    })
    .await;

    start(&client, "Which one?", None).await.expect("a council");

    let asked = asked.lock().expect("notes");
    assert_eq!(asked.len(), 3);
    assert_eq!(asked[1].body, asked[2].body);
    assert!(
        asked[1].body.get("config").is_none(),
        "the default is absent"
    );
}

#[tokio::test]
async fn a_refused_start_is_not_asked_again() {
    let (client, asked) = account(|request, _| match request.path.as_str() {
        "/api/chat/conversations" => (201, conversation(&request.body["id"])),
        _ => refused(409, "A council is already working in this chat."),
    })
    .await;

    let error = start(&client, "Which one?", None)
        .await
        .expect_err("refused");

    assert!(error.to_string().contains("already working"), "{error}");
    assert_eq!(asked.lock().expect("notes").len(), 2);
}

#[tokio::test]
async fn leaving_does_not_stop_the_council() {
    let (client, asked) = account(|_, _| changed(working_value(1, "plan", &["working"]))).await;

    let code = watch(&client, RUN_ID, StructuredOutput::Text, async {
        tokio::time::sleep(std::time::Duration::from_millis(300)).await;
    })
    .await
    .expect("followed");

    assert_eq!(code, INTERRUPTED);
    assert!(asked
        .lock()
        .expect("notes")
        .iter()
        .all(|request| !request.path.ends_with("/actions")));
}

#[test]
fn the_exit_code_says_whether_there_is_an_answer() {
    let with_outcome = |outcome: Value| {
        Run::read(with(ended_value(), json!({ "outcome": outcome }))).expect("run")
    };
    assert_eq!(exit_code(&ended()), 0);
    assert_eq!(exit_code(&with_outcome(json!("completed"))), 0);
    assert_eq!(exit_code(&with_outcome(json!("failed"))), 1);
    assert_eq!(exit_code(&with_outcome(json!("cancelled"))), 1);
    assert_eq!(exit_code(&with_outcome(json!("adjourned"))), 0);
    assert_eq!(exit_code(&held("usage_limit", "Wait.")), 75);
}

#[tokio::test]
async fn resuming_a_council_at_its_limit_needs_a_new_one_in_its_own_unit() {
    let (client, asked) = account(|request, _| {
        if request.path.ends_with("/actions") {
            acted(working_value(5, "work", &[]))
        } else {
            changed(held_value("spend_limit", "The council reached its limit."))
        }
    })
    .await;

    let without = resume(&client, RUN_ID, None).await.expect_err("held");
    assert!(without.to_string().contains("--limit 45"), "{without}");
    let over = resume(&client, RUN_ID, Some(140.0))
        .await
        .expect_err("over");
    assert!(over.to_string().contains("1 to 100"), "{over}");
    assert_eq!(asked.lock().expect("notes").len(), 2, "nothing was sent");

    resume(&client, RUN_ID, Some(45.0)).await.expect("resumed");
    let asked = asked.lock().expect("notes");
    assert_eq!(
        asked.last().expect("an action").body,
        json!({ "action": "set_limit", "spend": { "unit": "plan_percent", "value": 45.0 } })
    );
}

#[tokio::test]
async fn resuming_a_plan_that_waits_names_the_command_that_approves_it() {
    let (client, asked) =
        account(|_, _| changed(held_value("plan_approval", "The plan is ready."))).await;

    let error = resume(&client, RUN_ID, None).await.expect_err("held");

    assert!(
        error
            .to_string()
            .contains(&format!("agi council approve {RUN_ID}")),
        "{error}"
    );
    assert_eq!(asked.lock().expect("notes").len(), 1);
}

#[tokio::test]
async fn resuming_after_a_usage_window_asks_the_server_to_go_on() {
    let (client, asked) = account(|request, _| {
        if request.path.ends_with("/actions") {
            acted(working_value(5, "work", &[]))
        } else {
            changed(held_value("usage_limit", "Your week is used up."))
        }
    })
    .await;

    assert_eq!(
        resume(&client, RUN_ID, None).await.expect("resumed"),
        RUN_ID
    );

    let asked = asked.lock().expect("notes");
    assert_eq!(asked[1].path, format!("/api/council/runs/{RUN_ID}/actions"));
    assert_eq!(asked[1].body, json!({ "action": "resume" }));
}

#[tokio::test]
async fn resuming_a_council_that_waits_for_paused_agents_asks_once_for_all_of_them() {
    let (client, asked) = account(|request, _| {
        if request.path.ends_with("/actions") {
            acted(working_value(5, "work", &[]))
        } else {
            let mut run = held_value("agent_paused", "The council is waiting for an agent.");
            run["agents"][1]["status"] = json!("paused");
            run["agents"][2]["status"] = json!("paused");
            changed(run)
        }
    })
    .await;

    resume(&client, RUN_ID, None).await.expect("resumed");

    let asked = asked.lock().expect("notes");
    assert_eq!(asked.len(), 2);
    assert_eq!(asked[1].body, json!({ "action": "resume" }));
}

#[tokio::test]
async fn going_on_from_an_ended_council_follows_the_new_one() {
    const NEXT: &str = "00000000-0000-4000-8000-000000000077";
    let (client, asked) = account(|request, _| {
        if request.path.ends_with("/actions") {
            acted(with(working_value(1, "review", &[]), json!({ "id": NEXT })))
        } else {
            changed(ended_value())
        }
    })
    .await;

    assert_eq!(
        resume(&client, RUN_ID, None).await.expect("continued"),
        NEXT
    );
    assert_eq!(
        asked.lock().expect("notes")[1].body,
        json!({ "action": "continue" })
    );
}

#[tokio::test]
async fn an_ended_council_with_nothing_left_is_not_resumed() {
    let (client, asked) = account(|_, _| {
        changed(with(
            ended_value(),
            json!({ "outcome": "completed", "canContinue": false }),
        ))
    })
    .await;

    let error = resume(&client, RUN_ID, None).await.expect_err("ended");

    assert!(error.to_string().contains("has ended"), "{error}");
    assert_eq!(asked.lock().expect("notes").len(), 1);
}

#[test]
fn a_council_is_chosen_by_its_name_or_id() {
    let overview = overview();
    let name = |saved, starter| {
        choose(&overview, saved, starter)
            .map(|entry| entry.map(|entry| entry.name.clone()))
            .map_err(|error| error.to_string())
    };
    assert_eq!(name(None, None), Ok(None));
    assert_eq!(name(Some("contracts"), None), Ok(Some("Contracts".into())));
    assert_eq!(name(None, Some("research")), Ok(Some("Research".into())));
    assert!(name(Some("Taxes"), None)
        .expect_err("unknown")
        .contains("You have: Contracts"));
    assert!(name(None, Some("cooking"))
        .expect_err("unknown")
        .contains("There is: research"));
}

#[test]
fn a_question_is_needed_and_has_a_length() {
    assert_eq!(checked_question("  Why?\n").expect("a question"), "Why?");
    assert!(checked_question(" \n").is_err());
    let long = "a".repeat(super::super::MAX_QUESTION_CHARS + 1);
    assert!(checked_question(&long).is_err());
}

#[test]
fn a_council_id_is_checked_before_it_is_sent() {
    assert_eq!(council_id(RUN_ID).expect("an id"), RUN_ID);
    assert!(council_id("../../me").is_err());
}

#[test]
fn stopping_says_what_became_of_the_council() {
    let read = |change| Run::read(with(ended_value(), change)).expect("run");
    assert_eq!(
        stopped(&read(json!({ "outcome": "cancelled" }))),
        "Stopped the council."
    );
    assert!(stopped(&read(json!({ "outcome": "completed" }))).contains("already ended"));
    assert!(stopped(&read(json!({ "outcome": null }))).contains("is stopping"));
    assert!(STOP_QUESTION.contains("are lost"));
}
