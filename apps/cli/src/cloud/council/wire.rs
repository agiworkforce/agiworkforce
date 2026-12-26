//! What the CLI reads of a council. A newer server may send names and fields
//! this build does not know, so a word stays text and a part that cannot be
//! read is left out. Only what following needs is required: the council's id,
//! its revision, and whether it has ended or waits.

use serde::de::{Deserialize, DeserializeOwned, Deserializer};
use serde::Deserialize as DeriveDeserialize;
use serde_json::Value;

use crate::cloud::CloudError;

fn lenient<'de, D, T>(deserializer: D) -> Result<T, D::Error>
where
    D: Deserializer<'de>,
    T: DeserializeOwned + Default,
{
    let value = Value::deserialize(deserializer)?;
    Ok(serde_json::from_value(value).unwrap_or_default())
}

/// One entry this build cannot read does not hide the others.
fn lenient_list<'de, D, T>(deserializer: D) -> Result<Vec<T>, D::Error>
where
    D: Deserializer<'de>,
    T: DeserializeOwned,
{
    Ok(match Value::deserialize(deserializer)? {
        Value::Array(items) => items
            .into_iter()
            .filter_map(|item| serde_json::from_value(item).ok())
            .collect(),
        _ => Vec::new(),
    })
}

#[derive(Debug, Default, DeriveDeserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Overview {
    pub available: bool,
    #[serde(deserialize_with = "lenient")]
    pub unavailable: Option<Unavailable>,
    #[serde(deserialize_with = "lenient_list")]
    pub starters: Vec<NamedConfig>,
    #[serde(deserialize_with = "lenient_list")]
    pub presets: Vec<NamedConfig>,
}

#[derive(Debug, Default, DeriveDeserialize)]
#[serde(default)]
pub struct Unavailable {
    #[serde(deserialize_with = "lenient")]
    pub message: String,
}

/// A saved or ready-made council. Its configuration goes back to the server as
/// it came, so a setting this build does not know is never dropped.
#[derive(Debug, Clone, DeriveDeserialize)]
pub struct NamedConfig {
    pub id: String,
    pub name: String,
    pub config: Value,
}

/// An amount in the unit its payer may see. Neither set means it is not stated.
#[derive(Debug, Clone, Copy, Default, PartialEq, DeriveDeserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Amount {
    #[serde(deserialize_with = "lenient")]
    pub plan_percent: Option<f64>,
    #[serde(deserialize_with = "lenient")]
    pub credits: Option<f64>,
}

#[derive(Debug, Default, DeriveDeserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct EstimateReply {
    pub config: Value,
    #[serde(deserialize_with = "lenient_list")]
    pub seats: Vec<Seat>,
    #[serde(deserialize_with = "lenient")]
    pub estimate: Estimate,
    pub ready: bool,
}

impl EstimateReply {
    /// The limit the person was shown, where the configuration sets none.
    pub fn shown_limit(&self) -> Option<&Value> {
        self.estimate
            .suggested_limit
            .as_ref()
            .filter(|_| self.config["limits"]["spend"].is_null())
    }
}

#[derive(Debug, Default, DeriveDeserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Seat {
    #[serde(deserialize_with = "lenient")]
    pub name: String,
    #[serde(deserialize_with = "lenient")]
    pub role_label: String,
    #[serde(deserialize_with = "lenient")]
    pub model_name: Option<String>,
    #[serde(deserialize_with = "lenient")]
    pub issue: Option<SeatIssue>,
}

#[derive(Debug, Default, DeriveDeserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SeatIssue {
    #[serde(deserialize_with = "lenient")]
    pub message: String,
    #[serde(deserialize_with = "lenient")]
    pub suggested_model_name: Option<String>,
}

#[derive(Debug, Default, DeriveDeserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Estimate {
    #[serde(deserialize_with = "lenient")]
    pub priced: bool,
    #[serde(deserialize_with = "lenient")]
    pub typical: Amount,
    #[serde(deserialize_with = "lenient")]
    pub ceiling: Amount,
    /// Goes back to the server as it came.
    pub suggested_limit: Option<Value>,
    #[serde(deserialize_with = "lenient")]
    pub shortfall: Option<String>,
}

