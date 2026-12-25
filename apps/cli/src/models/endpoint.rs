//! Where a provider's requests go. Every path that sends a person's text or
//! key to a provider asks here, so an address set under `[providers.<name>]`
//! is followed or refused, and never passed over for the provider's own.

use std::collections::HashMap;
use std::sync::{LazyLock, RwLock};

use anyhow::Result;
use reqwest::Url;

use super::provider_dispatch::{
    built_in_provider_from_name, is_local_provider_base_url, is_safe_provider_base_url,
};
use super::{provider_name, OllamaMode, Provider, ANTHROPIC_URL, GEMINI_URL};
use crate::config::{CliConfig, ProviderConfig};
use crate::errors::CliError;

const OLLAMA_CLOUD_URL: &str = "https://ollama.com/v1/chat/completions";
const CHAT_COMPLETIONS: &str = "/chat/completions";

/// Last path segments that name one request, not the place requests go to.
const REQUEST_SEGMENTS: &[&str] = &[
    "messages",
    "completions",
    "responses",
    "embeddings",
    "models",
];

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct ProviderEndpoint {
    /// The request URL; for Gemini the API root its model path is added to.
    pub url: String,
    /// `host[:port]` of the address a person set in place of the provider's own.
    pub own_host: Option<String>,
}

impl ProviderEndpoint {
    fn providers_own(url: &str) -> Self {
        Self {
            url: url.to_string(),
            own_host: None,
        }
    }

    pub fn is_on_this_machine(&self) -> bool {
        is_local_provider_base_url(&self.url)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Protocol {
    AnthropicMessages,
    Gemini,
    ChatCompletions,
}

impl Protocol {
    fn form(self) -> &'static str {
        match self {
            Self::AnthropicMessages => {
                "https://<host>[/<path>], to which /v1/messages is added, with or without /v1 at the end"
            }
            Self::Gemini => {
                "https://<host>[/<path>], to which /v1beta/models/<model> is added, with or without /v1beta at the end"
            }
            Self::ChatCompletions => {
                "https://<host>[/<path>]/v1, to which /chat/completions is added, or the whole address with /chat/completions; the version is added when it is left out"
            }
        }
    }
}

/// The protocol and the address of its own that a built-in provider has.
/// `None` for the managed gateway, a local server and a custom provider.
fn own_route(provider: &Provider) -> Option<(Protocol, &'static str)> {
    match provider {
        Provider::Anthropic => Some((Protocol::AnthropicMessages, ANTHROPIC_URL)),
        Provider::Google => Some((Protocol::Gemini, GEMINI_URL)),
        Provider::Ollama(OllamaMode::Cloud) => Some((Protocol::ChatCompletions, OLLAMA_CLOUD_URL)),
        Provider::OpenAICompatible {
            base_url,
            api_key_env: Some(_),
            ..
        } => Some((Protocol::ChatCompletions, base_url)),
        Provider::ManagedCloud
        | Provider::Ollama(OllamaMode::Local)
        | Provider::OpenAICompatible { .. }
        | Provider::Custom { .. } => None,
    }
}

/// The provider's own request URL, which says what its protocol expects
/// whatever address the request goes to.
pub(crate) fn protocol_url(provider: &Provider) -> Option<&'static str> {
    own_route(provider).map(|(_, url)| url)
}

/// The key a provider is configured under in `[providers.<key>]`.
pub(crate) fn config_key(provider: &Provider) -> &'static str {
    match provider {
        Provider::ManagedCloud => "agiworkforce",
        Provider::Ollama(OllamaMode::Cloud) => "ollama-cloud",
        other => provider_name(other),
    }
}

/// [`config_key`] of the built-in provider `name` is a spelling of (`grok`,
/// `Anthropic`), and `None` for a name of the person's own.
pub(crate) fn built_in_config_key(name: &str) -> Option<&'static str> {
    built_in_provider_from_name(name).map(|provider| config_key(&provider))
}

fn is_version(segment: &str) -> bool {
    segment
        .strip_prefix('v')
        .is_some_and(|rest| rest.starts_with(|c: char| c.is_ascii_digit()))
}

fn last_segment(url: &str) -> &str {
    url.rsplit('/').next().unwrap_or_default()
}

