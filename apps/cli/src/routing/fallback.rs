//! Multi-model fallback chain.
//!
//! Solves Claude Code's "rate-limit cliff", when the primary model 429s, we
//! transparently rotate to the next model in a user-specified chain instead
//! of ending the turn on a transient provider failure.
//!
//! The chain is parsed once from the user's `--model` flag (comma-separated)
//! or from `~/.agiworkforce/config.toml`'s `[routing]` section. The agent
//! consults the chain on classified errors and emits a `FallbackTriggered`
//! event when it rotates.

use crate::errors::CliError;

/// What kinds of errors should trigger a fallback. Hard errors (auth bad
/// payload, config invalid) skip fallback and surface immediately; soft
/// transient errors (rate limit, network, server 5xx) trigger the chain.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[allow(dead_code)]
#[derive(Default)]
pub enum FallbackOn {
    /// Only rotate on rate-limit responses. Default.
    RateLimit,
    /// Rotate on rate-limit + network + server errors.
    #[default]
    Transient,
    /// Rotate on every error. Use sparingly, masks bugs.
    Any,
}

/// Ordered list of models to try. `primaries[0]` is the user's first choice;
/// each subsequent entry is consulted in order on a classified error.
#[derive(Debug, Clone, Default)]
pub struct FallbackChain {
    pub primaries: Vec<String>,
    pub on: FallbackOn,
}

impl FallbackChain {
    /// Parse a comma-separated `--model` argument such as
    /// `"primary-model,fallback-model,local-model"`.
    /// Whitespace around each entry is trimmed; empty entries are dropped.
    pub fn parse(spec: &str) -> Self {
        let primaries = spec
            .split(',')
            .map(|s| s.trim())
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string())
            .collect();
        Self {
            primaries,
            on: FallbackOn::default(),
        }
    }

    /// The chain with `--fallback-model` appended once, after any comma-separated tail.
    pub fn with_fallback(mut self, fallback: Option<&str>) -> Self {
        if let Some(model) = fallback.map(str::trim).filter(|model| !model.is_empty()) {
            if !self.primaries.iter().any(|primary| primary == model) {
                self.primaries.push(model.to_string());
            }
        }
        self
    }

    /// Why the chain rotated, in the words the narration and the TUI banner show.
    pub fn reason_phrase(kind: &str) -> &'static str {
        match kind {
            "api_rate_limit" => "rate limited",
            "stream_disconnect" => "the stream failed",
            "api_server_error" => "the provider failed",
            "network" => "no network",
            "api_http_error" => "the request was refused",
            "model_unavailable" => "the model was unavailable",
            _ => "a failure",
        }
    }

    /// The current head model, if any.
    pub fn head(&self) -> Option<&str> {
        self.primaries.first().map(|s| s.as_str())
    }

    /// All fallback models after the head, in order.
    pub fn tail(&self) -> &[String] {
        if self.primaries.is_empty() {
            &[]
        } else {
            &self.primaries[1..]
        }
    }

    pub fn rotation_after(&self, current: &str) -> Vec<&String> {
        match self.primaries.iter().position(|model| model == current) {
            Some(at) => self.primaries[at + 1..]
                .iter()
                .chain(&self.primaries[..at])
                .collect(),
            None => self.tail().iter().collect(),
        }
    }

    /// Whether the supplied error should trigger rotation.
    pub fn should_rotate(&self, err: &CliError) -> bool {
        // A refused account is refused on every managed model, so the next one
        // in the chain meets the same refusal; the turn stops and says why.
        if matches!(err, CliError::AccountUnavailable(_)) {
            return false;
        }
        match self.on {
            FallbackOn::Any => true,
            FallbackOn::RateLimit => matches!(err, CliError::RateLimited { .. }),
            FallbackOn::Transient => match err {
                CliError::RateLimited { .. }
                | CliError::Network { .. }
                | CliError::StreamError { .. } => true,
                CliError::Api { status, .. } => (500..600).contains(status),
                _ => false,
            },
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_strips_whitespace_and_empties() {
        let c = FallbackChain::parse(" fixture-primary-model , , fixture-fallback-model ,  ");
        assert_eq!(
            c.primaries,
            vec!["fixture-primary-model", "fixture-fallback-model"]
        );
    }

    #[test]
    fn with_fallback_appends_the_flag_model_once() {
        let c = FallbackChain::parse("a,b").with_fallback(Some(" c "));
        assert_eq!(c.primaries, vec!["a", "b", "c"]);
        let same = FallbackChain::parse("a,b").with_fallback(Some("b"));
        assert_eq!(same.primaries, vec!["a", "b"]);
        let none = FallbackChain::parse("a").with_fallback(None);
        assert_eq!(none.tail(), &[] as &[String]);
    }

    #[test]
    fn reason_phrase_reads_as_words() {
        assert_eq!(
            FallbackChain::reason_phrase("api_rate_limit"),
            "rate limited"
        );
        assert_eq!(
            FallbackChain::reason_phrase("stream_disconnect"),
            "the stream failed"
        );
        assert_eq!(FallbackChain::reason_phrase("something_new"), "a failure");
    }

    #[test]
    fn rotation_never_retries_the_model_that_just_failed() {
        let c = FallbackChain::parse("a,b,c");
        assert_eq!(c.rotation_after("a"), vec!["b", "c"]);
        assert_eq!(c.rotation_after("b"), vec!["c", "a"]);
        assert_eq!(c.rotation_after("c"), vec!["a", "b"]);
        assert_eq!(c.rotation_after("unlisted"), vec!["b", "c"]);
        let pair = FallbackChain::parse("a,b");
        assert_eq!(pair.rotation_after("b"), vec!["a"]);
    }

    #[test]
    fn head_and_tail_decompose_chain() {
        let c = FallbackChain::parse("a,b,c");
        assert_eq!(c.head(), Some("a"));
        assert_eq!(c.tail(), &["b".to_string(), "c".to_string()]);
    }

    #[test]
    fn rotate_only_on_rate_limit_when_configured() {
        let c = FallbackChain {
            primaries: vec!["a".into()],
            on: FallbackOn::RateLimit,
        };
        let rl = CliError::RateLimited {
            provider: "anthropic".into(),
            retry_after: None,
        };
        let net = CliError::Network {
            url: "x".into(),
            message: "y".into(),
        };
        assert!(c.should_rotate(&rl));
        assert!(!c.should_rotate(&net));
    }

    #[test]
    fn transient_rotates_on_5xx_but_not_4xx() {
        let c = FallbackChain {
            primaries: vec!["a".into()],
            on: FallbackOn::Transient,
        };
        let api500 = CliError::Api {
            provider: "p".into(),
            status: 500,
            message: "x".into(),
        };
        let api404 = CliError::Api {
            provider: "p".into(),
            status: 404,
            message: "x".into(),
        };
        assert!(c.should_rotate(&api500));
        assert!(!c.should_rotate(&api404));
    }
}
