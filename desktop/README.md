# m4b-tool Studio — Native Desktop (.exe) Build Guide

This folder packages **m4b-tool Studio** as a standalone Windows desktop application using Electron, bundling the React UI, local Express processing server, and `ffmpeg.exe` / `ffprobe.exe`.

## Option A: Build on Windows Locally

1. From the project root, install dependencies and build the frontend + server bundle:
   ```bash
   npm install --legacy-peer-deps
   npm run build:desktop
   ```
2. Place `ffmpeg.exe` and `ffprobe.exe` inside `desktop/bin/` (optional if `ffmpeg` is already on your Windows `PATH`, but recommended for a self-contained `.exe`).
3. Install Electron dependencies and build the Windows `.exe` installer and portable executable:
   ```bash
   npm --prefix desktop install
   npm --prefix desktop run build:win
   ```
4. The finished `.exe` files will be generated in the `release/` folder.

## Option B: Build in the Cloud with GitHub Actions

Push this repository to GitHub and trigger the **Build Windows Desktop (.exe)** workflow (`.github/workflows/build-windows.yml`) from the **Actions** tab. It automatically downloads `ffmpeg.exe` and `ffprobe.exe`, builds the Electron package on `windows-latest`, and attaches the `.exe` artifacts for download.
