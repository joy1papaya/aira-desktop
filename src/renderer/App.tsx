import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AppInfo,
  ChatMessage,
  Language,
  MemoryNote,
  Settings,
  TtsInfo,
} from '../shared/types';
import { DEFAULT_SETTINGS } from '../shared/types';
import Sidebar, { Screen } from './components/Sidebar';
import Home from './components/Home';
import Chat from './components/Chat';
import Memory from './components/Memory';
import SettingsScreen from './components/Settings';
import About from './components/About';
import { hasWebSpeech, listenOnce, speakReply, stopSpeaking } from './lib/voice';

const HISTORY_KEY = 'aira.history.v1';

interface Toast {
  kind: 'info' | 'warn';
  text: string;
}

function uid(): string {
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

function loadHistory(): ChatMessage[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ChatMessage[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (m) => m && typeof m.id === 'string' && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string',
    );
  } catch {
    return [];
  }
}

export default function App() {
  const [ready, setReady] = useState(false);
  const [screen, setScreen] = useState<Screen>('home');
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [memories, setMemories] = useState<MemoryNote[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [chatError, setChatError] = useState('');
  const [listening, setListening] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [ttsInfo, setTtsInfo] = useState<TtsInfo | null>(null);

  const settingsRef = useRef(settings);
  const streamingRef = useRef(false);
  const streamingIdRef = useRef<string | null>(null);
  const streamTextRef = useRef('');
  const listeningRef = useRef(false);

  settingsRef.current = settings;
  streamingRef.current = streaming;
  streamingIdRef.current = streamingId;

  // ---- initial load ----
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [s, m, info, tts] = await Promise.all([
          window.aira.settings.get(),
          window.aira.memory.list(),
          window.aira.app.info(),
          window.aira.voice.ttsInfo().catch(() => null),
        ]);
        if (cancelled) return;
        setSettings(s);
        setMemories(m);
        setAppInfo(info);
        setTtsInfo(tts);
      } catch (err) {
        if (!cancelled) {
          setToast({ kind: 'warn', text: 'Could not load app data: ' + (err as Error).message });
        }
      }
      setMessages(loadHistory());
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // ---- theme ----
  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
  }, [settings.theme]);

  // ---- persist history ----
  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(messages));
    } catch {
      // storage may be full; ignore
    }
  }, [messages, ready]);

  // ---- toast auto hide ----
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 7000);
    return () => window.clearTimeout(t);
  }, [toast]);

  const showToast = useCallback((kind: Toast['kind'], text: string) => {
    setToast({ kind, text });
  }, []);

  // ---- chat stream events ----
  useEffect(() => {
    if (!window.aira?.chat) return;
    const offChunk = window.aira.chat.onChunk((e) => {
      if (e.id !== streamingIdRef.current) return;
      streamTextRef.current += e.text;
      setMessages((prev) =>
        prev.map((m) => (m.id === e.id ? { ...m, content: m.content + e.text } : m)),
      );
    });
    const offDone = window.aira.chat.onDone((e) => {
      if (e.id !== streamingIdRef.current) return;
      const finalText = streamTextRef.current;
      streamingRef.current = false;
      setStreaming(false);
      setStreamingId(null);
      streamingIdRef.current = null;
      if (!e.aborted && finalText.trim() && settingsRef.current.speakReplies) {
        void speakReply(finalText).then((err) => {
          if (err) showToast('warn', err);
        });
      }
    });
    const offError = window.aira.chat.onError((e) => {
      if (e.id !== streamingIdRef.current) return;
      streamingRef.current = false;
      setStreaming(false);
      setStreamingId(null);
      streamingIdRef.current = null;
      setChatError(e.message);
      setMessages((prev) => prev.filter((m) => !(m.id === e.id && !m.content)));
    });
    return () => {
      offChunk();
      offDone();
      offError();
    };
  }, [showToast]);

  // ---- settings ----
  const updateSettings = useCallback(async (patch: Partial<Settings>): Promise<Settings> => {
    const merged = { ...settingsRef.current, ...patch };
    const saved = await window.aira.settings.save(merged);
    settingsRef.current = saved;
    setSettings(saved);
    return saved;
  }, []);

  // ---- memory ----
  const addMemory = useCallback(async (text: string) => {
    setMemories(await window.aira.memory.add(text));
  }, []);
  const updateMemory = useCallback(async (id: string, text: string) => {
    setMemories(await window.aira.memory.update(id, text));
  }, []);
  const removeMemory = useCallback(async (id: string) => {
    setMemories(await window.aira.memory.remove(id));
  }, []);

  // ---- chat actions ----
  const sendMessage = useCallback(async (rawText: string) => {
    const text = rawText.trim();
    if (!text || streamingRef.current) return;
    if (!settingsRef.current.apiKey.trim()) {
      setScreen('chat');
      return;
    }
    stopSpeaking();
    const userMsg: ChatMessage = { id: uid(), role: 'user', content: text, createdAt: Date.now() };
    const replyId = uid();
    const history = [...messages, userMsg];
    setMessages([...history, { id: replyId, role: 'assistant', content: '', createdAt: Date.now() }]);
    setChatError('');
    setStreaming(true);
    streamingRef.current = true;
    setStreamingId(replyId);
    streamingIdRef.current = replyId;
    streamTextRef.current = '';
    try {
      await window.aira.chat.send({
        id: replyId,
        messages: history.map((m) => ({ role: m.role, content: m.content })),
      });
    } catch (err) {
      setStreaming(false);
      streamingRef.current = false;
      setStreamingId(null);
      streamingIdRef.current = null;
      setChatError('Could not send the message: ' + (err as Error).message);
      setMessages((prev) => prev.filter((m) => m.id !== replyId));
    }
  }, [messages]);

  const stopStreaming = useCallback(() => {
    stopSpeaking();
    const id = streamingIdRef.current;
    if (id) void window.aira.chat.stop(id);
  }, []);

  const clearHistory = useCallback(() => {
    if (streamingRef.current) stopStreaming();
    stopSpeaking();
    setMessages([]);
    setChatError('');
  }, [stopStreaming]);

  const copyText = useCallback(
    async (text: string) => {
      try {
        await navigator.clipboard.writeText(text);
        showToast('info', 'Copied to clipboard.');
      } catch {
        try {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
          showToast('info', 'Copied to clipboard.');
        } catch {
          showToast('warn', 'Could not copy. Select the text and press Ctrl+C.');
        }
      }
    },
    [showToast],
  );

  // ---- voice input ----
  const handleListen = useCallback(
    async (mode: 'home' | 'chat') => {
      if (listeningRef.current) return;
      listeningRef.current = true;
      setListening(true);
      setToast(null);
      const lang: Language = settingsRef.current.language;
      const res = await listenOnce(lang);
      listeningRef.current = false;
      setListening(false);
      if (!res.ok) {
        if (res.error) showToast('warn', res.error);
        return;
      }
      const text = (res.text || '').trim();
      if (!text) return;
      if (mode === 'home') {
        if (!settingsRef.current.apiKey.trim()) {
          setDraft(text);
          setScreen('chat');
          showToast('warn', 'Add your Gemini API key in Settings first. Your words are in the chat box.');
          return;
        }
        setScreen('chat');
        void sendMessage(text);
      } else {
        setDraft((d) => (d ? d + ' ' : '') + text);
      }
    },
    [sendMessage, showToast],
  );

  // ---- quick prompts ----
  const handlePrompt = useCallback(
    (text: string) => {
      setDraft('');
      setScreen('chat');
      void sendMessage(text);
    },
    [sendMessage],
  );

  const navigate = useCallback((next: Screen) => {
    setScreen(next);
    if (next !== 'chat') stopSpeaking();
  }, []);

  const hasKey = settings.apiKey.trim().length > 0;

  return (
    <div className="app">
      <Sidebar screen={screen} onNavigate={navigate} version={appInfo?.version ?? '0.1.0'} />
      <main className="main">
        {screen === 'home' && (
          <Home
            settings={settings}
            messages={messages}
            listening={listening}
            onListen={() => void handleListen('home')}
            onPrompt={handlePrompt}
            onOpenChat={() => setScreen('chat')}
          />
        )}
        {screen === 'chat' && (
          <Chat
            messages={messages}
            streaming={streaming}
            streamingId={streamingId}
            error={chatError}
            draft={draft}
            setDraft={setDraft}
            hasKey={hasKey}
            listening={listening}
            onSend={(text) => void sendMessage(text)}
            onStop={stopStreaming}
            onClear={clearHistory}
            onCopy={(text) => void copyText(text)}
            onListen={() => void handleListen('chat')}
            onGoSettings={() => setScreen('settings')}
          />
        )}
        {screen === 'memory' && (
          <Memory
            memories={memories}
            onAdd={addMemory}
            onUpdate={updateMemory}
            onRemove={removeMemory}
          />
        )}
        {screen === 'settings' && <SettingsScreen settings={settings} onSave={updateSettings} />}
        {screen === 'about' && <About info={appInfo} tts={ttsInfo} hasWebSpeech={hasWebSpeech()} />}
      </main>

      {toast && (
        <div className={'toast ' + toast.kind} role="status">
          <span>{toast.text}</span>
          <button type="button" className="toast-close" onClick={() => setToast(null)} aria-label="Close">
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
