import { QUICK_SKILLS } from '../../shared/prompts';
import type { QuickSkillId } from '../../shared/prompts';

interface Props {
  onOpenSkill: (id: QuickSkillId | 'chats') => void;
}

interface SkillItem {
  id: QuickSkillId | 'chats';
  name: string;
  hint: string;
  button: string;
}

// Only skills that work are listed: Chat history plus the seven quick skills.
const ITEMS: SkillItem[] = [
  {
    id: 'chats',
    name: 'Chat history',
    hint: 'All your chats are saved on this PC. Open the list to continue a chat, start a new one or delete old chats.',
    button: 'Open',
  },
  ...QUICK_SKILLS.map((s) => ({
    id: s.id as QuickSkillId,
    name: s.label,
    hint: s.hint,
    button: 'Try',
  })),
];

export default function Skills({ onOpenSkill }: Props) {
  return (
    <div className="screen">
      <h1>Skills</h1>
      <p className="muted">
        Pick a skill and it opens in the chat box, ready to use. Quick skills use your Gemini model
        and work in English, Hindi and Hinglish.
      </p>

      <div className="card skill-list">
        {ITEMS.map((item) => (
          <div key={item.id} className="skill-row">
            <div className="skill-row-info">
              <div className="skill-row-name">{item.name}</div>
              <div className="muted small">{item.hint}</div>
            </div>
            <button type="button" className="btn primary small-btn skill-open" onClick={() => onOpenSkill(item.id)}>
              {item.button}
            </button>
          </div>
        ))}
      </div>

      <p className="muted small skills-foot">
        Local tools that need no setup always work in chat: open apps like Chrome, YouTube, VS Code,
        Notepad and Calculator, open websites, set reminders, date and time, quick sums, and save
        notes to Memory.
      </p>
    </div>
  );
}
