use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};
use std::time::Duration;

use crate::config::CliConfig;

const OLLAMA_DEFAULT_BASE_URL: &str = "http://localhost:11434";
const LMSTUDIO_DEFAULT_BASE_URL: &str = "http://localhost:1234/v1";
const LOCAL_MODEL_TIMEOUT: Duration = Duration::from_millis(2500);
/// Asked before every turn, so a server too busy to say does not hold it up.
const LOADED_CONTEXT_TIMEOUT: Duration = Duration::from_millis(1000);

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiscoveredLocalModel {
    pub id: String,
    pub provider: String,
    pub base_url: String,
    pub source: String,
    /// The server reports the model as loaded in memory right now, so a turn
    /// on it starts without a load that may fail or take minutes.
    #[serde(default)]
    pub loaded: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LocalProbeHealth {
    Running,
    Unreachable,
    Faulty,
    Blocked,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LocalProviderProbe {
    pub provider: String,
    pub base_url: String,
    pub running: bool,
    pub health: LocalProbeHealth,
    /// Models that can hold a chat turn, or whose kind the server does not
    /// state. Every listing a person picks a chat model from reads this.
    pub models: Vec<DiscoveredLocalModel>,
    /// Models the server itself reports as unable to chat (embedding models).
    /// They are never offered as a chat model; they are kept so a refusal can
    /// say why a server with models installed has none to chat with.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub non_chat_models: Vec<String>,
    pub error: Option<String>,
}

/// Why a local server cannot run the model a thread or turn asked for. A
/// client renders it as a typed turn failure naming the provider, so the
/// remedy (start the server, choose a model that can chat) reaches the person
/// instead of a generic sentence.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LocalModelRefusal {
    pub provider: String,
    pub kind: LocalModelRefusalKind,
    /// A model on the same server that can chat, when one is known.
    pub alternative_model: Option<String>,
    message: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LocalModelRefusalKind {
    /// The server did not answer, or answered wrongly.
    ServerUnavailable,
    /// The server answered and does not serve the model.
    ModelNotInstalled,
    /// The server reports the model as one that cannot chat.
    NotAChatModel,
    /// The server serves no model that can be confirmed to chat.
    NoChatModel,
    /// Auto was asked of a local provider. Auto routes within Managed Cloud
    /// and does not choose among the models installed on this machine.
    AutoNotLocal,
}

impl LocalModelRefusal {
    pub fn new(
        provider: impl Into<String>,
        kind: LocalModelRefusalKind,
        message: impl Into<String>,
    ) -> Self {
        Self {
            provider: provider.into(),
            kind,
            alternative_model: None,
            message: message.into(),
        }
    }

    pub fn with_alternative_model(mut self, model: Option<String>) -> Self {
        self.alternative_model = model;
        self
    }

    pub fn message(&self) -> &str {
        &self.message
    }

    /// The refusal as the wire's turn failure. A server that is down is a
    /// provider that could not be reached and may answer once it is started;
    /// every other refusal is a model choice the person has to change.
    pub fn turn_failure(&self) -> agiworkforce_protocol::developer_session::TurnFailure {
        use agiworkforce_protocol::developer_session::{TurnFailure, TurnFailureCode};
        let code = match self.kind {
            LocalModelRefusalKind::ServerUnavailable => TurnFailureCode::ProviderUnavailable,
            LocalModelRefusalKind::ModelNotInstalled
            | LocalModelRefusalKind::NotAChatModel
            | LocalModelRefusalKind::NoChatModel
            | LocalModelRefusalKind::AutoNotLocal => TurnFailureCode::InvalidRequest,
        };
        let mut failure =
            TurnFailure::new(code, self.message.clone()).with_provider(self.provider.clone());
        failure.alternative_model = self.alternative_model.clone();
        failure
    }
}

impl std::fmt::Display for LocalModelRefusal {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str(&self.message)
    }
}

impl std::error::Error for LocalModelRefusal {}

#[derive(Debug, Deserialize)]
struct OllamaTagsResponse {
    #[serde(default)]
    models: Vec<OllamaModel>,
}

#[derive(Debug, Deserialize)]
struct OllamaShowResponse {
    #[serde(default)]
    capabilities: Vec<String>,
    /// Set for a model Ollama serves from another host (its cloud models).
    #[serde(default)]
    remote_host: Option<String>,
    /// What the model file states, each under its architecture's name.
    #[serde(default)]
    model_info: serde_json::Map<String, serde_json::Value>,
}

impl OllamaShowResponse {
    fn most_context(&self) -> Option<usize> {
        let architecture = self.model_info.get("general.architecture")?.as_str()?;
        let most = self
            .model_info
            .get(&format!("{architecture}.context_length"))?
            .as_u64()?;
        usize::try_from(most).ok().filter(|tokens| *tokens > 0)
    }
}

#[derive(Debug, Deserialize)]
struct OllamaModel {
    name: Option<String>,
    model: Option<String>,
    /// Stated by `/api/ps` for a model in memory.
    #[serde(default)]
    context_length: Option<usize>,
}

#[derive(Debug, Deserialize)]
struct OpenAiModelsResponse {
    #[serde(default)]
    data: Vec<OpenAiModel>,
}

#[derive(Debug, Deserialize)]
struct OpenAiModel {
    id: String,
}

pub fn configured_local_base_url(config: &CliConfig, provider: &str) -> String {
    match provider {
        "ollama" => config
            .base_url("ollama")
            .unwrap_or_else(|| OLLAMA_DEFAULT_BASE_URL.to_string()),
        "lmstudio" => config
            .base_url("lmstudio")
            .unwrap_or_else(|| LMSTUDIO_DEFAULT_BASE_URL.to_string()),
        _ => String::new(),
    }
}

pub(crate) fn local_client_builder() -> reqwest::ClientBuilder {
    reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .no_proxy()
}

pub async fn discover_all(config: &CliConfig) -> Vec<LocalProviderProbe> {
    let client = local_client_builder()
        .timeout(LOCAL_MODEL_TIMEOUT)
        .build()
        .context("failed to build isolated Local discovery client");
    discover_all_with_client(config, client).await
}

async fn discover_all_with_client(
    config: &CliConfig,
    client: Result<reqwest::Client>,
) -> Vec<LocalProviderProbe> {
    let ollama = configured_local_base_url(config, "ollama");
    let lmstudio = configured_local_base_url(config, "lmstudio");
    let client = match client {
        Ok(client) => client,
        Err(error) => {
            return [("ollama", ollama), ("lmstudio", lmstudio)]
                .into_iter()
                .map(|(provider, base_url)| {
                    failed_probe(
                        LocalProbeHealth::Faulty,
                        provider,
                        base_url,
                        error.to_string(),
                    )
                })
                .collect();
        }
    };
    let (mut ollama_probe, mut lmstudio_probe) = tokio::join!(
        probe_ollama(&client, &ollama),
        probe_openai_compatible_local(&client, "lmstudio", &lmstudio)
    );
    tokio::join!(
        classify_ollama_models(&client, &mut ollama_probe),
        classify_lmstudio_models(&client, &mut lmstudio_probe)
    );
    vec![ollama_probe, lmstudio_probe]
}

/// Sort a probe's models by what its server says they are: a model the
/// server reports as unable to chat leaves the chat list, and a model it
/// reports as loaded is marked so. A server that states nothing leaves the
/// list as it was.
fn apply_model_kinds(
    probe: &mut LocalProviderProbe,
    chats: impl Fn(&str) -> Option<bool>,
    loaded: impl Fn(&str) -> bool,
) {
    let (chat, non_chat): (Vec<_>, Vec<_>) = std::mem::take(&mut probe.models)
        .into_iter()
        .partition(|model| chats(&model.id) != Some(false));
    probe.models = chat
        .into_iter()
        .map(|model| DiscoveredLocalModel {
            loaded: loaded(&model.id),
            ..model
        })
        .collect();
    probe.non_chat_models = non_chat.into_iter().map(|model| model.id).collect();
}

async fn classify_lmstudio_models(client: &reqwest::Client, probe: &mut LocalProviderProbe) {
    if !probe.running || probe.models.is_empty() {
        return;
    }
    let Some(listing) = lmstudio_listing(client, &probe.base_url).await else {
        return;
    };
    if listing.names_every_usable_model {
        probe
            .models
            .retain(|model| listing.model(&model.id).is_some());
    }
    apply_model_kinds(
        probe,
        |id| listing.model(id).map(|model| model.can_chat),
        |id| listing.model(id).is_some_and(|model| model.loaded),
    );
}

async fn classify_ollama_models(client: &reqwest::Client, probe: &mut LocalProviderProbe) {
    if !probe.running || probe.models.is_empty() {
        return;
    }
    let base_url = probe.base_url.clone();
    let shows = futures_util::future::join_all(
        probe
            .models
            .iter()
            .map(|model| ollama_show(client, &base_url, &model.id)),
    );
    let (shows, running) = tokio::join!(shows, ollama_running_models(client, &base_url));
    let capabilities: std::collections::HashMap<String, Vec<String>> = probe
        .models
        .iter()
        .zip(shows)
        .filter_map(|(model, show)| Some((model.id.clone(), show?.capabilities)))
        .collect();
    apply_model_kinds(
        probe,
        |id| {
            capabilities
                .get(id)
                .and_then(|found| chat_capability(found))
        },
        |id| running.contains_key(id),
    );
}

/// Whether a model's stated capabilities let it complete text: `None` when
/// the server states none, as older Ollama servers do.
fn chat_capability(capabilities: &[String]) -> Option<bool> {
    (!capabilities.is_empty()).then(|| {
        capabilities
            .iter()
            .any(|capability| capability.eq_ignore_ascii_case("completion"))
    })
}

/// The models Ollama holds in memory now and the context each was loaded with,
/// from `/api/ps`. Empty when the server does not answer it.
async fn ollama_running_models(
    client: &reqwest::Client,
    base_url: &str,
) -> std::collections::HashMap<String, Option<usize>> {
    ollama_running(client, base_url).await.unwrap_or_default()
}

async fn ollama_running(
    client: &reqwest::Client,
    base_url: &str,
) -> Option<std::collections::HashMap<String, Option<usize>>> {
    let safe_base = normalize_ollama_host_root(base_url);
    if !is_safe_local_base_url(&safe_base) {
        return None;
    }
    let response = client
        .get(format!("{}/api/ps", safe_base.trim_end_matches('/')))
        .send()
        .await
        .ok()
        .filter(|response| response.status().is_success())?;
    let body = response.json::<OllamaTagsResponse>().await.ok()?;
    Some(
        body.models
            .into_iter()
            .filter_map(|model| {
                let name = model.name.or(model.model)?;
                Some((name, model.context_length.filter(|tokens| *tokens > 0)))
            })
            .collect(),
    )
}

/// How many tokens a local server holds for a model.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LoadedContext {
    Tokens {
        loaded: usize,
        /// The most the model could be loaded with, when the server says so.
        most: Option<usize>,
    },
    /// The server answered, and the model is not in memory. What it will be
    /// loaded with is known only once it is.
    NotLoaded,
    /// The server did not say.
    Unknown,
}

