import type { ChatSession } from '../chats';

interface Props {
  chats: ChatSession[];
  activeId: string;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onNew: () => void;
}

export default function Chats({ chats, activeId, onOpen, onDelete, onNew }: Props) {
  const sorted = [...chats].sort((a, b) => b.updatedAt - a.updatedAt);

  return (
    <div className="screen">
      <div className="row-between">
        <div>
          <h1>Chat history</h1>
          <p className="muted">All chats are saved on this PC only. Open one to continue it.</p>
        </div>
        <button type="button" className="btn primary" onClick={onNew}>
          + New chat
        </button>
      </div>

      {sorted.length === 0 ? (
        <div className="card empty-card">No chats yet.</div>
      ) : (
        <div className="chat-list-screen">
          {sorted.map((c) => {
            const count = c.messages.filter((m) => m.content.trim()).length;
            return (
              <div key={c.id} className={'card chat-row' + (c.id === activeId ? ' active' : '')}>
                <div className="chat-row-main">
                  <div className="chat-row-title">{c.title || 'New chat'}</div>
                  <div className="muted small">
                    {new Date(c.updatedAt).toLocaleString()} · {count} {count === 1 ? 'message' : 'messages'}
                    {c.id === activeId ? ' · open now' : ''}
                  </div>
                </div>
                <div className="gap">
                  <button type="button" className="btn ghost small-btn-row" onClick={() => onOpen(c.id)}>
                    Open
                  </button>
                  <button
                    type="button"
                    className="btn ghost small-btn-row danger-text"
                    onClick={() => onDelete(c.id)}
                  >
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
