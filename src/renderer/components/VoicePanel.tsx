import { useEffect, useRef, useState } from 'react';
import type { ChatMessage, MemoryNote } from '../../shared/types';
import MicButton from './MicButton';

interface Props {
  messages: ChatMessage[];
  streaming: boolean;
  streamingId: string | null;
  error: string;
  draft: string;
  setDraft: (v: string) => void;
  hasKey: boolean;
  listening: boolean;
  memories: MemoryNote[];
  onSend: (text: string) => void;
  onStop: () => void;
  onClear: () => void;
  onCopy: (text: string) => void;
  onListen: () => void;
  onGoSettings: () => void;
  onAddMemory: (text: string) => Promise<void>;
  onRemoveMemory: (id: string) => Promise<void>;
  onOpenMemory: () => void;
}

const GREETING = 'Aira: Aapka personal AI assistant. Bataye main kaise madad kar sakta hoon?';

export default function VoicePanel({
  messages,
  streaming,
  streamingId,
  error,
  draft,
  setDraft,
  hasKey,
  listening,
  memories,
  onSend,
  onStop,
  onClear,
  onCopy,
  onListen,
  onGoSettings,
  onAddMemory,
  onRemoveMemory,
  onOpenMemory,
}: Props) {
  const [tab, setTab] = useState<'voice' | 'notes'>('voice');
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (tab !== 'voice') return;
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, error, tab]);

  const submit = () => {
    const text = draft.trim();
    if (!text || streaming || !hasKey) return;
    setDraft('');
    onSend(text);
  };

  const addNote = async () => {
    const text = noteDraft.trim();
    if (!text || savingNote) return;
    setSavingNote(true);
    await onAddMemory(text);
    setNoteDraft('');
    setSavingNote(false);
  };

  return (
    <div className="panel voice-panel">
      <div className="voice-tabs" role="tablist" aria-label="Voice and notes">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'voice'}
          className={'voice-tab' + (tab === 'voice' ? ' active' : '')}
          onClick={() => setTab('voice')}
        >
          VOICE
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'notes'}
          className={'voice-tab' + (tab === 'notes' ? ' active' : '')}
          onClick={() => setTab('notes')}
        >
          NOTES
        </button>
        <div className="tb-spacer" />
        {tab === 'voice' ? (
          <button
            type="button"
            className="link-btn"
            onClick={onClear}
            disabled={messages.length === 0 && !streaming}
            title="Clear all chat history"
          >
            Clear
          </button>
        ) : (
          <button type="button" className="link-btn" onClick={onOpenMemory}>
            Open Memory
          </button>
        )}
      </div>

      {tab === 'voice' ? (
        <>
          <div className="voice-list" ref={listRef}>
            <div className="msg assistant">
              <div className="msg-meta">Aira</div>
              <div className="bubble">{GREETING}</div>
            </div>

            {!hasKey && (
              <div className="card empty-state compact">
                <h2>Add your Gemini API key</h2>
                <p className="muted">
                  Aira uses your own free Google Gemini API key. The key stays on this PC.
                </p>
                <button type="button" className="btn primary" onClick={onGoSettings}>
                  Go to Settings
                </button>
              </div>
            )}

            {hasKey &&
              messages.map((m) => (
                <div key={m.id} className={'msg ' + m.role}>
                  <div className="msg-meta">{m.role === 'user' ? 'You' : 'Aira'}</div>
                  <div className="bubble">
                    {m.content ? (
                      m.content
                    ) : streaming && streamingId === m.id ? (
                      <span className="typing">
                        <span />
                        <span />
                        <span />
                      </span>
                    ) : null}
                  </div>
                  {m.content && (
                    <div className="msg-actions">
                      <button type="button" className="link-btn" onClick={() => onCopy(m.content)}>
                        Copy
                      </button>
                    </div>
                  )}
                </div>
              ))}

            {error && (
              <div className="card error-card" role="alert">
                <strong>Something went wrong</strong>
                <div>{error}</div>
              </div>
            )}
          </div>

          <div className="voice-composer">
            <MicButton onClick={onListen} listening={listening} />
            <textarea
              className="composer-input"
              placeholder="Type to Aira..."
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
              }}
              rows={1}
              disabled={!hasKey}
            />
            {streaming ? (
              <button type="button" className="btn danger small-btn" onClick={onStop}>
                Stop
              </button>
            ) : (
              <button
                type="button"
                className="btn primary small-btn"
                onClick={submit}
                disabled={!draft.trim() || !hasKey}
              >
                Send
              </button>
            )}
          </div>
        </>
      ) : (
        <div className="voice-notes">
          <p className="muted small">
            Notes are sent to Aira as context on every chat. Good for your name, preferences and
            routines.
          </p>
          <div className="note-add">
            <input
              className="input"
              placeholder="Add a note..."
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void addNote();
              }}
            />
            <button
              type="button"
              className="btn primary small-btn"
              onClick={() => void addNote()}
              disabled={!noteDraft.trim() || savingNote}
            >
              Add
            </button>
          </div>
          {memories.length === 0 ? (
            <div className="card empty-card compact">No notes yet.</div>
          ) : (
            <div className="note-list">
              {memories.map((n) => (
                <div key={n.id} className="note-item">
                  <span className="note-text">{n.text}</span>
                  <button
                    type="button"
                    className="note-x"
                    onClick={() => void onRemoveMemory(n.id)}
                    aria-label="Delete note"
                    title="Delete note"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
