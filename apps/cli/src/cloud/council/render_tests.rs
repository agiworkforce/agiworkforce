use serde_json::{json, Value};

use super::super::fixtures::{
    ended, ended_value, estimate, estimate_value, held, overview_value, with, working_value, RUN_ID,
};
use super::*;

fn share(percent: f64) -> Amount {
    Amount {
        plan_percent: Some(percent),
        credits: None,
    }
}

fn run(value: Value) -> Run {
    Run::read(value).expect("run")
}

#[test]
fn an_amount_is_said_in_its_payers_unit() {
    assert_eq!(amount(share(12.9)).as_deref(), Some("12% of your week"));
    assert_eq!(amount(share(0.4)).as_deref(), Some("under 1% of your week"));
    let credits = |credits| Amount {
        plan_percent: None,
        credits: Some(credits),
    };
    assert_eq!(
        amount(credits(1200.0)),
        Some(crate::cost_ledger::format_credits(1200.0))
    );
    assert_eq!(amount(credits(1.0)).as_deref(), Some("1 credit"));
}

#[test]
fn use_paid_two_ways_is_said_both_ways() {
    let both = Amount {
        plan_percent: Some(8.0),
        credits: Some(40.0),
    };
    assert_eq!(
        amount(both).as_deref(),
        Some("8% of your week and 40 credits")
    );
}

#[test]
fn an_amount_that_is_not_stated_is_never_zero() {
    assert_eq!(amount(Amount::default()), None);
    let mut reply = estimate();
    reply.estimate.typical = Amount::default();
    reply.estimate.ceiling = Amount::default();

    let shown = setup("Default Council", &reply);

    assert!(shown.contains("Usually: not available"), "{shown}");
    assert!(
        shown.contains("At most, then it stops: not available"),
        "{shown}"
    );
    assert!(!shown.contains('0'), "{shown}");
}

#[test]
fn a_model_without_a_price_leaves_no_figure() {
    let mut reply = estimate();
    reply.estimate.priced = false;

    let shown = setup("Default Council", &reply);

    assert!(shown.contains("Usually: not available"), "{shown}");
    assert!(
        shown.contains("The estimate is unavailable because a model here has no price."),
        "{shown}"
    );
}

#[test]
fn the_setup_names_who_takes_part_what_it_uses_and_that_it_is_costly() {
    let shown = setup("Default Council", &estimate());

    assert!(shown.starts_with("Default Council\n"), "{shown}");
    assert!(shown.contains("  Architect    Model one"), "{shown}");
    assert!(shown.contains("  Critic       Model three"), "{shown}");
    assert!(shown.contains("Very high cost"), "{shown}");
    assert!(shown.contains("Usually: 12% of your week"), "{shown}");
    assert!(
        shown.contains("At most, then it stops: 30% of your week"),
        "{shown}"
    );
    assert!(!shown.contains('$'), "{shown}");
}

#[test]
fn a_council_with_its_own_limit_still_shows_two_figures() {
    let mut value = estimate_value();
    value["config"]["limits"]["spend"] = json!({ "unit": "plan_percent", "value": 20 });
    value["estimate"]["ceiling"]["planPercent"] = json!(21);
    let reply: EstimateReply = serde_json::from_value(value).expect("estimate");

    let shown = setup("Contracts", &reply);

    assert!(
        shown.contains("At most, then it stops: 21% of your week"),
        "{shown}"
    );
    assert_eq!(shown.matches("of your week").count(), 2, "{shown}");
}

#[test]
fn a_seat_whose_model_cannot_be_used_says_why_and_what_could_stand_in() {
    let mut value = estimate_value();
    value["seats"][3]["issue"] = json!({
        "code": "something_new", "message": "Model three is not in your plan.",
        "suggestedModel": "model-two", "suggestedModelName": "Model two",
    });
    value["seats"][4]["modelName"] = Value::Null;
    value["estimate"]["shortfall"] = json!("Critic: Model three is not in your plan.");
    value["ready"] = json!(false);
    let reply: EstimateReply = serde_json::from_value(value).expect("estimate");

    let shown = setup("Default Council", &reply);

    assert!(
        shown.contains(
            "Model three. Model three is not in your plan. It could use Model two instead."
        ),
        "{shown}"
    );
    assert!(shown.contains("no model available"), "{shown}");
    assert_eq!(
        not_ready(&reply),
        "This council cannot start. Critic: Model three is not in your plan."
    );
}