/// The context `model` is loaded with on `provider`: what a chat can use,
/// which is often far less than what the model could be loaded with.
pub async fn loaded_context(config: &CliConfig, provider: &str, model: &str) -> LoadedContext {
    let Ok(client) = local_client_builder()
        .timeout(LOADED_CONTEXT_TIMEOUT)
        .build()
    else {
        return LoadedContext::Unknown;
    };
    let base_url = configured_local_base_url(config, provider);
    match provider {
        "lmstudio" => match lmstudio_listing(&client, &base_url).await {
            None => LoadedContext::Unknown,
            Some(listing) => match listing.model(model) {
                Some(found) if found.loaded => {
                    found
                        .loaded_context
                        .map_or(LoadedContext::Unknown, |loaded| LoadedContext::Tokens {
                            loaded,
                            most: found.most_context,
                        })
                }
                _ => LoadedContext::NotLoaded,
            },
        },
        "ollama" => match ollama_running(&client, &base_url).await {
            None => LoadedContext::Unknown,
            Some(running) => match running
                .get(model)
                .or_else(|| running.get(&format!("{model}:latest")))
            {
                Some(tokens) => match tokens {
                    Some(loaded) => LoadedContext::Tokens {
                        loaded: *loaded,
                        most: ollama_show(&client, &base_url, model)
                            .await
                            .and_then(|details| details.most_context()),
                    },
                    None => LoadedContext::Unknown,
                },
                None => LoadedContext::NotLoaded,
            },
        },
        _ => LoadedContext::Unknown,
    }
}

/// The models a person is offered first, in order: those the server holds in
/// memory now, then the rest, each group keeping the listing's own order. A
/// loaded model is the one the person last ran, and a turn on it does not
/// wait on (or fail in) a load.
pub fn preferred_order(models: &[DiscoveredLocalModel]) -> Vec<&DiscoveredLocalModel> {
    let mut ordered: Vec<&DiscoveredLocalModel> = models.iter().collect();
    ordered.sort_by_key(|model| !model.loaded);
    ordered
}

/// Which of `models` a picker starts on: the configured model when it is
/// listed, otherwise the first model in [`preferred_order`].
pub fn default_model_index(models: &[DiscoveredLocalModel], configured: Option<&str>) -> usize {
    configured
        .and_then(|configured| models.iter().position(|model| model.id == configured))
        .or_else(|| {
            preferred_order(models)
                .first()
                .and_then(|first| models.iter().position(|model| std::ptr::eq(model, *first)))
        })
        .unwrap_or(0)
}

pub fn discovered_models(probes: &[LocalProviderProbe]) -> Vec<DiscoveredLocalModel> {
    let mut models: Vec<DiscoveredLocalModel> = probes
        .iter()
        .flat_map(|probe| probe.models.clone())
        .collect();
    models.sort_by(|a, b| a.provider.cmp(&b.provider).then(a.id.cmp(&b.id)));
    models.dedup_by(|a, b| a.provider == b.provider && a.id == b.id);
    models
}

pub fn select_discovered_model<'a>(
    models: &'a [DiscoveredLocalModel],
    model: &str,
    current_provider: &str,
) -> Result<Option<&'a DiscoveredLocalModel>> {
    let ollama_default_tag = (!model.contains(':')).then(|| format!("{model}:latest"));
    let mut matches: Vec<&DiscoveredLocalModel> = models
        .iter()
        .filter(|candidate| {
            candidate.id == model
                || (candidate.provider == "ollama"
                    && ollama_default_tag.as_deref() == Some(candidate.id.as_str()))
        })
        .collect();
    matches.sort_by_key(|candidate| candidate.id != model);
    let Some(first) = matches.first().copied() else {
        return Ok(None);
    };
    if matches
        .iter()
        .all(|candidate| candidate.provider == first.provider)
    {
        return Ok(Some(first));
    }
    if let Some(current) = matches
        .iter()
        .copied()
        .find(|candidate| candidate.provider == current_provider)
    {
        return Ok(Some(current));
    }
    let mut providers: Vec<&str> = matches
        .iter()
        .map(|candidate| candidate.provider.as_str())
        .collect();
    providers.sort_unstable();
    providers.dedup();
    bail!(
        "model '{model}' is installed in several local providers ({}); switch to one of them first or run `agi models set {model} --provider <provider>`",
        providers.join(", ")
    )
}

/// The models a run on `provider` may take when none was named, in the order
/// `agi models scan` and the first-run local picker list them. No cloud model
/// ever stands in for them.
pub fn installed_models(probes: &[LocalProviderProbe], provider: &str) -> Result<Vec<String>> {
    Ok(chat_models_of(probes, provider)?
        .into_iter()
        .map(|model| model.id)
        .collect())
}

/// The chat models a running `provider` serves, sorted, or the refusal that
/// says why there are none.
fn chat_models_of(
    probes: &[LocalProviderProbe],
    provider: &str,
) -> Result<Vec<DiscoveredLocalModel>> {
    let Some(probe) = probes.iter().find(|probe| probe.provider == provider) else {
        bail!("{provider} is not a local model server this CLI can scan");
    };
    if !probe.running {
        // An unreachable probe's error already says how to start the server.
        return Err(LocalModelRefusal::new(
            &probe.provider,
            LocalModelRefusalKind::ServerUnavailable,
            format!(
                "{} at {} is not available: {}",
                probe.provider,
                probe.base_url,
                probe
                    .error
                    .as_deref()
                    .unwrap_or("server did not respond. Start it, then try again.")
            ),
        )
        .into());
    }
    let models = discovered_models(std::slice::from_ref(probe));
    if models.is_empty() && !probe.non_chat_models.is_empty() {
        return Err(no_chat_model(probe, &probe.non_chat_models).into());
    }
    if models.is_empty() {
        return Err(LocalModelRefusal::new(
            &probe.provider,
            LocalModelRefusalKind::NoChatModel,
            format!(
                "{} at {} has no installed models. Pull or load one, then run `agi models scan`, or choose a model with `--model`.",
                probe.provider, probe.base_url
            ),
        )
        .into());
    }
    Ok(models)
}

fn no_chat_model(probe: &LocalProviderProbe, passed_over: &[String]) -> LocalModelRefusal {
    LocalModelRefusal::new(
        &probe.provider,
        LocalModelRefusalKind::NoChatModel,
        format!(
            "{} at {} has no model that can be confirmed to chat on this machine ({}). Pull or load a chat model, or choose one with `--model`.",
            probe.provider,
            probe.base_url,
            passed_over.join(", ")
        ),
    )
}

/// The installed model a run takes when none was named: the first, in
/// [`preferred_order`], that can hold a chat turn on this machine. A model the
/// server reports as unable to (an embedding model) never reaches the list; a
/// model served from another host (an Ollama cloud model, which would take a
/// Local run off the machine unasked) is passed over, and so is an Ollama
/// model whose details cannot be read, since nothing then shows it stays on
/// the machine. One whose details name no capabilities is taken, since older
/// servers do not report them.
pub async fn first_chat_model(
    client: &reqwest::Client,
    probes: &[LocalProviderProbe],
    provider: &str,
) -> Result<String> {
    let candidates = chat_models_of(probes, provider)?;
    let Some(probe) = probes.iter().find(|probe| probe.provider == provider) else {
        bail!("{provider} is not a local model server this CLI can scan");
    };
    for model in preferred_order(&candidates) {
        let chats = match provider {
            "ollama" => ollama_model_chats(client, &probe.base_url, &model.id).await,
            _ => None,
        };
        if chats != Some(false) {
            return Ok(model.id.clone());
        }
    }
    let passed_over: Vec<String> = candidates
        .into_iter()
        .map(|model| model.id)
        .chain(probe.non_chat_models.iter().cloned())
        .collect();
    Err(no_chat_model(probe, &passed_over).into())
}

