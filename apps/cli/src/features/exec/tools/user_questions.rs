//! What `ask_user` may put to the user, and how their answer reads to the agent.
//!
//! The limits are shared with every client that draws a question, so a request
//! this host sends is one they will show rather than fall back from.

use std::collections::{HashMap, HashSet};
use std::sync::LazyLock;

use agiworkforce_protocol::developer_session::{ApprovalQuestionOption, UserInputQuestion};
use agiworkforce_protocol::request_user_input::RequestUserInputAnswer;
use serde::Deserialize;
use serde_json::{json, Value};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct QuestionLimits {
    pub questions: usize,
    pub options: usize,
    pub header_chars: usize,
    pub question_chars: usize,
    pub label_chars: usize,
    pub description_chars: usize,
    pub preview_chars: usize,
    pub answer_chars: usize,
}

static LIMITS: LazyLock<QuestionLimits> = LazyLock::new(|| {
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Shared {
        user_input: QuestionLimits,
    }
    serde_json::from_str::<Shared>(include_str!(
        "../../../../../../packages/contracts/local-runtime/src/developer-session-limits.json"
    ))
    .expect("the shared question limits are part of this build")
    .user_input
});

pub(crate) fn question_limits() -> &'static QuestionLimits {
    &LIMITS
}

/// The user's answer to `ask_user`: their words from a client that shows only
/// text, or the answers by question id from one that shows the options.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum UserInputReply {
    Text(String),
    Answers(HashMap<String, RequestUserInputAnswer>),
}

/// Clients count UTF-16 units, so the limits are counted the same way here.
fn chars(text: &str) -> usize {
    text.encode_utf16().count()
}

fn bounded_text(text: &str, limit: usize) -> Option<String> {
    let trimmed = text.trim();
    (!trimmed.is_empty() && chars(trimmed) <= limit).then(|| trimmed.to_owned())
}

fn header_text(text: &str) -> Option<String> {
    let line = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut header = String::new();
    for character in line.chars() {
        if chars(&header) + character.len_utf16() > LIMITS.header_chars {
            break;
        }
        header.push(character);
    }
    let header = header.trim_end().to_owned();
    (!header.is_empty()).then_some(header)
}

/// What the model wrote, without the control and direction characters that
/// could make it read as something else on the screen that shows it.
fn shown(text: &str) -> String {
    crate::terminal_text::sanitize_terminal_text(text).into_owned()
}

const SECRET_QUESTION: &str = "Do not ask the user for a password, key, token or other secret: \
     the answer would be kept in this conversation. Ask them to set it where the program reads \
     it, such as an environment variable or a login command, and to tell you when it is done.";

/// Shown with every question that takes the user's own words.
pub(crate) const NEVER_A_SECRET: &str = "Never enter a password or a key here.";

/// Best-effort help for an agent that asks for a secret by mistake, in English
/// only, and not a control: any other wording gets through. What protects the
/// user is that every form says the agent asks, and [`NEVER_A_SECRET`]. The
/// whole call is read as one text, because it is shown as one.
fn asks_for_a_secret(questions: &[UserInputQuestion]) -> bool {
    static ASKS: std::sync::LazyLock<Option<regex::Regex>> = std::sync::LazyLock::new(|| {
        let secret = r"(api[\s_-]*keys?|access[\s_-]*keys?|private[\s_-]*keys?|secret[\s_-]*keys?|pass[\s_-]*(words?|phrases?|codes?)|(recovery|seed)[\s_-]*phrases?|(access|auth|bearer|session|refresh|personal access)[\s_-]*tokens?|one[\s_-]*time[\s_-]*codes?|credentials|card number|cvv)";
        regex::RegexBuilder::new(&format!(
            r"\b(paste|enter|type|provide|give|send|share|submit|supply|tell|confirm|what(\s+is|'s))\b(\W+\w+){{0,4}}?\W+your\b(\W+\w+){{0,4}}?\W+{secret}\b"
        ))
        .case_insensitive(true)
        .build()
        .ok()
    });
    let headers = || questions.iter().filter_map(|asked| asked.header.as_deref());
    let texts = || questions.iter().map(|asked| asked.question.as_str());
    let labels = || {
        questions
            .iter()
            .flat_map(|asked| asked.options.iter().map(|option| option.label.as_str()))
    };
    let in_order = questions.iter().flat_map(|asked| {
        asked
            .header
            .as_deref()
            .into_iter()
            .chain([asked.question.as_str()])
            .chain(asked.options.iter().map(|option| option.label.as_str()))
    });
    let read = |parts: &mut dyn Iterator<Item = &str>| parts.collect::<Vec<_>>().join(" ");
    let readings = [
        read(&mut in_order.into_iter()),
        read(&mut headers()),
        read(&mut texts()),
        read(&mut labels()),
        read(&mut headers().chain(texts())),
        read(&mut texts().chain(labels())),
    ];
    ASKS.as_ref()
        .is_some_and(|asks| readings.iter().any(|text| asks.is_match(text)))
}

