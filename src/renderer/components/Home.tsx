import type { ChatMessage, Language, Settings } from '../../shared/types';
import Avatar, { AvatarState } from './Avatar';
import MicButton from './MicButton';

interface Props {
  settings: Settings;
  messages: ChatMessage[];
  listening: boolean;
  avatarState: AvatarState;
  onListen: () => void;
  onPrompt: (text: string) => void;
  onOpenChat: () => void;
}

const AVATAR_CAPTION: Record<AvatarState, string> = {
  idle: 'Aira is ready',
  listening: 'Listening...',
  thinking: 'Thinking...',
  speaking: 'Speaking...',
};

const GREETINGS: Record<Language, { title: string; sub: string }> = {
  english: {
    title: 'Hello, I am Aira.',
    sub: 'Your free assistant on this PC. Ask me anything, or tap the mic and talk.',
  },
  hinglish: {
    title: 'Namaste, main Aira hoon.',
    sub: 'Aapka free assistant, isi PC par. Kuch bhi pucho, ya mic daba ke bolo.',
  },
  hindi: {
    title: 'नमस्ते, मैं Aira हूँ।',
    sub: 'आपका मुफ़्त सहायक, इसी पीसी पर। कुछ भी पूछिए, या माइक दबाकर बोलिए।',
  },
};

const CHIPS: Record<Language, string[]> = {
  english: ['Plan my day', 'Write a polite email', 'Explain a topic simply', 'Give me 5 ideas'],
  hinglish: ['Mera din plan karo', 'Ek polite email likho', 'Simple words me samjhao', '5 naye ideas do'],
  hindi: ['मेरा दिन प्लान करो', 'एक विनम्र ईमेल लिखो', 'आसान शब्दों में समझाओ', '5 नए आइडिया दो'],
};

export default function Home({ settings, messages, listening, avatarState, onListen, onPrompt, onOpenChat }: Props) {
  const g = GREETINGS[settings.language] || GREETINGS.english;
  const chips = CHIPS[settings.language] || CHIPS.english;
  const recent = messages.filter((m) => m.content.trim().length > 0).slice(-4).reverse();
  const hasKey = settings.apiKey.trim().length > 0;

  return (
    <div className="screen home">
      <div className="card hero">
        <div className="hero-text">
          <h1>{g.title}</h1>
          <p>{g.sub}</p>
        </div>
        <div className="hero-right">
          <div className="avatar-wrap">
            <Avatar state={avatarState} size={148} />
            <div className="avatar-caption" role="status">
              {AVATAR_CAPTION[avatarState]}
            </div>
          </div>
          <MicButton onClick={onListen} listening={listening} big label="Tap to talk" />
        </div>
      </div>

      {!hasKey && (
        <div className="card notice-card">
          <strong>No API key yet.</strong> Add your free Google Gemini API key in Settings to chat with Aira.
        </div>
      )}

      <div className="section-title">Quick prompts</div>
      <div className="chips">
        {chips.map((chip) => (
          <button key={chip} type="button" className="chip" onClick={() => onPrompt(chip)}>
            {chip}
          </button>
        ))}
      </div>

      <div className="section-title row-between">
        <span>Recent messages</span>
        {messages.length > 0 && (
          <button type="button" className="link-btn" onClick={onOpenChat}>
            Open chat
          </button>
        )}
      </div>
      {recent.length === 0 ? (
        <div className="card empty-card">No messages yet. Start with the mic or a quick prompt.</div>
      ) : (
        <div className="recent-list">
          {recent.map((m) => (
            <button key={m.id} type="button" className="card recent-item" onClick={onOpenChat}>
              <span className={'role-tag ' + m.role}>{m.role === 'user' ? 'You' : 'Aira'}</span>
              <span className="recent-text">{m.content}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
