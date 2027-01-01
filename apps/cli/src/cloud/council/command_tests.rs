use serde_json::json;

use super::super::fixtures::{
    account, changed, ended, ended_value, estimate_value, held, held_value, overview, refused,
    with, working_value, RUN_ID,
};
use super::super::wire::EstimateReply;
use super::*;

fn asking(text: &str) -> Question {
    Question {
        text: text.to_string(),
        attached: None,
    }
}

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

    let limit = json!({ "unit": "plan_percent", "value": 30 });
    let question = Question {
        attached: Some("a,b\n1,2".to_string()),
        ..asking("Which one?")
    };
    let run = start(&client, &question, Some(&config), Some(&limit))
        .await
        .unwrap_or_else(|failure| panic!("{}", failure.error));

    assert_eq!(run.id, RUN_ID);
    let asked = asked.lock().expect("notes");
    assert_eq!(asked.len(), 2);
    let sent = &asked[1].body;
    assert_eq!(asked[1].path, "/api/council/runs");
    assert_eq!(sent["conversationId"], asked[0].body["id"]);
    assert_eq!(sent["objective"], "Which one?");
    assert_eq!(sent["surface"], "cli");
    assert_eq!(
        sent["attached"],
        json!([{ "title": "Standard input", "text": "a,b\n1,2" }])
    );
    assert_eq!(sent["config"], config);
    assert_eq!(sent["limit"], limit);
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

    let started = start(&client, &asking("Which one?"), None, None).await;
    assert!(started.is_ok());

    let asked = asked.lock().expect("notes");
    assert_eq!(asked.len(), 3);
    assert_eq!(asked[1].body, asked[2].body);
    for absent in ["config", "limit", "attached"] {
        assert!(asked[1].body.get(absent).is_none(), "{absent}");
    }
}

#[tokio::test]
async fn a_start_nobody_answered_names_the_chat_it_may_run_in() {
    let (client, asked) = account(|request, _| match request.path.as_str() {
        "/api/chat/conversations" => (201, conversation(&request.body["id"])),
        _ => refused(502, "Bad gateway"),
    })
    .await;

    let failure = start(&client, &asking("Which one?"), None, None)
        .await
        .expect_err("no answer");

    let chat = asked.lock().expect("notes")[0].body["id"].clone();
    assert_eq!(failure.may_run_in.as_deref(), chat.as_str());
}

#[test]
fn the_shown_limit_is_sent_only_where_the_council_sets_none() {
    let reply = |change| -> EstimateReply {
        serde_json::from_value(with(estimate_value(), change)).expect("estimate")
    };
    let shown = estimate_value()["estimate"]["suggestedLimit"].take();
    assert!(shown.is_object());
    assert_eq!(reply(json!({})).shown_limit(), Some(&shown));

    let own = json!({ "config": { "limits": { "spend": { "unit": "credits", "value": 5 } } } });
    assert_eq!(reply(own).shown_limit(), None);
}

#[test]
fn dense_characters_are_the_ones_every_app_counts() {
    let owner = std::fs::read_to_string(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../packages/contracts/types/src/dense-script.ts"
    ))
    .expect("the shared script ranges");
    let bounds: Vec<u16> = regex::Regex::new("0x([0-9a-f]{4})")
        .expect("a pattern")
        .captures_iter(&owner)
        .map(|found| u16::from_str_radix(&found[1], 16).expect("a code unit"))
        .collect();
    let ours: Vec<u16> = super::super::DENSE_SCRIPTS
        .iter()
        .flat_map(|script| [*script.start(), *script.end()])
        .collect();
    assert_eq!(ours, bounds);
    assert_eq!(super::super::dense_characters("Why 中文 한 か?"), 4);
}

#[tokio::test]
async fn a_refused_start_is_not_asked_again() {
    let (client, asked) = account(|request, _| match request.path.as_str() {
        "/api/chat/conversations" => (201, conversation(&request.body["id"])),
        _ => refused(409, "A council is already working in this chat."),
    })
    .await;

    let failure = start(&client, &asking("Which one?"), None, None)
        .await
        .expect_err("refused");

    let error = failure.error.to_string();
    assert!(error.contains("already working"), "{error}");
    assert_eq!(failure.may_run_in, None);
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

    let without = resume(&client, RUN_ID, None, true).await.expect_err("held");
    assert!(without.to_string().contains("--limit 45"), "{without}");
    let over = resume(&client, RUN_ID, Some(140.0), true)
        .await
        .expect_err("over");
    assert!(over.to_string().contains("1 to 100"), "{over}");
    assert_eq!(asked.lock().expect("notes").len(), 2, "nothing was sent");

    resume(&client, RUN_ID, Some(45.0), true)
        .await
        .expect("resumed");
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

    let error = resume(&client, RUN_ID, None, true).await.expect_err("held");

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
        resume(&client, RUN_ID, None, true)
            .await
            .expect("resumed")
            .as_deref(),
        Some(RUN_ID)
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

    resume(&client, RUN_ID, None, true).await.expect("resumed");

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
        resume(&client, RUN_ID, None, true)
            .await
            .expect("continued")
            .as_deref(),
        Some(NEXT)
    );
    assert_eq!(
        asked.lock().expect("notes")[1].body,
        json!({ "action": "continue" })
    );
}

#[tokio::test]
async fn an_answer_is_not_replaced_by_a_run_that_cannot_ask() {
    // The second one was stopped before it had an answer, so the chat still holds an earlier one.
    let continued = json!({ "outcome": "cancelled", "answer": null, "continuedFromRunId": RUN_ID });
    for council in [ended_value(), with(ended_value(), continued)] {
        let (client, asked) = account(move |_, _| changed(council.clone())).await;

        let error = resume(&client, RUN_ID, None, false)
            .await
            .expect_err("not asked");

        assert!(error.to_string().contains("--yes"), "{error}");
        assert_eq!(asked.lock().expect("notes").len(), 1);
    }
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

    let error = resume(&client, RUN_ID, None, true)
        .await
        .expect_err("ended");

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
    assert_eq!(checked_attachment(" \n").expect("nothing"), None);
    assert_eq!(
        checked_attachment("a,b\n").expect("text"),
        Some("a,b".into())
    );
    assert!(checked_attachment(&long).is_err());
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
    assert!(STOP_QUESTION.contains("stay unfinished"));
}
