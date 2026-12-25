mod support;

use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::path::Path;
use std::process::{Command, Output, Stdio};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;

use tempfile::TempDir;

const MODEL: &str = "agi-test-model";

/// A Local model server on loopback that gives every chat request one answer.
struct ModelServer {
    base_url: String,
    chats: Arc<AtomicUsize>,
}

impl ModelServer {
    fn answering(answer: &str) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").expect("bind the test model");
        let base_url = format!("http://{}/v1", listener.local_addr().expect("address"));
        let chats = Arc::new(AtomicUsize::new(0));
        let (answer, seen) = (answer.to_string(), Arc::clone(&chats));
        std::thread::spawn(move || {
            for stream in listener.incoming().flatten() {
                let mut reader = BufReader::new(stream);
                let mut request = String::new();
                let mut length = 0;
                loop {
                    let mut line = String::new();
                    if reader.read_line(&mut line).unwrap_or(0) == 0 || line == "\r\n" {
                        break;
                    }
                    if let Some(value) = line.to_ascii_lowercase().strip_prefix("content-length:") {
                        length = value.trim().parse().unwrap_or(0);
                    }
                    request.push_str(&line);
                }
                let mut body = vec![0; length];
                let _ = reader.read_exact(&mut body);
                let (kind, reply) = if request.starts_with("POST") {
                    seen.fetch_add(1, Ordering::SeqCst);
                    ("text/event-stream", stream_of(&answer))
                } else {
                    (
                        "application/json",
                        serde_json::json!({ "object": "list", "data": [{ "id": MODEL }] })
                            .to_string(),
                    )
                };
                let _ = write!(
                    reader.get_mut(),
                    "HTTP/1.1 200 OK\r\ncontent-type: {kind}\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{reply}",
                    reply.len()
                );
            }
        });
        Self { base_url, chats }
    }

    fn chats(&self) -> usize {
        self.chats.load(Ordering::SeqCst)
    }
}

fn stream_of(answer: &str) -> String {
    let chunk = |delta: serde_json::Value, finish: Option<&str>| {
        format!(
            "data: {}\n\n",
            serde_json::json!({
                "id": "t", "object": "chat.completion.chunk", "model": MODEL,
                "choices": [{ "index": 0, "delta": delta, "finish_reason": finish }],
            })
        )
    };
    let mut stream: String = answer
        .split_inclusive(['_', ' ', '`'])
        .map(|part| chunk(serde_json::json!({ "content": part }), None))
        .collect();
    stream.push_str(&chunk(serde_json::json!({}), Some("stop")));
    stream.push_str("data: [DONE]\n\n");
    stream
}

struct Home {
    dir: TempDir,
    folder: std::path::PathBuf,
}

impl Home {
    fn with_model(server: &ModelServer) -> Self {
        let dir = tempfile::tempdir().expect("home");
        let folder = dir.path().join("work");
        std::fs::create_dir_all(dir.path().join(".agiworkforce")).expect("config folder");
        std::fs::create_dir(&folder).expect("work folder");
        std::fs::write(
            dir.path().join(".agiworkforce/config.toml"),
            format!(
                "[default]\nprovider = \"lmstudio\"\nmodel = \"{MODEL}\"\n\n[providers.lmstudio]\nbase_url = \"{}\"\n",
                server.base_url
            ),
        )
        .expect("config");
        Self { dir, folder }
    }

    fn trusted(server: &ModelServer) -> Self {
        let home = Self::with_model(server);
        let init = home.run(&["init"]);
        assert!(init.status.success(), "{}", stderr(&init));
        home
    }

    fn run_in(&self, folder: &Path, args: &[&str]) -> Output {
        support::agi()
            .args(args)
            .current_dir(folder)
            .stdin(Stdio::null())
            .env("HOME", self.dir.path())
            .env("AGIWORKFORCE_HOME", self.dir.path().join(".agiworkforce"))
            .env("AGIWORKFORCE_API_BASE", "http://127.0.0.1:9")
            .env("AGI_AUTH_BASE", "http://127.0.0.1:9")
            .env("AGIWORKFORCE_NO_KEYRING", "1")
            .env_remove("AGIWORKFORCE_JWT")
            .output()
            .expect("run agi")
    }

    fn run(&self, args: &[&str]) -> Output {
        self.run_in(&self.folder, args)
    }

    fn git(&self, args: &[&str]) {
        let done = Command::new("git")
            .args(["-c", "user.name=a", "-c", "user.email=a@example.test"])
            .args(args)
            .current_dir(&self.folder)
            .env("HOME", self.dir.path())
            .status()
            .expect("run git");
        assert!(done.success(), "git {args:?}");
    }
}

fn stdout(output: &Output) -> String {
    String::from_utf8_lossy(&output.stdout).into_owned()
}

fn stderr(output: &Output) -> String {
    String::from_utf8_lossy(&output.stderr).into_owned()
}

#[test]
fn a_piped_answer_is_what_the_model_wrote() {
    let answer = "# Title\n\nUse a_b_c, Vec<String>, <b>bold</b>, **b** and 2*3*4.\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n```py\ndef __init__(self):\n\treturn a_b\n```";
    let server = ModelServer::answering(answer);
    let home = Home::trusted(&server);

    let text = home.run(&["go"]);
    assert_eq!(stdout(&text), format!("{answer}\n"), "{}", stderr(&text));

    let json = home.run(&["--output-format", "json", "go"]);
    let json: serde_json::Value = serde_json::from_str(&stdout(&json)).expect("json");
    assert_eq!(json["response"], answer);
}

