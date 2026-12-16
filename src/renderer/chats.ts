import type { ChatMessage } from '../shared/types';

export interface ChatSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

const CHATS_KEY = 'aira.chats.v1';
const OLD_HISTORY_KEY = 'aira.history.v1';

function uid(): string {
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

function validMessages(input: unknown): ChatMessage[] {
  if (!Array.isArray(input)) return [];
  return (input as ChatMessage[]).filter(
    (m) =>
      m &&
      typeof m.id === 'string' &&
      (m.role === 'user' || m.role === 'assistant') &&
      typeof m.content === 'string',
  );
}

export function makeChat(messages: ChatMessage[] = []): ChatSession {
  const now = Date.now();
  return {
    id: uid(),
    title: titleFromMessages(messages),
    createdAt: now,
    updatedAt: now,
    messages,
  };
}

export function titleFromMessages(messages: ChatMessage[]): string {
  const first = messages.find((m) => m.role === 'user' && m.content.trim().length > 0);
  if (!first) return '';
  const text = first.content.trim().replace(/\s+/g, ' ');
  return text.length > 42 ? text.slice(0, 42) + '…' : text;
}

export function loadChats(): { chats: ChatSession[]; activeId: string } {
  try {
    const raw = localStorage.getItem(CHATS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { chats?: unknown; activeId?: unknown };
      if (parsed && Array.isArray(parsed.chats)) {
        const chats: ChatSession[] = [];
        for (const item of parsed.chats as Partial<ChatSession>[]) {
          if (!item || typeof item.id !== 'string') continue;
          const messages = validMessages(item.messages);
          chats.push({
            id: item.id,
            title: typeof item.title === 'string' ? item.title : titleFromMessages(messages),
            createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
            updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
            messages,
          });
        }
        if (chats.length > 0) {
          const wanted = typeof parsed.activeId === 'string' ? parsed.activeId : '';
          const activeId = chats.some((c) => c.id === wanted) ? wanted : chats[0].id;
          return { chats, activeId };
        }
      }
    }
  } catch {
    // fall through to migration
  }

  // First run after 0.4.0: move the old single chat history into a chat.
  let old: ChatMessage[] = [];
  try {
    const raw = localStorage.getItem(OLD_HISTORY_KEY);
    if (raw) old = validMessages(JSON.parse(raw));
  } catch {
    old = [];
  }
  const chat = makeChat(old);
  return { chats: [chat], activeId: chat.id };
}

export function saveChats(chats: ChatSession[], activeId: string): void {
  try {
    localStorage.setItem(CHATS_KEY, JSON.stringify({ chats, activeId }));
  } catch {
    // storage may be full; ignore
  }
}