#[test]
fn an_unavailable_council_is_told_in_the_servers_words() {
    let read = |value: Value| serde_json::from_value::<Overview>(value).expect("overview");
    let refused = read(with(
        overview_value(),
        json!({ "available": false, "unavailable": { "reason": "new_reason", "message": "Council is off today." } }),
    ));
    assert_eq!(unavailable(&refused), "Council is off today.");
    let silent = read(json!({}));
    assert!(!silent.available);
    assert_eq!(
        unavailable(&silent),
        "Council is not available for this account."
    );
}

#[test]
fn progress_says_each_change_once() {
    let mut progress = Progress::default();

    let first = progress.changes(&run(working_value(1, "plan", &["working", "waiting"])));
    assert_eq!(first[0], "Planning (step 1 of 8)");
    assert_eq!(first[1], "  Architect (Model one): working");

    let same = progress.changes(&run(working_value(2, "plan", &["working", "waiting"])));
    assert!(same.is_empty(), "{same:?}");

    let next = progress.changes(&run(working_value(
        3,
        "respond",
        &["done", "working", "waiting"],
    )));
    assert_eq!(
        next,
        [
            "Answering independently (step 4 of 8)",
            "  Architect (Model one): done",
            "  Responder 1 (Model one): working",
        ]
    );
}

#[test]
fn progress_says_once_what_was_asked_and_has_not_happened_yet() {
    let asked = |revision, asked: Value| {
        run(with(
            working_value(revision, "plan", &[]),
            json!({ "asked": asked }),
        ))
    };
    let mut progress = Progress::default();
    // An older server says nothing of it.
    assert_eq!(
        progress.changes(&run(working_value(1, "plan", &[]))),
        ["Planning (step 1 of 8)"]
    );

    assert_eq!(
        progress.changes(&asked(2, json!("pause"))),
        ["Pauses once the running work is done."]
    );
    assert!(progress.changes(&asked(3, json!("pause"))).is_empty());
    assert!(progress.changes(&asked(4, Value::Null)).is_empty());
    assert_eq!(
        progress.changes(&asked(5, json!("finish"))),
        ["Finishes once the running work is done."]
    );
    assert_eq!(progress.changes(&asked(6, json!("stop"))), ["Stopping."]);
}

#[test]
fn a_council_that_had_already_ended_has_no_progress() {
    assert!(Progress::default().changes(&ended()).is_empty());
}

#[test]
fn progress_names_an_agent_that_joins_and_a_model_that_stands_in() {
    let mut progress = Progress::default();
    let all_waiting = ["waiting"; 5];
    assert_eq!(
        progress
            .changes(&run(working_value(1, "work", &all_waiting)))
            .len(),
        1
    );
    let mut value = working_value(2, "work", &all_waiting);
    let mut joined = value["agents"][0].clone();
    joined["id"] = json!("00000000-0000-4000-8000-000000000099");
    joined["name"] = json!("Researcher");
    joined["replacedModelName"] = json!("Model four");
    value["agents"].as_array_mut().expect("agents").push(joined);

    assert_eq!(
        progress.changes(&run(value)),
        ["  Researcher (Model one in place of Model four): waiting"]
    );
}

#[test]
fn words_this_build_does_not_know_are_shown_as_they_came() {
    let mut value = working_value(1, "rehearse", &["dreaming"]);
    value["agents"][0]["name"] = json!("Arch\u{1b}[2Jitect");

    let shown = Progress::default().changes(&run(value)).join("\n");

    assert!(shown.starts_with("rehearse\n"), "{shown}");
    assert!(shown.contains(": dreaming"), "{shown}");
    assert!(!shown.contains('\u{1b}'), "{shown}");
    let ended = run(with(ended_value(), json!({ "outcome": "adjourned" })));
    assert!(report(&ended, None).starts_with("Council: adjourned"));
}

