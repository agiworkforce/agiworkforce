//! What an ACP editor may choose for a session: the model, its reasoning
//! effort and the permission mode, as ACP session config options.
//!
//! A choice is held here and sent with the next turn, so one made while a turn
//! runs never changes that turn.

use agiworkforce_protocol::developer_session::{
    DeveloperAgentMode, DeveloperReasoningEffort, DeveloperSessionTrustMode, HostModelSummary,
    LocalModelProvider, SettingsReadResponse, ThreadSummary,
};
use serde_json::{json, Value};

use crate::design_system::{provider_display, ProviderId};
use crate::model_catalog::{self, EffortSupport};

pub(super) const MODEL_OPTION: &str = "model";
pub(super) const EFFORT_OPTION: &str = "thought_level";
pub(super) const MODE_OPTION: &str = "mode";

const AUTO_MODEL: &str = "auto";
const DEFAULT_EFFORT: &str = "default";
const MODEL_META: &str = "agiworkforce/model";

#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct ModelChoice {
    pub id: String,
    pub name: String,
    provider: String,
    pub trust: DeveloperSessionTrustMode,
}

impl ModelChoice {
    fn auto(id: &str, trust: DeveloperSessionTrustMode) -> Self {
        Self {
            id: id.to_string(),
            name: "Auto".to_string(),
            provider: String::new(),
            trust,
        }
    }

    fn from_host(model: &HostModelSummary) -> Self {
        Self {
            id: model.id.clone(),
            name: model_catalog::display_name(&model.id),
            provider: model.provider.clone(),
            trust: model.trust_mode,
        }
    }

    /// A model the person names at a provider with a key of their own.
    pub fn named(id: &str) -> Option<Self> {
        let provider = crate::models::named::provider_named_in(id)?;
        Some(Self {
            id: id.to_string(),
            name: id.to_string(),
            provider: crate::models::endpoint::config_key(&provider).to_string(),
            trust: DeveloperSessionTrustMode::Byok,
        })
    }

    fn is_auto(&self) -> bool {
        self.provider.is_empty()
    }

    fn maker(&self) -> String {
        if self.is_auto() {
            return crate::PRODUCT_NAME.to_string();
        }
        ProviderId::from_catalog_name(&self.provider).map_or_else(
            || self.provider.clone(),
            |id| provider_display(id).label.to_string(),
        )
    }

    /// The local server that runs this model, which a new thread must be told
    /// because no catalog says it.
    pub fn local_provider(&self) -> Option<LocalModelProvider> {
        LOCAL_PROVIDERS
            .into_iter()
            .find(|provider| provider.as_str() == self.provider)
    }

    fn to_option(&self) -> Value {
        json!({
            "value": self.id,
            "name": self.name,
            "description": place(self.trust),
            "_meta": { MODEL_META: { "trustMode": self.trust, "provider": self.provider } },
        })
    }
}

const LOCAL_PROVIDERS: [LocalModelProvider; 2] =
    [LocalModelProvider::Ollama, LocalModelProvider::Lmstudio];

pub(super) fn is_local_provider(name: &str) -> bool {
    LOCAL_PROVIDERS
        .iter()
        .any(|provider| provider.as_str() == name)
}

/// Where a model runs, in the words every surface uses. It is the whole of a
/// model's description, because clients read the place from there to keep a
/// conversation where it started.
pub(super) fn place(trust: DeveloperSessionTrustMode) -> &'static str {
    match trust {
        DeveloperSessionTrustMode::Managed => "Cloud",
        DeveloperSessionTrustMode::Byok => "Your key",
        DeveloperSessionTrustMode::Local => "Local",
        DeveloperSessionTrustMode::Unknown => "Unknown",
    }
}

