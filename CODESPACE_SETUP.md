# JeeAppv9 — Codespace Setup & Package Requirements

Master guide listing every runtime, system package, npm/PHP/Python dependency, port, and command required to run all three apps in this repository inside a GitHub Codespace.

---

## Verified Base Environment
| Tool | Version in Codespace | Notes |
|---|---|---|
| **Node.js** | `v24.22.2` | Required for StudE, OM World & tooling |
| **pnpm** | `12.16.1` | Workspace package manager (`pnpm-workspace.yaml` enforces pnpm) |
| **PHP** | `8.3.33` | Required for CloudUpload (`fileuploadapp/`) |
| **FFmpeg / ffprobe** | `6.1.1-3ubuntu5` | Optional for CloudUpload media analysis / video tooling |

> **Workspace note:** Always use **`pnpm`** (not `npm install`) at the monorepo root. If a fresh Codespace is missing `ffmpeg`, install it with:
> ```bash
> sudo apt-get update && sudo apt-get install -y ffmpeg
> ```

---

## 1. StudE (`artifacts/jee-prep/`)
React 19 + TypeScript + Vite SPA with Express audio/proxy server (`server.js`) and Cloudflare Worker (`worker.js`).

### Required Runtime & Packages
- **UI & Framework:** `react` (`19.1.0` catalog), `react-dom` (`19.1.0`), `wouter`, `framer-motion`, `lucide-react`, `react-icons`, `sonner`, `cmdk`, `vaul`, `next-themes`
- **Styling & Build:** `vite` (`7.3.2`), `@vitejs/plugin-react`, `tailwindcss` (`v4`), `@tailwindcss/vite`, `@tailwindcss/typography`, `clsx`, `tailwind-merge`, `class-variance-authority`, `tw-animate-css`
- **Radix UI Primitives:** `@radix-ui/react-dialog`, `tabs`, `select`, `popover`, `tooltip`, `accordion`, `dropdown-menu`, `switch`, `slider`, etc. (all listed in `artifacts/jee-prep/package.json`)
- **Math, Docs, 3D & Charts:** `katex`, `react-markdown`, `remark-math`, `remark-gfm`, `rehype-katex`, `pdfjs-dist`, `jszip`, `three`, `@types/three`, `recharts`, `gsap`
- **Backend / Streaming / Auth:** `express`, `cors`, `firebase`, `@openrouter/sdk`, `@distube/ytdl-core`, `play-dl`, `hls.js`, `msedge-tts`
- **System CLI (optional for local YouTube streaming):** `yt-dlp`

### Install & Run
```bash
pnpm install
pnpm --filter @workspace/jee-prep dev       # Express (:8080) + Vite (:3000)
pnpm --filter @workspace/jee-prep typecheck
pnpm --filter @workspace/jee-prep build     # Outputs dist/ + runs scripts/post_build.js
pnpm --filter @workspace/jee-prep start     # Production Node server (server.js)
```

---

## 2. CloudUpload (`artifacts/jee-prep/attached om/fileuploadapp/`)
PHP cloud drive, Public Library, LocalSend v2 P2P transfer, share links, and streaming app backed by SQLite (local fallback) or InfinityFree MySQL.

### Required Runtime & Extensions
- **PHP:** `8.1+` (verified on `PHP 8.3.33`)
- **PHP Extensions (already enabled in this Codespace):**
  - `PDO`, `pdo_sqlite`, `sqlite3` (local `database.sqlite` fallback)
  - `mysqlnd` / `pdo_mysql` (production InfinityFree MySQL)
  - `curl`, `fileinfo`, `json`, `mbstring`
- **Optional Extensions:** `zip` (folder ZIP downloads), `gd` (thumbnail generation)
- **Optional Background Workers:**
  - `ffmpeg` & `ffprobe` (video inspection / transcoding via `services/VideoTranscoder.php`)
  - Python `3.x` with `pypdf` & image libs (optional for `workers/content_analyzer.py`)
  - Node.js (optional for `services/p2p_streamer.js`)

### Run Locally
```bash
cd "artifacts/jee-prep/attached om/fileuploadapp"
php -S 0.0.0.0:8080 router.php
```
- **Routes:** `/` (My Drive), `/public_library.php` (Open Library), `/localsend` (LocalSend v2), `/admin` (Admin Panel), `/share/<token>`, `/folder/<token>`

> **Security Reminder:** `config/db.php` contains hardcoded fallback InfinityFree MySQL credentials. Move them into environment variables (`DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASS`) before committing `attached om/fileuploadapp/` to Git.

---

## 3. OM World (`artifacts/om-world/`)
Offline-first Personal OS / Super-App PWA with **Botrix UI**, **`@imgly/background-removal` ISNet AI**, **Smart Cutout AI v2.0** (`public/smart-cutout-ai/`), and the **OpenFile 555-tool Catalog + Built-in Local Workbenches**.

**100% browser-based — zero Python, zero backend server, zero cloud uploads.**

### Required Packages (`artifacts/om-world/package.json`)
- **Core UI & Routing:** `react` (`19.1.0` catalog), `react-dom` (`19.1.0`), `wouter`, `framer-motion`, `lucide-react`, `clsx`, `tailwind-merge`
- **Styling & Build:** `vite` (`7.3.2`), `@vitejs/plugin-react`, `tailwindcss` (`v4`), `@tailwindcss/vite`, `@types/node`, `@types/react`, `@types/react-dom`
- **3D (optional / Frost assets):** `three` (`^0.188.0`), `@types/three` (`^0.187.0`)
- **On-Device AI Background Removal:**
  - `@imgly/background-removal` (`^1.7.0`) — exact ISNet engine (`isnet_quint8`, `isnet_fp16`, `isnet`)
  - `onnxruntime-web` (`1.21.0`) — peer dependency providing WebGPU & WASM CPU execution

### Install, Test & Run
```bash
pnpm --filter @workspace/om-world dev        # Starts Vite on http://localhost:4000
pnpm --filter @workspace/om-world typecheck  # TypeScript check
pnpm --filter @workspace/om-world build      # Static PWA bundle -> dist/
node --test artifacts/om-world/public/smart-cutout-ai/tests/*.js   # 17 unit/privacy tests
```

---

## Quick Fresh Codespace Checklist
```bash
# 1. Install all Node workspace dependencies (StudE + OM World)
pnpm install

# 2. (Optional) Install FFmpeg for media tooling
sudo apt-get update && sudo apt-get install -y ffmpeg

# 3. Verify PHP extensions for CloudUpload
php -v && php -m | grep -iE 'pdo|sqlite|mysql|curl|fileinfo|mbstring|json|zip|gd'

# 4. Run whichever app you need
pnpm --filter @workspace/om-world dev                                # :4000
pnpm --filter @workspace/jee-prep dev                                # :3000 + :8080
php -S 0.0.0.0:8080 -t "artifacts/jee-prep/attached om/fileuploadapp" "artifacts/jee-prep/attached om/fileuploadapp/router.php"
```
