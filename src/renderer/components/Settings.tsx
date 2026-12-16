import { useEffect, useState } from 'react';
import type {
  GeminiModel,
  Language,
  ModelId,
  Settings as SettingsType,
  Theme,
  WakeState,
} from '../../shared/types';

interface Props {
  settings: SettingsType;
  onSave: (patch: Partial<SettingsType>) => Promise<SettingsType>;
  wake: WakeState;
}

interface Status {
  ok: boolean;
  message: string;
}

// Safe built-in list. Used when the model list has not been loaded from Google yet.
const FALLBACK_MODELS: GeminiModel[] = [
  { id: 'gemini-3.5-flash-lite', displayName: 'Gemini 3.5 Flash-Lite (default)' },
  { id: 'gemini-3.6-flash', displayName: 'Gemini 3.6 Flash' },
  { id: 'gemini-3.8-flash', displayName: 'Gemini 3.8 Flash' },
];
const MODELS_CACHE_KEY = 'aira.models.v1';

function loadCachedModels(): GeminiModel[] {
  try {
    const raw = localStorage.getItem(MODELS_CACHE_KEY);
    if (!raw) return FALLBACK_MODELS;
    const parsed = JSON.parse(raw) as GeminiModel[];
    if (!Array.isArray(parsed)) return FALLBACK_MODELS;
    const valid = parsed.filter(
      (m) => m && typeof m.id === 'string' && typeof m.displayName === 'string',
    );
    return valid.length > 0 ? valid : FALLBACK_MODELS;
  } catch {
    return FALLBACK_MODELS;
  }
}

export default function Settings({ settings, onSave, wake }: Props) {
  const [keyDraft, setKeyDraft] = useState(settings.apiKey);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [savingKey, setSavingKey] = useState(false);
  const [keyStatus, setKeyStatus] = useState<Status | null>(null);
  const [models, setModels] = useState<GeminiModel[]>(() => loadCachedModels());
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelStatus, setModelStatus] = useState<Status | null>(null);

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

  const loadModels = async () => {
    const key = keyDraft.trim() || settings.apiKey.trim();
    if (!key) {
      setModelStatus({ ok: false, message: 'Enter an API key first.' });
      return;
    }
    setLoadingModels(true);
    setModelStatus(null);
    try {
      const res = await window.aira.listModels(key);
      if (res.ok && res.models.length > 0) {
        setModels(res.models);
        try {
          localStorage.setItem(MODELS_CACHE_KEY, JSON.stringify(res.models));
        } catch {
          // storage may be full; ignore
        }
        const missing = !res.models.some((m) => m.id === settings.model);
        setModelStatus({
          ok: true,
          message:
            'Loaded ' + res.models.length + ' models from Google.' +
            (missing
              ? ' The current model "' + settings.model + '" is not in the list. Pick another model.'
              : ''),
        });
      } else {
        setModelStatus({
          ok: false,
          message: (res.message || 'Could not load the model list.') + ' Keeping the current list.',
        });
      }
    } catch (err) {
      setModelStatus({ ok: false, message: 'Could not load models: ' + (err as Error).message });
    }
    setLoadingModels(false);
  };

  const dirty = keyDraft.trim() !== settings.apiKey;
  const modelOptions: GeminiModel[] = models.some((m) => m.id === settings.model)
    ? models
    : [{ id: settings.model, displayName: settings.model + ' (current)' }, ...models];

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
        <div className="row-between">
          <label className="label no-margin" htmlFor="model">
            Model
          </label>
          <button
            type="button"
            className="btn ghost"
            onClick={loadModels}
            disabled={loadingModels}
            title="Ask Google which chat models your key can use"
          >
            {loadingModels ? 'Loading...' : 'Load models'}
          </button>
        </div>
        <select
          id="model"
          className="input model-select"
          value={settings.model}
          onChange={(e) => void onSave({ model: e.target.value as ModelId })}
        >
          {modelOptions.map((m) => (
            <option key={m.id} value={m.id}>
              {m.displayName} ({m.id})
            </option>
          ))}
        </select>
        <div className="muted small field-hint">
          Aira uses this model for chat and for Test key. Click Load models to get the list for your key. If loading fails, the safe default stays.
        </div>
        {modelStatus && (
          <div className={'status ' + (modelStatus.ok ? 'ok' : 'bad')} role="status">
            {modelStatus.ok ? '✓ ' : '✕ '}
            {modelStatus.message}
          </div>
        )}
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
            <div className="label no-margin">Listen for 'hey aira'</div>
            <div className="muted small">
              Runs in the background with Windows speech recognition. Say "hey aira" or "aira"
              to open Aira and ask your question. Uses the microphone while it is on.
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.wakeWord}
            aria-label="Listen for 'hey aira'"
            className={'switch' + (settings.wakeWord ? ' on' : '')}
            onClick={() => void onSave({ wakeWord: !settings.wakeWord })}
          >
            <span className="knob" />
          </button>
        </div>
        {settings.wakeWord && (
          <div className={'status ' + (wake.active ? 'ok' : wake.error ? 'bad' : '')} role="status">
            {wake.active
              ? "\u2713 Listening for 'hey aira'"
              : wake.error
                ? '\u2715 Wake word cannot work on this PC: ' + wake.error
                : 'Starting wake word listener...'}
          </div>
        )}
        {!settings.wakeWord && wake.error && (
          <div className="status bad" role="status">
            {'\u2715 Wake word cannot work on this PC: ' + wake.error}
          </div>
        )}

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
