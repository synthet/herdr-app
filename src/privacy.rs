//! settings.json's `herdr_services`: `false` stops everything the app itself
//! sends to herdr.dev (usage data, feedback, update checks and downloads,
//! What's New media, core installs and updates). Each sender asks
//! `herdr_services()` right before it connects. Mods keep their own network
//! access: they are the person's code.
use std::sync::atomic::{AtomicBool, Ordering};

/// The text a blocked action shows.
pub const OFF: &str = "Herdr services are off in Settings → Privacy.";

static ON: AtomicBool = AtomicBool::new(true);

pub fn herdr_services() -> bool {
    ON.load(Ordering::SeqCst)
}

/// Read again whenever settings.json changes.
pub fn set_herdr_services(on: bool) {
    if ON.swap(on, Ordering::SeqCst) != on {
        crate::update::services_changed();
    }
}
