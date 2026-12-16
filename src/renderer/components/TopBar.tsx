import type { Theme, WakeState } from '../../shared/types';
import type { Screen } from '../screen';

interface Props {
  version: string;
  screen: Screen;
  onHome: () => void;
  theme: Theme;
  onToggleTheme: () => void;
  floating: boolean;
  onToggleFloating: () => void;
  awareness: boolean;
  onToggleAwareness: () => void;
  speakReplies: boolean;
  onToggleSpeak: () => void;
  wake: WakeState;
}

const LINKS = [
  { label: 'Feedback', href: 'https://github.com/joy1papaya/aira-desktop/issues/new' },
  { label: 'Support', href: 'https://github.com/joy1papaya/aira-desktop/issues' },
  { label: 'Explore', href: 'https://github.com/joy1papaya/aira-desktop/releases' },
];

export default function TopBar({
  version,
  screen,
  onHome,
  theme,
  onToggleTheme,
  floating,
  onToggleFloating,
  awareness,
  onToggleAwareness,
  speakReplies,
  onToggleSpeak,
  wake,
}: Props) {
  return (
    <header className="topbar">
      <button type="button" className="tb-brand" onClick={onHome} title="Open the dashboard">
        <span className="tb-mark" aria-hidden="true">
          A
        </span>
        <span className="tb-name">Aira</span>
        <span className="tb-version">v{version}</span>
      </button>

      <nav className="tb-links" aria-label="Links">
        {LINKS.map((l) => (
          <a key={l.label} href={l.href} target="_blank" rel="noreferrer" className="tb-link">
            {l.label}
          </a>
        ))}
      </nav>

      {screen !== 'home' && (
        <button type="button" className="btn ghost tb-back" onClick={onHome}>
          ← Dashboard
        </button>
      )}

      <div className="tb-spacer" />

      {wake.enabled && (
        <div
          className={'tb-wake' + (wake.active ? ' on' : ' off')}
          title={wake.error || "Say 'hey aira' to wake Aira"}
        >
          <span className="wake-dot" aria-hidden="true" />
          <span>{wake.active ? "Listening for 'hey aira'" : 'Wake word off'}</span>
        </div>
      )}

      <label className="tb-toggle" title="Show a small always-on-top bubble for Aira">
        <span>Floating</span>
        <button
          type="button"
          role="switch"
          aria-checked={floating}
          aria-label="Floating bubble"
          className={'switch small' + (floating ? ' on' : '')}
          onClick={onToggleFloating}
        >
          <span className="knob" />
        </button>
      </label>

      <button
        type="button"
        className={'tb-speak' + (speakReplies ? ' on' : ' muted')}
        onClick={onToggleSpeak}
        title={speakReplies ? 'Speak is on: Aira reads replies out loud. Click to mute.' : 'Muted: Aira does not speak replies. Click to turn Speak on.'}
        aria-pressed={speakReplies}
        aria-label={speakReplies ? 'Speak replies out loud: on' : 'Speak replies out loud: off (muted)'}
      >
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
          <path d="M4 9.5h3.2L12 5.6v12.8L7.2 14.5H4z" fill="currentColor" />
          {speakReplies ? (
            <path d="M15 8.5a5 5 0 0 1 0 7M17.6 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          ) : (
            <path d="M15.5 9.5l5 5M20.5 9.5l-5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          )}
        </svg>
        <span>{speakReplies ? 'Speak' : 'Muted'}</span>
      </button>
      <label className="tb-toggle" title="Show today's brief and ideas on the dashboard">
        <span>Awareness</span>
        <button
          type="button"
          role="switch"
          aria-checked={awareness}
          aria-label="Awareness"
          className={'switch small' + (awareness ? ' on' : '')}
          onClick={onToggleAwareness}
        >
          <span className="knob" />
        </button>
      </label>

      <button
        type="button"
        className={'theme-dot' + (theme === 'light' ? ' light' : '')}
        onClick={onToggleTheme}
        title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
        aria-label="Switch theme"
      />

      <div className="tb-win">
        <button type="button" className="win-btn" onClick={() => void window.aira.win.minimize()} aria-label="Minimize" title="Minimize">
          <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true">
            <path d="M1 6h10" stroke="currentColor" strokeWidth="1.3" />
          </svg>
        </button>
        <button
          type="button"
          className="win-btn"
          onClick={() => void window.aira.win.toggleMaximize()}
          aria-label="Maximize or restore"
          title="Maximize or restore"
        >
          <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true">
            <rect x="1.5" y="1.5" width="9" height="9" fill="none" stroke="currentColor" strokeWidth="1.3" />
          </svg>
        </button>
        <button type="button" className="win-btn close" onClick={() => void window.aira.win.close()} aria-label="Close Aira" title="Close">
          <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true">
            <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.3" />
          </svg>
        </button>
      </div>
    </header>
  );
}
