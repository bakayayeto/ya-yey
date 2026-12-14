use std::sync::atomic::Ordering;
use std::sync::Arc;

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter};
use tokio::sync::RwLock;

use crate::config::{AppConfig, ThemeId};
use crate::window::{
    open_landing_window, open_settings_window, toggle_overlay_locked, toggle_overlay_visible,
    OverlayWindowState, EVENT_CONFIG_CHANGED,
};

pub const EVENT_CHECK_UPDATES: &str = "yayey://check-updates";
pub const EVENT_FOCUS_SPOTIFY: &str = "yayey://focus-spotify";

pub fn build_system_tray(
    app: &AppHandle,
    config_state: Arc<RwLock<AppConfig>>,
    window_state: Arc<OverlayWindowState>,
) -> tauri::Result<()> {
    let toggle_lock = MenuItem::with_id(
        app,
        "toggle_lock",
        "Toggle Click-Through (Ctrl+Shift+L)",
        true,
        None::<&str>,
    )?;
    let toggle_vis = MenuItem::with_id(app, "toggle_visibility", "Show / Hide Overlay", true, None::<&str>)?;
    let open_room = MenuItem::with_id(app, "open_landing", "Open Cozy Room", true, None::<&str>)?;

    let theme_alabaster = MenuItem::with_id(app, "theme_alabaster", "Warm Alabaster", true, None::<&str>)?;
    let theme_cloud = MenuItem::with_id(app, "theme_cloud", "Frosted Cloud", true, None::<&str>)?;
    let theme_ivory = MenuItem::with_id(app, "theme_ivory", "Soft Ivory", true, None::<&str>)?;
    let theme_mist = MenuItem::with_id(app, "theme_mist", "Mist Gray", true, None::<&str>)?;
    let theme_submenu = Submenu::with_items(
        app,
        "Theme",
        true,
        &[&theme_alabaster, &theme_cloud, &theme_ivory, &theme_mist],
    )?;

    let toggle_adaptive = MenuItem::with_id(app, "toggle_adaptive", "Toggle Adaptive Colors", true, None::<&str>)?;
    let toggle_backing = MenuItem::with_id(app, "toggle_backing", "Toggle Soft Backing", true, None::<&str>)?;
    let toggle_romanize = MenuItem::with_id(app, "toggle_romanize", "Toggle Romanization", true, None::<&str>)?;
    let connect_spotify = MenuItem::with_id(app, "connect_spotify", "Connect Spotify...", true, None::<&str>)?;
    let settings = MenuItem::with_id(app, "open_settings", "Settings...", true, None::<&str>)?;
    let check_updates = MenuItem::with_id(app, "check_updates", "Check for Updates", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit Ya Yey", true, None::<&str>)?;

    let sep1 = PredefinedMenuItem::separator(app)?;
    let sep2 = PredefinedMenuItem::separator(app)?;

    let menu = Menu::with_items(
        app,
        &[
            &toggle_lock,
            &toggle_vis,
            &open_room,
            &sep1,
            &theme_submenu,
            &toggle_adaptive,
            &toggle_backing,
            &toggle_romanize,
            &connect_spotify,
            &settings,
            &check_updates,
            &sep2,
            &quit,
        ],
    )?;

    let cfg_clone = Arc::clone(&config_state);
    let win_clone = Arc::clone(&window_state);
    let click_win_clone = Arc::clone(&window_state);
    let click_cfg_clone = Arc::clone(&config_state);

    let mut builder = TrayIconBuilder::with_id("ya-yey-tray")
        .tooltip("Ya Yey — Live Spotify Lyrics")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(move |app, event| match event.id.as_ref() {
            "toggle_lock" => {
                let _ = toggle_overlay_locked(app, &win_clone);
            }
            "toggle_visibility" => {
                let app_h = app.clone();
                let win_r = Arc::clone(&win_clone);
                let cfg_r = Arc::clone(&cfg_clone);
                tauri::async_runtime::spawn(async move {
                    let bounds = cfg_r.read().await.overlay_bounds.clone();
                    let _ = toggle_overlay_visible(&app_h, &win_r, bounds.as_ref());
                });
            }
            "open_landing" => {
                let _ = open_landing_window(app, &win_clone);
            }
            "theme_alabaster" => apply_theme(app, &cfg_clone, ThemeId::WarmAlabaster),
            "theme_cloud" => apply_theme(app, &cfg_clone, ThemeId::FrostedCloud),
            "theme_ivory" => apply_theme(app, &cfg_clone, ThemeId::SoftIvory),
            "theme_mist" => apply_theme(app, &cfg_clone, ThemeId::MistGray),
            "toggle_adaptive" => {
                let app_h = app.clone();
                let cfg_r = Arc::clone(&cfg_clone);
                tauri::async_runtime::spawn(async move {
                    let updated = {
                        let mut cfg = cfg_r.write().await;
                        cfg.adaptive_contrast = !cfg.adaptive_contrast;
                        let _ = cfg.save_to(&AppConfig::config_path());
                        cfg.clone()
                    };
                    let _ = app_h.emit(EVENT_CONFIG_CHANGED, &updated);
                });
            }
            "toggle_backing" => {
                let app_h = app.clone();
                let cfg_r = Arc::clone(&cfg_clone);
                tauri::async_runtime::spawn(async move {
                    let updated = {
                        let mut cfg = cfg_r.write().await;
                        cfg.soft_backing = !cfg.soft_backing;
                        let _ = cfg.save_to(&AppConfig::config_path());
                        cfg.clone()
                    };
                    let _ = app_h.emit(EVENT_CONFIG_CHANGED, &updated);
                });
            }
            "toggle_romanize" => {
                let app_h = app.clone();
                let cfg_r = Arc::clone(&cfg_clone);
                tauri::async_runtime::spawn(async move {
                    let updated = {
                        let mut cfg = cfg_r.write().await;
                        cfg.show_romanization = !cfg.show_romanization;
                        let _ = cfg.save_to(&AppConfig::config_path());
                        cfg.clone()
                    };
                    let _ = app_h.emit(EVENT_CONFIG_CHANGED, &updated);
                });
            }
            "connect_spotify" => {
                let _ = open_settings_window(app);
                let _ = app.emit(EVENT_FOCUS_SPOTIFY, true);
                let app_h = app.clone();
                tauri::async_runtime::spawn(async move {
                    tokio::time::sleep(std::time::Duration::from_millis(500)).await;
                    let _ = app_h.emit(EVENT_FOCUS_SPOTIFY, true);
                });
            }
            "open_settings" => {
                let _ = open_settings_window(app);
            }
            "check_updates" => {
                let _ = open_settings_window(app);
                let _ = app.emit(EVENT_CHECK_UPDATES, true);
                let app_h = app.clone();
                tauri::async_runtime::spawn(async move {
                    tokio::time::sleep(std::time::Duration::from_millis(500)).await;
                    let _ = app_h.emit(EVENT_CHECK_UPDATES, true);
                });
            }
            "quit" => {
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(move |tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle().clone();
                if click_win_clone.visible.load(Ordering::SeqCst) {
                    let _ = toggle_overlay_locked(&app, &click_win_clone);
                } else {
                    let win_r = Arc::clone(&click_win_clone);
                    let cfg_r = Arc::clone(&click_cfg_clone);
                    tauri::async_runtime::spawn(async move {
                        let bounds = cfg_r.read().await.overlay_bounds.clone();
                        let _ = toggle_overlay_visible(&app, &win_r, bounds.as_ref());
                    });
                }
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder.build(app)?;
    Ok(())
}

fn apply_theme(app: &AppHandle, config_state: &Arc<RwLock<AppConfig>>, theme: ThemeId) {
    let app_h = app.clone();
    let cfg_r = Arc::clone(config_state);
    tauri::async_runtime::spawn(async move {
        let updated = {
            let mut cfg = cfg_r.write().await;
            cfg.theme = theme;
            let _ = cfg.save_to(&AppConfig::config_path());
            cfg.clone()
        };
        let _ = app_h.emit(EVENT_CONFIG_CHANGED, &updated);
    });
}
