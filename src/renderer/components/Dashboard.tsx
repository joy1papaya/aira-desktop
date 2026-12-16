import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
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

// The four HUD buttons, each with its own colour like the reference:
// MEMORY cyan, SKILLS green, CHARACTER red, SETTING white/grey.
const NODES: { id: string; label: string; screen: Screen; color: string }[] = [
  { id: 'memory', label: 'MEMORY', screen: 'memory', color: '#2de2e6' },
  { id: 'skills', label: 'SKILLS', screen: 'skills', color: '#69e36b' },
  { id: 'character', label: 'CHARACTER', screen: 'character', color: '#ff4655' },
  { id: 'setting', label: 'SETTING', screen: 'settings', color: '#d6dee6' },
];

function NodeIcon({ id }: { id: string }) {
  if (id === 'memory') {
    // Brain / memory chip.
    return (
      <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
        <rect x="6" y="6" width="12" height="12" rx="3" fill="none" stroke="currentColor" strokeWidth="1.7" />
        <rect x="9.5" y="9.5" width="5" height="5" rx="1.2" fill="currentColor" opacity="0.85" />
        <path
          d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (id === 'skills') {
    // Open book.
    return (
      <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
        <path
          d="M12 6.5C10.3 5.2 8.2 4.7 5 4.8v12.4c3.2-.1 5.3.4 7 1.7 1.7-1.3 3.8-1.8 7-1.7V4.8c-3.2-.1-5.3.4-7 1.7z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
        <path d="M12 6.5v12.4" fill="none" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    );
  }
  if (id === 'character') {
    // Heart.
    return (
      <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
        <path
          d="M12 19.5s-7-4.3-7-9.4A3.9 3.9 0 0 1 12 7.9a3.9 3.9 0 0 1 7 2.2c0 5.1-7 9.4-7 9.4z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  // Gear for SETTING.
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
      <circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" strokeWidth="3.2" strokeDasharray="2.4 3.1" />
      <circle cx="12" cy="12" r="2.6" fill="none" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

interface HudLine {
  id: string;
  label: string;
  color: string;
  x1: number;
  y1: number;
  bendX: number;
  elbowX: number;
  nodeX: number;
  nodeY: number;
  dotA: { x: number; y: number };
  dotB: { x: number; y: number };
}

interface HudGeometry {
  w: number;
  h: number;
  nodeX: number;
  nodeY: number;
  lines: HudLine[];
}

const STARTERS = [
  'Ask Aira to plan your day in 5 steps.',
  'Say "hey aira" from Settings to talk hands-free.',
  'Open Character to change Aira\'s look and glow.',
];

const PILL_TEXT: Record<AvatarState, string> = {
  idle: 'Voice channel ready',
  listening: 'Listening...',
  thinking: 'Thinking...',
  speaking: 'Speaking...',
};

export default function Dashboard(props: Props) {
  const { settings, memories, avatarState, onNavigate, onPrompt } = props;
  const [pillClosed, setPillClosed] = useState(false);

  const rowRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [hud, setHud] = useState<HudGeometry | null>(null);

  const measure = useCallback(() => {
    const row = rowRef.current;
    const card = cardRef.current;
    if (!row || !card) return;
    const rr = row.getBoundingClientRect();
    const cr = card.getBoundingClientRect();
    if (rr.width < 10 || rr.height < 10 || cr.width < 10) return;
    const cardLeft = cr.left - rr.left;
    const nodeX = Math.max(20, cardLeft - 4);
    const nodeY = cr.top - rr.top + cr.height / 2;

    const lines: HudLine[] = [];
    NODES.forEach((n, i) => {
      const b = btnRefs.current[i];
      if (!b) return;
      const br = b.getBoundingClientRect();
      const x1 = br.right - rr.left;
      const y1 = br.top - rr.top + br.height / 2;
      const bendX = x1 + 24;
      // Elbow stays left of the node so the last segment is a short horizontal.
      const elbowX = Math.max(bendX + 16, nodeX - 30);
      // A dot on the first horizontal and one on the diagonal.
      const dotA = { x: x1 + 10, y: y1 };
      const dotB = { x: (bendX + elbowX) / 2, y: (y1 + nodeY) / 2 };
      lines.push({ id: n.id, label: n.label, color: n.color, x1, y1, bendX, elbowX, nodeX, nodeY, dotA, dotB });
    });
    if (lines.length === 0) return;
    setHud({ w: rr.width, h: rr.height, nodeX, nodeY, lines });
  }, []);

  useLayoutEffect(() => {
    measure();
    const row = rowRef.current;
    if (!row) return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(row);
    if (cardRef.current) ro.observe(cardRef.current);
    window.addEventListener('resize', measure);
    // Re-measure after fonts and the first paint settle.
    const t = window.setTimeout(measure, 250);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
      window.clearTimeout(t);
    };
  }, [measure]);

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

      {/* ---------- Center: HUD buttons, lines and avatar card ---------- */}
      <section className="center-col" aria-label="Aira">
        <div className="avatar-row" ref={rowRef}>
          <div className="node-stack">
            {NODES.map((n, i) => (
              <button
                key={n.id}
                type="button"
                ref={(el) => {
                  btnRefs.current[i] = el;
                }}
                className={'node-btn node-btn-' + n.id}
                style={{ ['--nc' as string]: n.color }}
                onClick={() => onNavigate(n.screen)}
              >
                <span className="node-icon">
                  <NodeIcon id={n.id} />
                </span>
                <span className="node-label">{n.label}</span>
                <span className="node-connector" aria-hidden="true" />
              </button>
            ))}
          </div>

          {hud && (
            <div className="hud-lines" aria-hidden="true">
              <svg width={hud.w} height={hud.h} viewBox={'0 0 ' + hud.w + ' ' + hud.h}>
                <defs>
                  <radialGradient id="hud-node-glow">
                    <stop offset="0%" stopColor="#9ff6ff" stopOpacity="0.95" />
                    <stop offset="45%" stopColor="#2de2e6" stopOpacity="0.5" />
                    <stop offset="100%" stopColor="#2de2e6" stopOpacity="0" />
                  </radialGradient>
                </defs>
                {hud.lines.map((l) => {
                  const d =
                    'M ' +
                    l.x1 +
                    ' ' +
                    l.y1 +
                    ' L ' +
                    l.bendX +
                    ' ' +
                    l.y1 +
                    ' L ' +
                    l.elbowX +
                    ' ' +
                    l.nodeY +
                    ' L ' +
                    l.nodeX +
                    ' ' +
                    l.nodeY;
                  return (
                    <g key={l.id}>
                      <path
                        d={d}
                        fill="none"
                        stroke={l.color}
                        strokeWidth={5}
                        strokeOpacity={0.16}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <path
                        d={d}
                        fill="none"
                        stroke={l.color}
                        strokeWidth={1.7}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="hud-line-path"
                        style={{ filter: 'drop-shadow(0 0 3px ' + l.color + ') drop-shadow(0 0 7px ' + l.color + ')' }}
                      />
                      <circle
                        cx={l.dotA.x}
                        cy={l.dotA.y}
                        r={2.3}
                        fill={l.color}
                        className="hud-dot"
                        style={{ filter: 'drop-shadow(0 0 4px ' + l.color + ')' }}
                      />
                      <circle
                        cx={l.dotB.x}
                        cy={l.dotB.y}
                        r={2}
                        fill={l.color}
                        className="hud-dot"
                        style={{ filter: 'drop-shadow(0 0 4px ' + l.color + ')' }}
                      />
                    </g>
                  );
                })}
                <circle cx={hud.nodeX} cy={hud.nodeY} r={15} fill="url(#hud-node-glow)" />
                <circle cx={hud.nodeX} cy={hud.nodeY} r={4.2} fill="#c8fbff" style={{ filter: 'drop-shadow(0 0 6px #2de2e6)' }} />
              </svg>
            </div>
          )}

          <div className="panel avatar-card" ref={cardRef}>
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
