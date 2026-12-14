# Ya Yey

**Ya Yey** (`com.bakayayeto.yayey`) is an ultra-lightweight, transparent, always-on-top live Spotify lyrics overlay for Windows built with **Tauri v2 (Rust + React + TypeScript + Tailwind CSS)**. Designed to float effortlessly above your code editor, browser, or game at ~30–50 MB RAM and near-zero CPU—no Alt-Tabbing required.

## Highlights

- **Zero-Latency Spotify Sync + Web API Fallback:** Connects natively to Windows Media Session (**SMTC**) for instant Spotify Desktop track & timeline detection with zero API keys, and optionally falls back to the **Spotify Web API (OAuth 2.0 PKCE)** for Spotify Web Player or Spotify Connect devices.
- **Real-Time Synced Lyrics & Offline Cache:** Fetches synced LRC lyrics from **LRCLIB** (exact match + duration-ranked fuzzy search fallback) and caches tracks locally in bundled **SQLite** so repeated songs load offline instantaneously.
- **True Transparent Click-Through Overlay:** Frameless, shadowless floating typography with adaptive halos over any dark or light background. Press **`Ctrl+Shift+L`** (or use the system tray) to toggle **Click-Through Lock** vs. **Unlock (Drag & Resize)** across dual/multi-monitor setups.
- **Curated Eye-Friendly Light Themes:** Choose from **Warm Alabaster**, **Frosted Cloud**, **Soft Ivory**, and **Mist Gray**—paired with charcoal/slate typography and a compact frosted **Floating Control Pill** that appears only on hover when unlocked.
- **Thoughtful Daily-Driver Features:**
  - Auto-hide on pause/idle with configurable delay
  - Dual-monitor DPI-safe position & size memory (auto-recovers if a monitor disconnects)
  - Live font size, opacity, adaptive halo, line count (1 / 3 / 5), alignment, and soft frosted backing controls
  - Per-track `±100ms` sync timing offset saved in SQLite
  - Zero-dependency offline romanization for Korean Hangul, Japanese Kana, and Cyrillic lyrics
  - Start with Windows (`tauri-plugin-autostart`) & brief click-through mode toast
- **Hardened Security:** Strict WebView CSP (`connect-src 'self'`), minimal per-window Tauri v2 capabilities, all network calls isolated in Rust, Spotify OAuth tokens stored exclusively in **Windows Credential Manager**, input sanitization on external responses, and Ed25519 signed auto-updates.

---

## Local Development Setup (Windows)

### Prerequisites

1. **Node.js 20+** (`node -v`)
2. **Rust (`rustup` / `cargo`)**:
   ```powershell
   winget install --id Rustlang.Rustup --accept-package-agreements --accept-source-agreements
   ```
3. **Visual Studio 2022 C++ Build Tools** (*Desktop development with C++* workload):
   ```powershell
   winget install --id Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
   ```
4. **Microsoft Edge WebView2 Runtime** (pre-installed on Windows 10/11).

### Run Locally

```powershell
# 1. Install frontend dependencies
npm install

# 2. Launch Ya Yey in development mode
npm run tauri dev
```

### Build Production Windows Installers (NSIS & MSI)

```powershell
npm run tauri build
```

### Run Tests

```powershell
# Frontend unit tests (sync interpolation, romanizer, theme tokens, living room physics)
npm run test

# Rust unit & mock-server integration tests (LRC parser, sync engine, SQLite cache, LRCLIB & Spotify API fallback)
cd src-tauri
cargo test
```

---

## Deploy Website to Vercel

**Ya Yey** automatically detects whether it is running inside Tauri Desktop or a standard web browser. When deployed to Vercel, the root URL (`/`) renders the interactive 3D cozy living room (with your framed wall painting, physics ball, wind-reactive olive leaves, live lyrics overlay preview, and 1-click download links pulled live from GitHub Releases):

1. Go to [vercel.com/new](https://vercel.com/new) and import **`bakayayeto/ya-yey`**.
2. Keep the auto-detected settings from `vercel.json` (`Framework: Vite`, `Build Command: npm run build`, `Output Directory: dist`).
3. Click **Deploy**—every push to `main` will automatically update your live website, and the download button always points to your latest signed GitHub Release installer.

---

## Optional: Spotify Web API (OAuth 2.0 PKCE) Setup

Spotify Desktop works **out of the box** via Windows SMTC without configuring any API credentials. If you also want fallback sync for Spotify Web Player or Spotify Connect devices:

1. Open the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) and click **Create app**.
2. Set the **Redirect URI** to:
   ```text
   http://127.0.0.1:43821/callback
   ```
3. Enable the **Web API** checkbox and save.
4. Copy your **Client ID** (no Client Secret is used or needed—Ya Yey uses RFC 7636 PKCE).
5. Right-click the **Ya Yey** tray icon -> **Settings...** -> paste your Client ID -> click **Connect Spotify (PKCE)**.
6. Tokens are stored exclusively inside **Windows Credential Manager** under `com.bakayayeto.yayey`.

---

## Auto-Updater & GitHub Releases Signing Keys

Ya Yey is wired to `https://github.com/bakayayeto/ya-yey/releases/latest/download/latest.json` via `tauri-plugin-updater` and `.github/workflows/release.yml`.

Before publishing your first signed release:

1. **Generate an Ed25519 signing keypair locally:**
   ```powershell
   npx tauri signer generate -w "$env:USERPROFILE\.tauri\ya-yey.key"
   ```
   > Keep `ya-yey.key` completely private—never commit it to git!

2. **Put the generated public key in `src-tauri/tauri.conf.json`:**
   Replace `plugins.updater.pubkey` with the contents of `ya-yey.key.pub`.

3. **Add GitHub Repository Secrets & Variables** in `bakayayeto/ya-yey` (**Settings -> Secrets and variables -> Actions**):
   - **Secret** `TAURI_SIGNING_PRIVATE_KEY`: full contents of `ya-yey.key`
   - **Secret** `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`: the password you chose when generating the key
   - **Variable** *(optional, for 1-click friend login)* `YAYEY_SPOTIFY_CLIENT_ID`: your public Spotify PKCE Client ID (no secret needed). When set, built releases hide the Client ID box so friends simply click **Connect Spotify** and sign in! *(Note: while your Spotify app is in Development Mode, add each friend's Spotify email under **User Management** in your Spotify Developer Dashboard—up to 25 users. Friends using Spotify Desktop on Windows don't even need to sign in at all thanks to Windows SMTC!)*

4. **Ship a release by pushing a version tag:**
   ```powershell
   # Ensure package.json, src-tauri/Cargo.toml, and src-tauri/tauri.conf.json match the version
   git tag v0.1.0
   git push origin v0.1.0
   ```
   GitHub Actions will run all tests, compile signed NSIS & MSI installers, upload `latest.json` with `.sig` signatures, and publish the GitHub Release so installed copies of **Ya Yey** auto-update securely.

---

## Keyboard Shortcuts & Tray Controls

| Action | Default Control |
| --- | --- |
| Toggle Click-Through Lock / Unlock | `Ctrl+Shift+L` (or left-click tray icon) |
| Move / Resize Overlay | Unlock -> drag anywhere or grab any window edge/corner |
| Adjust Per-Track Sync Offset | Unlock -> hover overlay -> `-` / `+` (`±100ms`) |
| Quick Theme Switch | Unlock -> hover overlay -> Palette icon (or right-click tray -> **Theme**) |
| Settings & Updates | Right-click **Ya Yey** system tray icon |
