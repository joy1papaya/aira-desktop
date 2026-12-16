import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AppInfo,
  ChatMessage,
  Language,
  MemoryNote,
  Settings,
  TtsInfo,
  UpdateState,
  WakeState,
} from '../shared/types';
import type { AvatarState } from './components/AvatarHolo';
import type { QuickSkillId } from '../shared/prompts';
import { DEFAULT_SETTINGS } from '../shared/types';
import { getChangesForVersion } from '../shared/changelog';
import type { Screen } from './screen';
import { loadChats, makeChat, saveChats, titleFromMessages } from './chats';
import type { ChatSession } from './chats';
import TopBar from './components/TopBar';
import Dashboard from './components/Dashboard';
import Memory from './components/Memory';
import Skills from './components/Skills';
import Character from './components/Character';
import Chats from './components/Chats';
import SettingsScreen from './components/Settings';
import About from './components/About';
import UpdateBar from './components/UpdateBar';
import { cancelListening, hasWebSpeech, listenOnce, speakReply, stopSpeaking } from './lib/voice';

interface Toast {
  kind: 'info' | 'warn';
  text: string;
}

function uid(): string {
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

export default function App() {
  const [ready, setReady] = useState(false);
  const [screen, setScreen] = useState<Screen>('home');
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [memories, setMemories] = useState<MemoryNote[]>([]);
  const [chats, setChats] = useState<ChatSession[]>([]);
  const [activeChatId, setActiveChatId] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [activeSkill, setActiveSkill] = useState<QuickSkillId | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [chatError, setChatError] = useState('');
  const [listening, setListening] = useState(false);
  const [micLoop, setMicLoop] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [wakeState, setWakeState] = useState<WakeState>({ enabled: false, active: false });
  const [updateInfo, setUpdateInfo] = useState<UpdateState>({ status: 'idle', currentVersion: '' });
  const [toast, setToast] = useState<Toast | null>(null);
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [ttsInfo, setTtsInfo] = useState<TtsInfo | null>(null);

  const settingsRef = useRef(settings);
  const streamingRef = useRef(false);
  const streamingIdRef = useRef<string | null>(null);
  const streamTextRef = useRef('');
  const listeningRef = useRef(false);
  // Hands-free voice loop: one click starts it, a second click stops it.
  const micLoopRef = useRef(false);
  const silentRoundsRef = useRef(0);
  const loopListenRef = useRef<() => void>(() => {});
  const loopStopRef = useRef<(reason?: string) => void>(() => {});
  const chatsRef = useRef(chats);
  const activeChatIdRef = useRef(activeChatId);
  const activeSkillRef = useRef(activeSkill);

  settingsRef.current = settings;
  streamingRef.current = streaming;
  streamingIdRef.current = streamingId;
  chatsRef.current = chats;
  activeChatIdRef.current = activeChatId;
  activeSkillRef.current = activeSkill;

  // ---- initial load ----
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [s, m, info, tts, wake, upd] = await Promise.all([
          window.aira.settings.get(),
          window.aira.memory.list(),
          window.aira.app.info(),
          window.aira.voice.ttsInfo().catch(() => null),
          window.aira.wake.state().catch(() => null),
          window.aira.update.state().catch(() => null),
        ]);
        if (cancelled) return;
        setSettings(s);
        settingsRef.current = s;
        setMemories(m);
        setAppInfo(info);
        setTtsInfo(tts);
        if (wake) setWakeState(wake);
        if (upd) setUpdateInfo(upd);
      } catch (err) {
        if (!cancelled) {
          setToast({ kind: 'warn', text: 'Could not load app data: ' + (err as Error).message });
        }
      }
      const stored = loadChats();
      if (!cancelled) {
        setChats(stored.chats);
        chatsRef.current = stored.chats;
        setActiveChatId(stored.activeId);
        activeChatIdRef.current = stored.activeId;
        const active = stored.chats.find((c) => c.id === stored.activeId);
        setMessages(active ? active.messages : []);
      }
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // ---- keep the active chat in the chat list, and save all chats ----
  useEffect(() => {
    if (!ready || !activeChatId) return;
    setChats((prev) => {
      const next = prev.map((c) =>
        c.id === activeChatId
          ? {
              ...c,
              messages,
              title: titleFromMessages(messages) || c.title,
              updatedAt: c.updatedAt,
            }
          : c,
      );
      chatsRef.current = next;
      return next;
    });
  }, [messages, ready, activeChatId]);

  useEffect(() => {
    if (!ready || chats.length === 0) return;
    saveChats(chats, activeChatId);
  }, [chats, activeChatId, ready]);

  // ---- settings changed from the tray menu or the floating bubble ----
  useEffect(() => {
    if (!window.aira?.settings?.onChanged) return;
    return window.aira.settings.onChanged((s) => {
      settingsRef.current = s;
      setSettings(s);
    });
  }, []);

  // ---- wake word state from the main process ----
  useEffect(() => {
    if (!window.aira?.wake) return;
    return window.aira.wake.onState((s) => setWakeState(s));
  }, []);

  // ---- update state from the main process ----
  useEffect(() => {
    if (!window.aira?.update) return;
    return window.aira.update.onState((s) => setUpdateInfo(s));
  }, []);

  // ---- theme ----
  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
  }, [settings.theme]);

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
      const resumeLoop = () => {
        if (!micLoopRef.current) return;
        if (document.hidden || document.visibilityState !== 'visible') {
          loopStopRef.current('Voice loop stopped because the window is hidden.');
          return;
        }
        window.setTimeout(() => loopListenRef.current(), 400);
      };
      if (!e.aborted && finalText.trim() && settingsRef.current.speakReplies) {
        setSpeaking(true);
        void speakReply(finalText, {
          voice: settingsRef.current.voiceName,
          rate: settingsRef.current.speechRate,
        }).then((err) => {
          setSpeaking(false);
          if (err) showToast('warn', err);
          resumeLoop();
        });
      } else {
        resumeLoop();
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
      if (micLoopRef.current && !document.hidden) {
        window.setTimeout(() => loopListenRef.current(), 600);
      }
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
      setScreen('home');
      return;
    }
    stopSpeaking();
    setSpeaking(false);
    const skill = activeSkillRef.current;
    setActiveSkill(null);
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
        skill: skill || undefined,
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
    setSpeaking(false);
    const id = streamingIdRef.current;
    if (id) void window.aira.chat.stop(id);
  }, []);

  const clearHistory = useCallback(() => {
    if (streamingRef.current) stopStreaming();
    stopSpeaking();
    setSpeaking(false);
    setMessages([]);
    setChatError('');
    const id = activeChatIdRef.current;
    setChats((prev) => {
      const next = prev.map((c) => (c.id === id ? { ...c, title: '', messages: [] } : c));
      chatsRef.current = next;
      return next;
    });
  }, [stopStreaming]);

  // ---- chat sessions ----
  const newChat = useCallback(() => {
    if (streamingRef.current) stopStreaming();
    stopSpeaking();
    setSpeaking(false);
    const chat = makeChat();
    const next = [chat, ...chatsRef.current];
    chatsRef.current = next;
    setChats(next);
    setActiveChatId(chat.id);
    activeChatIdRef.current = chat.id;
    setMessages([]);
    setChatError('');
    setActiveSkill(null);
    setScreen('home');
  }, [stopStreaming]);

  const openChat = useCallback(
    (id: string) => {
      const chat = chatsRef.current.find((c) => c.id === id);
      if (!chat) return;
      if (streamingRef.current) stopStreaming();
      stopSpeaking();
      setSpeaking(false);
      setActiveChatId(id);
      activeChatIdRef.current = id;
      setMessages(chat.messages);
      setChatError('');
      setActiveSkill(null);
      setScreen('home');
    },
    [stopStreaming],
  );

  const deleteChat = useCallback(
    (id: string) => {
      if (streamingRef.current && id === activeChatIdRef.current) stopStreaming();
      const remaining = chatsRef.current.filter((c) => c.id !== id);
      if (remaining.length === 0) {
        const fresh = makeChat();
        chatsRef.current = [fresh];
        setChats([fresh]);
        setActiveChatId(fresh.id);
        activeChatIdRef.current = fresh.id;
        setMessages([]);
        setChatError('');
        return;
      }
      chatsRef.current = remaining;
      setChats(remaining);
      if (id === activeChatIdRef.current) {
        const next = remaining[0];
        setActiveChatId(next.id);
        activeChatIdRef.current = next.id;
        setMessages(next.messages);
        setChatError('');
      }
    },
    [stopStreaming],
  );

  const openQuickSkill = useCallback((id: QuickSkillId | 'chats') => {
    if (id === 'chats') {
      setScreen('chats');
      return;
    }
    setActiveSkill(id);
    setDraft('');
    setScreen('home');
  }, []);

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
      setSpeaking(false);
      setToast(null);
      const lang: Language = settingsRef.current.language;
      const res = await listenOnce(lang);
      listeningRef.current = false;
      setListening(false);
      // Turn the wake word listener back on after the mic is free again.
      if (settingsRef.current.wakeWord) {
        void window.aira.wake
          .set(true)
          .then((s) => setWakeState(s))
          .catch(() => undefined);
      }
      if (!res.ok) {
        if (res.error) showToast('warn', res.error);
        return;
      }
      const text = (res.text || '').trim();
      if (!text) return;
      if (mode === 'home') {
        if (!settingsRef.current.apiKey.trim()) {
          setDraft(text);
          setScreen('home');
          showToast('warn', 'Add your Gemini API key in Settings first. Your words are in the chat box.');
          return;
        }
        setScreen('home');
        void sendMessage(text);
      } else {
        setDraft((d) => (d ? d + ' ' : '') + text);
      }
    },
    [sendMessage, showToast],
  );

  // ---- hands-free voice loop ----
  const stopVoiceLoop = useCallback(
    (reason?: string) => {
      if (!micLoopRef.current) return;
      micLoopRef.current = false;
      setMicLoop(false);
      cancelListening();
      listeningRef.current = false;
      setListening(false);
      stopSpeaking();
      setSpeaking(false);
      if (reason) showToast('info', reason);
      if (settingsRef.current.wakeWord) {
        void window.aira.wake
          .set(true)
          .then((s) => setWakeState(s))
          .catch(() => undefined);
      }
    },
    [showToast],
  );

  const loopListen = useCallback(async () => {
    if (!micLoopRef.current || listeningRef.current) return;
    if (document.hidden || document.visibilityState !== 'visible') {
      stopVoiceLoop('Voice loop stopped because the window is hidden.');
      return;
    }
    if (streamingRef.current) return; // wait for the answer to finish
    listeningRef.current = true;
    setListening(true);
    setSpeaking(false);
    const lang: Language = settingsRef.current.language;
    const res = await listenOnce(lang);
    listeningRef.current = false;
    setListening(false);
    if (!micLoopRef.current) return; // stopped by a second click
    if (document.hidden) {
      stopVoiceLoop('Voice loop stopped because the window is hidden.');
      return;
    }
    const text = (res.ok ? res.text || '' : '').trim();
    if (!text) {
      const err = res.ok ? '' : res.error || '';
      const silent = res.ok || /no speech|did not hear|timed out/i.test(err);
      if (silent) {
        silentRoundsRef.current += 1;
        if (silentRoundsRef.current >= 2) {
          stopVoiceLoop('Voice loop stopped after 2 silent rounds.');
          return;
        }
        window.setTimeout(() => loopListenRef.current(), 400);
        return;
      }
      // A real error (mic missing, not allowed, speech not set up): stop and say why.
      stopVoiceLoop();
      if (err) showToast('warn', err);
      return;
    }
    silentRoundsRef.current = 0;
    setScreen('home');
    await sendMessage(text);
  }, [sendMessage, showToast, stopVoiceLoop]);

  const toggleVoiceLoop = useCallback(() => {
    if (micLoopRef.current) {
      stopVoiceLoop();
      return;
    }
    if (!settingsRef.current.apiKey.trim()) {
      setScreen('home');
      showToast('warn', 'Add your Gemini API key in Settings first.');
      return;
    }
    micLoopRef.current = true;
    setMicLoop(true);
    silentRoundsRef.current = 0;
    stopSpeaking();
    setSpeaking(false);
    setChatError('');
    setScreen('home');
    // Free the microphone from the wake word listener while the loop runs.
    if (settingsRef.current.wakeWord) {
      void window.aira.wake.set(false).catch(() => undefined);
    }
    window.setTimeout(() => loopListenRef.current(), 100);
  }, [showToast, stopVoiceLoop]);

  loopListenRef.current = () => {
    void loopListen();
  };
  loopStopRef.current = stopVoiceLoop;

  // Turn the loop off when the window is minimised or hidden.
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && micLoopRef.current) {
        loopStopRef.current('Voice loop stopped because the window is hidden.');
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // ---- wake word heard: open the window, then listen for the question ----
  useEffect(() => {
    if (!window.aira?.wake) return;
    return window.aira.wake.onDetected((e) => {
      const heard = (e?.text || '').trim();
      stopSpeaking();
      setSpeaking(false);
      setScreen('home');
      if (!settingsRef.current.apiKey.trim()) {
        showToast(
          'warn',
          'Heard "' + (heard || 'hey aira') + '". Add your Gemini API key in Settings to chat.',
        );
        if (settingsRef.current.wakeWord) {
          void window.aira.wake.set(true).then((s) => setWakeState(s)).catch(() => undefined);
        }
        return;
      }
      showToast('info', 'Heard "' + (heard || 'hey aira') + '". Listening for your question...');
      window.setTimeout(() => {
        void handleListen('home');
      }, 350);
    });
  }, [handleListen, showToast]);

  // ---- floating bubble clicked: open the dashboard and listen ----
  useEffect(() => {
    if (!window.aira?.win?.onListen) return;
    return window.aira.win.onListen(() => {
      setScreen('home');
      if (!settingsRef.current.apiKey.trim()) {
        showToast('warn', 'Add your Gemini API key in Settings to chat.');
        return;
      }
      void handleListen('home');
    });
  }, [handleListen, showToast]);

  // ---- quick prompts ----
  const handlePrompt = useCallback(
    (text: string) => {
      setDraft('');
      setActiveSkill(null);
      setScreen('home');
      void sendMessage(text);
    },
    [sendMessage],
  );

  const navigate = useCallback((next: Screen) => {
    setScreen(next);
    if (next !== 'home') {
      if (micLoopRef.current) stopVoiceLoop();
      stopSpeaking();
      setSpeaking(false);
    }
  }, [stopVoiceLoop]);

  // ---- updates ----
  const updateVersion = updateInfo.version || '';
  const showUpdateBar =
    !!updateVersion &&
    (updateInfo.status === 'available' ||
      updateInfo.status === 'downloading' ||
      updateInfo.status === 'downloaded') &&
    settings.dismissedUpdateVersion !== updateVersion;

  const dismissUpdate = useCallback(() => {
    if (updateVersion) void updateSettings({ dismissedUpdateVersion: updateVersion });
  }, [updateVersion, updateSettings]);

  const updateNow = useCallback(() => {
    void window.aira.update
      .download()
      .then((s) => setUpdateInfo(s))
      .catch(() => undefined);
  }, []);

  const checkUpdates = useCallback(async () => {
    try {
      const s = await window.aira.update.check();
      setUpdateInfo(s);
    } catch {
      // quiet: update errors never interrupt the app
    }
  }, []);

  const hasKey = settings.apiKey.trim().length > 0;
  const avatarState: AvatarState = listening
    ? 'listening'
    : streaming
      ? 'thinking'
      : speaking
        ? 'speaking'
        : 'idle';
  const showNameCard =
    ready && screen === 'home' && !settings.ownerName.trim() && !settings.ownerNamePromptDone;

  const saveNameCard = () => {
    void updateSettings({
      ownerName: nameDraft.trim(),
      ownerNamePromptDone: true,
    });
  };

  return (
    <div className="app app-shell">
      <TopBar
        version={appInfo?.version ?? '0.5.2'}
        screen={screen}
        onHome={() => navigate('home')}
        theme={settings.theme}
        onToggleTheme={() => void updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })}
        floating={settings.floating}
        onToggleFloating={() => void updateSettings({ floating: !settings.floating })}
        awareness={settings.awareness}
        onToggleAwareness={() => void updateSettings({ awareness: !settings.awareness })}
        speakReplies={settings.speakReplies}
        onToggleSpeak={() => {
          if (settings.speakReplies) stopSpeaking();
          void updateSettings({ speakReplies: !settings.speakReplies });
        }}
        wake={wakeState}
      />

      <div className="app-body">
        {showUpdateBar && (
          <UpdateBar
            version={updateVersion}
            changes={
              updateInfo.changes && updateInfo.changes.length > 0
                ? updateInfo.changes
                : getChangesForVersion(updateVersion)
            }
            status={updateInfo.status}
            percent={updateInfo.percent ?? 0}
            onUpdateNow={updateNow}
            onDismiss={dismissUpdate}
          />
        )}

        {showNameCard && (
          <div className="name-card" role="region" aria-label="Your name">
            <span className="name-card-title">What should Aira call you?</span>
            <input
              className="name-card-input"
              placeholder="Your name"
              value={nameDraft}
              maxLength={60}
              onChange={(e) => setNameDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') saveNameCard();
              }}
            />
            <button
              type="button"
              className="btn primary small-btn"
              onClick={saveNameCard}
              disabled={!nameDraft.trim()}
            >
              Save
            </button>
            <button
              type="button"
              className="btn ghost small-btn"
              onClick={() => void updateSettings({ ownerNamePromptDone: true })}
            >
              Skip
            </button>
          </div>
        )}

        {screen === 'home' && (
          <Dashboard
            settings={settings}
            memories={memories}
            avatarState={avatarState}
            messages={messages}
            streaming={streaming}
            streamingId={streamingId}
            error={chatError}
            draft={draft}
            setDraft={setDraft}
            hasKey={hasKey}
            listening={listening || micLoop}
            activeSkill={activeSkill}
            onSelectSkill={(id) => setActiveSkill(id)}
            onClearSkill={() => setActiveSkill(null)}
            onNewChat={newChat}
            onOpenChats={() => setScreen('chats')}
            onSend={(text) => void sendMessage(text)}
            onStop={stopStreaming}
            onClear={clearHistory}
            onCopy={(text) => void copyText(text)}
            onListen={toggleVoiceLoop}
            onGoSettings={() => setScreen('settings')}
            onPrompt={handlePrompt}
            onNavigate={navigate}
            onAddMemory={addMemory}
            onRemoveMemory={removeMemory}
          />
        )}

        {screen !== 'home' && (
          <div className="screen-area">
            {screen === 'chats' && (
              <Chats
                chats={chats}
                activeId={activeChatId}
                onOpen={openChat}
                onDelete={deleteChat}
                onNew={newChat}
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
            {screen === 'skills' && (
              <Skills onOpenSkill={openQuickSkill} />
            )}
            {screen === 'character' && <Character settings={settings} onSave={updateSettings} />}
            {screen === 'settings' && (
              <SettingsScreen
                settings={settings}
                onSave={updateSettings}
                wake={wakeState}
                tts={ttsInfo}
              />
            )}
            {screen === 'about' && (
              <About
                info={appInfo}
                tts={ttsInfo}
                hasWebSpeech={hasWebSpeech()}
                update={updateInfo}
                onCheckUpdates={() => void checkUpdates()}
              />
            )}
          </div>
        )}
      </div>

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