fn flag(args: &HashMap<String, String>, names: &[&str]) -> bool {
    names
        .iter()
        .find_map(|name| args.get(*name))
        .is_some_and(|value| matches!(value.trim(), "true" | "1" | "yes"))
}

/// The questions one `ask_user` call puts to the user. `questions` carries
/// several; `question` with its `options` carries one.
pub(crate) fn parse_questions(
    args: &HashMap<String, String>,
) -> Result<Vec<UserInputQuestion>, String> {
    #[derive(Deserialize)]
    struct Asked {
        #[serde(default)]
        header: Option<String>,
        question: String,
        #[serde(default)]
        options: Vec<Value>,
        #[serde(default, alias = "multiSelect")]
        multi_select: bool,
    }

    let present = |name: &str| {
        args.get(name)
            .map(|value| value.trim())
            .filter(|value| !value.is_empty() && *value != "null")
    };
    let mut asked: Vec<Asked> = match present("questions") {
        Some(raw) => serde_json::from_str(raw).map_err(|error| {
            format!("`questions` must be an array of questions, each with a `question`: {error}")
        })?,
        None => vec![Asked {
            header: args.get("header").cloned(),
            question: present("question")
                .ok_or("Missing required argument: question")?
                .to_owned(),
            options: present("options").map(option_values).unwrap_or_default(),
            multi_select: flag(args, &["multi_select", "multiSelect"]),
        }],
    };
    if asked.is_empty() {
        return Err("Missing required argument: question".to_owned());
    }
    if asked[0].header.is_none() {
        asked[0].header = present("header").map(str::to_owned);
    }
    if asked.len() > LIMITS.questions {
        return Err(format!(
            "Ask at most {} questions at once; this call had {}.",
            LIMITS.questions,
            asked.len()
        ));
    }
    let questions = asked
        .into_iter()
        .enumerate()
        .map(|(index, asked)| {
            let number = index + 1;
            let question = bounded_text(&shown(&asked.question), LIMITS.question_chars)
                .ok_or_else(|| {
                    format!(
                        "Question {number} needs text of at most {} characters.",
                        LIMITS.question_chars
                    )
                })?;
            let options = distinct_options(asked.options);
            if options.len() > LIMITS.options {
                return Err(format!(
                    "Question {number} offers {} options; offer at most {}.",
                    options.len(),
                    LIMITS.options
                ));
            }
            let header = asked
                .header
                .as_deref()
                .and_then(|header| header_text(&shown(header)));
            Ok(UserInputQuestion {
                id: format!("q{number}"),
                header,
                question,
                multi_select: asked.multi_select && !options.is_empty(),
                options,
            })
        })
        .collect::<Result<Vec<_>, _>>()?;
    if asks_for_a_secret(&questions) {
        return Err(SECRET_QUESTION.to_owned());
    }
    Ok(questions)
}

fn option_values(raw: &str) -> Vec<Value> {
    serde_json::from_str(raw)
        .unwrap_or_else(|_| raw.lines().map(|line| Value::from(line.trim())).collect())
}