/// The chat model a run on this machine takes when nothing names a provider,
/// as (provider, model): the first running server whose chosen chat model
/// (see [`first_chat_model`]) is loaded, otherwise the first running server
/// that has a chat model at all. `None` when no local server can chat.
pub async fn preferred_local_chat_model(config: &CliConfig) -> Option<(String, String)> {
    let client = local_client_builder()
        .timeout(LOCAL_MODEL_TIMEOUT)
        .build()
        .ok()?;
    let probes = discover_all_with_client(config, Ok(client.clone())).await;
    let mut first_unloaded = None;
    for probe in probes.iter().filter(|probe| probe.running) {
        let Ok(model) = first_chat_model(&client, &probes, &probe.provider).await else {
            continue;
        };
        if probe
            .models
            .iter()
            .any(|candidate| candidate.id == model && candidate.loaded)
        {
            return Some((probe.provider.clone(), model));
        }
        first_unloaded.get_or_insert((probe.provider.clone(), model));
    }
    first_unloaded
}

/// Ollama's details for `model`, or `None` when they cannot be read.
async fn ollama_show(
    client: &reqwest::Client,
    base_url: &str,
    model: &str,
) -> Option<OllamaShowResponse> {
    let safe_base = normalize_ollama_host_root(base_url);
    if !is_safe_local_base_url(&safe_base) {
        return None;
    }
    let url = format!("{}/api/show", safe_base.trim_end_matches('/'));
    client
        .post(url)
        .json(&serde_json::json!({ "model": model }))
        .send()
        .await
        .ok()
        .filter(|response| response.status().is_success())?
        .json::<OllamaShowResponse>()
        .await
        .ok()
}

/// Whether Ollama says `model` completes text on this machine: `false` for a
/// model served from another host and, failing closed, for one whose
/// `/api/show` cannot be read (a cloud model is told apart only there);
/// `None` when the details name no capabilities.
async fn ollama_model_chats(client: &reqwest::Client, base_url: &str, model: &str) -> Option<bool> {
    let Some(body) = ollama_show(client, base_url, model).await else {
        return Some(false);
    };
    if body
        .remote_host
        .as_deref()
        .is_some_and(|host| !host.trim().is_empty())
    {
        return Some(false);
    }
    chat_capability(&body.capabilities)
}

#[derive(Debug, Deserialize)]
struct LmStudioV0Response {
    #[serde(default)]
    data: Vec<LmStudioV0Model>,
}

#[derive(Debug, Deserialize)]
struct LmStudioV0Model {
    id: String,
    #[serde(rename = "type")]
    kind: Option<String>,
    /// `loaded` or `not-loaded`.
    #[serde(default)]
    state: Option<String>,
    #[serde(default)]
    loaded_context_length: Option<usize>,
    #[serde(default)]
    max_context_length: Option<usize>,
}

#[derive(Debug, Deserialize)]
struct LmStudioV1Response {
    models: Vec<LmStudioV1Model>,
}

#[derive(Debug, Deserialize)]
struct LmStudioV1Model {
    key: String,
    #[serde(rename = "type")]
    kind: Option<String>,
    #[serde(default)]
    loaded_instances: Vec<LmStudioInstance>,
    #[serde(default)]
    max_context_length: Option<usize>,
}

#[derive(Debug, Deserialize)]
struct LmStudioInstance {
    id: String,
    #[serde(default)]
    config: LmStudioInstanceConfig,
}

#[derive(Debug, Default, Deserialize)]
struct LmStudioInstanceConfig {
    #[serde(default)]
    context_length: Option<usize>,
}

/// What LM Studio says of one model.
#[derive(Debug, Clone, Default)]
struct LmStudioModel {
    can_chat: bool,
    loaded: bool,
    loaded_context: Option<usize>,
    most_context: Option<usize>,
}

#[derive(Debug, Default)]
struct LmStudioListing {
    models: std::collections::HashMap<String, LmStudioModel>,
    /// The list leaves out only what a chat cannot run on its own, such as the
    /// draft models of speculative decoding, which the older lists call `llm`.
    names_every_usable_model: bool,
}

impl LmStudioListing {
    fn model(&self, id: &str) -> Option<&LmStudioModel> {
        self.models.get(id).or_else(|| {
            let (key, _quantization) = id.split_once('@')?;
            self.models.get(key)
        })
    }

    fn from_v1(body: LmStudioV1Response) -> Option<Self> {
        if body.models.is_empty() {
            return None;
        }
        let mut models = std::collections::HashMap::new();
        for model in body.models {
            let context =
                |instance: &LmStudioInstance| instance.config.context_length.filter(|n| *n > 0);
            // Every chat model is an `llm` in this list, one that also reads
            // images included. It names other kinds that answer no chat.
            let can_chat = model
                .kind
                .as_deref()
                .is_none_or(|kind| kind.eq_ignore_ascii_case("llm"));
            let most_context = model.max_context_length.filter(|n| *n > 0);
            for instance in &model.loaded_instances {
                models.insert(
                    instance.id.clone(),
                    LmStudioModel {
                        can_chat,
                        loaded: true,
                        loaded_context: context(instance),
                        most_context,
                    },
                );
            }
            // A name that stands for several loaded copies may reach any of
            // them, so the one that holds least decides.
            let any_copy = LmStudioModel {
                can_chat,
                loaded: !model.loaded_instances.is_empty(),
                loaded_context: model.loaded_instances.iter().filter_map(context).min(),
                most_context,
            };
            models.entry(model.key).or_insert(any_copy);
        }
        Some(Self {
            models,
            names_every_usable_model: true,
        })
    }

    fn from_v0(body: LmStudioV0Response) -> Self {
        Self {
            models: body
                .data
                .into_iter()
                .map(|model| {
                    let loaded = model
                        .state
                        .as_deref()
                        .is_some_and(|state| state.eq_ignore_ascii_case("loaded"));
                    let details = LmStudioModel {
                        can_chat: !model.kind.as_deref().is_some_and(is_embedding_type),
                        loaded,
                        loaded_context: model.loaded_context_length.filter(|n| loaded && *n > 0),
                        most_context: model.max_context_length.filter(|n| *n > 0),
                    };
                    (model.id, details)
                })
                .collect(),
            names_every_usable_model: false,
        }
    }
}

/// LM Studio's own model list: each model's type, whether it is loaded and
/// with how much context. Its OpenAI-compatible list states none of these.
/// Servers before 0.4.0 have only the v0 list. `None` when neither answers.
async fn lmstudio_listing(client: &reqwest::Client, base_url: &str) -> Option<LmStudioListing> {
    let safe_base = validated_openai_local_base_url(base_url).ok()?;
    let root = safe_base.trim_end_matches('/');
    let root = root.strip_suffix("/v1").unwrap_or(root);
    if let Some(listing) = lmstudio_list::<LmStudioV1Response>(client, root, "v1")
        .await
        .and_then(LmStudioListing::from_v1)
    {
        return Some(listing);
    }
    lmstudio_list::<LmStudioV0Response>(client, root, "v0")
        .await
        .map(LmStudioListing::from_v0)
}

async fn lmstudio_list<T: serde::de::DeserializeOwned>(
    client: &reqwest::Client,
    root: &str,
    version: &str,
) -> Option<T> {
    client
        .get(format!("{root}/api/{version}/models"))
        .send()
        .await
        .ok()
        .filter(|response| response.status().is_success())?
        .json::<T>()
        .await
        .ok()
}

fn is_embedding_type(kind: &str) -> bool {
    matches!(
        kind.to_ascii_lowercase().as_str(),
        "embedding" | "embeddings"
    )
}

/// The model a run takes when the command line names a local provider with
/// `--provider` and no model: `model` itself when it already runs there or was
/// named, otherwise the first installed model that can chat.
pub async fn model_for_named_local_provider(
    config: &CliConfig,
    model: String,
    model_was_named: bool,
    provider_override: Option<&str>,
) -> Result<String> {
    if model_was_named {
        return Ok(model);
    }
    let Some(installed) =
        installed_model_for_named_local_provider(config, &model, provider_override).await?
    else {
        return Ok(model);
    };
    let provider = provider_override.unwrap_or_default().trim();
    eprintln!(
        "Using {installed}, the first model {provider} has installed. Choose another with `--model`."
    );
    Ok(installed)
}

/// The first installed model that can chat on the local provider
/// `provider_override` names, when `model` cannot run there; `None` when it
/// can or no local provider is named. A server that is down or has no chat
/// model is an error, never a cloud model.
pub async fn installed_model_for_named_local_provider(
    config: &CliConfig,
    model: &str,
    provider_override: Option<&str>,
) -> Result<Option<String>> {
    let Some(provider) = crate::models::local_provider_needing_model(model, provider_override)
    else {
        return Ok(None);
    };
    let client = local_client_builder()
        .timeout(LOCAL_MODEL_TIMEOUT)
        .build()
        .context("failed to build isolated Local discovery client")?;
    let probes = discover_all_with_client(config, Ok(client.clone())).await;
    first_chat_model(&client, &probes, provider).await.map(Some)
}

