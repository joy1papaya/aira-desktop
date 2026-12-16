import { useEffect, useRef } from 'react';
import type { ChatMessage } from '../../shared/types';
import Avatar, { AvatarState } from './Avatar';
import MicButton from './MicButton';

interface Props {
  messages: ChatMessage[];
  avatarState: AvatarState;
  streaming: boolean;
  streamingId: string | null;
  error: string;
  draft: string;
  setDraft: (v: string) => void;
  hasKey: boolean;
  listening: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
  onClear: () => void;
  onCopy: (text: string) => void;
  onListen: () => void;
  onGoSettings: () => void;
}

export default function Chat({
  messages,
  avatarState,
  streaming,
  streamingId,
  error,
  draft,
  setDraft,
  hasKey,
  listening,
  onSend,
  onStop,
  onClear,
  onCopy,
  onListen,
  onGoSettings,
}: Props) {
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, error]);

  const submit = () => {
    const text = draft.trim();
    if (!text || streaming || !hasKey) return;
    setDraft('');
    onSend(text);
  };

  return (
    <div className="screen chat">
      <div className="chat-head">
        <div className="chat-title">
          <Avatar state={avatarState} size={46} />
          <div>
            <h1>Chat</h1>
            <p className="muted">Talk to Aira. Replies stream as they are written.</p>
          </div>
        </div>
        <button
          type="button"
          className="btn ghost"
          onClick={onClear}
          disabled={messages.length === 0 && !streaming}
          title="Clear all chat history"
        >
          Clear history
        </button>
      </div>

      <div className="chat-list" ref={listRef}>
        {!hasKey && (
          <div className="card empty-state">
            <div className="empty-icon" aria-hidden="true">
              🔑
            </div>
            <h2>Add your Gemini API key to start</h2>
            <p className="muted">
              Aira Desktop uses your own free Google Gemini API key. The key is stored only on this
              PC and is sent only to Google when you chat.
            </p>
            <button type="button" className="btn primary" onClick={onGoSettings}>
              Go to Settings
            </button>
          </div>
        )}

        {hasKey && messages.length === 0 && !error && (
          <div className="card empty-state">
            <div className="empty-icon" aria-hidden="true">
              ✨
            </div>
            <h2>Say hello to Aira</h2>
            <p className="muted">Type a message below, or tap the mic and speak.</p>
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

      {hasKey && (
        <div className="composer">
          <MicButton onClick={onListen} listening={listening} />
          <textarea
            className="composer-input"
            placeholder="Type your message... (Enter to send, Shift+Enter for a new line)"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
            rows={1}
          />
          {streaming ? (
            <button type="button" className="btn danger" onClick={onStop}>
              Stop
            </button>
          ) : (
            <button
              type="button"
              className="btn primary"
              onClick={submit}
              disabled={!draft.trim()}
            >
              Send
            </button>
          )}
        </div>
      )}
    </div>
  );
}