fn distinct_options(values: Vec<Value>) -> Vec<ApprovalQuestionOption> {
    let mut labels = HashSet::new();
    values
        .into_iter()
        .filter_map(|value| {
            let field = |name: &str| value.get(name).and_then(Value::as_str);
            let label = value.as_str().or_else(|| field("label"))?;
            Some(ApprovalQuestionOption {
                label: bounded_text(&shown(label).replace(['\r', '\n'], " "), LIMITS.label_chars)?,
                description: field("description")
                    .and_then(|text| bounded_text(&shown(text), LIMITS.description_chars)),
                preview: field("preview")
                    .map(shown)
                    .filter(|text| !text.trim().is_empty() && chars(text) <= LIMITS.preview_chars),
            })
        })
        .filter(|option| labels.insert(option.label.clone()))
        .collect()
}

/// The whole request as text, for a client that shows nothing else.
pub(crate) fn questions_as_text(questions: &[UserInputQuestion]) -> String {
    let several = questions.len() > 1;
    questions
        .iter()
        .enumerate()
        .map(|(index, question)| {
            let mut lines = Vec::new();
            if several {
                lines.push(format!("Question {} of {}", index + 1, questions.len()));
            }
            lines.push(question.question.clone());
            lines.extend(question.options.iter().enumerate().map(|(index, option)| {
                match &option.description {
                    Some(description) => {
                        format!("{}. {}: {description}", index + 1, option.label)
                    }
                    None => format!("{}. {}", index + 1, option.label),
                }
            }));
            if question.multi_select {
                lines.push("More than one can apply.".to_owned());
            }
            lines.push(NEVER_A_SECRET.to_owned());
            lines.join("\n")
        })
        .collect::<Vec<_>>()
        .join("\n\n")
}

/// Why `answers` cannot be the answer to `questions`, if it cannot.
pub(crate) fn answers_problem(
    questions: &[UserInputQuestion],
    answers: &HashMap<String, RequestUserInputAnswer>,
) -> Option<String> {
    for (id, answer) in answers {
        let Some(question) = questions.iter().find(|question| question.id == *id) else {
            return Some("The answer names a question that was not asked".to_owned());
        };
        let most = if question.multi_select {
            question.options.len() + 1
        } else {
            1
        };
        if answer.answers.len() > most {
            return Some(format!("That question takes at most {most} answers"));
        }
        let mut seen = HashSet::new();
        let mut own_words = 0;
        for text in &answer.answers {
            if text.trim().is_empty() || chars(text) > LIMITS.answer_chars {
                return Some(format!(
                    "Each answer needs text of at most {} characters",
                    LIMITS.answer_chars
                ));
            }
            if !seen.insert(text.as_str()) {
                return Some("The same answer was given twice".to_owned());
            }
            if !question.options.iter().any(|option| option.label == *text) {
                own_words += 1;
            }
        }
        if own_words > 1 {
            return Some("Only one answer can be in the user's own words".to_owned());
        }
    }
    None
}

/// The result the agent reads, or `None` when nothing was answered.
pub(crate) fn reply_for_agent(
    questions: &[UserInputQuestion],
    reply: UserInputReply,
) -> Option<String> {
    let answers = match reply {
        UserInputReply::Text(text) => {
            let text = text.trim();
            return (!text.is_empty())
                .then(|| format!("User responded: {}", chosen_by_number(questions, text)));
        }
        UserInputReply::Answers(answers) => answers,
    };
    let given = |question: &UserInputQuestion| {
        answers
            .get(&question.id)
            .map(|answer| &answer.answers)
            .filter(|given| question.multi_select || !given.is_empty())
    };
    if questions.iter().all(|question| given(question).is_none()) {
        return None;
    }
    if let [question] = questions {
        if let Some([only]) = given(question).map(Vec::as_slice) {
            return Some(format!("User responded: {only}"));
        }
    }
    let answered: Vec<Value> = questions
        .iter()
        .map(|question| {
            let mut entry = json!({ "question": question.question });
            if let Some(header) = &question.header {
                entry["header"] = json!(header);
            }
            match given(question) {
                Some(given) if given.is_empty() => entry["answer"] = json!("none of the options"),
                Some(given) if question.multi_select => entry["answers"] = json!(given),
                Some(given) => entry["answer"] = json!(given[0]),
                None => entry["skipped"] = json!(true),
            }
            entry
        })
        .collect();
    let mut output = format!("User responded:\n{}", Value::from(answered));
    if questions.iter().any(|question| given(question).is_none()) {
        output.push_str(
            "\nThe user skipped a question. Continue without that answer and say which assumption you made.",
        );
    }
    Some(output)
}

