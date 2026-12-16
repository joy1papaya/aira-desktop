import { useState } from 'react';
import type { MemoryNote } from '../../shared/types';

interface Props {
  memories: MemoryNote[];
  onAdd: (text: string) => Promise<void>;
  onUpdate: (id: string, text: string) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
}

export default function Memory({ memories, onAdd, onUpdate, onRemove }: Props) {
  const [newText, setNewText] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [busy, setBusy] = useState(false);

  const add = async () => {
    const text = newText.trim();
    if (!text || busy) return;
    setBusy(true);
    await onAdd(text);
    setNewText('');
    setBusy(false);
  };

  const startEdit = (note: MemoryNote) => {
    setEditingId(note.id);
    setEditText(note.text);
  };

  const saveEdit = async () => {
    if (!editingId || !editText.trim()) return;
    await onUpdate(editingId, editText.trim());
    setEditingId(null);
    setEditText('');
  };

  return (
    <div className="screen">
      <h1>Memory</h1>
      <p className="muted">
        Notes you add here are sent to Aira as context on every chat. Good for your name, preferences,
        projects and routines.
      </p>

      <div className="card">
        <label className="label" htmlFor="new-memory">
          Add a memory note
        </label>
        <textarea
          id="new-memory"
          className="input textarea"
          placeholder="For example: My name is Rohan. I prefer short answers. I work on a React app."
          value={newText}
          onChange={(e) => setNewText(e.target.value)}
          rows={3}
        />
        <div className="row-end">
          <button type="button" className="btn primary" onClick={add} disabled={!newText.trim() || busy}>
            Add note
          </button>
        </div>
      </div>

      <div className="section-title">Saved notes ({memories.length})</div>
      {memories.length === 0 ? (
        <div className="card empty-card">No memory notes yet.</div>
      ) : (
        <div className="memory-list">
          {memories.map((note) => (
            <div key={note.id} className="card memory-item">
              {editingId === note.id ? (
                <>
                  <textarea
                    className="input textarea"
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    rows={3}
                  />
                  <div className="row-end gap">
                    <button
                      type="button"
                      className="btn ghost"
                      onClick={() => {
                        setEditingId(null);
                        setEditText('');
                      }}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="btn primary"
                      onClick={saveEdit}
                      disabled={!editText.trim()}
                    >
                      Save
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="memory-text">{note.text}</div>
                  <div className="row-between memory-foot">
                    <span className="muted small">
                      Updated {new Date(note.updatedAt).toLocaleString()}
                    </span>
                    <div className="gap">
                      <button type="button" className="link-btn" onClick={() => startEdit(note)}>
                        Edit
                      </button>
                      <button type="button" className="link-btn danger-text" onClick={() => onRemove(note.id)}>
                        Delete
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
