use serde::Deserialize;

use super::{CloudClient, CloudError};

const EXPORT_PATH: &str = "/api/user/export";
const ARCHIVES_PATH: &str = "/api/user/export/archives";
/// Where a person downloads the export. The server gives the archive only to a
/// signed-in browser, never to this CLI's long-lived device token, so whoever
/// holds a stolen one cannot take the whole account.
const PRIVACY_SETTINGS_PATH: &str = "/settings/privacy";

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportArchive {
    pub status: String,
    pub requested_at: String,
}

#[derive(Deserialize)]
struct ArchiveResponse {
    archive: Option<ExportArchive>,
}

async fn current(client: &CloudClient) -> Result<Option<ExportArchive>, CloudError> {
    Ok(client
        .get::<ArchiveResponse>(ARCHIVES_PATH, &[])
        .await?
        .archive)
}

async fn request(client: &CloudClient) -> Result<Option<ExportArchive>, CloudError> {
    Ok(client
        .post::<_, ArchiveResponse>(EXPORT_PATH, &serde_json::json!({}))
        .await?
        .archive)
}

/// Where the account's export stands, asking for a new one when none is being
/// prepared or ready.
pub async fn request_or_report(client: &CloudClient) -> Result<String, CloudError> {
    let settings = format!(
        "{}{PRIVACY_SETTINGS_PATH}",
        client.base().trim_end_matches('/')
    );
    if let Some(archive) = current(client).await? {
        if archive.status == "ready" {
            return Ok(ready_text(&settings));
        }
        if archive.status == "preparing" {
            return Ok(preparing_text(Some(&archive.requested_at), &settings));
        }
    }
    Ok(match request(client).await? {
        Some(archive) if archive.status == "ready" => ready_text(&settings),
        _ => preparing_text(None, &settings),
    })
}

fn ready_text(settings: &str) -> String {
    format!("Your account export is ready. Download it in your browser: {settings}")
}

fn preparing_text(requested_at: Option<&str>, settings: &str) -> String {
    let requested = requested_at
        .map(|at| {
            format!(
                " It was requested at {}.",
                crate::terminal_text::sanitize_single_line(at)
            )
        })
        .unwrap_or_default();
    format!(
        "Your account export is being prepared.{requested} When it is ready, download it in your \
         browser: {settings}"
    )
}
