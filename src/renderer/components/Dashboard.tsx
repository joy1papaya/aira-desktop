import { useEffect, useState } from 'react';
import type { ChatMessage, MemoryNote, Settings } from '../../shared/types';
import type { QuickSkillId } from '../../shared/prompts';
import type { Screen } from '../screen';
import type { AvatarState } from './AvatarHolo';
import AvatarHolo from './AvatarHolo';
import Globe from './Globe';
import VisualHub from './VisualHub';
import VoicePanel from './VoicePanel';

interface Props {
  settings: Settings;
  memories: MemoryNote[];
  avatarState: AvatarState;
  messages: ChatMessage[];
  streaming: boolean;
  streamingId: string | null;
  error: string;
  draft: string;
  setDraft: (v: string) => void;
  hasKey: boolean;
  listening: boolean;
  activeSkill: QuickSkillId | null;
  onSelectSkill: (id: QuickSkillId) => void;
  onClearSkill: () => void;
  onNewChat: () => void;
  onOpenChats: () => void;
  onSend: (text: string) => void;
  onStop: () => void;
  onClear: () => void;
  onCopy: (text: string) => void;
  onListen: () => void;
  onGoSettings: () => void;
  onPrompt: (text: string) => void;
  onNavigate: (screen: Screen) => void;
  onAddMemory: (text: string) => Promise<void>;
  onRemoveMemory: (id: string) => Promise<void>;
}

const NODES: { label: string; screen: Screen }[] = [
  { label: 'MEMORY', screen: 'memory' },
  { label: 'SKILLS', screen: 'skills' },
  { label: 'CHARACTER', screen: 'character' },
  { label: 'SETTING', screen: 'settings' },
];

const STARTERS = [
  'Ask Aira to plan your day in 5 steps.',
  'Say "hey aira" from Settings to talk hands-free.',
  'Open Character to change Aira\'s look and glow.',
];

const PILL_TEXT: Record<AvatarState, string> = {
  idle: 'Opening the voice channel...',
  listening: 'Listening...',
  thinking: 'Thinking...',
  speaking: 'Speaking...',
};

export default function Dashboard(props: Props) {
  const { settings, memories, avatarState, onNavigate, onPrompt } = props;
  const [pillClosed, setPillClosed] = useState(false);

  useEffect(() => {
    setPillClosed(false);
  }, [avatarState]);

  const today = new Date().toLocaleDateString([], {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const ideas =
    memories.length > 0
      ? [...memories.slice(0, 3).map((m) => m.text), ...STARTERS].slice(0, 3)
      : STARTERS;

  return (
    <div className="dash">
      {/* ---------- Left: Your World ---------- */}
      <section className="panel world-panel" aria-label="Your world">
        <div className="panel-title">YOUR WORLD</div>
        <div className="world-globe">
          <Globe />
        </div>
        <div className="world-date">{today}</div>
        {settings.awareness ? (
          <>
            <h2 className="world-heading">Three things for you today</h2>
            <div className="world-cards">
              {ideas.map((text, i) => (
                <button
                  key={i}
                  type="button"
                  className="world-card"
                  onClick={() => onPrompt(text)}
                  title="Send this to Aira"
                >
                  <span className="world-card-num">{i + 1}</span>
                  <span className="world-card-text">{text}</span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="card empty-card compact">
            Awareness is off. Turn it on in the top bar to see today&apos;s brief and ideas.
          </div>
        )}
      </section>

      {/* ---------- Center: Avatar + Visual Hub ---------- */}
      <section className="center-col" aria-label="Aira">
        <div className="avatar-row">
          <div className="node-stack">
            {NODES.map((n) => (
              <button
                key={n.label}
                type="button"
                className="node-btn"
                onClick={() => onNavigate(n.screen)}
              >
                <span className="node-label">{n.label}</span>
                <span className="node-line" aria-hidden="true" />
                <span className="node-dot" aria-hidden="true" />
              </button>
            ))}
          </div>

          <div className="panel avatar-card">
            <div className="avatar-card-head">
              <span className="panel-title no-margin">AIRA // HOLOGRAM</span>
              <span className="avatar-card-state">{avatarState.toUpperCase()}</span>
            </div>
            <div className="avatar-stage">
              <AvatarHolo
                look={settings.character}
                glow={settings.glowColor}
                strength={settings.glowStrength}
                state={avatarState}
                className="avatar-main"
              />
            </div>
            {!pillClosed && (
              <div className={'status-pill pill-' + avatarState} role="status">
                <span className="pill-dot" aria-hidden="true" />
                <span>{PILL_TEXT[avatarState]}</span>
                <button
                  type="button"
                  className="pill-x"
                  onClick={() => setPillClosed(true)}
                  aria-label="Hide status"
                  title="Hide status"
                >
                  ✕
                </button>
              </div>
            )}
          </div>
        </div>

        <VisualHub color={settings.glowColor === 'cyan' ? '#2de2e6' : '#2de2e6'} onPrompt={onPrompt} />
      </section>

      {/* ---------- Right: Voice + Notes ---------- */}
      <VoicePanel
        messages={props.messages}
        streaming={props.streaming}
        streamingId={props.streamingId}
        error={props.error}
        draft={props.draft}
        setDraft={props.setDraft}
        hasKey={props.hasKey}
        listening={props.listening}
        memories={memories}
        activeSkill={props.activeSkill}
        onSelectSkill={props.onSelectSkill}
        onClearSkill={props.onClearSkill}
        onNewChat={props.onNewChat}
        onOpenChats={props.onOpenChats}
        onSend={props.onSend}
        onStop={props.onStop}
        onClear={props.onClear}
        onCopy={props.onCopy}
        onListen={props.onListen}
        onGoSettings={props.onGoSettings}
        onAddMemory={props.onAddMemory}
        onRemoveMemory={props.onRemoveMemory}
        onOpenMemory={() => onNavigate('memory')}
      />
    </div>
  );
}
