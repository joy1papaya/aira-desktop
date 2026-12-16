import { useEffect, useState } from 'react';
import type { Language, ModelId, Settings as SettingsType, Theme } from '../../shared/types';

interface Props {
  settings: SettingsType;
  onSave: (patch: Partial<SettingsType>) => Promise<SettingsType>;
}

interface Status {
  ok: boolean;
  message: string;
}

const MODELS: { id: ModelId; name: string; hint: string }[] = [
  { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash (default)', hint: 'Fast and free-tier friendly.' },
  { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro', hint: 'Smarter, but slower and has lower free limits.' },
];

export default function Settings({ settings, onSave }: Props) {
  const [keyDraft, setKeyDraft] = useState(settings.apiKey);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [savingKey, setSavingKey] = useState(false);
  const [keyStatus, setKeyStatus] = useState<Status | null>(null);

  useEffect(() => {
    setKeyDraft(settings.apiKey);
  }, [settings.apiKey]);

  const saveKey = async () => {
    setSavingKey(true);
    setKeyStatus(null);
    try {
      const saved = await onSave({ apiKey: keyDraft.trim() });
      setKeyDraft(saved.apiKey);
      setKeyStatus({
        ok: true,
        message: saved.apiKey ? 'API key saved on this PC.' : 'API key removed.',
      });
    } catch (err) {
      setKeyStatus({ ok: false, message: 'Could not save: ' + (err as Error).message });
    }
    setSavingKey(false);
  };

  const testKey = async () => {
    const key = keyDraft.trim();
    if (!key) {
      setKeyStatus({ ok: false, message: 'Enter an API key first.' });
      return;
    }
    setTesting(true);
    setKeyStatus(null);
    try {
      const res = await window.aira.testKey(key, settings.model);
      setKeyStatus({ ok: res.ok, message: res.message });
    } catch (err) {
      setKeyStatus({ ok: false, message: 'Test failed: ' + (err as Error).message });
    }
    setTesting(false);
  };

  const dirty = keyDraft.trim() !== settings.apiKey;

  return (
    <div className="screen">
      <h1>Settings</h1>
      <p className="muted">Everything is saved on this PC only. Nothing is uploaded except your chats to Google Gemini.</p>

      <div className="card">
        <label className="label" htmlFor="api-key">
          Google Gemini API key
        </label>
        <div className="key-row">
          <input
            id="api-key"
            className="input"
            type={showKey ? 'text' : 'password'}
            placeholder="Paste your Gemini API key (starts with AIza...)"
            value={keyDraft}
            onChange={(e) => {
              setKeyDraft(e.target.value);
              setKeyStatus(null);
            }}
            autoComplete="off"
            spellCheck={false}
          />
          <button type="button" className="btn ghost" onClick={() => setShowKey((s) => !s)}>
            {showKey ? 'Hide' : 'Show'}
          </button>
        </div>
        <div className="row-between key-actions">
          <span className="muted small">
            Get a free key at aistudio.google.com/apikey. Stored locally in settings.json.
          </span>
          <div className="gap">
            <button type="button" className="btn ghost" onClick={testKey} disabled={testing}>
              {testing ? 'Testing...' : 'Test key'}
            </button>
            <button type="button" className="btn primary" onClick={saveKey} disabled={savingKey || !dirty}>
              {savingKey ? 'Saving...' : 'Save key'}
            </button>
          </div>
        </div>
        {keyStatus && (
          <div className={'status ' + (keyStatus.ok ? 'ok' : 'bad')} role="status">
            {keyStatus.ok ? '✓ ' : '✕ '}
            {keyStatus.message}
          </div>
        )}
      </div>

      <div className="card">
        <label className="label" htmlFor="model">
          Model
        </label>
        <select
          id="model"
          className="input"
          value={settings.model}
          onChange={(e) => void onSave({ model: e.target.value as ModelId })}
        >
          {MODELS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
        <div className="muted small field-hint">
          {MODELS.find((m) => m.id === settings.model)?.hint}
        </div>
      </div>

      <div className="card">
        <label className="label" htmlFor="language">
          Reply language
        </label>
        <select
          id="language"
          className="input"
          value={settings.language}
          onChange={(e) => void onSave({ language: e.target.value as Language })}
        >
          <option value="hinglish">Hinglish (Hindi in English letters)</option>
          <option value="hindi">Hindi (हिन्दी)</option>
          <option value="english">English</option>
        </select>
        <div className="muted small field-hint">Aira replies in this language. The screens stay in English.</div>
      </div>

      <div className="card toggles">
        <div className="toggle-row">
          <div>
            <div className="label no-margin">Speak replies out loud</div>
            <div className="muted small">Uses the built-in Windows voices on this PC.</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.speakReplies}
            aria-label="Speak replies out loud"
            className={'switch' + (settings.speakReplies ? ' on' : '')}
            onClick={() => void onSave({ speakReplies: !settings.speakReplies })}
          >
            <span className="knob" />
          </button>
        </div>

        <div className="toggle-row">
          <div>
            <div className="label no-margin">Theme</div>
            <div className="muted small">Dark or light look for the app.</div>
          </div>
          <div className="segmented" role="group" aria-label="Theme">
            {(['dark', 'light'] as Theme[]).map((t) => (
              <button
                key={t}
                type="button"
                className={'seg' + (settings.theme === t ? ' active' : '')}
                onClick={() => void onSave({ theme: t })}
              >
                {t === 'dark' ? 'Dark' : 'Light'}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