fn request_url(protocol: Protocol, own: &str, set: &str) -> Result<String, &'static str> {
    let set = set.trim();
    if !is_safe_provider_base_url(set) {
        return Err(
            "an address is https, or http on this computer, without a user name or password in it",
        );
    }
    let parsed = Url::parse(set).map_err(|_| "it is not an address")?;
    if parsed.query().is_some() || parsed.fragment().is_some() {
        return Err("an address has no ? or # in it");
    }
    let base = set.trim_end_matches('/');
    let has_path = !parsed.path().trim_matches('/').is_empty();
    let names_a_request = |base: &str| has_path && REQUEST_SEGMENTS.contains(&last_segment(base));
    let not_understood = "it names one request of an API instead of where the API is";
    match protocol {
        Protocol::AnthropicMessages => {
            let root = base
                .strip_suffix("/v1/messages")
                .or_else(|| base.strip_suffix("/v1"))
                .unwrap_or(base);
            if names_a_request(root) {
                return Err(not_understood);
            }
            Ok(format!("{root}/v1/messages"))
        }
        Protocol::Gemini => {
            if names_a_request(base)
                || has_path && (last_segment(base) == "openai" || base.ends_with("Content"))
            {
                return Err(not_understood);
            }
            if has_path && is_version(last_segment(base)) {
                return Ok(base.to_string());
            }
            Ok(format!("{base}/v1beta"))
        }
        Protocol::ChatCompletions => {
            if base.ends_with(CHAT_COMPLETIONS) {
                return Ok(base.to_string());
            }
            if names_a_request(base) {
                return Err(not_understood);
            }
            let version = own
                .strip_suffix(CHAT_COMPLETIONS)
                .map(last_segment)
                .filter(|segment| is_version(segment));
            match version {
                Some(version) if !(has_path && is_version(last_segment(base))) => {
                    Ok(format!("{base}/{version}{CHAT_COMPLETIONS}"))
                }
                _ => Ok(format!("{base}{CHAT_COMPLETIONS}")),
            }
        }
    }
}

fn host_of(url: &str) -> Option<String> {
    let parsed = Url::parse(url).ok()?;
    let host = parsed.host_str()?;
    Some(match parsed.port() {
        Some(port) => format!("{host}:{port}"),
        None => host.to_string(),
    })
}

fn refused(key: &str, why: &str, form: &str) -> anyhow::Error {
    CliError::config(format!(
        "The address set as base_url under [providers.{key}] cannot be used, so nothing was sent: {why}. Write {form}. A server with another protocol, or none of these addresses, goes under a name of its own: [providers.<name>] with base_url, for any OpenAI-compatible server."
    ))
    .into()
}

/// Another spelling of `key` that sets a different address in the same file.
fn second_address<'a>(
    providers: &'a HashMap<String, ProviderConfig>,
    key: &str,
    address: Option<&str>,
) -> Option<&'a str> {
    providers
        .iter()
        .find(|(name, entry)| {
            name.as_str() != key
                && entry.base_url.is_some()
                && entry.base_url.as_deref() != address
                && built_in_config_key(name) == Some(key)
        })
        .map(|(name, _)| name.as_str())
}

/// Where a request to `provider` goes under `config`, or why it goes nowhere.
/// A local server's address is read and checked by [`crate::local_models`].
pub(crate) fn provider_endpoint(
    config: &CliConfig,
    provider: &Provider,
) -> Result<ProviderEndpoint> {
    endpoint_among(&config.providers, provider)
}

