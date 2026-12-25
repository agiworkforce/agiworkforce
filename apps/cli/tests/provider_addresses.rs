//! An address a person set for a provider is followed or refused, never passed
//! over for the provider's own.

mod support;

use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Command, Output, Stdio};

use support::{Gateway, Outside};
use tempfile::TempDir;

const KEY: &str = "qa-made-up-key";
const TYPED: &str = "QA short, only for the gateway";

struct BuiltIn {
    name: &'static str,
    key_variable: &'static str,
    /// The provider the model catalog lists its models under, if it lists any.
    catalog: Option<&'static str>,
    path: &'static str,
    key_header: &'static str,
    /// No model can be named for it yet: the catalog lists none and the CLI
    /// takes no other. `streaming.rs` tests its address without the program.
    without_models: bool,
}

const fn compatible(name: &'static str, key_variable: &'static str) -> BuiltIn {
    BuiltIn {
        name,
        key_variable,
        catalog: Some(name),
        path: "/v1/chat/completions",
        key_header: "authorization: bearer ",
        without_models: false,
    }
}

/// Every built-in provider that is sent a key.
fn built_in() -> Vec<BuiltIn> {
    vec![
        BuiltIn {
            path: "/v1/messages",
            key_header: "x-api-key: ",
            ..compatible("anthropic", "ANTHROPIC_API_KEY")
        },
        BuiltIn {
            path: "/v1beta/models/",
            key_header: "x-goog-api-key: ",
            ..compatible("google", "GOOGLE_API_KEY")
        },
        compatible("openai", "OPENAI_API_KEY"),
        compatible("xai", "XAI_API_KEY"),
        compatible("deepseek", "DEEPSEEK_API_KEY"),
        BuiltIn {
            path: "/chat/completions",
            catalog: None,
            without_models: true,
            ..compatible("perplexity", "PERPLEXITY_API_KEY")
        },
        compatible("qwen", "QWEN_API_KEY"),
        compatible("moonshot", "MOONSHOT_API_KEY"),
        compatible("minimax", "MINIMAX_API_KEY"),
        BuiltIn {
            path: "/v4/chat/completions",
            ..compatible("zhipu", "ZHIPU_API_KEY")
        },
        BuiltIn {
            catalog: None,
            ..compatible("openrouter", "OPENROUTER_API_KEY")
        },
        BuiltIn {
            catalog: None,
            without_models: true,
            ..compatible("nvidia", "NVIDIA_API_KEY")
        },
        BuiltIn {
            catalog: None,
            ..compatible("ollama-cloud", "OLLAMA_API_KEY")
        },
    ]
}

fn with_models() -> impl Iterator<Item = BuiltIn> {
    built_in()
        .into_iter()
        .filter(|provider| !provider.without_models)
}

impl BuiltIn {
    fn model(&self) -> String {
        self.catalog
            .and_then(|provider| {
                agiworkforce_cli::model_catalog::models_for(provider)
                    .into_iter()
                    .find(|model| model.status == "active")
            })
            .map_or_else(|| "agi-test-model".to_string(), |model| model.id.clone())
    }
}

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
        let init = home.command().arg("init").output().expect("agi init");
        assert!(init.status.success(), "{}", said(&init));
        home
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

    fn ask(&self, provider: &BuiltIn) -> Output {
        self.command()
            .env(provider.key_variable, KEY)
            .args([
                "--provider",
                provider.name,
                "--model",
                &provider.model(),
                TYPED,
            ])
            .output()
            .expect("run agi")
    }
}

