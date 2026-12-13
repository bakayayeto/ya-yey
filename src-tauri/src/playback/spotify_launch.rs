#[cfg(target_os = "windows")]
mod imp {
    use std::path::PathBuf;
    use std::process::Command;

    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };

    /// Fast, zero-subprocess Win32 check for whether `Spotify.exe` is currently running.
    pub fn is_spotify_process_running() -> bool {
        unsafe {
            let Ok(snapshot) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
                return false;
            };
            let mut entry = PROCESSENTRY32W {
                dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
                ..Default::default()
            };

            let mut found = false;
            if Process32FirstW(snapshot, &mut entry).is_ok() {
                loop {
                    let len = entry
                        .szExeFile
                        .iter()
                        .position(|&c| c == 0)
                        .unwrap_or(entry.szExeFile.len());
                    let name = String::from_utf16_lossy(&entry.szExeFile[..len]);
                    if name.eq_ignore_ascii_case("spotify.exe") {
                        found = true;
                        break;
                    }
                    if Process32NextW(snapshot, &mut entry).is_err() {
                        break;
                    }
                }
            }

            let _ = CloseHandle(snapshot);
            found
        }
    }

    /// Launch or focus Spotify Desktop (classic installer or Microsoft Store via `spotify:` URI).
    pub fn launch_spotify_app() -> Result<(), String> {
        // Prefer standard Spotify Desktop binary if installed in %APPDATA%\Spotify
        if let Ok(appdata) = std::env::var("APPDATA") {
            let exe = PathBuf::from(appdata).join("Spotify").join("Spotify.exe");
            if exe.is_file() {
                Command::new(&exe)
                    .spawn()
                    .map_err(|e| format!("Failed launching Spotify.exe: {e}"))?;
                return Ok(());
            }
        }

        // Fallback to registered Windows `spotify:` protocol (works for MS Store & Desktop)
        webbrowser::open("spotify:")
            .map_err(|e| format!("Could not open Spotify via spotify: URI: {e}"))
    }
}

#[cfg(not(target_os = "windows"))]
mod imp {
    pub fn is_spotify_process_running() -> bool {
        false
    }

    pub fn launch_spotify_app() -> Result<(), String> {
        webbrowser::open("spotify:").map_err(|e| format!("Could not open Spotify: {e}"))
    }
}

pub fn is_spotify_process_running() -> bool {
    imp::is_spotify_process_running()
}

pub fn launch_spotify_app() -> Result<(), String> {
    imp::launch_spotify_app()
}
