import type { AppInfo, TtsInfo, UpdateState } from '../../shared/types';

interface Props {
  info: AppInfo | null;
  tts: TtsInfo | null;
  hasWebSpeech: boolean;
  update: UpdateState;
  onCheckUpdates: () => void;
}

function updateText(u: UpdateState): string {
  switch (u.status) {
    case 'checking':
      return 'Checking for updates...';
    case 'not-available':
      return 'Aira is up to date (' + (u.currentVersion || 'current version') + ').';
    case 'available':
      return 'Aira ' + (u.version || '') + ' is available. Click Update now at the top of the window.';
    case 'downloading':
      return 'Downloading Aira ' + (u.version || '') + '... ' + (u.percent ?? 0) + '%';
    case 'downloaded':
      return 'Update downloaded. Aira will restart and install it.';
    case 'error':
      return u.message || 'Could not check for updates. Check your internet connection and try again.';
    default:
      return u.message || '';
  }
}

export default function About({ info, tts, hasWebSpeech, update, onCheckUpdates }: Props) {
  const message = updateText(update);
  const statusKind =
    update.status === 'error'
      ? 'bad'
      : update.status === 'not-available' || update.status === 'downloaded' || update.status === 'available'
        ? 'ok'
        : '';
  return (
    <div className="screen">
      <h1>About Aira Desktop</h1>

      <div className="card about-hero">
        <div className="brand-mark big" aria-hidden="true">
          A
        </div>
        <div>
          <div className="about-name">Aira Desktop</div>
          <div className="muted">Version {info?.version ?? '0.5.3'}</div>
        </div>
      </div>

      <div className="card">
        <div className="row-between">
          <div>
            <div className="label no-margin">Updates</div>
            <div className="muted small">
              Current version: {info?.version ?? '0.5.1'}
            </div>
          </div>
          <button
            type="button"
            className="btn ghost"
            onClick={onCheckUpdates}
            disabled={update.status === 'checking' || update.status === 'downloading'}
          >
            {update.status === 'checking' ? 'Checking...' : 'Check for updates'}
          </button>
        </div>
        {message && (
          <div className={'status ' + statusKind} role="status">
            {update.status === 'error' ? '✕ ' : update.status === 'checking' ? '' : '✓ '}
            {message}
          </div>
        )}
      </div>

      <div className="card">
        <p>
          <strong>Aira Desktop is independent and free.</strong> It is a standalone desktop assistant
          built from scratch. It has no sign in, no licence key and no telemetry.
        </p>
        <p className="muted">
          Chats are sent only to Google Gemini using your own API key. Settings, memory notes and
          chat history stay on this computer.
        </p>
      </div>

      <div className="card">
        <div className="label">What Aira uses (permissions)</div>
        <ul className="about-list">
          <li>
            <strong>Microphone</strong> — only when you press a mic button, for speech to text with the
            Windows speech recognizer (or the browser Web Speech API when available).
          </li>
          <li>
            <strong>Speakers</strong> — only when you turn on "Speak replies out loud", using the
            Windows voices installed on this PC.
          </li>
          <li>
            <strong>Notifications</strong> — a Windows notification shows when a reminder you set
            in chat is due.
          </li>
          <li>
            <strong>Apps and browser</strong> — only when you ask Aira to open an app or website,
            for example "open chrome" or "open youtube.com".
          </li>
          <li>
            <strong>Internet</strong> — only to talk to Google Gemini (generativelanguage.googleapis.com)
            with your API key.
          </li>
          <li>
            <strong>Local files</strong> — settings, memory notes and chat history in the app data
            folder{info?.userDataPath ? ': ' + info.userDataPath : ''}.
          </li>
          <li>
            <strong>Windows PowerShell</strong> — started quietly and only for Windows speech (voice
            playback and speech recognition).
          </li>
        </ul>
      </div>

      <div className="card">
        <div className="label">This PC</div>
        <div className="kv">
          <span>Windows voices</span>
          <span>
            {tts === null
              ? 'Checking...'
              : tts.available
                ? tts.voices.join(', ')
                : 'Not available' + (tts.error ? ' (' + tts.error + ')' : '')}
          </span>
        </div>
        <div className="kv">
          <span>Browser speech input</span>
          <span>{hasWebSpeech ? 'Available' : 'Not available (Windows speech is used instead)'}</span>
        </div>
        <div className="kv">
          <span>Electron</span>
          <span>{info?.electron ?? '-'}</span>
        </div>
        <div className="kv">
          <span>Chromium</span>
          <span>{info?.chrome ?? '-'}</span>
        </div>
        <div className="kv">
          <span>Node.js</span>
          <span>{info?.node ?? '-'}</span>
        </div>
        <div className="kv">
          <span>Platform</span>
          <span>{info?.platform ?? '-'}</span>
        </div>
      </div>
    </div>
  );
}
