# Changelog

## 0.5.3

- Dashboard centre layout now matches the reference: a compact, nearly square avatar card (1.1 : 1) with a chamfered top-left corner and a thin cyan border.
- The hologram is smaller (about 60% of the card height) and centred, with clear space above the head, below the chest and on both sides. Same sharp look and glow.
- HUD buttons are compact pills, evenly spaced, with their coloured lines meeting at one node on the left edge of the card at mid height.
- VISUAL HUB sits full width under the block: wireframe on the left, question and prompt list on the right.
- The dashboard fits a 1366 x 768 window, and the avatar card stays under 420 px tall.

## 0.5.2

- New open_app tool: Aira finds and opens any installed Windows app by name, using Start Menu shortcuts, Desktop shortcuts, the registry and known paths. Small typos like "crome" or "whatsap" still match.
- Opening now really works: "open yt", "kholo", "khol do" and "open it" open the app or site. A bare "kholo" or "open it" opens the app or website from your last message.
- If an app is already open, Aira brings its window to the front. If it is not found, Aira says so and gives the three closest app names. If a name fits more than one app, Aira asks you to choose.
- Voice output now works: Aira reads every reply out loud with the Windows voices, using the voice and speed from Settings. New Speak / Muted button in the top bar (also in Settings).
- Aira now knows she has voice output and can open apps on this PC, and never says she cannot speak or cannot open apps.

## 0.5.1

- Hologram avatar is smaller, sharper and framed like the reference: head, hair, shoulders and chest, with clear padding in the avatar card.
- New HUD: each button has its own colour and icon (MEMORY cyan, SKILLS green, CHARACTER red, SETTING grey). Glowing lines with dots meet at one node on the avatar card.
- Date and time answers now come from the PC clock, including short words like "date" and "time". Aira never tells you to check your system clock.
- Open apps really work on Windows: "open yt", "open chrome", "chrome me youtube kholo" and more. Aira brings an open app to the front, or starts it.
- Skills screen is a clean list of working skills with Open and Try buttons. Dead switches and "coming soon" rows are gone.
- Mic button now runs a hands-free loop: click once, talk, Aira answers out loud and listens again. Click again to stop. The loop stops when the window is minimised or after 2 silent rounds.

## 0.5.0

- Aira has a personality: Friendly, Professional, Funny or Caring, and remembers your name.
- New local tools: open Chrome, YouTube, VS Code, Notepad, Calculator, and set reminders.
- Aira can search the web with Google Search for current questions and shows source links.
- New quick skills in the chat Tools menu: jokes, stories, translation, grammar, writing, summary.
- Separate chat history with a chat list, plus voice pick and speaking speed in Settings.

## 0.4.0

- New dark dashboard with three columns: Your World, the hologram avatar and the Visual Hub.
- Hologram avatar from your three face images, with voice states and glow settings in Character.
- New top bar with Floating bubble, Awareness, theme dot and window buttons.
- New Skills screen with working local tools (time, date, calculate, open site, remember this).

## 0.3.0

- Aira now tells you when a new version is ready and installs it with one click.
- The update bar shows what changed. Close it or click Later to hide it for that version.
- About now shows the current version and has a Check for updates button.

## 0.2.0

- New animated robot avatar on Home and Chat that reacts to listening, thinking and speaking.
- Wake word "hey aira" in Settings (off by default), using Windows speech recognition.
- Tray icon to show or hide Aira, toggle the wake word, or quit.

## 0.1.1

- Default chat model is now gemini-3.5-flash-lite.
- Load models button in Settings fills the model list for your key.
- Clearer message when a model is not available for your key.
