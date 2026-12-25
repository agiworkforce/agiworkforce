//! A model a person names at a provider the catalog lists none for.

mod support;

use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Command, Output, Stdio};

use support::{reply_to, Gateway, Outside, Request};
use tempfile::TempDir;

const KEY: &str = "qa-made-up-key";
const TYPED: &str = "QA short";

struct Home {
    dir: TempDir,
    outside: Outside,
}

impl Home {
    fn new(config: &str) -> Self {
        let dir = tempfile::tempdir().expect("home");
        std::fs::create_dir_all(dir.path().join(".agiworkforce")).expect("config folder");
        std::fs::create_dir(dir.path().join("work")).expect("work folder");
        std::fs::write(dir.path().join(".agiworkforce/config.toml"), config).expect("config");
        let home = Self {
            dir,
            outside: Outside::closed(),
        };
        let init = home.run(&["init"]);
        assert!(init.status.success(), "{}", said(&init));
        home
    }

    fn at(gateway: &Gateway, providers: &[&str]) -> Self {
        let addresses: String = providers
            .iter()
            .map(|name| {
                format!(
                    "[providers.{name}]\nbase_url = \"http://{}\"\n",
                    gateway.host
                )
            })
            .collect();
        Self::new(&addresses)
    }

    fn work(&self) -> PathBuf {
        self.dir.path().join("work")
    }

    fn command(&self) -> Command {
        let mut command = support::agi();
        self.outside.hold(&mut command);
        command
            .current_dir(self.work())
            .stdin(Stdio::null())
            .env("HOME", self.dir.path())
            .env("AGIWORKFORCE_HOME", self.dir.path().join(".agiworkforce"));
        command
    }

    fn run(&self, args: &[&str]) -> Output {
        self.command().args(args).output().expect("run agi")
    }

    fn run_with_keys(&self, keys: &[&str], args: &[&str]) -> Output {
        let mut command = self.command();
        for key in keys {
            command.env(key, KEY);
        }
        command.args(args).output().expect("run agi")
    }
}