pub async fn probe_ollama(client: &reqwest::Client, base_url: &str) -> LocalProviderProbe {
    let safe_base = normalize_ollama_host_root(base_url);
    if !is_safe_local_base_url(&safe_base) {
        return blocked_probe("ollama", safe_base);
    }

    let url = format!("{}/api/tags", safe_base.trim_end_matches('/'));
    match client.get(url).send().await {
        Ok(resp) if resp.status().is_success() => match resp.json::<OllamaTagsResponse>().await {
            Ok(body) => {
                let mut models = body
                    .models
                    .into_iter()
                    .filter_map(|model| model.name.or(model.model))
                    .map(|id| DiscoveredLocalModel {
                        id,
                        provider: "ollama".to_string(),
                        base_url: safe_base.clone(),
                        source: "ollama:/api/tags".to_string(),
                        loaded: false,
                    })
                    .collect::<Vec<_>>();
                models.sort_by(|a, b| a.id.cmp(&b.id));
                models.dedup_by(|a, b| a.id == b.id);
                LocalProviderProbe {
                    provider: "ollama".to_string(),
                    base_url: safe_base,
                    running: true,
                    health: LocalProbeHealth::Running,
                    models,
                    non_chat_models: Vec::new(),
                    error: None,
                }
            }
            Err(error) => failed_probe(
                LocalProbeHealth::Faulty,
                "ollama",
                safe_base,
                format!("invalid /api/tags JSON: {error}"),
            ),
        },
        Ok(resp) => failed_probe(
            LocalProbeHealth::Faulty,
            "ollama",
            safe_base,
            format!("/api/tags returned HTTP {}", resp.status()),
        ),
        Err(error) => {
            // The transport's own text ("error sending request for url ...")
            // is not something a person can act on; the server is simply not up.
            tracing::debug!("ollama probe at {safe_base} failed: {error}");
            failed_probe(
                LocalProbeHealth::Unreachable,
                "ollama",
                safe_base,
                UNREACHABLE_OLLAMA.to_string(),
            )
        }
    }
}

const UNREACHABLE_OLLAMA: &str = "Start Ollama, then run `ollama pull <model>` if needed.";
const UNREACHABLE_OPENAI_COMPATIBLE: &str = "Start the local server and load a model.";

pub async fn probe_openai_compatible_local(
    client: &reqwest::Client,
    provider: &str,
    base_url: &str,
) -> LocalProviderProbe {
    let safe_base = match validated_openai_local_base_url(base_url) {
        Ok(base_url) => base_url,
        Err(_) => return blocked_probe(provider, normalize_openai_base_url(base_url)),
    };

    let url = openai_models_url(&safe_base);
    match client.get(url).send().await {
        Ok(resp) if resp.status().is_success() => match resp.json::<OpenAiModelsResponse>().await {
            Ok(body) => {
                let mut models = body
                    .data
                    .into_iter()
                    .map(|model| DiscoveredLocalModel {
                        id: model.id,
                        provider: provider.to_string(),
                        base_url: safe_base.clone(),
                        source: format!("{provider}:/v1/models"),
                        loaded: false,
                    })
                    .collect::<Vec<_>>();
                models.sort_by(|a, b| a.id.cmp(&b.id));
                models.dedup_by(|a, b| a.id == b.id);
                LocalProviderProbe {
                    provider: provider.to_string(),
                    base_url: safe_base,
                    running: true,
                    health: LocalProbeHealth::Running,
                    models,
                    non_chat_models: Vec::new(),
                    error: None,
                }
            }
            Err(error) => failed_probe(
                LocalProbeHealth::Faulty,
                provider,
                safe_base,
                format!("invalid /v1/models JSON: {error}"),
            ),
        },
        Ok(resp) => failed_probe(
            LocalProbeHealth::Faulty,
            provider,
            safe_base,
            format!("/v1/models returned HTTP {}", resp.status()),
        ),
        Err(error) => {
            tracing::debug!("{provider} probe at {safe_base} failed: {error}");
            failed_probe(
                LocalProbeHealth::Unreachable,
                provider,
                safe_base,
                UNREACHABLE_OPENAI_COMPATIBLE.to_string(),
            )
        }
    }
}

pub async fn ensure_local_model_available(
    client: &reqwest::Client,
    provider: &str,
    base_url: &str,
    model: &str,
) -> Result<String> {
    let mut probe = match provider {
        "ollama" => probe_ollama(client, base_url).await,
        "lmstudio" => probe_openai_compatible_local(client, provider, base_url).await,
        _ => bail!("unsupported local model provider: {provider}"),
    };

    if !probe.running {
        return Err(LocalModelRefusal::new(
            &probe.provider,
            LocalModelRefusalKind::ServerUnavailable,
            format!(
                "{} at {} is not available: {}",
                probe.provider,
                probe.base_url,
                probe.error.as_deref().unwrap_or("server did not respond")
            ),
        )
        .into());
    }

    let ollama_default_tag =
        (provider == "ollama" && !model.contains(':')).then(|| format!("{model}:latest"));
    let served = probe
        .models
        .iter()
        .find(|candidate| {
            candidate.id == model || ollama_default_tag.as_deref() == Some(candidate.id.as_str())
        })
        .map(|candidate| candidate.id.clone());
    if let Some(served) = served {
        if model_states_it_cannot_chat(client, &probe, &served).await {
            classify_probe(client, &mut probe).await;
            return Err(LocalModelRefusal::new(
                &probe.provider,
                LocalModelRefusalKind::NotAChatModel,
                format!(
                    "{} reports '{served}' as a model that cannot chat (an embedding model). Choose a chat model{}.",
                    probe.provider,
                    chat_model_suggestion(&probe)
                ),
            )
            .with_alternative_model(preferred_order(&probe.models).first().map(|m| m.id.clone()))
            .into());
        }
        return Ok(probe.base_url);
    }

    classify_probe(client, &mut probe).await;
    let installed = if probe.models.is_empty() {
        "no installed chat models reported".to_string()
    } else {
        probe
            .models
            .iter()
            .map(|candidate| candidate.id.as_str())
            .collect::<Vec<_>>()
            .join(", ")
    };
    Err(LocalModelRefusal::new(
        &probe.provider,
        LocalModelRefusalKind::ModelNotInstalled,
        format!(
            "{} model '{}' is not installed at {} ({installed}). Select an installed model with `agi models scan`, or pull/load the model first.",
            probe.provider, model, probe.base_url
        ),
    )
    .with_alternative_model(preferred_order(&probe.models).first().map(|m| m.id.clone()))
    .into())
}

async fn classify_probe(client: &reqwest::Client, probe: &mut LocalProviderProbe) {
    match probe.provider.as_str() {
        "ollama" => classify_ollama_models(client, probe).await,
        "lmstudio" => classify_lmstudio_models(client, probe).await,
        _ => {}
    }
}

/// Whether the server states that `model` cannot hold a chat turn. A server
/// that states nothing, or cannot be read, is not taken as a refusal: the
/// person named this model, and the turn's own error is then the answer.
async fn model_states_it_cannot_chat(
    client: &reqwest::Client,
    probe: &LocalProviderProbe,
    model: &str,
) -> bool {
    match probe.provider.as_str() {
        "lmstudio" => lmstudio_listing(client, &probe.base_url)
            .await
            .is_some_and(|listing| listing.model(model).is_some_and(|found| !found.can_chat)),
        "ollama" => {
            ollama_show(client, &probe.base_url, model)
                .await
                .and_then(|show| chat_capability(&show.capabilities))
                == Some(false)
        }
        _ => false,
    }
}

fn chat_model_suggestion(probe: &LocalProviderProbe) -> String {
    preferred_order(&probe.models)
        .first()
        .map(|model| format!(", such as {}", model.id))
        .unwrap_or_else(|| " after pulling or loading one".to_string())
}