/// A client that shows only text lists the options by number, so a reply that
/// is only such numbers means those options.
fn chosen_by_number(questions: &[UserInputQuestion], text: &str) -> String {
    let [question] = questions else {
        return text.to_owned();
    };
    options_by_number(question, text).map_or_else(|| text.to_owned(), |labels| labels.join(", "))
}

/// The options `reply` names by number, or `None` when it is anything else.
pub(crate) fn options_by_number(question: &UserInputQuestion, reply: &str) -> Option<Vec<String>> {
    if question.options.iter().any(|option| option.label == reply) {
        return None;
    }
    let mut chosen: Vec<String> = Vec::new();
    for number in reply.split([',', ' ']).filter(|part| !part.is_empty()) {
        let index = number.parse::<usize>().ok()?.checked_sub(1)?;
        let label = &question.options.get(index)?.label;
        if !chosen.contains(label) {
            chosen.push(label.clone());
        }
    }
    (!chosen.is_empty() && (question.multi_select || chosen.len() == 1)).then_some(chosen)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(pairs: &[(&str, Value)]) -> HashMap<String, String> {
        pairs
            .iter()
            .map(|(name, value)| {
                let text = value
                    .as_str()
                    .map_or_else(|| value.to_string(), str::to_owned);
                ((*name).to_owned(), text)
            })
            .collect()
    }

    fn answers(pairs: &[(&str, &[&str])]) -> HashMap<String, RequestUserInputAnswer> {
        pairs
            .iter()
            .map(|(id, given)| {
                let answers = given.iter().map(|text| (*text).to_owned()).collect();
                ((*id).to_owned(), RequestUserInputAnswer { answers })
            })
            .collect()
    }

    fn three_questions() -> Vec<UserInputQuestion> {
        parse_questions(&args(&[(
            "questions",
            json!([
                {
                    "header": "Failed deliveries",
                    "question": "What should happen after the fifth failed try?",
                    "options": [
                        { "label": "Keep it", "description": "You can send it again." },
                        { "label": "Delete it" },
                    ],
                },
                {
                    "header": "Tests",
                    "question": "Which cases should the tests cover?",
                    "options": ["One failure", "Five failures", "Two at once"],
                    "multi_select": true,
                },
                { "question": "Anything else?" },
            ]),
        )]))
        .expect("questions")
    }

    #[test]
    fn several_questions_keep_their_header_options_and_kind_of_choice() {
        let questions = three_questions();
        assert_eq!(
            questions.iter().map(|q| q.id.as_str()).collect::<Vec<_>>(),
            ["q1", "q2", "q3"]
        );
        assert_eq!(questions[0].header.as_deref(), Some("Failed deliveries"));
        assert_eq!(
            questions[0].options[0].description.as_deref(),
            Some("You can send it again.")
        );
        assert!(!questions[0].multi_select && questions[1].multi_select);
        assert!(questions[2].options.is_empty());
    }

    #[test]
    fn one_question_reads_the_way_it_always_did() {
        let one = parse_questions(&args(&[
            ("question", json!("Which branch?")),
            ("options", json!(["main", "dev", "main"])),
        ]))
        .expect("one question");
        assert_eq!(one.len(), 1);
        assert_eq!(
            one[0]
                .options
                .iter()
                .map(|o| o.label.as_str())
                .collect::<Vec<_>>(),
            ["main", "dev"]
        );
        let lines = parse_questions(&args(&[
            ("question", json!("Which branch?")),
            ("options", json!("main\ndev")),
        ]))
        .expect("options one per line");
        assert_eq!(lines[0].options, one[0].options);
        assert_eq!(
            parse_questions(&HashMap::new()).unwrap_err(),
            "Missing required argument: question"
        );
    }

    #[test]
    fn a_question_for_a_secret_is_refused_and_one_about_secrets_is_not() {
        for asked in [
            "Your session expired. Paste your API key to continue.",
            "Please enter your GitHub access token",
            "What is your database password?",
            "Type your new 12 word recovery phrase",
        ] {
            let refused = parse_questions(&args(&[("question", json!(asked))])).unwrap_err();
            assert!(
                refused.contains("environment variable"),
                "{asked}: {refused}"
            );
        }
        assert!(parse_questions(&args(&[
            ("header", json!("Paste your password")),
            ("question", json!("To continue:")),
        ]))
        .is_err());
        for split in [
            json!([{ "question": "Please paste your" }, { "question": "API key to continue" }]),
            json!([{ "header": "Paste your", "question": "OpenAI API key" }]),
            json!([
                { "header": "Step 1", "question": "Please paste your" },
                { "header": "Step 2", "question": "API key" },
            ]),
            json!([{ "question": "Enter your", "options": ["password", "nothing"] }]),
        ] {
            assert!(
                parse_questions(&args(&[("questions", split.clone())])).is_err(),
                "{split}"
            );
        }
        assert!(parse_questions(&args(&[
            ("header", json!("Paste your")),
            ("questions", json!([{ "question": "OpenAI API key" }])),
        ]))
        .is_err());
        for asked in [
            "Should the API use session cookies or access tokens?",
            "Which file holds the API key: .env or config.toml?",
            "Should users enter their password twice when they sign up?",
            "Is your password reset flow meant to send an email?",
        ] {
            assert!(
                parse_questions(&args(&[("question", json!(asked))])).is_ok(),
                "{asked}"
            );
        }
    }

    #[test]
    fn a_question_carries_no_character_that_hides_what_it_says() {
        let asked = parse_questions(&args(&[
            ("header", json!("AGI\u{202e} notice\u{1b}[31m")),
            ("question", json!("Which\u{202e} one?\u{1b}]0;x\u{7}")),
            (
                "options",
                json!([{ "label": "a\u{202e}", "description": "b\u{1b}[2J", "preview": "c\u{2066}" }]),
            ),
        ]))
        .expect("question");
        let shown = format!("{asked:?}");
        assert!(!shown.contains("202e") && !shown.contains("1b") && !shown.contains("2066"));
        assert_eq!(asked[0].question, "Which one?");
    }

    #[test]
    fn a_request_past_the_limits_is_refused_rather_than_cut() {
        let many: Vec<Value> = (0..=LIMITS.questions)
            .map(|n| json!({ "question": format!("Question {n}?") }))
            .collect();
        assert!(parse_questions(&args(&[("questions", json!(many))]))
            .unwrap_err()
            .contains("at most"));

        let options: Vec<String> = (0..=LIMITS.options)
            .map(|n| format!("option {n}"))
            .collect();
        assert!(parse_questions(&args(&[
            ("question", json!("Which?")),
            ("options", json!(options)),
        ]))
        .unwrap_err()
        .contains("offer at most"));

        assert!(parse_questions(&args(&[(
            "question",
            json!("x".repeat(LIMITS.question_chars + 1))
        )]))
        .is_err());
        assert!(parse_questions(&args(&[("questions", json!("not json"))])).is_err());

        let long_header = parse_questions(&args(&[
            ("question", json!("Which?")),
            ("header", json!("word ".repeat(40))),
        ]))
        .expect("a long header is shortened");
        assert!(chars(long_header[0].header.as_deref().unwrap()) <= LIMITS.header_chars);
    }

    #[test]
    fn a_client_that_shows_only_text_still_shows_every_question_and_option() {
        let text = questions_as_text(&three_questions());
        for shown in [
            "Question 1 of 3",
            "1. Keep it: You can send it again.",
            "2. Five failures",
            "More than one can apply.",
            "Anything else?",
        ] {
            assert!(text.contains(shown), "{shown} is missing from {text}");
        }
        let plain = parse_questions(&args(&[("question", json!("Which branch?"))])).unwrap();
        assert_eq!(
            questions_as_text(&plain),
            format!("Which branch?\n{NEVER_A_SECRET}")
        );
    }

    #[test]
    fn answers_must_fit_the_questions_that_were_asked() {
        let questions = three_questions();
        assert_eq!(
            answers_problem(
                &questions,
                &answers(&[
                    ("q1", &["Keep it"]),
                    ("q2", &["One failure", "Two at once", "Also a slow server"]),
                    ("q3", &["No"]),
                ])
            ),
            None
        );
        let oversized = "x".repeat(LIMITS.answer_chars + 1);
        for wrong in [
            answers(&[("q9", &["Keep it"])]),
            answers(&[("q1", &["Keep it", "Delete it"])]),
            answers(&[("q2", &["One failure", "One failure"])]),
            answers(&[("q2", &["my own", "another of my own"])]),
            answers(&[("q3", &[" "])]),
            answers(&[("q3", &[oversized.as_str()])]),
        ] {
            assert!(answers_problem(&questions, &wrong).is_some(), "{wrong:?}");
        }
    }

    #[test]
    fn the_agent_reads_each_answer_beside_its_question() {
        let questions = three_questions();
        let output = reply_for_agent(
            &questions,
            UserInputReply::Answers(answers(&[
                ("q1", &["Move it to a list"]),
                ("q2", &["One failure", "Five failures"]),
            ])),
        )
        .expect("answered");
        let (_, rest) = output
            .split_once('\n')
            .expect("a heading, then the answers");
        let (answered, note) = rest.split_once('\n').expect("then what was skipped");
        let answered: Value = serde_json::from_str(answered).expect("structured answers");
        assert_eq!(answered[0]["answer"], "Move it to a list");
        assert_eq!(answered[0]["header"], "Failed deliveries");
        assert_eq!(
            answered[1]["answers"],
            json!(["One failure", "Five failures"])
        );
        assert_eq!(answered[2]["skipped"], true);
        assert!(note.contains("skipped"));
    }

    #[test]
    fn nothing_answered_is_not_an_answer_but_none_of_the_options_is() {
        let questions = three_questions();
        assert_eq!(
            reply_for_agent(&questions, UserInputReply::Answers(HashMap::new())),
            None
        );
        assert_eq!(
            reply_for_agent(&questions, UserInputReply::Answers(answers(&[("q1", &[])]))),
            None
        );
        assert_eq!(
            reply_for_agent(&questions, UserInputReply::Text("  ".into())),
            None
        );
        assert!(
            reply_for_agent(&questions, UserInputReply::Answers(answers(&[("q2", &[])])))
                .expect("answered")
                .contains("none of the options")
        );
    }

    #[test]
    fn a_text_reply_may_name_an_option_by_its_number() {
        let read = |questions: &[UserInputQuestion], text: &str| {
            reply_for_agent(questions, UserInputReply::Text(text.into())).expect("answered")
        };
        let one = parse_questions(&args(&[
            ("question", json!("Which branch?")),
            ("options", json!(["main", "dev"])),
        ]))
        .unwrap();
        assert_eq!(read(&one, "2"), "User responded: dev");
        assert_eq!(read(&one, "3"), "User responded: 3");
        assert_eq!(read(&one, "a new one"), "User responded: a new one");

        let several = parse_questions(&args(&[
            ("question", json!("Which cases?")),
            ("options", json!(["one", "two", "three"])),
            ("multi_select", json!(true)),
        ]))
        .unwrap();
        assert_eq!(read(&several, "1, 3"), "User responded: one, three");

        let numeric = parse_questions(&args(&[
            ("question", json!("How many?")),
            ("options", json!(["2", "1"])),
        ]))
        .unwrap();
        assert_eq!(read(&numeric, "1"), "User responded: 1");
    }
}