fn mode_words(mode: DeveloperAgentMode) -> (&'static str, &'static str) {
    match mode {
        DeveloperAgentMode::Plan => ("Plan", "Reads and plans. Changes nothing."),
        DeveloperAgentMode::Ask => ("Ask first", "Asks before each edit or command."),
        DeveloperAgentMode::Auto => (
            "Edit and run",
            "Edits files and runs safe commands without asking. A second model checks other ordinary commands and lets them run, stops them or asks you, and it can be wrong. It sees the command, not the files a build or test runs, and the agent may have written those. With a local model you are asked instead. Asks before everything else, git hook and MCP changes included.",
        ),
        DeveloperAgentMode::Bypass => (
            "Bypass permissions",
            "Does everything without asking, changes to git hooks and MCP servers included.",
        ),
    }
}

fn effort_name(effort: DeveloperReasoningEffort) -> String {
    let value = effort.as_str();
    value[..1].to_uppercase() + &value[1..]
}

#[derive(Debug, Clone)]
pub(super) struct SessionOptions {
    models: Vec<ModelChoice>,
    model: String,
    pub picked_model: Option<ModelChoice>,
    default_effort: Option<DeveloperReasoningEffort>,
    pub picked_effort: Option<DeveloperReasoningEffort>,
    pub mode: DeveloperAgentMode,
    offers_bypass: bool,
}

impl SessionOptions {
    /// Only models a turn could start on are offered; the thread's own model
    /// is always one of them, so the editor can show what is chosen. Without
    /// a thread, because the default route has no model yet, the first one a
    /// turn could start on is chosen.
    pub fn new(
        host_models: &[HostModelSummary],
        settings: Option<&SettingsReadResponse>,
        thread: Option<&ThreadSummary>,
        offers_bypass: bool,
    ) -> Self {
        let trust = thread.map_or(DeveloperSessionTrustMode::Unknown, |thread| {
            thread.trust_mode
        });
        let mut model = thread
            .and_then(|thread| thread.model.clone())
            .unwrap_or_default();
        let mut models: Vec<ModelChoice> = Vec::new();
        if agiworkforce_model_registry::is_auto_routing_selection(&model) {
            models.push(ModelChoice::auto(&model, trust));
        } else if host_models
            .iter()
            .any(|model| model.reachable && model.trust_mode == DeveloperSessionTrustMode::Managed)
        {
            models.push(ModelChoice::auto(
                AUTO_MODEL,
                DeveloperSessionTrustMode::Managed,
            ));
        }
        models.extend(
            host_models
                .iter()
                .filter(|listed| listed.reachable && listed.id != model)
                .map(ModelChoice::from_host),
        );
        if !model.is_empty() && !models.iter().any(|choice| choice.id == model) {
            let provider = host_models
                .iter()
                .find(|listed| listed.id == model)
                .map(|listed| listed.provider.clone())
                .or_else(|| thread.and_then(|thread| thread.provider.clone()))
                .unwrap_or_default();
            models.push(ModelChoice {
                name: model_catalog::display_name(&model),
                id: model.clone(),
                provider,
                trust,
            });
        }
        if let Some(first) = models.first().filter(|_| model.is_empty()) {
            model = first.id.clone();
        }
        Self {
            models,
            model,
            picked_model: None,
            default_effort: settings.and_then(|settings| settings.default_effort),
            picked_effort: None,
            mode: settings
                .and_then(|settings| settings.permission_mode)
                .filter(|mode| *mode != DeveloperAgentMode::Bypass)
                .unwrap_or(DeveloperAgentMode::Ask),
            offers_bypass,
        }
    }

    pub fn model(&self) -> &str {
        self.picked_model
            .as_ref()
            .map_or(self.model.as_str(), |choice| choice.id.as_str())
    }

    pub fn chosen_model(&self) -> Option<&ModelChoice> {
        self.picked_model
            .as_ref()
            .or_else(|| self.find_model(&self.model))
    }

    /// Offer the models of `found`, keeping every other choice.
    pub fn take_models(&mut self, found: SessionOptions) {
        self.models = found.models;
        self.model = found.model;
    }

    pub fn find_model(&self, id: &str) -> Option<&ModelChoice> {
        self.models.iter().find(|choice| choice.id == id)
    }

