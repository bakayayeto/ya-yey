use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::RwLock;

use crate::config::AppConfig;
use crate::window::{OverlayWindowState, OVERLAY_LABEL};

pub const EVENT_BACKDROP_TONE: &str = "yayey://backdrop-tone";

/// Hysteresis thresholds (0.0 = pure black, 1.0 = pure white) prevent rapid flickering
/// when the background sits near mid-gray.
const DARK_ENTER_THRESHOLD: f32 = 0.44;
const LIGHT_ENTER_THRESHOLD: f32 = 0.56;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum BackdropTone {
    Light,
    Dark,
}

impl Default for BackdropTone {
    fn default() -> Self {
        Self::Light
    }
}

/// Compute average Rec. 709 perceptual relative luminance in `[0.0, 1.0]` from BGRA pixel bytes.
pub fn compute_average_luminance_bgra(bgra: &[u8]) -> f32 {
    let pixel_count = bgra.len() / 4;
    if pixel_count == 0 {
        return 0.5;
    }

    let mut sum = 0.0_f64;
    for px in bgra.chunks_exact(4) {
        let b = px[0] as f64 / 255.0;
        let g = px[1] as f64 / 255.0;
        let r = px[2] as f64 / 255.0;
        sum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }
    (sum / pixel_count as f64).clamp(0.0, 1.0) as f32
}

/// Hysteresis classifier so mid-gray backgrounds never flicker between light and dark text.
pub fn classify_tone_with_hysteresis(prev: BackdropTone, luminance: f32) -> BackdropTone {
    match prev {
        BackdropTone::Light => {
            if luminance < DARK_ENTER_THRESHOLD {
                BackdropTone::Dark
            } else {
                BackdropTone::Light
            }
        }
        BackdropTone::Dark => {
            if luminance > LIGHT_ENTER_THRESHOLD {
                BackdropTone::Light
            } else {
                BackdropTone::Dark
            }
        }
    }
}

#[cfg(target_os = "windows")]
mod imp {
    use std::ffi::c_void;
    use std::mem::size_of;

    use windows::Win32::Foundation::HWND;
    use windows::Win32::Graphics::Gdi::{
        CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC, GetDIBits,
        ReleaseDC, SelectObject, SetStretchBltMode, StretchBlt, BITMAPINFO, BITMAPINFOHEADER,
        BI_RGB, DIB_RGB_COLORS, HALFTONE, SRCCOPY,
    };

    use super::compute_average_luminance_bgra;

    const SAMPLE_W: i32 = 16;
    const SAMPLE_H: i32 = 8;

    /// Sample the desktop region directly behind the overlay using Win32 GDI `StretchBlt`
    /// with `SRCCOPY` (without `CAPTUREBLT`, which excludes layered transparent overlay windows
    /// so we read the true underlying wallpaper/IDE/browser brightness in <2ms).
    pub fn sample_region_luminance(x: i32, y: i32, width: i32, height: i32) -> Option<f32> {
        if width <= 0 || height <= 0 {
            return None;
        }

        unsafe {
            let screen_dc = GetDC(HWND::default());
            if screen_dc.is_invalid() {
                return None;
            }

            let mem_dc = CreateCompatibleDC(screen_dc);
            if mem_dc.is_invalid() {
                ReleaseDC(HWND::default(), screen_dc);
                return None;
            }

            let bmp = CreateCompatibleBitmap(screen_dc, SAMPLE_W, SAMPLE_H);
            if bmp.is_invalid() {
                let _ = DeleteDC(mem_dc);
                ReleaseDC(HWND::default(), screen_dc);
                return None;
            }

            let old_obj = SelectObject(mem_dc, bmp);
            let _ = SetStretchBltMode(mem_dc, HALFTONE);

            // Sample the central 70% band where lyrics actually render
            let pad_x = width / 7;
            let pad_y = height / 6;
            let src_x = x + pad_x;
            let src_y = y + pad_y;
            let src_w = (width - pad_x * 2).max(1);
            let src_h = (height - pad_y * 2).max(1);

            let blt_ok = StretchBlt(
                mem_dc,
                0,
                0,
                SAMPLE_W,
                SAMPLE_H,
                screen_dc,
                src_x,
                src_y,
                src_w,
                src_h,
                SRCCOPY,
            )
            .as_bool();

            let result = if blt_ok {
                let mut bmi = BITMAPINFO::default();
                bmi.bmiHeader = BITMAPINFOHEADER {
                    biSize: size_of::<BITMAPINFOHEADER>() as u32,
                    biWidth: SAMPLE_W,
                    biHeight: -SAMPLE_H,
                    biPlanes: 1,
                    biBitCount: 32,
                    biCompression: BI_RGB.0,
                    ..Default::default()
                };

                let mut pixels = vec![0u8; (SAMPLE_W * SAMPLE_H * 4) as usize];
                let lines = GetDIBits(
                    mem_dc,
                    bmp,
                    0,
                    SAMPLE_H as u32,
                    Some(pixels.as_mut_ptr() as *mut c_void),
                    &mut bmi,
                    DIB_RGB_COLORS,
                );
                if lines > 0 {
                    Some(compute_average_luminance_bgra(&pixels))
                } else {
                    None
                }
            } else {
                None
            };

            let _ = SelectObject(mem_dc, old_obj);
            let _ = DeleteObject(bmp);
            let _ = DeleteDC(mem_dc);
            ReleaseDC(HWND::default(), screen_dc);

            result
        }
    }
}

