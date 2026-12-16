import { useEffect, useState } from 'react';
import type { Settings } from '../../shared/types';
import { DEFAULT_SETTINGS } from '../../shared/types';
import AvatarHolo from './AvatarHolo';

// Small always-on-top bubble window (?floating=1). Click it to open Aira and talk.
export default function FloatingBubble() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);

  useEffect(() => {
    let cancelled = false;
    void window.aira.settings
      .get()
      .then((s) => {
        if (!cancelled) setSettings(s);
      })
      .catch(() => undefined);
    const off = window.aira.settings.onChanged((s) => setSettings(s));
    return () => {
      cancelled = true;
      off();
    };
  }, []);

  return (
    <div className="float-bubble">
      <div className="float-drag" title="Drag to move" />
      <button
        type="button"
        className="float-hit"
        onClick={() => void window.aira.win.showAndListen()}
        title="Click to talk to Aira"
        aria-label="Open Aira and talk"
      >
        <AvatarHolo
          look={settings.character}
          glow={settings.glowColor}
          strength={settings.glowStrength}
          state="idle"
          className="float-avatar"
        />
      </button>
      <div className="float-label">Aira</div>
    </div>
  );
}