fn endpoint_among(
    providers: &HashMap<String, ProviderConfig>,
    provider: &Provider,
) -> Result<ProviderEndpoint> {
    let key = config_key(provider);
    if let Provider::Custom { base_url, .. } = provider {
        return Ok(ProviderEndpoint {
            url: base_url.clone(),
            own_host: host_of(base_url),
        });
    }
    let set = providers
        .get(key)
        .and_then(|entry| entry.base_url.clone())
        .filter(|set| !set.trim().is_empty());
    if let Some(other) = second_address(providers, key, set.as_deref()) {
        return Err(CliError::config(format!(
            "[providers.{key}] and [providers.{other}] are the same provider with different addresses, so nothing was sent. Keep one of them."
        ))
        .into());
    }
    if *provider == Provider::ManagedCloud {
        return match set {
            None => Ok(ProviderEndpoint::providers_own("")),
            Some(_) => Err(CliError::config(
                "AGI Cloud has no address to set, so the base_url under [providers.agiworkforce] cannot be used and nothing was sent. Remove it. For a server of your own use [providers.<name>] with base_url.".to_string(),
            )
            .into()),
        };
    }
    let Some((protocol, own)) = own_route(provider) else {
        return Ok(ProviderEndpoint::providers_own(&set.unwrap_or_default()));
    };
    let Some(set) = set else {
        return Ok(ProviderEndpoint::providers_own(own));
    };
    let url = request_url(protocol, own, &set).map_err(|why| refused(key, why, protocol.form()))?;
    if url == own {
        return Ok(ProviderEndpoint::providers_own(own));
    }
    let own_host = host_of(&url);
    Ok(ProviderEndpoint { url, own_host })
}

/// The providers this process was started with, for what is shown and for work
/// that is handed no config. A request is sent by the config of its own turn.
static LAUNCH_PROVIDERS: LazyLock<RwLock<HashMap<String, ProviderConfig>>> =
    LazyLock::new(|| RwLock::new(HashMap::new()));

pub(crate) fn remember_launch_providers(config: &CliConfig) {
    if let Ok(mut providers) = LAUNCH_PROVIDERS.write() {
        providers.clone_from(&config.providers);
    }
}

/// `config` with the addresses the process was started with, which a project
/// may have been allowed to set and a config read again from disk leaves out.
pub(crate) fn with_launch_providers(mut config: CliConfig) -> CliConfig {
    if let Ok(providers) = LAUNCH_PROVIDERS.read() {
        if !providers.is_empty() {
            config.providers.clone_from(&providers);
        }
    }
    config
}

pub(crate) fn launch_endpoint(provider: &Provider) -> Result<ProviderEndpoint> {
    let providers = LAUNCH_PROVIDERS
        .read()
        .map_err(|_| anyhow::anyhow!("the providers of this run could not be read"))?;
    endpoint_among(&providers, provider)
}

/// The host a built-in provider's requests go to instead of the provider's
/// own, for the labels a person reads.
pub(crate) fn launch_host(provider: &Provider) -> Option<String> {
    own_route(provider)?;
    launch_endpoint(provider).ok()?.own_host
}

