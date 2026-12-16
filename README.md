# Aira Desktop

A free, local-first Windows desktop AI assistant. Built with Electron, React, Vite and TypeScript.
No sign in, no licence key, no telemetry. Chats go to Google Gemini with your own API key.

## Requirements

- Windows 10/11 x64
- Node.js and npm (only for building and running from source)

## Run from source

```bash
npm install
npm start        # build main + renderer, then open the app
npm run dev      # Vite dev server with hot reload + Electron
```

Use the app:

1. Open **Settings**.
2. Paste your Google Gemini API key (get one at https://aistudio.google.com/apikey).
3. Click **Save key**, then **Test key**.
4. Go to **Chat** or **Home** and talk to Aira.

## Build the Windows installer (.exe)

```bash
npm run dist
```

This runs `electron-builder` with the NSIS target (x64, per-user, no admin needed).
To also publish the installer, `latest.yml` and blockmap to a GitHub release:

```bash
GH_TOKEN=<token> npm run dist -- --publish always
```

The update feed is set in `package.json` (`build.publish`): GitHub repo `joy1papaya/aira-desktop`.
The installer is written to `dist/Aira-Desktop-Setup-0.5.3.exe`.
A portable unpacked folder build is also available:

```bash
npm run dist:portable   # writes dist/win-unpacked/Aira Desktop.exe
```

## Project layout

```
src/main       Electron main process: window, IPC, Gemini streaming, Windows speech, local store
src/preload    Safe bridge exposed to the renderer as window.aira
src/renderer   React UI: dashboard (Home), Memory, Skills, Character, Settings, About
src/shared     Shared TypeScript types
```

## Local data

Stored in `%APPDATA%/Aira Desktop`:

- `settings.json` - API key, model, language, voice, theme, character, glow and skills
- `memories.json` - memory notes sent as chat context
- `ps-scripts/` - small PowerShell helpers for Windows voices and speech recognition

Chat history is kept in the app's local storage.

## Voice notes

- Speech to text: Web Speech API when the renderer has it, otherwise Windows built-in speech
  recognition (`System.Speech`). Windows 11 may need the speech language pack for your language.
- Text to speech: Windows voices through `System.Speech` (PowerShell), with browser
  `speechSynthesis` as fallback.
- Wake word: off by default. Turn on "Listen for 'hey aira'" in Settings. The app then runs a
  hidden Windows speech recognition loop in PowerShell while it is open. Say "hey aira" (or
  "aira") to bring the window up and start listening for your question. If Windows speech
  recognition is not available, the app shows that status and keeps working.
- Tray: right-click the tray icon to show or hide the window, toggle the wake word, or quit.
- Updates: the installed app checks the GitHub release feed shortly after start. If a newer
  version is there, an update bar shows at the top with the changes. `Update now` downloads and
  installs it. `Later` or the X hides the bar for that version. If the feed is not reachable,
  nothing shows; details go to `%APPDATA%/Aira Desktop/logs/update.log`.
- If a voice feature is not available on a PC, the app shows a message and keeps working.
