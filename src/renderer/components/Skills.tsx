import type { Settings, SkillsState } from '../../shared/types';
import { QUICK_SKILLS } from '../../shared/prompts';
import type { QuickSkillId } from '../../shared/prompts';

interface Props {
  settings: Settings;
  onSave: (patch: Partial<Settings>) => Promise<Settings>;
  onOpenSkill: (id: QuickSkillId | 'chats') => void;
}

const WORKING: { key: keyof SkillsState; name: string; hint: string }[] = [
  {
    key: 'openApps',
    name: 'Open apps',
    hint: 'Say "open chrome", "open youtube", "open vs code", "open notepad", "open calculator" or "chrome kholo". If an app is missing, Aira opens its website or says so.',
  },
  {
    key: 'openSite',
    name: 'Open website',
    hint: 'Say "open youtube.com" and Aira opens it in your default browser.',
  },
  {
    key: 'search',
    name: 'Internet search',
    hint: 'For search requests and live topics (news, weather, scores), Aira asks Gemini to use Google Search and shows source links. Needs a model that supports it; otherwise Aira says search is not available for that model.',
  },
  {
    key: 'reminder',
    name: 'Set a reminder',
    hint: 'Say "remind me in 10 minutes to drink water" and Aira shows a Windows notification at that time. Reminders work while Aira is open.',
  },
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
    key: 'remember',
    name: 'Remember this',
    hint: 'Say "remember this: I like short answers" and Aira saves it to Memory.',
  },
];

const SOON = ['Read my screen', 'Desktop control', 'Send messages', 'Take a screenshot'];

export default function Skills({ settings, onSave, onOpenSkill }: Props) {
  const toggle = (key: keyof SkillsState) => {
    void onSave({ skills: { ...settings.skills, [key]: !settings.skills[key] } });
  };

  return (
    <div className="screen">
      <h1>Skills</h1>
      <p className="muted">
        Local tools run on this PC before Gemini is asked, so they work even without an API key.
        Quick skills use your Gemini model with a ready prompt. They work in Hinglish, Hindi and
        English.
      </p>

      <div className="section-title">Quick skills</div>
      <div className="card skills-quick">
        <div className="quick-row">
          <div className="quick-info">
            <div className="label no-margin">Chat history</div>
            <div className="muted small">
              All chats are saved on this PC. Open the list to continue or delete a chat.
            </div>
          </div>
          <button type="button" className="btn ghost" onClick={() => onOpenSkill('chats')}>
            Open
          </button>
        </div>
        {QUICK_SKILLS.map((s) => (
          <div key={s.id} className="quick-row">
            <div className="quick-info">
              <div className="label no-margin">{s.label}</div>
              <div className="muted small">{s.hint}</div>
            </div>
            <button type="button" className="btn ghost" onClick={() => onOpenSkill(s.id)}>
              Open
            </button>
          </div>
        ))}
      </div>

      <div className="section-title">Local tools</div>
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
