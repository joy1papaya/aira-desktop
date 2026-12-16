import { useEffect, useState } from 'react';
import type { CharacterLook, GlowColor, Settings } from '../../shared/types';
import { GLOW_COLORS } from '../../shared/types';
import AvatarHolo, { FACE_IMAGES } from './AvatarHolo';

interface Props {
  settings: Settings;
  onSave: (patch: Partial<Settings>) => Promise<Settings>;
}

const LOOKS: { id: CharacterLook; name: string; hint: string }[] = [
  { id: 'long', name: 'Long hair', hint: 'Soft, calm look.' },
  { id: 'bob', name: 'Bob cut', hint: 'Short and bright.' },
  { id: 'veil', name: 'Veil', hint: 'Dreamy and flowing.' },
];

const GLOWS: { id: GlowColor; name: string }[] = [
  { id: 'cyan', name: 'Cyan' },
  { id: 'ice', name: 'Ice' },
  { id: 'emerald', name: 'Emerald' },
  { id: 'violet', name: 'Violet' },
];

export default function Character({ settings, onSave }: Props) {
  const [strength, setStrength] = useState(settings.glowStrength);

  useEffect(() => {
    setStrength(settings.glowStrength);
  }, [settings.glowStrength]);

  const commitStrength = (value: number) => {
    if (value !== settings.glowStrength) void onSave({ glowStrength: value });
  };

  return (
    <div className="screen">
      <h1>Character</h1>
      <p className="muted">Pick how Aira looks and glows on the dashboard.</p>

      <div className="card char-preview-card">
        <div className="char-preview">
          <AvatarHolo
            look={settings.character}
            glow={settings.glowColor}
            strength={strength}
            state="idle"
          />
        </div>
        <div className="char-preview-meta">
          <div className="label no-margin">Live preview</div>
          <div className="muted small">
            Current look: {LOOKS.find((l) => l.id === settings.character)?.name} ·{' '}
            {GLOWS.find((g) => g.id === settings.glowColor)?.name} glow
          </div>
        </div>
      </div>

      <div className="section-title">Look</div>
      <div className="look-grid">
        {LOOKS.map((l) => (
          <button
            key={l.id}
            type="button"
            className={'look-card' + (settings.character === l.id ? ' active' : '')}
            onClick={() => void onSave({ character: l.id })}
          >
            <img src={FACE_IMAGES[l.id]} alt={l.name} className="look-img" draggable={false} />
            <div className="look-name">{l.name}</div>
            <div className="muted small">{l.hint}</div>
          </button>
        ))}
      </div>

      <div className="section-title">Glow color</div>
      <div className="card">
        <div className="glow-row">
          {GLOWS.map((g) => (
            <button
              key={g.id}
              type="button"
              className={'glow-swatch' + (settings.glowColor === g.id ? ' active' : '')}
              onClick={() => void onSave({ glowColor: g.id })}
              aria-pressed={settings.glowColor === g.id}
            >
              <span className="swatch-dot" style={{ background: GLOW_COLORS[g.id], color: GLOW_COLORS[g.id] }} />
              <span>{g.name}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="section-title">Glow strength</div>
      <div className="card">
        <div className="row-between">
          <span className="muted small">Soft</span>
          <input
            type="range"
            min={0}
            max={100}
            value={strength}
            className="range"
            aria-label="Glow strength"
            onChange={(e) => setStrength(Number(e.target.value))}
            onPointerUp={() => commitStrength(strength)}
            onKeyUp={() => commitStrength(strength)}
            onBlur={() => commitStrength(strength)}
          />
          <span className="muted small">Strong</span>
        </div>
        <div className="muted small field-hint">Glow strength: {strength}%</div>
      </div>
    </div>
  );
}
