#[cfg(target_os = "windows")]
mod imp {
    use std::os::windows::process::CommandExt;
    use std::path::PathBuf;
    use std::process::Command;

    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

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

    /// Launch or focus the native Windows Spotify Desktop app directly (supports Microsoft Store
    /// execution alias, classic %APPDATA% installer, Store AppUserModelID, and `spotify:` URI).
    pub fn launch_spotify_app() -> Result<(), String> {
        // 1. Microsoft Store Spotify app execution alias (%LOCALAPPDATA%\Microsoft\WindowsApps\Spotify.exe)
        if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
            let store_alias = PathBuf::from(local_app_data)
                .join("Microsoft")
                .join("WindowsApps")
                .join("Spotify.exe");
            if store_alias.exists() && Command::new(&store_alias).spawn().is_ok() {
                return Ok(());
            }
        }

        // 2. Classic Spotify Desktop installer (%APPDATA%\Spotify\Spotify.exe)
        if let Ok(appdata) = std::env::var("APPDATA") {
            let classic_exe = PathBuf::from(appdata).join("Spotify").join("Spotify.exe");
            if classic_exe.is_file() && Command::new(&classic_exe).spawn().is_ok() {
                return Ok(());
            }
        }

        // 3. Native Windows `explorer.exe` Store AppUserModelID launcher (zero console flash)
        if Command::new("explorer.exe")
            .arg("shell:AppsFolder\\SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify")
            .spawn()
            .is_ok()
        {
            return Ok(());
        }

        // 4. Final fallback: Windows registered `spotify:` protocol via shell start
        Command::new("cmd")
            .args(["/C", "start", "", "spotify:"])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Could not launch Spotify Desktop app: {e}"))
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