#[cfg(not(target_os = "windows"))]
mod imp {
    pub fn sample_region_luminance(_x: i32, _y: i32, _width: i32, _height: i32) -> Option<f32> {
        None
    }
}

/// Spawn a tiny, low-overhead background luminance monitor (~<0.1% CPU).
/// Emits `yayey://backdrop-tone` only when the surface behind the overlay switches between light and dark.
pub fn start_backdrop_monitor(
    app: AppHandle,
    config_state: Arc<RwLock<AppConfig>>,
    window_state: Arc<OverlayWindowState>,
    tone_state: Arc<RwLock<BackdropTone>>,
) {
    tauri::async_runtime::spawn(async move {
        let mut current_tone = BackdropTone::Light;

        loop {
            let (enabled, soft_backing) = {
                let cfg = config_state.read().await;
                (cfg.adaptive_contrast, cfg.soft_backing)
            };

            let visible = window_state.visible.load(Ordering::SeqCst);

            if enabled && !soft_backing && visible {
                if let Some(win) = app.get_webview_window(OVERLAY_LABEL) {
                    if let (Ok(pos), Ok(size)) = (win.outer_position(), win.outer_size()) {
                        let x = pos.x;
                        let y = pos.y;
                        let w = size.width as i32;
                        let h = size.height as i32;

                        if let Ok(Some(lum)) = tokio::task::spawn_blocking(move || {
                            imp::sample_region_luminance(x, y, w, h)
                        })
                        .await
                        {
                            let next_tone = classify_tone_with_hysteresis(current_tone, lum);
                            if next_tone != current_tone {
                                current_tone = next_tone;
                                *tone_state.write().await = next_tone;
                                let _ = app.emit(EVENT_BACKDROP_TONE, next_tone);
                            }
                        }
                    }
                }
                tokio::time::sleep(Duration::from_millis(650)).await;
            } else {
                tokio::time::sleep(Duration::from_millis(1_500)).await;
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn computes_rec709_luminance_for_dark_and_light_buffers() {
        // Pure black (BGRA)
        let black = vec![0u8, 0, 0, 255, 0, 0, 0, 255];
        assert!(compute_average_luminance_bgra(&black) < 0.01);

        // Pure white (BGRA)
        let white = vec![255u8, 255, 255, 255, 255, 255, 255, 255];
        assert!(compute_average_luminance_bgra(&white) > 0.99);

        // Dark VS Code background (#1E1E1E)
        let vscode = vec![30u8, 30, 30, 255, 30, 30, 30, 255];
        assert!(compute_average_luminance_bgra(&vscode) < 0.2);
    }

    #[test]
    fn hysteresis_prevents_flicker_in_mid_gray_band() {
        // Light stays Light at 0.50 mid-gray
        assert_eq!(classify_tone_with_hysteresis(BackdropTone::Light, 0.50), BackdropTone::Light);
        // Dark stays Dark at 0.50 mid-gray
        assert_eq!(classify_tone_with_hysteresis(BackdropTone::Dark, 0.50), BackdropTone::Dark);
        // Clear transitions across thresholds
        assert_eq!(classify_tone_with_hysteresis(BackdropTone::Light, 0.25), BackdropTone::Dark);
        assert_eq!(classify_tone_with_hysteresis(BackdropTone::Dark, 0.78), BackdropTone::Light);
    }
}
