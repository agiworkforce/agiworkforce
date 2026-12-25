//! Models a person names themselves at a provider the catalog lists no model
//! for: `nvidia/<model>`, `perplexity/<model>`, `ollama-cloud/<model>`. The
//! name goes to the provider as typed. Nothing else is known about such a
//! model, so its tools, context size and price are said to be unknown.

use std::collections::HashMap;
use std::sync::Mutex;
use std::time::Duration;

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};

use super::provider_dispatch::{built_in_provider_from_name, resolve_key};
use super::{endpoint, Provider};
use crate::config::CliConfig;
use crate::model_catalog::Model;

const CHAT_COMPLETIONS: &str = "/chat/completions";
const CACHE_FILE: &str = "cache/provider_models.json";
const CACHE_TTL_SECS: i64 = 6 * 3600;
const REFRESH_RETRY_SECS: i64 = 60;
const MEMO_TTL_SECS: i64 = 3;
const LIST_TIMEOUT: Duration = Duration::from_secs(8);

struct NamedProvider {
    key: &'static str,
    /// The provider's own ids are `vendor/model`, so a name with one `/` is
    /// such an id and not this provider's prefix before one.
    ids_name_a_vendor: bool,
    /// The provider lists the models of this API at `/models`. Perplexity's
    /// list is for another of its APIs, so its names are typed.
    lists_models: bool,
}

const NAMED: &[NamedProvider] = &[
    NamedProvider {
        key: "nvidia",
        ids_name_a_vendor: true,
        lists_models: true,
    },
    NamedProvider {
        key: "perplexity",
        ids_name_a_vendor: false,
        lists_models: false,
    },
    NamedProvider {
        key: "ollama-cloud",
        ids_name_a_vendor: false,
        lists_models: true,
    },
];

fn of_key(key: &str) -> Option<&'static NamedProvider> {
    NAMED.iter().find(|named| named.key == key)
}

fn of_provider(provider: &Provider) -> Option<&'static NamedProvider> {
    of_key(endpoint::config_key(provider))
}

/// Whether models of `provider` are run by the name a person types.
pub(crate) fn runs_named_models(provider: &Provider) -> bool {
    of_provider(provider).is_some()
}

/// The provider `model` names before its first `/`, when that provider runs
/// models by name.
pub(crate) fn provider_named_in(model: &str) -> Option<Provider> {
    let (head, rest) = model.trim().split_once('/')?;
    let provider = built_in_provider_from_name(head)?;
    (!rest.trim().is_empty() && runs_named_models(&provider)).then_some(provider)
}

/// The provider named in `model` when a key for it is here. Without one the
/// same name may still be a catalog model of a gateway such as OpenRouter.
pub(crate) fn provider_with_key_named_in(config: &CliConfig, model: &str) -> Option<Provider> {
    provider_named_in(model).filter(|provider| resolve_key(config, provider).is_ok())
}

fn wire_name_at<'a>(named: &NamedProvider, model: &'a str) -> &'a str {
    let model = model.trim();
    let own_prefix = |name: &str| endpoint::built_in_config_key(name) == Some(named.key);
    match model.split_once('/') {
        Some((head, rest)) if own_prefix(head) && !rest.is_empty() => {
            if !named.ids_name_a_vendor || rest.contains('/') {
                rest
            } else {
                model
            }
        }
        _ => model,
    }
}

/// The name `provider` is sent for a session's `model`.
pub(crate) fn wire_name<'a>(provider_key: &str, model: &'a str) -> &'a str {
    of_key(provider_key).map_or(model, |named| wire_name_at(named, model))
}

/// The name a session on `provider` keeps for `model`: one that no catalog
/// entry of another provider shares, or that model's price, context size and
/// abilities would be shown for this one.
pub(crate) fn session_name(provider: &Provider, model: &str) -> String {
    let Some(named) = of_provider(provider) else {
        return model.to_string();
    };
    let wire = wire_name_at(named, model);
    let qualified = format!("{}/{wire}", named.key);
    if crate::model_catalog::find(&qualified).is_some() {
        wire.to_string()
    } else {
        qualified
    }
}

/// Whether the CLI knows nothing about `model` but its name.
pub(crate) fn facts_unknown(provider: &Provider, model: &str) -> bool {
    runs_named_models(provider) && crate::model_catalog::find(model).is_none()
}

pub(crate) const FACTS_UNKNOWN: &str = "Tools, context size and price: not known";