#[derive(Debug, Clone, DeriveDeserialize)]
#[serde(rename_all = "camelCase")]
pub struct Run {
    pub id: String,
    pub revision: u64,
    #[serde(default)]
    pub outcome: Option<String>,
    #[serde(default)]
    pub hold: Option<Hold>,
    /// What the person asked that the council has not done yet.
    #[serde(default, deserialize_with = "lenient")]
    pub asked: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub conversation_id: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub stage: String,
    #[serde(default, deserialize_with = "lenient")]
    pub active_seconds: u64,
    #[serde(default, deserialize_with = "lenient")]
    pub spent: Amount,
    #[serde(default, deserialize_with = "lenient")]
    pub limit: Amount,
    #[serde(default, deserialize_with = "lenient")]
    pub limit_used_percent: Option<f64>,
    #[serde(default, deserialize_with = "lenient_list")]
    pub agents: Vec<Agent>,
    #[serde(default, deserialize_with = "lenient")]
    pub plan: Option<Plan>,
    #[serde(default, deserialize_with = "lenient_list")]
    pub disagreements: Vec<Disagreement>,
    #[serde(default, deserialize_with = "lenient_list")]
    pub checks: Vec<Check>,
    #[serde(default, deserialize_with = "lenient_list")]
    pub limitations: Vec<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub answer: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub can_continue: bool,
    #[serde(default, deserialize_with = "lenient")]
    pub continued_from_run_id: Option<String>,
    /// The council as the server sent it, for machine output.
    #[serde(skip)]
    pub raw: Value,
}

impl Run {
    pub fn read(raw: Value) -> Result<Self, CloudError> {
        let mut run: Run = serde_json::from_value(raw.clone())
            .map_err(|error| CloudError::Decode(error.to_string()))?;
        // It is printed inside commands the person runs next.
        run.id = uuid::Uuid::parse_str(&run.id)
            .map_err(|_| CloudError::Decode("the council came without its id".to_string()))?
            .to_string();
        run.raw = raw;
        Ok(run)
    }

    pub fn from_reply(mut reply: Value) -> Result<Self, CloudError> {
        Self::read(reply["run"].take())
    }

    pub fn waits_or_ended(&self) -> bool {
        self.outcome.is_some() || self.hold.is_some()
    }
}

#[derive(Debug, Clone, Default, DeriveDeserialize)]
#[serde(default)]
pub struct Hold {
    #[serde(deserialize_with = "lenient")]
    pub reason: String,
    #[serde(deserialize_with = "lenient")]
    pub message: String,
}

#[derive(Debug, Clone, Default, DeriveDeserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Agent {
    #[serde(deserialize_with = "lenient")]
    pub id: String,
    #[serde(deserialize_with = "lenient")]
    pub name: String,
    #[serde(deserialize_with = "lenient")]
    pub answer_label: Option<String>,
    #[serde(deserialize_with = "lenient")]
    pub model_name: String,
    #[serde(deserialize_with = "lenient")]
    pub replaced_model_name: Option<String>,
    #[serde(deserialize_with = "lenient")]
    pub status: String,
}

#[derive(Debug, Clone, Default, DeriveDeserialize)]
#[serde(default)]
pub struct Plan {
    #[serde(deserialize_with = "lenient")]
    pub approach: String,
    #[serde(deserialize_with = "lenient_list")]
    pub workstreams: Vec<Workstream>,
}

#[derive(Debug, Clone, Default, DeriveDeserialize)]
#[serde(default)]
pub struct Workstream {
    #[serde(deserialize_with = "lenient")]
    pub title: String,
    #[serde(deserialize_with = "lenient")]
    pub role: String,
}

#[derive(Debug, Clone, Default, DeriveDeserialize)]
#[serde(default)]
pub struct Disagreement {
    #[serde(deserialize_with = "lenient")]
    pub topic: String,
    #[serde(deserialize_with = "lenient_list")]
    pub positions: Vec<Position>,
    #[serde(deserialize_with = "lenient")]
    pub resolution: Option<String>,
    #[serde(deserialize_with = "lenient")]
    pub basis: Option<String>,
}

impl Disagreement {
    pub fn is_open(&self) -> bool {
        self.resolution.is_none() || self.basis.as_deref() == Some("unresolved")
    }
}

#[derive(Debug, Clone, Default, DeriveDeserialize)]
#[serde(default)]
pub struct Position {
    #[serde(deserialize_with = "lenient")]
    pub label: String,
    #[serde(deserialize_with = "lenient")]
    pub position: String,
}

#[derive(Debug, Clone, Default, DeriveDeserialize)]
#[serde(default)]
pub struct Check {
    #[serde(deserialize_with = "lenient")]
    pub claim: String,
    #[serde(deserialize_with = "lenient")]
    pub result: String,
    #[serde(deserialize_with = "lenient")]
    pub detail: String,
}

/// The answer to "has it changed since the revision I have?".
#[derive(Debug)]
pub enum Poll {
    Unchanged,
    Changed(Box<Run>),
}

impl Poll {
    pub fn read(reply: Value) -> Result<Self, CloudError> {
        match reply["changed"].as_bool() {
            Some(false) => Ok(Poll::Unchanged),
            Some(true) => Ok(Poll::Changed(Box::new(Run::from_reply(reply)?))),
            None => Err(CloudError::Decode(
                "the council's answer did not say whether it changed".to_string(),
            )),
        }
    }
}
