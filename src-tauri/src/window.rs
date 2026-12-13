use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};
use tokio::sync::RwLock;

use crate::config::{AppConfig, WindowBounds};

pub const LANDING_LABEL: &str = "landing";
pub const OVERLAY_LABEL: &str = "overlay";
pub const SETTINGS_LABEL: &str = "settings";
pub const EVENT_LOCK_CHANGED: &str = "yayey://lock-changed";
pub const EVENT_CONFIG_CHANGED: &str = "yayey://config-changed";

pub struct OverlayWindowState {
    pub locked: AtomicBool,
    pub visible: AtomicBool,
}

impl OverlayWindowState {
    pub fn new() -> Self {
        Self {
            locked: AtomicBool::new(false),
            visible: AtomicBool::new(false),
        }
    }
}

/// Apply click-through lock state to the overlay window and notify the UI.
pub fn set_overlay_locked(app: &AppHandle, state: &OverlayWindowState, locked: bool) -> Result<bool, String> {
    state.locked.store(locked, Ordering::SeqCst);
    if let Some(win) = app.get_webview_window(OVERLAY_LABEL) {
        win.set_ignore_cursor_events(locked)
            .map_err(|e| format!("Failed setting click-through state: {e}"))?;
        let _ = win.set_always_on_top(true);
    }
    let _ = app.emit(EVENT_LOCK_CHANGED, locked);
    Ok(locked)
}

pub fn toggle_overlay_locked(app: &AppHandle, state: &OverlayWindowState) -> Result<bool, String> {
    let next = !state.locked.load(Ordering::SeqCst);
    set_overlay_locked(app, state, next)
}

pub fn set_overlay_visible(app: &AppHandle, state: &OverlayWindowState, visible: bool) -> Result<bool, String> {
    state.visible.store(visible, Ordering::SeqCst);
    if let Some(win) = app.get_webview_window(OVERLAY_LABEL) {
        if visible {
            win.show().map_err(|e| e.to_string())?;
            let _ = win.set_always_on_top(true);
            let locked = state.locked.load(Ordering::SeqCst);
            let _ = win.set_ignore_cursor_events(locked);
        } else {
            win.hide().map_err(|e| e.to_string())?;
        }
    }
    Ok(visible)
}

pub fn toggle_overlay_visible(app: &AppHandle, state: &OverlayWindowState) -> Result<bool, String> {
    let next = !state.visible.load(Ordering::SeqCst);
    set_overlay_visible(app, state, next)
}

pub fn open_settings_window(app: &AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window(SETTINGS_LABEL) {
        win.show().map_err(|e| e.to_string())?;
        let _ = win.unminimize();
        let _ = win.set_focus();
    }
    Ok(())
}

/// Close/hide the cozy landing room and transition cleanly into the transparent lyrics overlay.
pub fn enter_overlay_from_landing(
    app: &AppHandle,
    state: &OverlayWindowState,
) -> Result<(), String> {
    if let Some(landing) = app.get_webview_window(LANDING_LABEL) {
        let _ = landing.set_fullscreen(false);
        let _ = landing.hide();
    }
    set_overlay_visible(app, state, true)?;
    Ok(())
}

/// Re-open the cozy landing room window and temporarily hide the transparent overlay.
pub fn open_landing_window(
    app: &AppHandle,
    state: &OverlayWindowState,
) -> Result<(), String> {
    let _ = set_overlay_visible(app, state, false);
    if let Some(landing) = app.get_webview_window(LANDING_LABEL) {
        landing.show().map_err(|e| e.to_string())?;
        let _ = landing.unminimize();
        let _ = landing.set_focus();
    }
    Ok(())
}

/// Restore saved multi-monitor overlay bounds, safely clamping to an available monitor
/// if a previously used external monitor was disconnected.
pub fn restore_overlay_bounds(win: &WebviewWindow, saved: Option<&WindowBounds>) {
    let monitors = win.available_monitors().unwrap_or_default();

    if let Some(bounds) = saved {
        let is_on_any_monitor = monitors.iter().any(|m| {
            let pos = m.position();
            let size = m.size();
            let left = pos.x;
            let top = pos.y;
            let right = pos.x + size.width as i32;
            let bottom = pos.y + size.height as i32;
            // Ensure at least a 120x60 portion of the overlay is visible on this display
            bounds.x + 120 > left
                && bounds.x < right - 60
                && bounds.y + 60 > top
                && bounds.y < bottom - 40
        });

        let _ = win.set_size(PhysicalSize::new(bounds.width, bounds.height));
        if is_on_any_monitor {
            let _ = win.set_position(PhysicalPosition::new(bounds.x, bounds.y));
            return;
        }
    }

    // Default placement: bottom-center of primary monitor, slightly above the Windows taskbar
    if let Ok(Some(primary)) = win.primary_monitor() {
        let m_pos = primary.position();
        let m_size = primary.size();
        let scale = primary.scale_factor();
        let win_size = win
            .outer_size()
            .unwrap_or_else(|_| PhysicalSize::new((720.0 * scale) as u32, (200.0 * scale) as u32));
        let x = m_pos.x + ((m_size.width as i32 - win_size.width as i32) / 2);
        let y = m_pos.y + m_size.height as i32 - win_size.height as i32 - (84.0 * scale) as i32;
        let _ = win.set_position(PhysicalPosition::new(x, y));
    }
}

/// Persist the overlay window's current position, size, and display name.
pub async fn save_current_overlay_bounds(
    app: &AppHandle,
    config_state: &Arc<RwLock<AppConfig>>,
) -> Result<(), String> {
    let Some(win) = app.get_webview_window(OVERLAY_LABEL) else {
        return Ok(());
    };
    let pos = win.outer_position().map_err(|e| e.to_string())?;
    let size = win.outer_size().map_err(|e| e.to_string())?;
    let monitor_name = win
        .current_monitor()
        .ok()
        .flatten()
        .and_then(|m| m.name().cloned());

    let bounds = WindowBounds {
        x: pos.x,
        y: pos.y,
        width: size.width,
        height: size.height,
        monitor_name,
    };

    let mut cfg = config_state.write().await;
    cfg.overlay_bounds = Some(bounds);
    cfg.save_to(&AppConfig::config_path())
}
