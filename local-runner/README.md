# Codeforces-Lite Local Runner (Native Messaging Host)

TypeScript Native Messaging host for running **C**, **C++**, and **Python** locally in the background when you click **Run** in the Codeforces-Lite browser extension—with **no Node.js**, **no terminal**, and **no port setup** required for end users.

## Supported Platforms
- **Windows** (Chrome, Edge, Brave, Firefox)
- **macOS** (Chrome, Chromium, Edge, Brave, Firefox)
- **Linux** (Chrome, Chromium, Edge, Brave, Firefox)

---

## One-Time Setup (End Users — No Node.js Required)

1. Download the standalone binary for your OS from **GitHub Releases**:
   - **Windows:** `cf-local-runner-win-x64.exe` — double-click it once.
   - **macOS (Apple Silicon / Intel):** `cf-local-runner-macos-arm64` or `cf-local-runner-macos-x64` — run `chmod +x <file> && ./<file>` once.
   - **Linux:** `cf-local-runner-linux-x64` — run `chmod +x cf-local-runner-linux-x64 && ./cf-local-runner-linux-x64` once.
2. It copies itself to `%LOCALAPPDATA%\CodeforcesLite\` (Windows) or `~/.local/share/codeforces-lite/` (macOS/Linux) and registers the browser Native Messaging manifests automatically.
3. Click **Run** in Codeforces-Lite.

### Uninstall
Run the binary with `--uninstall`:
```bash
cf-local-runner --uninstall
```

---

## Developer Setup (From Source)

### Windows (PowerShell)
```powershell
cd local-runner
.\install.ps1 -ExtensionId "<YOUR_UNPACKED_CHROME_EXTENSION_ID>"
```

### macOS / Linux
```bash
cd local-runner
chmod +x install.sh
./install.sh --extension-id <YOUR_UNPACKED_CHROME_EXTENSION_ID>
```

### Build Standalone Binaries & Tests
```bash
npm run build:bin   # Compile standalone binary for current OS
npm run build:win   # Cross-compile Windows x64 .exe (requires Bun)
npm test            # Run unit & integration tests
npm run typecheck   # TypeScript check
```