    fn modes(&self) -> Vec<DeveloperAgentMode> {
        [
            DeveloperAgentMode::Plan,
            DeveloperAgentMode::Ask,
            DeveloperAgentMode::Auto,
            DeveloperAgentMode::Bypass,
        ]
        .into_iter()
        .filter(|mode| *mode != DeveloperAgentMode::Bypass || self.offers_bypass)
        .collect()
    }

    /// The levels the chosen model takes, least first; none when it has no
    /// reasoning effort or no one knows whether it does.
    fn efforts(&self) -> Vec<DeveloperReasoningEffort> {
        match model_catalog::effort_support(self.model()) {
            EffortSupport::Levels(levels) => DeveloperReasoningEffort::ALL
                .into_iter()
                .filter(|effort| levels.iter().any(|level| level == effort.as_str()))
                .collect(),
            EffortSupport::Any => DeveloperReasoningEffort::ALL.to_vec(),
            EffortSupport::NotInCatalog | EffortSupport::Unsupported => Vec::new(),
        }
    }

    pub fn set_mode(&mut self, value: &str) -> Result<(), String> {
        let mode = self
            .modes()
            .into_iter()
            .find(|mode| mode.wire_name() == value)
            .ok_or_else(|| format!("This session offers no permission mode named {value}"))?;
        self.mode = mode;
        Ok(())
    }

    pub fn set_effort(&mut self, value: &str) -> Result<(), String> {
        if value == DEFAULT_EFFORT && self.shows_default_effort() {
            return Ok(());
        }
        let effort = self
            .efforts()
            .into_iter()
            .find(|effort| effort.as_str() == value)
            .ok_or_else(|| {
                format!(
                    "{} has no reasoning effort named {value}",
                    model_catalog::display_name(self.model())
                )
            })?;
        self.picked_effort = Some(effort);
        Ok(())
    }

    /// The host keeps the last effort it was sent, so "default" stops being
    /// true once a level was chosen.
    fn shows_default_effort(&self) -> bool {
        self.picked_effort.or(self.default_effort).is_none()
    }

    /// The effort to send: the level the chosen model takes that is closest to
    /// the one the person picked.
    pub fn effort(&self) -> Option<DeveloperReasoningEffort> {
        self.nearest_effort(self.picked_effort?)
    }

    fn nearest_effort(&self, wanted: DeveloperReasoningEffort) -> Option<DeveloperReasoningEffort> {
        let levels: Vec<String> = self
            .efforts()
            .into_iter()
            .map(|effort| effort.as_str().to_string())
            .collect();
        model_catalog::nearest_supported_effort(wanted.as_str(), &levels)
            .and_then(DeveloperReasoningEffort::parse)
    }

    pub fn mode_state(&self) -> Value {
        let modes: Vec<Value> = self
            .modes()
            .into_iter()
            .map(|mode| {
                let (name, description) = mode_words(mode);
                json!({ "id": mode.wire_name(), "name": name, "description": description })
            })
            .collect();
        json!({ "currentModeId": self.mode.wire_name(), "availableModes": modes })
    }

    pub fn config_options(&self) -> Value {
        let mut options = Vec::new();
        if !self.models.is_empty() {
            options.push(json!({
                "id": MODEL_OPTION,
                "name": "Model",
                "category": "model",
                "type": "select",
                "currentValue": self.model(),
                "options": self.models_by_maker(),
            }));
        }
        let efforts = self.efforts();
        if !efforts.is_empty() {
            let mut levels: Vec<Value> = efforts
                .into_iter()
                .map(|effort| json!({ "value": effort.as_str(), "name": effort_name(effort) }))
                .collect();
            let current = self
                .picked_effort
                .or(self.default_effort)
                .and_then(|effort| self.nearest_effort(effort))
                .map_or(DEFAULT_EFFORT, DeveloperReasoningEffort::as_str);
            if current == DEFAULT_EFFORT {
                levels.insert(
                    0,
                    json!({
                        "value": DEFAULT_EFFORT,
                        "name": "Default",
                        "description": "The model's own level.",
                    }),
                );
            }
            options.push(json!({
                "id": EFFORT_OPTION,
                "name": "Reasoning",
                "category": "thought_level",
                "type": "select",
                "currentValue": current,
                "options": levels,
            }));
        }
        let modes: Vec<Value> = self
            .modes()
            .into_iter()
            .map(|mode| {
                let (name, description) = mode_words(mode);
                json!({ "value": mode.wire_name(), "name": name, "description": description })
            })
            .collect();
        options.push(json!({
            "id": MODE_OPTION,
            "name": "Permissions",
            "category": "mode",
            "type": "select",
            "currentValue": self.mode.wire_name(),
            "options": modes,
        }));
        Value::from(options)
    }