fn said(output: &Output) -> String {
    format!(
        "{}{}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    )
}

fn models_asked(gateway: &Gateway) -> Vec<String> {
    gateway
        .chats()
        .iter()
        .map(|chat| {
            let body: serde_json::Value = serde_json::from_str(&chat.body).expect("a JSON body");
            body["model"].as_str().expect("a model").to_string()
        })
        .collect()
}

#[test]
fn a_typed_name_runs_at_the_provider_it_names_with_the_name_it_gives() {
    for (provider, key, typed, sent) in [
        (
            "nvidia",
            "NVIDIA_API_KEY",
            "nvidia/vendor/model-x",
            "vendor/model-x",
        ),
        (
            "nvidia",
            "NVIDIA_API_KEY",
            "nvidia/model-x",
            "nvidia/model-x",
        ),
        (
            "perplexity",
            "PERPLEXITY_API_KEY",
            "perplexity/model-x",
            "model-x",
        ),
        (
            "ollama-cloud",
            "OLLAMA_API_KEY",
            "ollama-cloud/model-x:9b",
            "model-x:9b",
        ),
    ] {
        for before in [&[][..], &["exec"]] {
            let gateway = Gateway::answering("from the provider");
            let home = Home::at(&gateway, &[provider]);
            let args: Vec<&str> = before
                .iter()
                .copied()
                .chain(["--model", typed, TYPED])
                .collect();
            let ran = home.run_with_keys(&[key], &args);
            assert!(ran.status.success(), "{args:?}: {}", said(&ran));
            assert!(
                said(&ran).contains("from the provider"),
                "{args:?}: {}",
                said(&ran)
            );
            let asked = models_asked(&gateway);
            assert!(!asked.is_empty(), "{args:?}");
            assert!(
                asked.iter().all(|model| model == sent),
                "{args:?}: {asked:?}"
            );
            assert_eq!(home.outside.wanted(), Vec::<String>::new(), "{args:?}");
        }
    }
}

#[test]
fn a_provider_that_refuses_tools_is_asked_again_without_them() {
    let gateway = Gateway::replying(|request: &Request| {
        if request.head.starts_with("POST") && request.body.contains("\"tools\"") {
            let refusal = r#"{"error":{"message":"Tool calling is not supported for this model.","code":400}}"#;
            return (400, ("application/json", refusal.to_string()));
        }
        (200, reply_to(request, "without tools"))
    });
    let home = Home::at(&gateway, &["perplexity"]);
    let ran = home.run_with_keys(
        &["PERPLEXITY_API_KEY"],
        &["--model", "perplexity/model-x", TYPED],
    );
    assert!(ran.status.success(), "{}", said(&ran));
    assert!(said(&ran).contains("without tools"), "{}", said(&ran));
    assert!(said(&ran).contains("does not take tools"), "{}", said(&ran));
    assert!(
        !said(&ran).contains("Tool calling is not supported"),
        "{}",
        said(&ran)
    );
}

#[test]
fn a_name_the_provider_does_not_know_gets_its_own_refusal_in_words() {
    for (status, refusal, words) in [
        (
            404,
            r#"{"detail":"The model model-x does not exist."}"#,
            "The model model-x does not exist.",
        ),
        (
            400,
            r#"{"error":{"message":"Invalid model 'model-x'.","code":400}}"#,
            "Invalid model 'model-x'.",
        ),
    ] {
        let gateway = Gateway::replying(move |_: &Request| {
            (status, ("application/json", refusal.to_string()))
        });
        let home = Home::at(&gateway, &["nvidia"]);
        let ran = home.run_with_keys(
            &["NVIDIA_API_KEY"],
            &["--model", "nvidia/vendor/model-x", TYPED],
        );
        assert!(!ran.status.success());
        assert!(said(&ran).contains(words), "{}", said(&ran));
        assert!(!said(&ran).contains('{'), "{}", said(&ran));
        assert_eq!(home.outside.wanted(), Vec::<String>::new());
    }
}

#[test]
fn without_the_key_the_run_stops_and_says_which_one_is_missing() {
    let gateway = Gateway::answering("never");
    let home = Home::at(&gateway, &["nvidia"]);
    let ran = home.run(&["--model", "nvidia/vendor/model-x", TYPED]);
    assert!(!ran.status.success());
    assert!(said(&ran).contains("NVIDIA_API_KEY"), "{}", said(&ran));
    assert!(gateway.requests().is_empty());
    assert_eq!(home.outside.wanted(), Vec::<String>::new());
}

fn listing() -> Gateway {
    Gateway::replying(|request: &Request| {
        if request.head.starts_with("GET") {
            let list = r#"{"object":"list","data":[{"id":"vendor/b"},{"id":"vendor/a"}]}"#;
            return (200, ("application/json", list.to_string()));
        }
        (200, reply_to(request, "listed"))
    })
}

#[test]
fn the_models_a_provider_lists_for_the_key_are_shown_with_what_is_not_known() {
    let gateway = listing();
    let home = Home::at(&gateway, &["nvidia"]);
    let shown = said(&home.run_with_keys(&["NVIDIA_API_KEY"], &["models", "list"]));
    let section = shown.split("NVIDIA").nth(1).expect("a section");
    assert!(section.contains("not known"), "{section}");
    assert!(
        section.contains("nvidia/vendor/a") && section.contains("nvidia/vendor/b"),
        "{section}"
    );
    let asked = gateway.requests();
    assert!(
        asked.iter().all(|request| request.path == "/v1/models"),
        "{asked:?}"
    );
    assert!(asked[0]
        .head
        .to_lowercase()
        .contains(&format!("bearer {KEY}")));

    let output = home.run_with_keys(&["NVIDIA_API_KEY"], &["models", "list", "--json"]);
    let json: serde_json::Value = serde_json::from_slice(&output.stdout).expect("JSON");
    let list = json
        .as_array()
        .or_else(|| json["models"].as_array())
        .expect("models");
    let row = list
        .iter()
        .find(|model| model["id"] == "nvidia/vendor/a")
        .expect("the row");
    for fact in ["context_window", "supports_tools", "input_price_per_1m"] {
        assert!(row[fact].is_null(), "{row}");
    }
    let without_key = said(&home.run(&["models", "list"]));
    assert!(!without_key.contains("nvidia/vendor/a"), "{without_key}");
}

#[test]
fn a_reopened_run_stays_on_the_named_model() {
    let gateway = Gateway::answering("again");
    let home = Home::at(&gateway, &["perplexity"]);
    let id = "11111111-2222-3333-4444-555555555555";
    let keys = &["PERPLEXITY_API_KEY"];
    let first = home.run_with_keys(
        keys,
        &["--session-id", id, "--model", "perplexity/model-x", TYPED],
    );
    assert!(first.status.success(), "{}", said(&first));
    let second = home.run_with_keys(keys, &["--resume", id, TYPED]);
    assert!(second.status.success(), "{}", said(&second));
    let asked = models_asked(&gateway);
    assert!(
        asked.len() >= 2 && asked.iter().all(|model| model == "model-x"),
        "{asked:?}"
    );
}

#[test]
fn an_editor_is_offered_the_listed_models_and_may_name_another() {
    let gateway = listing();
    let home = Home::at(&gateway, &["nvidia", "perplexity"]);
    let mut child = home
        .command()
        .env("NVIDIA_API_KEY", KEY)
        .env("PERPLEXITY_API_KEY", KEY)
        .arg("acp")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .expect("agi acp");
    let mut input = child.stdin.take().expect("stdin");
    let mut lines = BufReader::new(child.stdout.take().expect("stdout")).lines();
    let mut id = 0;
    let mut call = |method: &str, params: serde_json::Value| {
        id += 1;
        let message =
            serde_json::json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params });
        writeln!(input, "{message}").expect("write");
        loop {
            let line = lines.next().expect("agi acp stays open").expect("a line");
            let message: serde_json::Value = serde_json::from_str(&line).expect("JSON");
            if message["id"] == id && message["method"].is_null() {
                return message;
            }
        }
    };
    call(
        "initialize",
        serde_json::json!({ "protocolVersion": 1, "clientCapabilities": {} }),
    );
    let session = call(
        "session/new",
        serde_json::json!({ "cwd": home.work(), "mcpServers": [] }),
    );
    assert!(session.to_string().contains("nvidia/vendor/a"), "{session}");
    let session_id = session["result"]["sessionId"].clone();
    for (named, sent) in [
        ("nvidia/vendor/a", "vendor/a"),
        ("perplexity/model-x", "model-x"),
    ] {
        let chosen = call(
            "session/set_config_option",
            serde_json::json!({ "sessionId": session_id, "configId": "model", "value": named }),
        );
        assert!(chosen["error"].is_null(), "{named}: {chosen}");
        let answered = call(
            "session/prompt",
            serde_json::json!({ "sessionId": session_id, "prompt": [{ "type": "text", "text": TYPED }] }),
        );
        assert!(answered["error"].is_null(), "{named}: {answered}");
        assert!(
            models_asked(&gateway).iter().any(|model| model == sent),
            "{named}"
        );
    }
    let _ = child.kill();
    let _ = child.wait();
    assert_eq!(home.outside.wanted(), Vec::<String>::new());
}
