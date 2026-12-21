use anyhow::{Context, Result};
use xcap::Monitor;

use super::xcap_lock::lock_xcap;

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct ScreenInfo {
    pub id: u32,
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    pub scale_factor: f32,
    pub is_primary: bool,
}

impl ScreenInfo {
    pub fn from_monitor(monitor: &Monitor, index: usize) -> Result<Self> {
        Ok(ScreenInfo {
            id: index as u32,
            x: monitor.x()?,
            y: monitor.y()?,
            width: monitor.width()?,
            height: monitor.height()?,
            scale_factor: monitor.scale_factor()?,
            is_primary: monitor.is_primary()?,
        })
    }
}

/// Lists every display whose geometry the platform reports. A display that cannot be read is
/// left out (and logged) rather than failing the whole list; ids stay the enumeration index.
pub fn list_displays() -> Result<Vec<ScreenInfo>> {
    let _xcap_lock = lock_xcap()?;
    let monitors = Monitor::all().context("Failed to enumerate displays")?;
    Ok(monitors
        .iter()
        .enumerate()
        .filter_map(
            |(index, monitor)| match ScreenInfo::from_monitor(monitor, index) {
                Ok(info) => Some(info),
                Err(error) => {
                    tracing::warn!(index, %error, "skipping a display whose geometry is unreadable");
                    None
                }
            },
        )
        .collect())
}