#[test]
fn the_report_says_what_is_missing_open_and_wrong_and_what_was_used() {
    let shown = report(&ended(), Some("https://example.com/chat/1"));

    assert_eq!(
        shown,
        [
            "Council: Finished with gaps",
            "Limits of this answer:",
            "  - One critic could not answer.",
            "Disagreements still open:",
            "  - How much the load will grow",
            "    A (Model one): It doubles in a year.",
            "    B (Model two): It stays flat.",
            "Checks that do not hold:",
            "  - The report covers 90 days: It covers 30.",
            "Used: 14% of your week, 49% of its limit",
            "Worked for: 12m 30s",
            "Saved in your chats: https://example.com/chat/1",
            &format!("Go on from its finished results: agi council resume {RUN_ID}"),
        ]
        .join("\n")
    );
}

#[test]
fn use_that_is_not_stated_is_said_so_in_the_report() {
    let silent = run(with(
        ended_value(),
        json!({ "spent": { "planPercent": null, "credits": null }, "limitUsedPercent": null }),
    ));
    assert!(report(&silent, None).contains("Used: not available"));
}

#[test]
fn a_council_without_an_answer_says_so_and_a_part_of_one_is_not_passed_off() {
    let none = run(with(ended_value(), json!({ "answer": null })));
    assert_eq!(
        answer_heading(&none),
        Some("The council wrote no final answer.")
    );
    let stopped = run(with(ended_value(), json!({ "outcome": "cancelled" })));
    assert!(answer_heading(&stopped).is_some_and(|heading| heading.contains("not finished")));
    assert_eq!(answer_heading(&ended()), None);
}

fn held_text(run: &Run) -> String {
    hold(run, run.hold.as_ref().expect("a hold"))
}

#[test]
fn a_plan_that_waits_is_shown_with_the_command_that_approves_it() {
    let shown = held_text(&held(
        "plan_approval",
        "The plan is ready. Approve it to start the work.",
    ));

    assert!(
        shown.starts_with("The plan is ready. Approve it to start the work.\nThe plan:\n"),
        "{shown}"
    );
    assert!(
        shown.contains("  - Read the load report (researcher)"),
        "{shown}"
    );
    assert!(
        shown.contains(&format!("agi council approve {RUN_ID}")),
        "{shown}"
    );
    assert!(
        shown.contains(&format!("agi council stop {RUN_ID}")),
        "{shown}"
    );
}

#[test]
fn a_council_at_its_limit_offers_a_higher_one_or_to_finish() {
    let mut at_limit = held("spend_limit", "The council reached its limit.");
    let shown = held_text(&at_limit);
    assert!(shown.contains("Its limit: 30% of your week"), "{shown}");
    assert!(
        shown.contains(&format!(
            "in % of your week: agi council resume {RUN_ID} --limit 45"
        )),
        "{shown}"
    );
    assert!(
        shown.contains(&format!("agi council finish {RUN_ID}")),
        "{shown}"
    );

    at_limit.limit = Amount {
        plan_percent: None,
        credits: Some(250.0),
    };
    let credits = held_text(&at_limit);
    assert!(
        credits.contains(&format!(
            "in credits: agi council resume {RUN_ID} --limit 375"
        )),
        "{credits}"
    );

    at_limit.limit = share(100.0);
    let whole = held_text(&at_limit);
    assert!(!whole.contains("--limit"), "{whole}");
    assert!(whole.contains("agi council finish"), "{whole}");
}

#[test]
fn any_other_hold_shows_the_servers_words_and_how_to_go_on() {
    for reason in ["usage_limit", "person", "agent_paused", "a_new_reason"] {
        let shown = held_text(&held(reason, "Your week is used up until Monday."));
        assert!(
            shown.starts_with("Your week is used up until Monday.\n"),
            "{shown}"
        );
        assert!(
            shown.contains(&format!("agi council resume {RUN_ID}")),
            "{shown}"
        );
        assert!(
            shown.contains(&format!("agi council stop {RUN_ID}")),
            "{shown}"
        );
    }
}

#[test]
fn leaving_says_the_council_goes_on_and_how_to_follow_or_stop_it() {
    assert_eq!(
        keeps_running(RUN_ID),
        format!(
            "The council keeps running in your account.\n  Follow it: agi council follow {RUN_ID}\n  Stop it: agi council stop {RUN_ID}"
        )
    );
}