/// Another request of the same OpenAI-compatible server, such as `/models`:
/// at the address the person set, else `own`.
pub(crate) fn launch_sibling_url(provider: &Provider, path: &str, own: &str) -> Result<String> {
    let endpoint = launch_endpoint(provider)?;
    if endpoint.own_host.is_none() {
        return Ok(own.to_string());
    }
    endpoint
        .url
        .strip_suffix(CHAT_COMPLETIONS)
        .map(|root| format!("{root}{path}"))
        .ok_or_else(|| anyhow::anyhow!("{} has no {path}", config_key(provider)))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn with_address(name: &str, base_url: &str) -> CliConfig {
        let mut written = CliConfig::default();
        written.providers.clear();
        written.providers.insert(
            name.to_string(),
            ProviderConfig {
                api_key_env: None,
                base_url: Some(base_url.to_string()),
            },
        );
        let mut config = CliConfig::default();
        config.merge_from(&written);
        config
    }

    fn url(name: &str, base_url: &str) -> Result<String, String> {
        let provider = super::super::provider_from_name(name).expect(name);
        provider_endpoint(&with_address(name, base_url), &provider)
            .map(|endpoint| endpoint.url)
            .map_err(|error| error.to_string())
    }

    #[test]
    fn an_address_is_accepted_in_every_spelling_of_its_one_form() {
        for (name, spellings, goes_to) in [
            (
                "anthropic",
                &[
                    "https://gw.example/a",
                    "https://gw.example/a/",
                    "https://gw.example/a/v1",
                    "https://gw.example/a/v1/",
                    "https://gw.example/a/v1/messages",
                ][..],
                "https://gw.example/a/v1/messages",
            ),
            (
                "google",
                &[
                    "https://gw.example",
                    "https://gw.example/",
                    "https://gw.example/v1beta",
                    "https://gw.example/v1beta/",
                ],
                "https://gw.example/v1beta",
            ),
            (
                "openai",
                &[
                    "http://127.0.0.1:4000",
                    "http://127.0.0.1:4000/",
                    "http://127.0.0.1:4000/v1",
                    "http://127.0.0.1:4000/v1/",
                    "http://127.0.0.1:4000/v1/chat/completions",
                ],
                "http://127.0.0.1:4000/v1/chat/completions",
            ),
            (
                "xai",
                &["https://gw.example/v1/team/openai/chat/completions"],
                "https://gw.example/v1/team/openai/chat/completions",
            ),
            (
                "zhipu",
                &["https://gw.example", "https://gw.example/v4"],
                "https://gw.example/v4/chat/completions",
            ),
            (
                "perplexity",
                &["https://gw.example", "https://gw.example/"],
                "https://gw.example/chat/completions",
            ),
            (
                "ollama-cloud",
                &["https://gw.example", "https://gw.example/v1/"],
                "https://gw.example/v1/chat/completions",
            ),
        ] {
            for spelling in spellings {
                assert_eq!(
                    url(name, spelling).as_deref(),
                    Ok(goes_to),
                    "{name} {spelling}"
                );
            }
        }
    }

    #[test]
    fn an_address_that_cannot_be_followed_is_refused_with_the_form_and_the_way_out() {
        for name in ["anthropic", "google", "openai", "deepseek", "ollama-cloud"] {
            for wrong in [
                "http://gw.example/v1",
                "https://user:secret@gw.example/v1",
                "gw.example",
                "ftp://gw.example",
                "https://gw.example/v1?key=secret",
                "https://gw.example/v1#x",
                "https://gw.example/v1/embeddings",
                "https://gw.example/v1/responses",
            ] {
                let said = url(name, wrong).expect_err(&format!("{name} {wrong}"));
                assert!(said.contains(&format!("[providers.{name}]")), "{said}");
                assert!(
                    said.contains("nothing was sent") && said.contains("https://<host>"),
                    "{said}"
                );
                assert!(!said.contains("secret"), "{said}");
            }
        }
        assert!(url("google", "https://gw.example/v1beta/openai").is_err());
        assert!(url("anthropic", "https://gw.example/v1/chat/completions").is_err());
        let managed = url("agiworkforce", "https://gw.example").expect_err("managed");
        assert!(managed.contains("[providers.<name>]"), "{managed}");
    }

    #[test]
    fn another_spelling_of_a_provider_sets_the_same_address_and_two_are_refused() {
        for (spelling, name) in [
            ("grok", "xai"),
            ("Anthropic", "anthropic"),
            ("kimi", "moonshot"),
        ] {
            let config = with_address(spelling, "https://gw.example");
            let provider = super::super::provider_from_name(name).expect(name);
            let endpoint = provider_endpoint(&config, &provider).expect(spelling);
            assert_eq!(
                endpoint.own_host.as_deref(),
                Some("gw.example"),
                "{spelling}"
            );
            assert!(
                config.providers[name].api_key_env.is_some(),
                "{spelling} lost its key"
            );
        }
        let mut written = with_address("xai", "https://one.example");
        written.providers.insert(
            "grok".to_string(),
            ProviderConfig {
                api_key_env: None,
                base_url: Some("https://two.example".to_string()),
            },
        );
        let mut config = CliConfig::default();
        config.merge_from(&written);
        let provider = super::super::xai_provider();
        let said = provider_endpoint(&config, &provider)
            .expect_err("two")
            .to_string();
        assert!(said.contains("Keep one"), "{said}");
    }

    #[test]
    fn a_provider_without_an_address_of_yours_keeps_its_own() {
        let config = CliConfig::default();
        for name in super::super::provider_dispatch::selectable_provider_names() {
            let Some(provider) = built_in_provider_from_name(&name) else {
                continue;
            };
            let endpoint = provider_endpoint(&config, &provider).expect(&name);
            assert_eq!(endpoint.own_host, None, "{name}");
            if let Some(own) = protocol_url(&provider) {
                assert_eq!(endpoint.url, own, "{name}");
            }
        }
    }
}
