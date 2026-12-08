# m4b-tool Studio

A visual audiobook mastering workbench and desktop/web GUI for [`sandreas/m4b-tool`](https://github.com/sandreas/m4b-tool), powered by live FFmpeg and FFprobe processing.

> **Attribution:** This application, its desktop packaging, and its backend processing pipeline were designed and built collaboratively with **Google AI Studio (Gemini)**.

---

## Features

- **Visual `m4b-tool` CLI & Docker Command Builder** — Generates exact, copy-ready `m4b-tool` and `docker run ... sandreas/m4b-tool` commands in real time from every UI toggle.
- **Live Merge, Split & Chapter Processing** — Powered directly by `ffmpeg` and `ffprobe` on the backend with real-time Server-Sent Events (SSE) progress logs and inline audio playback.
- **Automatic Metadata & Cover Extraction** — Reads MP3 ID3, FLAC/Vorbis, and MP4/M4B tags (`Title`, `Author`, `Narrator`, `Album`, `Genre`, `Year`, `Series`, `Series Part`) plus embedded cover art and chapter markers on upload.
- **Clear Author & Narrator Tag Mapping** — Dedicated **Author** and **Narrator** fields with one-click conventions for **Apple Books / Audiobookshelf**, **Plex**, or **Manual MP4 Tags**.
- **Pre-Export File Naming Prompt** — Prompts for your export filename before downloading, defaulting to:
  ```text
  Author/Book Title/Book Title - Author (Year) (Narrator)
  ```
  with an option to preserve the `Author/Book Title/` folder hierarchy inside a `.zip` archive when exporting from the browser.
- **Interactive Chapter Editor** — Edit `HH:MM:SS.mmm` timestamps, derive chapters from queued tracks, import/export `chapters.txt`, and remux updated chapters directly into `.m4b` files.
- **Built-In & Custom Presets** — Includes compatibility presets (Apple Books/Kindle AAC-LC 64k, Fast Stream Copy, Compact HE-AAC 32k, Split to MP3) plus persistent user presets.
- **Synthesized Demo Audiobook** — One-click **Load Demo Audiobook** generates a 3-chapter test project with cover art so you can test every workflow immediately.

---

## Running Locally (Web App)

### Prerequisites
- **Node.js 20+** (tested on Node 22)
- **FFmpeg & FFprobe** available on your `PATH`

### Start Development Server
```bash
npm install
npm run dev
```
Open `http://localhost:3000` in your browser.

---

## Building the Windows Desktop App (`.exe`)

### Option 1: GitHub Actions (Automated Cloud Build)
1. Push this repository to GitHub (`main` or `master`).
2. Open the **Actions** tab and run **Build Windows Desktop (.exe)**.
3. Download the `m4b-tool-studio-windows` artifact containing:
   - `m4b-tool-Studio-Setup-<version>-x64.exe` (Windows installer)
   - `m4b-tool-Studio-Portable-<version>-x64.exe` (standalone portable executable)

Both executables come with static `ffmpeg.exe` and `ffprobe.exe` bundled inside.

### Option 2: Build Locally on Windows
```bash
npm install
npm run build:desktop
# Optional: place ffmpeg.exe and ffprobe.exe in desktop/bin/
npm --prefix desktop install
npm --prefix desktop run build:win
```
The compiled `.exe` files are written to `release/`.

---

## Credits

- Built collaboratively by the repository author and **Google AI Studio (Gemini)**.
- CLI flags and audiobook workflows inspired by [`sandreas/m4b-tool`](https://github.com/sandreas/m4b-tool).
- Audio inspection, transcoding, chapter muxing, and splitting powered by [FFmpeg](https://ffmpeg.org/).
