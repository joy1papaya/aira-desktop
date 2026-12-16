import type { Settings, SkillsState } from '../../shared/types';

interface Props {
  settings: Settings;
  onSave: (patch: Partial<Settings>) => Promise<Settings>;
}

const WORKING: { key: keyof SkillsState; name: string; hint: string }[] = [
  {
    key: 'time',
    name: 'Time',
    hint: 'Ask "What time is it?" and Aira answers with the time on this PC.',
  },
  {
    key: 'date',
    name: "Today's date",
    hint: 'Ask "What is today\'s date?" and Aira answers with today\'s date.',
  },
  {
    key: 'calculate',
    name: 'Calculate',
    hint: 'Type quick sums like "12 * 8 + 4" or "calculate 144 / 12".',
  },
  {
    key: 'openSite',
    name: 'Open website',
    hint: 'Say "open youtube.com" and Aira opens it in your default browser.',
  },
  {
    key: 'remember',
    name: 'Remember this',
    hint: 'Say "remember this: I like short answers" and Aira saves it to Memory.',
  },
];

const SOON = ['Open apps', 'Read my screen', 'Desktop control', 'Send messages', 'Take a screenshot'];

export default function Skills({ settings, onSave }: Props) {
  const toggle = (key: keyof SkillsState) => {
    void onSave({ skills: { ...settings.skills, [key]: !settings.skills[key] } });
  };

  return (
    <div className="screen">
      <h1>Skills</h1>
      <p className="muted">
        Skills are small tools that run on this PC. Only working tools are listed as switches. They
        run before Gemini is asked, so they work even without an API key.
      </p>

      <div className="card skills-card">
        {WORKING.map((s) => (
          <div key={s.key} className="toggle-row">
            <div>
              <div className="label no-margin">{s.name}</div>
              <div className="muted small">{s.hint}</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.skills[s.key]}
              aria-label={s.name}
              className={'switch' + (settings.skills[s.key] ? ' on' : '')}
              onClick={() => toggle(s.key)}
            >
              <span className="knob" />
            </button>
          </div>
        ))}
      </div>

      <div className="section-title">Coming soon</div>
      <div className="card skills-soon">
        {SOON.map((name) => (
          <div key={name} className="soon-row">
            <span>{name}</span>
            <span className="soon-tag">coming soon</span>
            <button type="button" className="switch disabled" disabled aria-label={name + ' coming soon'}>
              <span className="knob" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