pub async fn ollama_model_supports_tools(
    client: &reqwest::Client,
    base_url: &str,
    model: &str,
) -> Result<bool> {
    let safe_base = normalize_ollama_host_root(base_url);
    if !is_safe_local_base_url(&safe_base) {
        bail!(
            "blocked unsafe Ollama URL for model capability check: {}",
            safe_base
        );
    }

    let url = format!("{}/api/show", safe_base.trim_end_matches('/'));
    let resp = client
        .post(&url)
        .json(&serde_json::json!({ "model": model }))
        .send()
        .await
        .with_context(|| format!("failed to query Ollama model capabilities at {url}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        bail!("/api/show returned HTTP {status}: {body}");
    }

    let body = resp
        .json::<OllamaShowResponse>()
        .await
        .context("invalid Ollama /api/show JSON")?;
    Ok(ollama_capabilities_support_tools(&body.capabilities))
}

fn ollama_capabilities_support_tools(capabilities: &[String]) -> bool {
    capabilities
        .iter()
        .any(|capability| capability.eq_ignore_ascii_case("tools"))
}

/// A server that is not up is told how to start it; only a server that
/// answered wrongly carries a technical reason, under its own label.
fn probe_error_line(health: LocalProbeHealth, error: &str) -> String {
    match health {
        LocalProbeHealth::Unreachable => format!("  {error}\n"),
        _ => format!("  error: {error}\n"),
    }
}

pub fn format_probe_report(probes: &[LocalProviderProbe]) -> String {
    let mut out = String::from("Local model servers\n");
    for probe in probes {
        let status = if probe.running {
            "running"
        } else {
            "not running"
        };
        out.push_str(&format!(
            "\n{}  {}  {}\n",
            probe.provider, status, probe.base_url
        ));
        if let Some(error) = &probe.error {
            out.push_str(&probe_error_line(probe.health, error));
        }
        if probe.models.is_empty() {
            out.push_str("  models: none discovered\n");
        } else {
            out.push_str("  models:\n");
            for model in &probe.models {
                out.push_str(&format!("    - {}\n", model.id));
            }
        }
        if !probe.non_chat_models.is_empty() {
            out.push_str(&format!(
                "  not offered for chat (embedding models): {}\n",
                probe.non_chat_models.join(", ")
            ));
        }
    }
    out
}

pub fn format_discovered_models(models: &[DiscoveredLocalModel]) -> String {
    if models.is_empty() {
        return "No local models discovered. Start Ollama or LM Studio, then run `agi models scan` again.".to_string();
    }
    let mut out = String::from("Discovered local models\n");
    for model in models {
        out.push_str(&format!(
            "  {:<12} {:<36} {}\n",
            model.provider, model.id, model.base_url
        ));
    }
    out
}

fn normalize_ollama_host_root(base_url: &str) -> String {
    let mut base = strip_chat_completions(base_url.trim())
        .trim_end_matches('/')
        .to_string();
    for suffix in ["/v1", "/api"] {
        if base.ends_with(suffix) {
            base.truncate(base.len() - suffix.len());
        }
    }
    if base.is_empty() {
        OLLAMA_DEFAULT_BASE_URL.to_string()
    } else {
        base
    }
}

fn normalize_openai_base_url(base_url: &str) -> String {
    let base = strip_chat_completions(base_url.trim())
        .trim_end_matches('/')
        .to_string();
    if base.is_empty() {
        LMSTUDIO_DEFAULT_BASE_URL.to_string()
    } else {
        base
    }
}

fn validated_openai_local_base_url(base_url: &str) -> Result<String> {
    let normalized = normalize_openai_base_url(base_url);
    if !is_safe_local_base_url(&normalized) {
        bail!("blocked unsafe local OpenAI-compatible URL: {}", normalized);
    }
    let parsed = reqwest::Url::parse(&normalized)
        .with_context(|| format!("invalid local OpenAI-compatible URL: {normalized}"))?;
    if parsed.query().is_some() || parsed.fragment().is_some() {
        bail!(
            "local OpenAI-compatible URL must not contain a query or fragment: {}",
            normalized
        );
    }
    Ok(normalized)
}

fn strip_chat_completions(base_url: &str) -> &str {
    base_url
        .strip_suffix("/chat/completions")
        .unwrap_or(base_url)
}

fn openai_models_url(base_url: &str) -> String {
    let base = base_url.trim_end_matches('/');
    if base.ends_with("/v1") {
        format!("{base}/models")
    } else {
        format!("{base}/v1/models")
    }
}

/// Build the chat-completions endpoint for a loopback OpenAI-compatible server.
///
/// The input may be a server root, a `/v1` base, or an existing full
/// `/chat/completions` URL. The returned endpoint always derives from the same
/// normalized and validated local base used by discovery and availability
/// checks.
pub fn openai_chat_completions_url(base_url: &str) -> Result<String> {
    let safe_base = validated_openai_local_base_url(base_url)?;
    let base = safe_base.trim_end_matches('/');
    if base.ends_with("/v1") {
        Ok(format!("{base}/chat/completions"))
    } else {
        Ok(format!("{base}/v1/chat/completions"))
    }
}

fn is_safe_local_base_url(base_url: &str) -> bool {
    crate::models::provider_dispatch::is_safe_provider_base_url(base_url)
        && base_url.starts_with("http://")
}

fn blocked_probe(provider: &str, base_url: String) -> LocalProviderProbe {
    failed_probe(
        LocalProbeHealth::Blocked,
        provider,
        base_url,
        "blocked unsafe local model URL; use http://localhost, http://127.0.0.1, or http://[::1]"
            .to_string(),
    )
}

fn failed_probe(
    health: LocalProbeHealth,
    provider: &str,
    base_url: String,
    error: String,
) -> LocalProviderProbe {
    LocalProviderProbe {
        provider: provider.to_string(),
        base_url,
        running: false,
        health,
        models: Vec::new(),
        non_chat_models: Vec::new(),
        error: Some(error),
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    fn installed(provider: &str, id: &str) -> DiscoveredLocalModel {
        DiscoveredLocalModel {
            id: id.to_string(),
            provider: provider.to_string(),
            base_url: "http://localhost:1".to_string(),
            source: format!("{provider}:fixture"),
            loaded: false,
        }
    }

    fn running(provider: &str, ids: &[&str]) -> LocalProviderProbe {
        LocalProviderProbe {
            provider: provider.to_string(),
            base_url: "http://localhost:1".to_string(),
            running: true,
            health: LocalProbeHealth::Running,
            models: ids.iter().map(|id| installed(provider, id)).collect(),
            non_chat_models: Vec::new(),
            error: None,
        }
    }

    #[test]
    fn a_local_provider_without_a_named_model_takes_its_first_installed_one() {
        let probes = vec![
            running("ollama", &["fixture-b:latest", "fixture-a:latest"]),
            running("lmstudio", &["lmstudio-fixture"]),
        ];
        assert_eq!(
            installed_models(&probes, "ollama").expect("installed")[0],
            "fixture-a:latest"
        );
        assert_eq!(
            installed_models(&probes, "lmstudio").expect("installed")[0],
            "lmstudio-fixture"
        );
    }

    #[test]
    fn a_local_provider_with_nothing_installed_says_so_instead_of_a_cloud_model() {
        let empty = installed_models(&[running("ollama", &[])], "ollama")
            .expect_err("nothing installed")
            .to_string();
        assert!(empty.contains("has no installed models"), "{empty}");
        assert!(empty.contains("--model"), "{empty}");

        let down = failed_probe(
            LocalProbeHealth::Unreachable,
            "ollama",
            "http://localhost:1".to_string(),
            "connection refused".to_string(),
        );
        let stopped = installed_models(&[down], "ollama")
            .expect_err("server down")
            .to_string();
        assert!(
            stopped.contains("is not available: connection refused"),
            "{stopped}"
        );

        let unreachable = installed_models(
            &[failed_probe(
                LocalProbeHealth::Unreachable,
                "ollama",
                "http://localhost:1".to_string(),
                "not reachable: connection refused. Start Ollama, then run `ollama pull <model>` if needed.".to_string(),
            )],
            "ollama",
        )
        .expect_err("server down")
        .to_string();
        assert!(!unreachable.contains(".."), "{unreachable}");
        assert_eq!(unreachable.matches("Start ").count(), 1, "{unreachable}");
        assert!(!unreachable.contains("--model"), "{unreachable}");
    }

    #[test]
    fn a_server_that_is_not_up_reports_how_to_start_it_and_no_transport_error() {
        let probes = [
            failed_probe(
                LocalProbeHealth::Unreachable,
                "ollama",
                "http://localhost:11434".to_string(),
                UNREACHABLE_OLLAMA.to_string(),
            ),
            failed_probe(
                LocalProbeHealth::Unreachable,
                "lmstudio",
                "http://localhost:1234/v1".to_string(),
                UNREACHABLE_OPENAI_COMPATIBLE.to_string(),
            ),
        ];
        let report = format_probe_report(&probes);
        assert!(!report.contains("error sending request"), "{report}");
        assert!(!report.contains("error:"), "{report}");
        assert!(
            report.contains("  Start Ollama, then run `ollama pull <model>` if needed."),
            "{report}"
        );
        assert!(
            report.contains("  Start the local server and load a model."),
            "{report}"
        );
    }

    #[test]
    fn a_server_that_answered_wrongly_keeps_its_technical_reason_under_a_label() {
        let probes = [failed_probe(
            LocalProbeHealth::Faulty,
            "ollama",
            "http://localhost:11434".to_string(),
            "/api/tags returned HTTP 500".to_string(),
        )];
        assert!(format_probe_report(&probes).contains("  error: /api/tags returned HTTP 500"));
    }

    #[tokio::test]
    async fn a_named_model_or_one_the_local_provider_runs_is_kept_without_a_scan() {
        let config = CliConfig::default();
        let cloud = crate::model_catalog::catalog()
            .all()
            .iter()
            .find(|model| model.cloud_eligible)
            .map(|model| model.id.clone())
            .expect("the bundled catalog names a cloud model");
        assert_eq!(
            model_for_named_local_provider(&config, cloud.clone(), true, Some("ollama"))
                .await
                .expect("a named model is the user's choice"),
            cloud
        );
        assert_eq!(
            model_for_named_local_provider(
                &config,
                "fixture-chat:7b".to_string(),
                false,
                Some("ollama")
            )
            .await
            .expect("an Ollama-shaped model runs on Ollama"),
            "fixture-chat:7b"
        );
        assert_eq!(
            model_for_named_local_provider(&config, cloud.clone(), false, None)
                .await
                .expect("no provider named"),
            cloud
        );
    }

    #[tokio::test]
    async fn a_named_lmstudio_provider_runs_the_model_its_server_serves_not_the_cloud_default() {
        use axum::{routing::get, Json, Router};

        let router = Router::new().route(
            "/v1/models",
            get(|| async {
                Json(serde_json::json!({
                    "object": "list",
                    "data": [{"id": "agi-local-default-fixture"}]
                }))
            }),
        );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("bind LM Studio fixture");
        let address = listener.local_addr().expect("fixture address");
        let server = tokio::spawn(async move {
            axum::serve(listener, router)
                .await
                .expect("serve LM Studio fixture");
        });
        let mut config = CliConfig::default();
        config.providers.insert(
            "lmstudio".to_string(),
            crate::config::ProviderConfig {
                api_key_env: None,
                base_url: Some(format!("http://{address}/v1")),
            },
        );
        let cloud = crate::model_catalog::catalog()
            .all()
            .iter()
            .find(|model| model.cloud_eligible)
            .map(|model| model.id.clone())
            .expect("the bundled catalog names a cloud model");

        let chosen = model_for_named_local_provider(&config, cloud, false, Some("lmstudio")).await;
        server.abort();

        assert_eq!(
            chosen.expect("the fixture serves a model"),
            "agi-local-default-fixture"
        );
    }

    pub(crate) async fn serve_local_fixture(
        router: axum::Router,
    ) -> (String, tokio::task::JoinHandle<()>) {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("bind local server fixture");
        let address = listener.local_addr().expect("fixture address");
        let server = tokio::spawn(async move {
            axum::serve(listener, router)
                .await
                .expect("serve local server fixture");
        });
        (format!("http://{address}"), server)
    }

    pub(crate) fn ollama_fixture(
        installed: &'static [(&'static str, &'static [&'static str])],
    ) -> axum::Router {
        ollama_fixture_with_unreadable_details(installed, &[])
    }

    /// An Ollama server whose `/api/show` answers 500 for the models in
    /// `unreadable`, as a server does when it cannot read a model's details.
    pub(crate) fn ollama_fixture_with_unreadable_details(
        installed: &'static [(&'static str, &'static [&'static str])],
        unreadable: &'static [&'static str],
    ) -> axum::Router {
        use axum::{
            http::StatusCode,
            response::IntoResponse,
            routing::{get, post},
            Json, Router,
        };
        Router::new()
            .route(
                "/api/tags",
                get(move || async move {
                    Json(serde_json::json!({
                        "models": installed
                            .iter()
                            .map(|(name, _)| serde_json::json!({"name": name}))
                            .collect::<Vec<_>>()
                    }))
                }),
            )
            .route(
                "/api/show",
                post(move |Json(request): Json<serde_json::Value>| async move {
                    let asked = request["model"].as_str().unwrap_or_default().to_string();
                    if unreadable.contains(&asked.as_str()) {
                        return StatusCode::INTERNAL_SERVER_ERROR.into_response();
                    }
                    let capabilities = installed
                        .iter()
                        .find(|(name, _)| *name == asked)
                        .map(|(_, capabilities)| capabilities.to_vec())
                        .unwrap_or_default();
                    if asked.ends_with("-cloud") {
                        return Json(serde_json::json!({
                            "capabilities": capabilities,
                            "remote_host": "https://ollama.com:443",
                            "remote_model": asked
                        }))
                        .into_response();
                    }
                    Json(serde_json::json!({ "capabilities": capabilities })).into_response()
                }),
            )
    }

    fn cloud_default() -> String {
        crate::model_catalog::catalog()
            .all()
            .iter()
            .find(|model| model.cloud_eligible)
            .map(|model| model.id.clone())
            .expect("the bundled catalog names a cloud model")
    }

    #[tokio::test]
    async fn a_named_ollama_provider_passes_over_cloud_and_embedding_models_to_a_local_chat_model()
    {
        let (base, server) = serve_local_fixture(ollama_fixture(&[
            ("a-fixture:7b-cloud", &["completion", "tools"]),
            ("bge-fixture:latest", &["embedding"]),
            ("chat-fixture:latest", &["completion", "tools"]),
        ]))
        .await;
        let mut config = CliConfig::default();
        config.providers.insert(
            "ollama".to_string(),
            crate::config::ProviderConfig {
                api_key_env: None,
                base_url: Some(base),
            },
        );

        let chosen =
            model_for_named_local_provider(&config, cloud_default(), false, Some("ollama")).await;
        server.abort();

        assert_eq!(
            chosen.expect("a chat model is installed"),
            "chat-fixture:latest"
        );
    }

    #[tokio::test]
    async fn an_ollama_server_that_does_not_report_capabilities_keeps_the_first_model() {
        let (base, server) = serve_local_fixture(ollama_fixture(&[
            ("a-fixture:latest", &[]),
            ("b-fixture:latest", &[]),
        ]))
        .await;
        let mut config = CliConfig::default();
        config.providers.insert(
            "ollama".to_string(),
            crate::config::ProviderConfig {
                api_key_env: None,
                base_url: Some(base),
            },
        );

        let chosen =
            model_for_named_local_provider(&config, cloud_default(), false, Some("ollama")).await;
        server.abort();

        assert_eq!(chosen.expect("unknown is taken"), "a-fixture:latest");
    }

    #[tokio::test]
    async fn an_ollama_model_whose_details_cannot_be_read_is_never_picked_for_a_local_run() {
        let (base, server) = serve_local_fixture(ollama_fixture_with_unreadable_details(
            &[
                ("a-fixture:7b-cloud", &["completion"]),
                ("chat-fixture:latest", &["completion"]),
            ],
            &["a-fixture:7b-cloud"],
        ))
        .await;
        let mut config = CliConfig::default();
        config.providers.insert(
            "ollama".to_string(),
            crate::config::ProviderConfig {
                api_key_env: None,
                base_url: Some(base),
            },
        );

        let chosen =
            model_for_named_local_provider(&config, cloud_default(), false, Some("ollama")).await;
        server.abort();

        assert_eq!(
            chosen.expect("the readable local model is chosen"),
            "chat-fixture:latest"
        );
    }

    #[tokio::test]
    async fn an_ollama_server_that_cannot_read_any_model_refuses_instead_of_guessing() {
        let (base, server) = serve_local_fixture(ollama_fixture_with_unreadable_details(
            &[("a-fixture:7b-cloud", &["completion"])],
            &["a-fixture:7b-cloud"],
        ))
        .await;
        let mut config = CliConfig::default();
        config.providers.insert(
            "ollama".to_string(),
            crate::config::ProviderConfig {
                api_key_env: None,
                base_url: Some(base),
            },
        );

        let refused =
            model_for_named_local_provider(&config, cloud_default(), false, Some("ollama")).await;
        server.abort();

        let refused = refused
            .expect_err("no model is confirmed local")
            .to_string();
        assert!(refused.contains("can be confirmed to chat"), "{refused}");
        assert!(refused.contains("--model"), "{refused}");
    }

    #[tokio::test]
    async fn an_ollama_server_with_only_embedding_models_says_so() {
        let (base, server) =
            serve_local_fixture(ollama_fixture(&[("bge-fixture:latest", &["embedding"])])).await;
        let mut config = CliConfig::default();
        config.providers.insert(
            "ollama".to_string(),
            crate::config::ProviderConfig {
                api_key_env: None,
                base_url: Some(base),
            },
        );

        let refused =
            model_for_named_local_provider(&config, cloud_default(), false, Some("ollama")).await;
        server.abort();

        let refused = refused.expect_err("no model can chat").to_string();
        assert!(
            refused.contains("no model that can be confirmed to chat on this machine"),
            "{refused}"
        );
        assert!(refused.contains("bge-fixture:latest"), "{refused}");
        assert!(refused.contains("--model"), "{refused}");
    }

    #[tokio::test]
    async fn a_named_lmstudio_provider_passes_over_an_embedding_model_to_one_that_chats() {
        use axum::{routing::get, Json, Router};

        let router = Router::new()
            .route(
                "/v1/models",
                get(|| async {
                    Json(serde_json::json!({
                        "object": "list",
                        "data": [{"id": "a-embed-fixture"}, {"id": "b-chat-fixture"}]
                    }))
                }),
            )
            .route(
                "/api/v0/models",
                get(|| async {
                    Json(serde_json::json!({
                        "object": "list",
                        "data": [
                            {"id": "a-embed-fixture", "type": "embeddings"},
                            {"id": "b-chat-fixture", "type": "llm"}
                        ]
                    }))
                }),
            );
        let (base, server) = serve_local_fixture(router).await;
        let mut config = CliConfig::default();
        config.providers.insert(
            "lmstudio".to_string(),
            crate::config::ProviderConfig {
                api_key_env: None,
                base_url: Some(format!("{base}/v1")),
            },
        );

        let chosen =
            model_for_named_local_provider(&config, cloud_default(), false, Some("lmstudio")).await;
        server.abort();

        assert_eq!(chosen.expect("a chat model is loaded"), "b-chat-fixture");
    }

    /// An LM Studio server stating each model's (id, type, state) on its own
    /// list, as `/api/v0/models` does; its OpenAI list names only the ids.
    pub(crate) fn lmstudio_fixture(
        models: &'static [(&'static str, &'static str, &'static str)],
    ) -> axum::Router {
        use axum::{routing::get, Json, Router};
        Router::new()
            .route(
                "/v1/models",
                get(move || async move {
                    Json(serde_json::json!({
                        "object": "list",
                        "data": models
                            .iter()
                            .map(|(id, _, _)| serde_json::json!({ "id": id }))
                            .collect::<Vec<_>>()
                    }))
                }),
            )
            .route(
                "/api/v0/models",
                get(move || async move {
                    Json(serde_json::json!({
                        "object": "list",
                        "data": models
                            .iter()
                            .map(|(id, kind, state)| {
                                serde_json::json!({ "id": id, "type": kind, "state": state })
                            })
                            .collect::<Vec<_>>()
                    }))
                }),
            )
    }

    /// The models LM Studio reports on a machine with an embedding model, an
    /// unloaded chat model that sorts first, and a loaded one.
    pub(crate) const LMSTUDIO_MIXED: &[(&str, &str, &str)] = &[
        ("a-chat-unloaded-fixture", "llm", "not-loaded"),
        ("b-chat-loaded-fixture", "vlm", "loaded"),
        ("text-embedding-fixture", "embeddings", "not-loaded"),
    ];

    /// Both local servers pointed at fixtures or at a closed port, so a test
    /// never reads a real server on the machine running it.
    pub(crate) fn local_config(ollama: &str, lmstudio: &str) -> CliConfig {
        let mut config = CliConfig::default();
        for (provider, base_url) in [("ollama", ollama), ("lmstudio", lmstudio)] {
            config.providers.insert(
                provider.to_string(),
                crate::config::ProviderConfig {
                    api_key_env: None,
                    base_url: Some(base_url.to_string()),
                },
            );
        }
        config
    }

    const CLOSED_PORT: &str = "http://127.0.0.1:1";

    #[tokio::test]
    async fn discovery_never_offers_an_lmstudio_embedding_model_for_chat() {
        let (base, server) = serve_local_fixture(lmstudio_fixture(LMSTUDIO_MIXED)).await;
        let config = local_config(CLOSED_PORT, &format!("{base}/v1"));

        let probes = discover_all(&config).await;
        server.abort();

        let listed: Vec<String> = discovered_models(&probes)
            .into_iter()
            .map(|model| model.id)
            .collect();
        assert_eq!(
            listed,
            ["a-chat-unloaded-fixture", "b-chat-loaded-fixture"],
            "the embedding model must not be listed for chat"
        );
        let lmstudio = probes
            .iter()
            .find(|probe| probe.provider == "lmstudio")
            .expect("lmstudio probe");
        assert_eq!(lmstudio.non_chat_models, ["text-embedding-fixture"]);
        assert!(format_probe_report(&probes).contains("text-embedding-fixture"));
    }

    /// [`lmstudio_fixture`] on a server that also answers the v1 list.
    fn lmstudio_v1_fixture(
        openai: &'static [(&'static str, &'static str, &'static str)],
        v1: serde_json::Value,
    ) -> axum::Router {
        lmstudio_fixture(openai).route(
            "/api/v1/models",
            axum::routing::get(move || async move { axum::Json(v1) }),
        )
    }

    const LMSTUDIO_WITH_HELPER: &[(&str, &str, &str)] = &[
        ("maker/chat-fixture", "vlm", "loaded"),
        ("maker/chat-fixture@q8", "llm", "not-loaded"),
        ("chat-fixture-second-copy", "llm", "loaded"),
        ("chat-fixture-draft", "llm", "not-loaded"),
        ("text-embedding-fixture", "embeddings", "not-loaded"),
    ];

    fn v1_with_helper() -> serde_json::Value {
        serde_json::json!({ "models": [
            { "type": "llm", "key": "maker/chat-fixture", "max_context_length": 1_048_576,
              "loaded_instances": [
                { "id": "maker/chat-fixture", "config": { "context_length": 32_768 } },
                { "id": "chat-fixture-second-copy", "config": { "context_length": 8_192 } }
              ] },
            { "type": "llm", "key": "maker/unloaded-fixture", "max_context_length": 262_144,
              "loaded_instances": [] },
            { "type": "embedding", "key": "text-embedding-fixture", "loaded_instances": [] }
        ]})
    }

    #[tokio::test]
    async fn a_draft_model_is_not_offered_and_every_name_of_a_chat_model_still_is() {
        let (base, server) =
            serve_local_fixture(lmstudio_v1_fixture(LMSTUDIO_WITH_HELPER, v1_with_helper())).await;
        let config = local_config(CLOSED_PORT, &format!("{base}/v1"));

        let probes = discover_all(&config).await;
        server.abort();

        let listed: Vec<(String, bool)> = discovered_models(&probes)
            .into_iter()
            .map(|model| (model.id, model.loaded))
            .collect();
        assert_eq!(
            listed,
            [
                ("chat-fixture-second-copy".to_string(), true),
                ("maker/chat-fixture".to_string(), true),
                ("maker/chat-fixture@q8".to_string(), true),
            ]
        );
        assert!(!format_probe_report(&probes).contains("chat-fixture-draft"));
    }

    #[tokio::test]
    async fn an_older_server_keeps_a_model_its_own_list_does_not_name() {
        use axum::{routing::get, Json, Router};
        let router = Router::new()
            .route(
                "/v1/models",
                get(|| async {
                    Json(serde_json::json!({ "object": "list", "data": [
                        { "id": "chat-fixture" }, { "id": "chat-fixture-alias" }
                    ]}))
                }),
            )
            .route(
                "/api/v0/models",
                get(|| async {
                    Json(serde_json::json!({ "data": [
                        { "id": "chat-fixture", "type": "llm", "state": "loaded" }
                    ]}))
                }),
            );
        let (base, server) = serve_local_fixture(router).await;
        let probes = discover_all(&local_config(CLOSED_PORT, &format!("{base}/v1"))).await;
        server.abort();
        assert_eq!(discovered_models(&probes).len(), 2);
    }

    #[tokio::test]
    async fn a_server_whose_v1_list_says_nothing_hides_nothing() {
        for v1 in [
            serde_json::json!({ "models": [] }),
            serde_json::json!({ "error": "not here" }),
        ] {
            let (base, server) =
                serve_local_fixture(lmstudio_v1_fixture(LMSTUDIO_WITH_HELPER, v1)).await;
            let config = local_config(CLOSED_PORT, &format!("{base}/v1"));
            let probes = discover_all(&config).await;
            server.abort();
            assert_eq!(discovered_models(&probes).len(), 4);
            assert_eq!(probes[1].non_chat_models, ["text-embedding-fixture"]);
        }
    }

    fn loaded_of(loaded: usize, most: usize) -> LoadedContext {
        LoadedContext::Tokens {
            loaded,
            most: Some(most),
        }
    }

    #[tokio::test]
    async fn the_loaded_context_is_read_from_whichever_list_the_server_has() {
        let (base, server) =
            serve_local_fixture(lmstudio_v1_fixture(LMSTUDIO_WITH_HELPER, v1_with_helper())).await;
        let config = local_config(CLOSED_PORT, &format!("{base}/v1"));
        for (model, expected) in [
            ("maker/chat-fixture", loaded_of(32_768, 1_048_576)),
            ("chat-fixture-second-copy", loaded_of(8_192, 1_048_576)),
            ("maker/unloaded-fixture", LoadedContext::NotLoaded),
        ] {
            assert_eq!(loaded_context(&config, "lmstudio", model).await, expected);
        }
        server.abort();
        assert_eq!(
            loaded_context(&config, "lmstudio", "maker/chat-fixture").await,
            LoadedContext::Unknown,
            "a server that does not answer says nothing about the model"
        );

        let older = axum::Router::new()
            .route(
                "/api/v0/models",
                axum::routing::get(|| async {
                    axum::Json(serde_json::json!({ "data": [
                        { "id": "chat-fixture", "type": "llm", "state": "loaded",
                          "max_context_length": 131_072, "loaded_context_length": 4_096 }
                    ]}))
                }),
            )
            .route(
                "/api/ps",
                axum::routing::get(|| async {
                    axum::Json(serde_json::json!({ "models": [
                        { "name": "chat-fixture:latest", "context_length": 4_096 },
                        { "name": "older-server-fixture:latest" }
                    ]}))
                }),
            )
            .route(
                "/api/show",
                axum::routing::post(|| async {
                    axum::Json(serde_json::json!({ "model_info": {
                        "general.architecture": "fixture", "fixture.context_length": 40_960
                    }}))
                }),
            );
        let (base, server) = serve_local_fixture(older).await;
        let config = local_config(&base, &format!("{base}/v1"));
        for (provider, model, expected) in [
            ("lmstudio", "chat-fixture", loaded_of(4_096, 131_072)),
            ("ollama", "chat-fixture", loaded_of(4_096, 40_960)),
            (
                "ollama",
                "older-server-fixture:latest",
                LoadedContext::Unknown,
            ),
            ("ollama", "absent-fixture", LoadedContext::NotLoaded),
        ] {
            assert_eq!(loaded_context(&config, provider, model).await, expected);
        }
        server.abort();
    }

    #[tokio::test]
    async fn the_loaded_context_is_never_asked_at_an_address_that_is_refused() {
        let asked = std::sync::Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let count = std::sync::Arc::clone(&asked);
        let router = axum::Router::new().fallback(move || {
            count.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
            async { axum::Json(serde_json::json!({ "models": [], "data": [] })) }
        });
        let (base, server) = serve_local_fixture(router).await;
        let refused = base.replace("http://", "http://user@");
        let config = local_config(&refused, &format!("{refused}/v1"));
        let allowed = local_config(&base, &format!("{base}/v1"));
        let mut requests = Vec::new();
        for (config, provider) in [
            (&config, "ollama"),
            (&config, "lmstudio"),
            (&allowed, "ollama"),
            (&allowed, "lmstudio"),
        ] {
            let answer = loaded_context(config, provider, "chat-fixture").await;
            requests.push((asked.swap(0, std::sync::atomic::Ordering::SeqCst), answer));
        }
        server.abort();
        assert_eq!(
            requests[..2],
            [(0, LoadedContext::Unknown), (0, LoadedContext::Unknown)]
        );
        assert!(
            requests[2..].iter().all(|(count, _)| *count > 0),
            "{requests:?}"
        );
    }

    #[tokio::test]
    async fn a_decision_model_is_not_offered_for_chat() {
        let v1 = serde_json::json!({ "models": [
            { "type": "llm", "key": "chat-fixture", "loaded_instances": [] },
            { "type": "decision", "key": "decision-fixture", "max_context_length": null,
              "loaded_instances": [{ "id": "decision-fixture", "config": {} }] }
        ]});
        let router = lmstudio_v1_fixture(
            &[
                ("chat-fixture", "llm", "not-loaded"),
                ("decision-fixture", "decision", "loaded"),
            ],
            v1,
        );
        let (base, server) = serve_local_fixture(router).await;
        let config = local_config(CLOSED_PORT, &format!("{base}/v1"));
        let probes = discover_all(&config).await;
        let chosen = preferred_local_chat_model(&config).await;
        server.abort();
        let listed: Vec<String> = discovered_models(&probes)
            .into_iter()
            .map(|model| model.id)
            .collect();
        assert_eq!(listed, ["chat-fixture"]);
        assert_eq!(chosen, Some(("lmstudio".into(), "chat-fixture".into())));
    }

    #[tokio::test]
    async fn discovery_never_offers_an_ollama_embedding_model_for_chat() {
        let (base, server) = serve_local_fixture(ollama_fixture(&[
            ("bge-fixture:latest", &["embedding"]),
            ("chat-fixture:latest", &["completion", "tools"]),
            ("old-server-fixture:latest", &[]),
        ]))
        .await;
        let config = local_config(&base, CLOSED_PORT);

        let probes = discover_all(&config).await;
        server.abort();

        let listed: Vec<String> = discovered_models(&probes)
            .into_iter()
            .map(|model| model.id)
            .collect();
        assert_eq!(
            listed,
            ["chat-fixture:latest", "old-server-fixture:latest"],
            "a model whose server states no capabilities stays listed"
        );
    }

    #[tokio::test]
    async fn a_run_without_a_named_model_takes_the_model_lmstudio_has_loaded() {
        let (base, server) = serve_local_fixture(lmstudio_fixture(LMSTUDIO_MIXED)).await;
        let config = local_config(CLOSED_PORT, &format!("{base}/v1"));

        let chosen =
            model_for_named_local_provider(&config, cloud_default(), false, Some("lmstudio")).await;
        server.abort();

        assert_eq!(
            chosen.expect("a loaded chat model"),
            "b-chat-loaded-fixture",
            "the loaded model wins over the first one alphabetically"
        );
    }

    #[test]
    fn a_picker_starts_on_the_configured_model_then_on_a_loaded_one() {
        let mut models = vec![
            installed("lmstudio", "a-unloaded"),
            installed("lmstudio", "b-loaded"),
            installed("lmstudio", "c-unloaded"),
        ];
        models[1].loaded = true;

        assert_eq!(default_model_index(&models, Some("c-unloaded")), 2);
        assert_eq!(default_model_index(&models, Some("not-listed")), 1);
        assert_eq!(default_model_index(&models, None), 1);
        models[1].loaded = false;
        assert_eq!(default_model_index(&models, None), 0);
        assert_eq!(default_model_index(&[], None), 0);
    }

    #[tokio::test]
    async fn a_turn_on_an_embedding_model_is_refused_as_one_that_cannot_chat() {
        let (base, server) = serve_local_fixture(lmstudio_fixture(LMSTUDIO_MIXED)).await;
        let client = local_client_builder().build().expect("client");

        let refused = ensure_local_model_available(
            &client,
            "lmstudio",
            &format!("{base}/v1"),
            "text-embedding-fixture",
        )
        .await
        .expect_err("an embedding model cannot hold a chat turn");
        server.abort();

        let refusal = refused
            .downcast_ref::<LocalModelRefusal>()
            .expect("a typed local refusal");
        assert_eq!(refusal.kind, LocalModelRefusalKind::NotAChatModel);
        let failure = refusal.turn_failure();
        assert_eq!(
            failure.code,
            agiworkforce_protocol::developer_session::TurnFailureCode::InvalidRequest
        );
        assert_eq!(failure.provider.as_deref(), Some("lmstudio"));
        assert_eq!(
            failure.alternative_model.as_deref(),
            Some("b-chat-loaded-fixture")
        );
        assert!(failure.message.contains("text-embedding-fixture"));
    }

    #[tokio::test]
    async fn a_turn_on_a_local_server_that_is_down_is_typed_as_unreachable() {
        let client = local_client_builder()
            .timeout(LOCAL_MODEL_TIMEOUT)
            .build()
            .expect("client");

        let refused =
            ensure_local_model_available(&client, "lmstudio", "http://127.0.0.1:1/v1", "any")
                .await
                .expect_err("nothing listens there");

        let failure = refused
            .downcast_ref::<LocalModelRefusal>()
            .expect("a typed local refusal")
            .turn_failure();
        assert_eq!(
            failure.code,
            agiworkforce_protocol::developer_session::TurnFailureCode::ProviderUnavailable
        );
        assert_eq!(failure.provider.as_deref(), Some("lmstudio"));
        assert!(failure.retryable);
    }

    #[test]
    fn an_uncataloged_lmstudio_model_is_selectable_from_discovery() {
        let models = vec![
            installed("lmstudio", "local-fixture-a"),
            installed("lmstudio", "local-fixture-b"),
        ];
        let selected = select_discovered_model(&models, "local-fixture-b", "lmstudio")
            .expect("unambiguous")
            .expect("installed");
        assert_eq!(selected.provider, "lmstudio");
        assert_eq!(selected.id, "local-fixture-b");
    }

    #[test]
    fn an_ollama_model_named_without_its_default_tag_is_selectable() {
        let models = vec![installed("ollama", "fixture-chat:latest")];
        let selected = select_discovered_model(&models, "fixture-chat", "lmstudio")
            .expect("unambiguous")
            .expect("installed");
        assert_eq!(selected.provider, "ollama");
    }

    #[test]
    fn a_model_no_local_server_reports_is_not_selected() {
        let models = vec![installed("lmstudio", "local-fixture-a")];
        assert!(
            select_discovered_model(&models, "hosted-fixture", "lmstudio")
                .expect("no ambiguity")
                .is_none()
        );
    }

    #[test]
    fn a_name_shared_by_two_local_providers_follows_the_current_provider_or_is_refused() {
        let models = vec![
            installed("lmstudio", "fixture-shared"),
            installed("ollama", "fixture-shared"),
        ];
        let selected = select_discovered_model(&models, "fixture-shared", "ollama")
            .expect("current provider breaks the tie")
            .expect("installed");
        assert_eq!(selected.provider, "ollama");

        let error = select_discovered_model(&models, "fixture-shared", "openai")
            .expect_err("two local providers and neither is current");
        let message = error.to_string();
        assert!(message.contains("lmstudio, ollama"), "{message}");
    }

    #[tokio::test]
    async fn discovery_client_failure_returns_no_models() {
        let probes = discover_all_with_client(
            &CliConfig::default(),
            Err(anyhow::anyhow!("fixture client build failure")),
        )
        .await;
        assert_eq!(probes.len(), 2);
        for probe in probes {
            assert_eq!(probe.health, LocalProbeHealth::Faulty);
            assert!(!probe.running);
            assert!(probe.models.is_empty());
            assert_eq!(probe.error.as_deref(), Some("fixture client build failure"));
        }
    }

    #[tokio::test]
    async fn local_discovery_and_capability_probes_do_not_follow_redirects() {
        use axum::{response::Redirect, routing::any, Router};
        use std::sync::{
            atomic::{AtomicUsize, Ordering},
            Arc,
        };

        let target_hits = Arc::new(AtomicUsize::new(0));
        let target_hits_for_route = Arc::clone(&target_hits);
        let router = Router::new()
            .route(
                "/redirect-target",
                any(move || {
                    let target_hits = Arc::clone(&target_hits_for_route);
                    async move {
                        target_hits.fetch_add(1, Ordering::SeqCst);
                        "unexpected redirect"
                    }
                }),
            )
            .fallback(|| async { Redirect::temporary("/redirect-target") });
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("bind local redirect fixture");
        let base_url = format!("http://{}", listener.local_addr().expect("fixture address"));
        let server = tokio::spawn(async move {
            axum::serve(listener, router).await.expect("serve fixture");
        });
        let mut config = CliConfig::default();
        for provider in ["ollama", "lmstudio"] {
            config.providers.insert(
                provider.to_string(),
                crate::config::ProviderConfig {
                    api_key_env: None,
                    base_url: Some(base_url.clone()),
                },
            );
        }

        let probes = discover_all(&config).await;
        let client = local_client_builder()
            .timeout(LOCAL_MODEL_TIMEOUT)
            .build()
            .expect("isolated fixture client");
        let capability =
            ollama_model_supports_tools(&client, &base_url, "fixture-local-model").await;
        server.abort();

        assert_eq!(probes.len(), 2);
        for probe in probes {
            assert_eq!(probe.health, LocalProbeHealth::Faulty);
            assert!(!probe.running);
            assert!(probe.models.is_empty());
            assert!(probe.error.expect("redirect error").contains("307"));
        }
        assert!(capability
            .expect_err("redirect must fail")
            .to_string()
            .contains("307"));
        assert_eq!(target_hits.load(Ordering::SeqCst), 0);
    }

    #[test]
    fn ollama_capabilities_detect_tool_support() {
        let capabilities = vec![
            "completion".to_string(),
            "vision".to_string(),
            "tools".to_string(),
        ];
        assert!(ollama_capabilities_support_tools(&capabilities));
    }

    #[test]
    fn ollama_capabilities_missing_tools_disables_tool_schemas() {
        let capabilities = vec!["completion".to_string(), "vision".to_string()];
        assert!(!ollama_capabilities_support_tools(&capabilities));
        assert!(!ollama_capabilities_support_tools(&[]));
    }

    #[test]
    fn openai_chat_endpoint_normalizes_custom_loopback_bases() {
        assert_eq!(
            openai_chat_completions_url("http://127.0.0.1:43123/v1")
                .expect("custom loopback /v1 base"),
            "http://127.0.0.1:43123/v1/chat/completions"
        );
        assert_eq!(
            openai_chat_completions_url("http://127.0.0.1:43123/v1/chat/completions")
                .expect("existing chat-completions endpoint"),
            "http://127.0.0.1:43123/v1/chat/completions"
        );
        assert_eq!(
            openai_chat_completions_url("http://localhost:43123").expect("custom loopback root"),
            "http://localhost:43123/v1/chat/completions"
        );
    }

    #[test]
    fn openai_chat_endpoint_rejects_non_loopback_or_ambiguous_urls() {
        assert!(openai_chat_completions_url("https://example.com/v1").is_err());
        assert!(openai_chat_completions_url("http://127.0.0.1:43123/v1?tenant=other").is_err());
    }
}
