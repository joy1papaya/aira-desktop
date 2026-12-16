export interface ChangelogEntry {
  version: string;
  changes: string[];
}

// Keep in step with CHANGELOG.md at the project root.
export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '0.5.3',
    changes: [
      'Dashboard centre layout now matches the reference: a compact, nearly square avatar card (1.1 : 1) with a chamfered top-left corner and a thin cyan border.',
      'The hologram is smaller (about 60% of the card height) and centred, with clear space above the head, below the chest and on both sides. Same sharp look and glow.',
      'HUD buttons are compact pills, evenly spaced, with their coloured lines meeting at one node on the left edge of the card at mid height.',
      'VISUAL HUB sits full width under the block: wireframe on the left, question and prompt list on the right.',
      'The dashboard fits a 1366 x 768 window, and the avatar card stays under 420 px tall.',
    ],
  },
  {
    version: '0.5.2',
    changes: [
      'New open_app tool: Aira finds and opens any installed Windows app by name, using Start Menu shortcuts, Desktop shortcuts, the registry and known paths. Small typos like "crome" or "whatsap" still match.',
      'Opening now really works: "open yt", "kholo", "khol do" and "open it" open the app or site. A bare "kholo" or "open it" opens the app or website from your last message.',
      'If an app is already open, Aira brings its window to the front. If it is not found, Aira says so and gives the three closest app names. If a name fits more than one app, Aira asks you to choose.',
      'Voice output now works: Aira reads every reply out loud with the Windows voices, using the voice and speed from Settings. New Speak / Muted button in the top bar (also in Settings).',
      'Aira now knows she has voice output and can open apps on this PC, and never says she cannot speak or cannot open apps.',
    ],
  },
  {
    version: '0.5.1',
    changes: [
      'Hologram avatar is smaller, sharper and framed like the reference, with clear padding in the card.',
      'New HUD: coloured buttons with icons (MEMORY cyan, SKILLS green, CHARACTER red, SETTING grey) and glowing lines that meet at one node.',
      'Date and time answers come from the PC clock, including short words like "date" and "time".',
      'Open apps now work on Windows: open yt, open chrome, chrome me youtube kholo. Aira brings an open app to the front or starts it.',
      'Skills screen shows only working skills with Open and Try buttons. No dead switches or coming soon rows.',
      'Mic button runs a hands-free voice loop. Click again to stop; it stops when the window is hidden or after 2 silent rounds.',
    ],
  },
  {
    version: '0.5.0',
    changes: [
      'Aira has a personality: Friendly, Professional, Funny or Caring, and remembers your name.',
      'New local tools: open Chrome, YouTube, VS Code, Notepad, Calculator, and set reminders.',
      'Aira can search the web with Google Search for current questions and shows source links.',
      'New quick skills in the chat Tools menu: jokes, stories, translation, grammar, writing, summary.',
      'Separate chat history with a chat list, plus voice pick and speaking speed in Settings.',
    ],
  },
  {
    version: '0.4.0',
    changes: [
      'New dark dashboard with three columns: Your World, the hologram avatar and the Visual Hub.',
      'Hologram avatar from your three face images, with voice states and glow settings in Character.',
      'New top bar with Floating bubble, Awareness, theme dot and window buttons.',
      'New Skills screen with working local tools (time, date, calculate, open site, remember this).',
    ],
  },
  {
    version: '0.3.0',
    changes: [
      'Aira now tells you when a new version is ready and installs it with one click.',
      'The update bar shows what changed. Close it or click Later to hide it for that version.',
      'About now shows the current version and has a Check for updates button.',
    ],
  },
  {
    version: '0.2.0',
    changes: [
      'New animated robot avatar on Home and Chat that reacts to listening, thinking and speaking.',
      'Wake word "hey aira" in Settings (off by default), using Windows speech recognition.',
      'Tray icon to show or hide Aira, toggle the wake word, or quit.',
    ],
  },
  {
    version: '0.1.1',
    changes: [
      'Default chat model is now gemini-3.5-flash-lite.',
      'Load models button in Settings fills the model list for your key.',
      'Clearer message when a model is not available for your key.',
    ],
  },
];

export function getChangesForVersion(version: string): string[] {
  const clean = String(version || '')
    .replace(/^v/i, '')
    .trim();
  const entry = CHANGELOG.find((e) => e.version === clean);
  if (entry) return entry.changes;
  return ['Bug fixes and improvements.'];
}
