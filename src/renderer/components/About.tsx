import type { AppInfo, TtsInfo } from '../../shared/types';

interface Props {
  info: AppInfo | null;
  tts: TtsInfo | null;
  hasWebSpeech: boolean;
}

export default function About({ info, tts, hasWebSpeech }: Props) {
  return (
    <div className="screen">
      <h1>About Aira Desktop</h1>

      <div className="card about-hero">
        <div className="brand-mark big" aria-hidden="true">
          A
        </div>
        <div>
          <div className="about-name">Aira Desktop</div>
          <div className="muted">Version {info?.version ?? '0.1.1'}</div>
        </div>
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