#[test]
fn wrong_use_ends_with_code_2_and_reaches_no_model() {
    let server = ModelServer::answering("one");
    let home = Home::trusted(&server);
    let id = "123e4567-e89b-42d3-a456-426614174000";
    let first = home.run(&["--session-id", id, "go"]);
    assert!(first.status.success(), "{}", stderr(&first));
    let asked = server.chats();

    for (args, says) in [
        (&["--temperature", "7", "go"][..], "from 0.0 to 1.0"),
        (&["--session-id", "not-a-uuid", "go"], "a UUID"),
        (&["--settings", "nope", "go"], "user, project"),
        (&["--max-budget-usd", "0", "go"], "above 0"),
        (&["-w", "QA short"], "a worktree name uses"),
        (&[""], "the prompt is empty"),
        (&["  "], "the prompt is empty"),
        (&["exec", ""], "the prompt is empty"),
        (&["background", "start", " "], "the prompt is empty"),
        (&["models", "set", "x", "--provider", "nope"], "lmstudio"),
        (
            &["session", "fork", id, "--at-turn", "99"],
            "--at-turn can only be 0",
        ),
    ] {
        let output = home.run(args);
        let said = stderr(&output);
        assert_eq!(output.status.code(), Some(2), "{args:?}: {said}");
        assert!(said.contains(says), "{args:?}: {said}");
    }
    assert_eq!(server.chats(), asked, "a refused run asked the model");

    let config = std::fs::read_to_string(home.dir.path().join(".agiworkforce/config.toml"));
    assert!(!config.expect("config").contains("nope"));
    let fork = home.run(&["session", "fork", id, "--at-turn", "0", "--as", "kept"]);
    assert!(fork.status.success(), "{}", stderr(&fork));
}

#[test]
fn every_plugin_command_finds_the_plugin_that_info_finds() {
    let server = ModelServer::answering("one");
    let home = Home::trusted(&server);
    let source = home.dir.path().join("plug");
    std::fs::create_dir_all(source.join(".claude-plugin")).expect("plugin folder");
    std::fs::write(
        source.join(".claude-plugin/plugin.json"),
        r#"{"name":"qa-plugin","version":"1.0.0"}"#,
    )
    .expect("manifest");
    let source = source.display().to_string();
    let install = home.run(&["plugin", "install", &source, "--unsafe-no-integrity"]);
    assert!(install.status.success(), "{}", stderr(&install));

    let state = |name: &str| stdout(&home.run(&["plugin", "info", name]));
    for name in ["qa-plugin", "plug"] {
        for (action, after) in [("disable", "disabled"), ("enable", "enabled")] {
            let output = home.run(&["plugin", action, name]);
            assert!(
                output.status.success(),
                "{action} {name}: {}",
                stderr(&output)
            );
            assert!(state(name).contains(after), "{}", state(name));
        }
    }
    let update = stderr(&home.run(&["plugin", "update", "qa-plugin"]));
    assert!(update.contains("installed from a folder"), "{update}");
    let removed = home.run(&["plugin", "remove", "qa-plugin"]);
    assert!(removed.status.success(), "{}", stderr(&removed));
    assert!(!home.dir.path().join(".agiworkforce/plugins/plug").exists());
    let gone = home.run(&["plugin", "remove", "qa-plugin"]);
    assert_eq!(gone.status.code(), Some(1));
    assert!(stderr(&gone).contains("no plugin named 'qa-plugin' is installed"));
}

#[test]
fn a_worktree_of_a_trusted_folder_runs_in_a_script_and_an_untrusted_one_does_not() {
    let server = ModelServer::answering("one");
    let home = Home::with_model(&server);
    home.git(&["init", "-q"]);
    home.git(&["commit", "-q", "--allow-empty", "-m", "one"]);

    let refused = home.run(&["go", "-w", "early"]);
    assert_eq!(refused.status.code(), Some(1));
    assert!(
        stderr(&refused).contains("not trusted"),
        "{}",
        stderr(&refused)
    );
    assert_eq!(server.chats(), 0);

    assert!(home.run(&["init"]).status.success());
    let ran = home.run(&["go", "-w", "later"]);
    assert_eq!(stdout(&ran), "one\n", "{}", stderr(&ran));
}

#[test]
fn an_account_command_says_it_is_cloud_and_how_to_sign_in() {
    let server = ModelServer::answering("one");
    let home = Home::trusted(&server);
    for args in [
        &["projects", "list"][..],
        &["schedules", "list"],
        &["memory", "list"],
        &["keys"],
        &["code", "list"],
        &["usage"],
    ] {
        let output = home.run(args);
        let said = format!("{}{}", stdout(&output), stderr(&output));
        assert!(said.contains("part of AGI Cloud"), "{args:?}: {said}");
        assert!(said.contains("agi login"), "{args:?}: {said}");
    }
    let auto = home.run(&["--auto", "go"]);
    assert_eq!(auto.status.code(), Some(77));
    let said = stderr(&auto);
    assert!(
        said.contains("not signed in") && said.contains("agi login"),
        "{said}"
    );
    assert!(!said.contains("Unknown model"), "{said}");
    assert_eq!(server.chats(), 0);
}