    fn models_by_maker(&self) -> Vec<Value> {
        let mut makers: Vec<(String, Vec<Value>)> = Vec::new();
        for choice in &self.models {
            let maker = choice.maker();
            match makers.iter_mut().find(|(name, _)| *name == maker) {
                Some((_, options)) => options.push(choice.to_option()),
                None => makers.push((maker, vec![choice.to_option()])),
            }
        }
        makers
            .into_iter()
            .map(|(maker, options)| json!({ "group": maker, "name": maker, "options": options }))
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn thread(model: &str, trust: DeveloperSessionTrustMode) -> ThreadSummary {
        serde_json::from_value(json!({
            "id": "thread-1", "title": "", "model": model, "provider": "ollama",
            "trustMode": trust, "createdAt": "", "updatedAt": "", "createdBy": "cli",
            "status": "idle",
        }))
        .expect("thread")
    }

    fn model(
        id: &str,
        provider: &str,
        trust: DeveloperSessionTrustMode,
        on: bool,
    ) -> HostModelSummary {
        HostModelSummary {
            id: id.to_string(),
            provider: provider.to_string(),
            reachable: on,
            unreachable: None,
            trust_mode: trust,
        }
    }

    fn option<'a>(options: &'a Value, id: &str) -> Option<&'a Value> {
        options.as_array()?.iter().find(|option| option["id"] == id)
    }

    /// A catalog model whose effort levels are listed, and one that has none.
    fn catalog_models() -> (String, String) {
        let ids = || {
            model_catalog::catalog()
                .all()
                .iter()
                .map(|model| model.id.clone())
        };
        let levels = ids()
            .find(|id| matches!(model_catalog::effort_support(id), EffortSupport::Levels(levels) if levels.len() > 1))
            .expect("a model with effort levels");
        let none = ids()
            .find(|id| {
                matches!(
                    model_catalog::effort_support(id),
                    EffortSupport::Unsupported
                )
            })
            .expect("a model without reasoning");
        (levels, none)
    }

    #[test]
    fn models_come_by_maker_with_where_each_runs_and_only_the_reachable_ones() {
        let (cloud, own_key) = catalog_models();
        let options = SessionOptions::new(
            &[
                model(
                    &cloud,
                    "anthropic",
                    DeveloperSessionTrustMode::Managed,
                    true,
                ),
                model(
                    &own_key,
                    "openrouter",
                    DeveloperSessionTrustMode::Byok,
                    true,
                ),
                model(
                    "pulled:latest",
                    "ollama",
                    DeveloperSessionTrustMode::Local,
                    true,
                ),
                model(
                    "no-key-for-this",
                    "openai",
                    DeveloperSessionTrustMode::Byok,
                    false,
                ),
            ],
            None,
            Some(&thread("pulled:latest", DeveloperSessionTrustMode::Local)),
            false,
        );
        let shown = options.config_options();
        let models = option(&shown, MODEL_OPTION).expect("models");
        assert_eq!(models["category"], "model");
        assert_eq!(models["currentValue"], "pulled:latest");
        let groups = models["options"].as_array().expect("groups");
        let rows: Vec<(String, String, String)> = groups
            .iter()
            .flat_map(|group| {
                group["options"]
                    .as_array()
                    .expect("options")
                    .iter()
                    .map(|row| {
                        (
                            group["name"].as_str().expect("maker").to_string(),
                            row["value"].as_str().expect("id").to_string(),
                            row["description"].as_str().expect("place").to_string(),
                        )
                    })
            })
            .collect();
        assert_eq!(rows[0].1, AUTO_MODEL);
        assert_eq!(rows[0].2, "Cloud");
        assert!(rows.contains(&("Anthropic".into(), cloud, "Cloud".into())));
        assert!(rows
            .iter()
            .any(|row| row.1 == own_key && row.2 == "Your key"));
        assert!(rows.contains(&("Ollama".into(), "pulled:latest".into(), "Local".into())));
        assert!(!rows.iter().any(|row| row.1 == "no-key-for-this"));
    }

    #[test]
    fn an_auto_thread_shows_auto_as_chosen_and_the_concrete_models_beside_it() {
        let (cloud, _) = catalog_models();
        let options = SessionOptions::new(
            &[model(
                &cloud,
                "anthropic",
                DeveloperSessionTrustMode::Managed,
                true,
            )],
            None,
            Some(&thread(AUTO_MODEL, DeveloperSessionTrustMode::Managed)),
            false,
        );
        let shown = options.config_options();
        assert_eq!(
            option(&shown, MODEL_OPTION).expect("models")["currentValue"],
            AUTO_MODEL
        );
        assert!(options.find_model(&cloud).is_some());
        assert!(option(&shown, EFFORT_OPTION).is_none());
    }

    #[test]
    fn effort_is_offered_only_where_the_model_has_it() {
        let (levels, none) = catalog_models();
        let mut options = SessionOptions::new(
            &[],
            None,
            Some(&thread(&levels, DeveloperSessionTrustMode::Byok)),
            false,
        );
        let shown = options.config_options();
        let effort = option(&shown, EFFORT_OPTION).expect("effort");
        assert_eq!(effort["category"], "thought_level");
        assert_eq!(effort["currentValue"], DEFAULT_EFFORT);
        let last = effort["options"]
            .as_array()
            .expect("levels")
            .last()
            .expect("a level")["value"]
            .as_str()
            .expect("value")
            .to_string();
        assert_eq!(options.effort(), None);
        options.set_effort(&last).expect("a level it offers");
        assert_eq!(
            options.effort().map(DeveloperReasoningEffort::as_str),
            Some(last.as_str())
        );
        assert!(options.set_effort("a great deal").is_err());

        let plain = SessionOptions::new(
            &[],
            None,
            Some(&thread(&none, DeveloperSessionTrustMode::Byok)),
            false,
        );
        assert!(option(&plain.config_options(), EFFORT_OPTION).is_none());
    }

    #[test]
    fn permissions_start_at_ask_and_bypass_needs_the_launch_that_allows_it() {
        let session = thread("m", DeveloperSessionTrustMode::Local);
        let mut careful = SessionOptions::new(&[], None, Some(&session), false);
        assert_eq!(careful.mode_state()["currentModeId"], "ask");
        let names = |options: &SessionOptions| {
            options.mode_state()["availableModes"]
                .as_array()
                .expect("modes")
                .iter()
                .map(|mode| mode["name"].as_str().expect("name").to_string())
                .collect::<Vec<_>>()
        };
        assert_eq!(names(&careful), ["Plan", "Ask first", "Edit and run"]);
        assert!(careful.set_mode("bypass").is_err());
        assert_eq!(careful.mode, DeveloperAgentMode::Ask);
        careful.set_mode("plan").expect("plan");
        assert_eq!(careful.mode, DeveloperAgentMode::Plan);

        let mut allowed = SessionOptions::new(&[], None, Some(&session), true);
        assert_eq!(
            names(&allowed).last().map(String::as_str),
            Some("Bypass permissions")
        );
        assert_eq!(allowed.mode, DeveloperAgentMode::Ask);
        allowed.set_mode("bypass").expect("allowed by the launch");
    }
}