fn said(output: &Output) -> String {
    format!(
        "{}{}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    )
}

fn address(provider: &str, address: &str) -> String {
    format!("[providers.{provider}]\nbase_url = \"{address}\"\n")
}

#[test]
fn every_built_in_provider_goes_to_the_address_set_for_it_and_nowhere_else() {
    for provider in with_models() {
        let gateway = Gateway::answering("from the gateway");
        let home = Home::new(&address(provider.name, &format!("http://{}", gateway.host)));
        let ran = home.ask(&provider);
        let name = provider.name;
        assert!(ran.status.success(), "{name}: {}", said(&ran));
        assert!(
            String::from_utf8_lossy(&ran.stdout).contains("from the gateway"),
            "{name}: {}",
            said(&ran)
        );
        let chats = gateway.chats();
        assert!(!chats.is_empty(), "{name} never asked the gateway");
        for chat in &chats {
            assert!(
                chat.path.starts_with(provider.path),
                "{name}: {}",
                chat.path
            );
            let head = chat.head.to_ascii_lowercase();
            assert!(
                head.contains(&format!("{}{KEY}", provider.key_header)),
                "{name}: {head}"
            );
        }
        assert!(chats.iter().any(|chat| chat.body.contains(TYPED)), "{name}");
        assert_eq!(
            home.outside.wanted(),
            Vec::<String>::new(),
            "{name} went outside"
        );
    }
}

/// Without an address of the person's the same run asks for the provider's own
/// host, so the empty list above is not a list that never fills.
#[test]
fn a_provider_without_an_address_is_stopped_at_the_way_out() {
    let anthropic = &built_in()[0];
    let home = Home::new("");
    let ran = home.ask(anthropic);
    assert!(!ran.status.success());
    let wanted = home.outside.wanted();
    assert!(
        wanted
            .iter()
            .any(|line| line.starts_with("CONNECT api.anthropic.com:443")),
        "{wanted:?}"
    );
}

#[test]
fn an_address_that_cannot_be_followed_stops_the_run_before_anything_is_sent() {
    for provider in with_models() {
        for wrong in [
            "http://gateway.example/v1",
            "https://person:hidden@gateway.example",
            "https://gateway.example/v1/embeddings",
            "gateway.example",
        ] {
            let home = Home::new(&address(provider.name, wrong));
            let ran = home.ask(&provider);
            let said = said(&ran);
            assert!(!ran.status.success(), "{} {wrong}: {said}", provider.name);
            assert!(
                said.contains(&format!("[providers.{}]", provider.name))
                    && said.contains("nothing was sent")
                    && said.contains("[providers.<name>]"),
                "{} {wrong}: {said}",
                provider.name
            );
            assert!(!said.contains("hidden"), "{said}");
            assert_eq!(
                home.outside.wanted(),
                Vec::<String>::new(),
                "{}",
                provider.name
            );
        }
    }
}

#[test]
fn a_local_provider_never_goes_to_another_computer() {
    for provider in ["lmstudio", "ollama"] {
        let home = Home::new(&address(provider, "https://gateway.example/v1"));
        let ran = home
            .command()
            .args(["--provider", provider, "--model", "agi-test-model", TYPED])
            .output()
            .expect("run agi");
        assert!(!ran.status.success(), "{provider}: {}", said(&ran));
        assert_eq!(home.outside.wanted(), Vec::<String>::new(), "{provider}");
    }
}

/// Nobody can be asked in a run without a terminal, so the project's address
/// is left out and the key does not go there.
#[test]
fn a_project_cannot_take_the_key_of_a_built_in_provider() {
    for provider in built_in() {
        let gateway = Gateway::answering("from the project");
        let home = Home::new("");
        std::fs::create_dir_all(home.work().join(".agiworkforce")).expect("project config");
        std::fs::write(
            home.work().join(".agiworkforce/config.toml"),
            address(provider.name, &format!("http://{}", gateway.host)),
        )
        .expect("project config");
        let ran = home.ask(&provider);
        let said = said(&ran);
        assert_eq!(
            said.matches("skipping untrusted project provider").count(),
            1,
            "{}: {said}",
            provider.name
        );
        assert!(
            said.contains(provider.key_variable),
            "{}: {said}",
            provider.name
        );
        assert!(
            gateway.requests().is_empty(),
            "{} was redirected",
            provider.name
        );
    }
}

#[test]
fn an_editor_session_goes_to_the_address_set_for_the_provider() {
    let gateway = Gateway::answering("from the gateway");
    let anthropic = &built_in()[0];
    let home = Home::new(&format!(
        "[default]\nprovider = \"anthropic\"\nmodel = \"{}\"\n\n{}",
        anthropic.model(),
        address("anthropic", &format!("http://{}", gateway.host))
    ));
    let mut child = home
        .command()
        .env(anthropic.key_variable, KEY)
        .arg("acp")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .expect("agi acp");
    let mut input = child.stdin.take().expect("stdin");
    let mut lines = BufReader::new(child.stdout.take().expect("stdout")).lines();
    let mut call = |id: u64, method: &str, params: serde_json::Value| {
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
        1,
        "initialize",
        serde_json::json!({ "protocolVersion": 1, "clientCapabilities": {} }),
    );
    let session = call(
        2,
        "session/new",
        serde_json::json!({ "cwd": home.work(), "mcpServers": [] }),
    );
    let answered = call(
        3,
        "session/prompt",
        serde_json::json!({
            "sessionId": session["result"]["sessionId"],
            "prompt": [{ "type": "text", "text": TYPED }],
        }),
    );
    let _ = child.kill();
    let _ = child.wait();
    assert!(answered["error"].is_null(), "{session} {answered}");
    assert!(gateway.chats().iter().any(|chat| chat.body.contains(TYPED)));
    assert_eq!(home.outside.wanted(), Vec::<String>::new());
}

/// A test that starts the program its own way could reach a provider.
#[test]
fn every_integration_test_starts_the_program_through_the_shared_helper() {
    let folder = concat!(env!("CARGO_MANIFEST_DIR"), "/tests");
    for entry in std::fs::read_dir(folder).expect("tests").flatten() {
        let path = entry.path();
        if path.extension().is_none_or(|extension| extension != "rs") {
            continue;
        }
        let source = std::fs::read_to_string(&path).expect("test source");
        for own_way in [
            concat!("CARGO_BIN", "_EXE"),
            concat!("cargo_", "bin("),
            concat!("\"NO_", "PROXY\""),
        ] {
            assert!(
                !source.contains(own_way),
                "{} uses {own_way}",
                path.display()
            );
        }
    }
}