/// What `/models <name>` says about a model that is only a name.
pub(crate) fn describe(model: &str) -> Option<String> {
    let provider = provider_named_in(model)?;
    if crate::model_catalog::find(model).is_some() {
        return None;
    }
    Some(format!(
        "{}  ({}, with your key)\n  {FACTS_UNKNOWN}. The name goes to the provider as you typed it.",
        crate::terminal_text::sanitize_single_line(model),
        crate::design_system::provider_label(&provider)
    ))
}

#[cfg(test)]
pub(crate) fn unknown_model_of(key: &str, wire: &str) -> Option<Model> {
    Some(unknown_model(
        of_key(key)?,
        &built_in_provider_from_name(key)?,
        wire,
    ))
}

/// A named model as a row beside the catalog's. Zero and `false` are how the
/// catalog type holds a figure nobody stated.
fn unknown_model(named: &NamedProvider, provider: &Provider, wire: &str) -> Model {
    Model {
        id: session_name(provider, wire),
        provider: named.key.to_string(),
        display_name: wire.to_string(),
        context_window: 0,
        max_output_tokens: 0,
        input_price_per_1m: 0.0,
        output_price_per_1m: 0.0,
        cache_read_price_per_1m: 0.0,
        cache_write_price_per_1m: 0.0,
        supports_tools: false,
        supports_vision: false,
        supports_reasoning: false,
        supports_audio_input: false,
        supports_audio_output: false,
        supports_pdf: false,
        release_date: String::new(),
        status: "active".to_string(),
        cloud_eligible: false,
        requires_environment: None,
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct ListedModels {
    fetched_at: i64,
    /// Another address is another server with models of its own.
    url: String,
    ids: Vec<String>,
}

type Cache = HashMap<String, ListedModels>;

fn cache_path() -> Option<std::path::PathBuf> {
    Some(CliConfig::config_dir().ok()?.join(CACHE_FILE))
}

fn read_cache() -> Cache {
    cache_path()
        .and_then(|path| std::fs::read_to_string(path).ok())
        .and_then(|content| serde_json::from_str(&content).ok())
        .unwrap_or_default()
}

fn save(key: &str, listed: ListedModels) {
    let Some(path) = cache_path() else { return };
    let mut cache = read_cache();
    cache.insert(key.to_string(), listed);
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string(&cache) {
        let _ = std::fs::write(path, json);
    }
}

/// A provider that lists its models, with the key and address to ask it with.
struct Source {
    named: &'static NamedProvider,
    provider: Provider,
    key: String,
    endpoint: endpoint::ProviderEndpoint,
    url: String,
}

fn sources(config: &CliConfig) -> Vec<Source> {
    NAMED
        .iter()
        .filter(|named| named.lists_models)
        .filter_map(|named| {
            let provider = built_in_provider_from_name(named.key)?;
            let key = resolve_key(config, &provider).ok()??;
            let endpoint = endpoint::provider_endpoint(config, &provider).ok()?;
            let url = format!("{}/models", endpoint.url.strip_suffix(CHAT_COMPLETIONS)?);
            Some(Source {
                named,
                provider,
                key,
                endpoint,
                url,
            })
        })
        .collect()
}

impl Source {
    fn cached(&self, cache: &Cache) -> Option<ListedModels> {
        cache
            .get(self.named.key)
            .filter(|listed| listed.url == self.url)
            .cloned()
    }

    fn models(&self, listed: &ListedModels) -> Vec<Model> {
        listed
            .ids
            .iter()
            .map(|id| unknown_model(self.named, &self.provider, id))
            .collect()
    }

    async fn fetch(&self) -> Result<ListedModels> {
        let body: serde_json::Value =
            super::streaming::client_for_endpoint(&self.provider, &self.endpoint)?
                .get(&self.url)
                .bearer_auth(&self.key)
                .timeout(LIST_TIMEOUT)
                .send()
                .await?
                .error_for_status()?
                .json()
                .await?;
        let data = body
            .get("data")
            .and_then(serde_json::Value::as_array)
            .context("the answer is not a list of models")?;
        let mut ids: Vec<String> = data
            .iter()
            .filter_map(|entry| entry.get("id")?.as_str())
            .map(|id| {
                crate::terminal_text::sanitize_single_line(id)
                    .trim()
                    .to_string()
            })
            .filter(|id| !id.is_empty())
            .collect();
        ids.sort();
        ids.dedup();
        let listed = ListedModels {
            fetched_at: chrono::Utc::now().timestamp(),
            url: self.url.clone(),
            ids,
        };
        save(self.named.key, listed.clone());
        Ok(listed)
    }
}

fn is_fresh(listed: &ListedModels, now: i64) -> bool {
    (0..CACHE_TTL_SECS).contains(&now.saturating_sub(listed.fetched_at))
}

/// One provider's list: its models, or why they could not be read now.
pub(crate) struct ProviderModels {
    pub label: String,
    pub models: Result<Vec<Model>>,
}

/// The lists of every provider a key is here for, asked for again when the
/// last answer is old. An old answer stands when the provider does not answer.
pub(crate) async fn list(config: &CliConfig) -> Vec<ProviderModels> {
    let cache = read_cache();
    let now = chrono::Utc::now().timestamp();
    let asked = sources(config).into_iter().map(|source| {
        let cached = source.cached(&cache);
        async move {
            let models = match cached {
                Some(listed) if is_fresh(&listed, now) => Ok(source.models(&listed)),
                old => match (source.fetch().await, old) {
                    (Ok(listed), _) => Ok(source.models(&listed)),
                    (Err(_), Some(listed)) => Ok(source.models(&listed)),
                    (Err(error), None) => Err(error),
                },
            };
            ProviderModels {
                label: crate::design_system::provider_label(&source.provider),
                models,
            }
        }
    });
    futures_util::future::join_all(asked).await
}

static MEMO: Mutex<Option<(i64, Vec<Model>)>> = Mutex::new(None);
static LAST_REFRESH: Mutex<i64> = Mutex::new(i64::MIN);

/// The models last listed, for the picker, which asks on every keystroke. A
/// missing or old list is asked for in the background.
pub(crate) fn picker_models(config: &CliConfig) -> Vec<Model> {
    let now = chrono::Utc::now().timestamp();
    let mut memo = MEMO
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    if let Some((read_at, models)) = memo.as_ref() {
        if now - read_at < MEMO_TTL_SECS {
            return models.clone();
        }
    }
    let cache = read_cache();
    let sources = sources(config);
    let stale = sources.iter().any(|source| {
        source
            .cached(&cache)
            .is_none_or(|listed| !is_fresh(&listed, now))
    });
    if stale {
        refresh(config, now);
    }
    let models: Vec<Model> = sources
        .iter()
        .filter_map(|source| Some(source.models(&source.cached(&cache)?)))
        .flatten()
        .collect();
    *memo = Some((now, models.clone()));
    models
}

fn refresh(config: &CliConfig, now: i64) {
    let Ok(runtime) = tokio::runtime::Handle::try_current() else {
        return;
    };
    let mut last = LAST_REFRESH
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    if now.saturating_sub(*last) < REFRESH_RETRY_SECS {
        return;
    }
    *last = now;
    let config = config.clone();
    runtime.spawn(async move {
        list(&config).await;
    });
}

/// Whether a provider refused a request because it carried tools. The CLI
/// does not know beforehand which named models take them.
pub(crate) fn refuses_tools(error: &anyhow::Error) -> bool {
    match error.downcast_ref::<crate::errors::CliError>() {
        Some(crate::errors::CliError::Api {
            status: 400 | 404 | 422 | 501,
            message,
            ..
        }) => {
            let message = message.to_lowercase();
            ["tool", "function call", "function_call"]
                .iter()
                .any(|word| message.contains(word))
        }
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::provider_from_name;

    fn with_key(name: &str, address: Option<&str>) -> CliConfig {
        let mut config = CliConfig::default();
        config.providers.insert(
            name.to_string(),
            crate::config::ProviderConfig {
                api_key_env: Some("PATH".to_string()),
                base_url: address.map(str::to_string),
            },
        );
        config
    }

    #[test]
    fn a_name_is_sent_as_the_provider_writes_it() {
        for (key, typed, sent) in [
            ("nvidia", "nvidia/vendor/model", "vendor/model"),
            ("nvidia", "nim/vendor/model", "vendor/model"),
            ("nvidia", "vendor/model", "vendor/model"),
            ("nvidia", "nvidia/model", "nvidia/model"),
            ("nvidia", "nvidia/nvidia/model", "nvidia/model"),
            ("perplexity", "perplexity/model", "model"),
            ("perplexity", "model", "model"),
            ("ollama-cloud", "ollama-cloud/model:120b", "model:120b"),
            ("ollama-cloud", "model:120b", "model:120b"),
            ("openrouter", "nvidia/vendor/model", "nvidia/vendor/model"),
        ] {
            assert_eq!(wire_name(key, typed), sent, "{key} {typed}");
            let provider = provider_from_name(key).expect(key);
            let kept = session_name(&provider, typed);
            assert_eq!(wire_name(key, &kept), sent, "{typed} kept as {kept}");
            assert_eq!(session_name(&provider, &kept), kept, "{typed}");
        }
    }

    #[test]
    fn a_session_name_never_reads_another_providers_catalog_entry() {
        let catalog = crate::model_catalog::catalog();
        let mut shared = 0;
        for model in catalog.all() {
            let Some(provider) = provider_named_in(&model.id) else {
                continue;
            };
            shared += 1;
            let kept = session_name(&provider, &model.id);
            assert!(catalog.find(&kept).is_none(), "{} kept as {kept}", model.id);
            assert!(facts_unknown(&provider, &kept));
        }
        assert!(
            shared > 0,
            "no gateway lists a name of these providers any more"
        );
    }

    #[test]
    fn a_name_two_providers_know_goes_to_the_one_a_key_is_here_for() {
        let Some(shared) = crate::model_catalog::catalog().all().iter().find(|model| {
            provider_named_in(&model.id)
                .is_some_and(|provider| endpoint::config_key(&provider) == "perplexity")
        }) else {
            return;
        };
        let config = with_key("perplexity", None);
        let own = provider_with_key_named_in(&config, &shared.id).expect("own key");
        assert_eq!(endpoint::config_key(&own), "perplexity");
        assert!(crate::models::resolve_selected_provider(&shared.id, Some("perplexity")).is_ok());
    }

    /// A sign-in that takes a key and can run nothing with it.
    #[test]
    fn every_provider_that_takes_a_key_has_a_model_to_run() {
        for name in crate::models::provider_dispatch::selectable_provider_names() {
            let Some(provider) = built_in_provider_from_name(&name) else {
                continue;
            };
            if endpoint::protocol_url(&provider).is_none() {
                continue;
            }
            let runs = !crate::model_catalog::models_for(&name).is_empty()
                || crate::models::resolve_selected_provider("a-name-of-its-own", Some(&name))
                    .is_ok();
            assert!(runs, "{name}");
        }
    }

    #[test]
    fn only_a_refusal_that_names_tools_is_taken_as_one() {
        let api = |status, message: &str| {
            anyhow::Error::new(crate::errors::CliError::api("nvidia", status, message))
        };
        assert!(refuses_tools(&api(400, "Tool calling is not supported")));
        assert!(refuses_tools(&api(422, "function calling is not enabled")));
        assert!(!refuses_tools(&api(400, "Invalid model")));
        assert!(!refuses_tools(&api(500, "tool backend down")));
    }

    #[tokio::test]
    async fn a_list_is_read_with_the_key_at_the_address_in_use() {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("bind");
        let address = listener.local_addr().expect("address");
        let server = tokio::spawn(async move {
            let (mut stream, _) = listener.accept().await.expect("accept");
            let mut request = vec![0; 4096];
            let read = stream.read(&mut request).await.expect("read");
            let body =
                r#"{"data":[{"id":"vendor/b"},{"id":"vendor/a"},{"id":""},{"id":"vendor/a"}]}"#;
            let reply = format!(
                "HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{body}",
                body.len()
            );
            stream.write_all(reply.as_bytes()).await.expect("write");
            String::from_utf8_lossy(&request[..read]).to_lowercase()
        });
        let config = with_key("nvidia", Some(&format!("http://{address}/v1")));
        let source = sources(&config)
            .into_iter()
            .find(|source| source.named.key == "nvidia")
            .expect("a key is here");
        let listed = source.fetch().await.expect("list");
        let request = server.await.expect("server");
        assert!(request.starts_with("get /v1/models "), "{request}");
        assert!(request.contains("authorization: bearer "), "{request}");
        let models = source.models(&listed);
        let ids: Vec<&str> = models.iter().map(|model| model.id.as_str()).collect();
        assert_eq!(ids, ["nvidia/vendor/a", "nvidia/vendor/b"]);
        assert_eq!(models[0].display_name, "vendor/a");
    }
}
