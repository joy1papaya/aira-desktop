export type Role = 'user' | 'assistant';

export interface ChatMessage {
  id: string;
  role: Role;
  content: string;
  createdAt: number;
}

export interface MemoryNote {
  id: string;
  text: string;
  createdAt: number;
  updatedAt: number;
}

export type Language = 'hinglish' | 'hindi' | 'english';
export type Theme = 'dark' | 'light';
export type CharacterLook = 'long' | 'bob' | 'veil';
export type GlowColor = 'cyan' | 'ice' | 'emerald' | 'violet';
export type Personality = 'friendly' | 'professional' | 'funny' | 'caring';

export interface SkillsState {
  time: boolean;
  date: boolean;
  calculate: boolean;
  openSite: boolean;
  remember: boolean;
  openApps: boolean;
  reminder: boolean;
  search: boolean;
}

export const DEFAULT_SKILLS: SkillsState = {
  time: true,
  date: true,
  calculate: true,
  openSite: true,
  remember: true,
  openApps: true,
  reminder: true,
  search: true,
};

export const GLOW_COLORS: Record<GlowColor, string> = {
  cyan: '#2de2e6',
  ice: '#9be7ff',
  emerald: '#34d399',
  violet: '#a78bfa',
};
export type ModelId = string;

export interface GeminiModel {
  id: string;
  displayName: string;
}

export interface ListModelsResult {
  ok: boolean;
  models: GeminiModel[];
  message?: string;
}

export interface Settings {
  apiKey: string;
  model: ModelId;
  language: Language;
  speakReplies: boolean;
  theme: Theme;
  wakeWord: boolean;
  dismissedUpdateVersion: string;
  floating: boolean;
  awareness: boolean;
  character: CharacterLook;
  glowColor: GlowColor;
  glowStrength: number;
  skills: SkillsState;
  personality: Personality;
  ownerName: string;
  ownerNamePromptDone: boolean;
  voiceName: string;
  speechRate: number;
}

export const DEFAULT_SETTINGS: Settings = {
  apiKey: '',
  model: 'gemini-3.5-flash-lite',
  language: 'hinglish',
  speakReplies: false,
  theme: 'dark',
  wakeWord: false,
  dismissedUpdateVersion: '',
  floating: false,
  awareness: true,
  character: 'long',
  glowColor: 'cyan',
  glowStrength: 60,
  skills: DEFAULT_SKILLS,
  personality: 'friendly',
  ownerName: '',
  ownerNamePromptDone: false,
  voiceName: '',
  speechRate: 0,
};

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'downloading'
  | 'downloaded'
  | 'error';

export interface UpdateState {
  status: UpdateStatus;
  currentVersion: string;
  version?: string;
  changes?: string[];
  percent?: number;
  message?: string;
}

export interface WakeState {
  enabled: boolean;
  active: boolean;
  error?: string;
}

export interface WakeDetectedEvent {
  text: string;
}

export interface TestKeyResult {
  ok: boolean;
  message: string;
}

export interface SttResult {
  ok: boolean;
  text?: string;
  error?: string;
}

export interface SpeakResult {
  ok: boolean;
  error?: string;
}

export interface TtsInfo {
  available: boolean;
  voices: string[];
  error?: string;
}

export interface AppInfo {
  name: string;
  version: string;
  electron: string;
  chrome: string;
  node: string;
  platform: string;
  userDataPath: string;
}

export interface ChatSendPayload {
  id: string;
  messages: { role: Role; content: string }[];
  skill?: string;
}

export interface ChatChunkEvent {
  id: string;
  text: string;
}

export interface ChatDoneEvent {
  id: string;
  aborted: boolean;
}

export interface ChatErrorEvent {
  id: string;
  message: string;
}

export interface AiraApi {
  settings: {
    get(): Promise<Settings>;
    save(settings: Settings): Promise<Settings>;
    onChanged(cb: (s: Settings) => void): () => void;
  };
  memory: {
    list(): Promise<MemoryNote[]>;
    add(text: string): Promise<MemoryNote[]>;
    update(id: string, text: string): Promise<MemoryNote[]>;
    remove(id: string): Promise<MemoryNote[]>;
  };
  chat: {
    send(payload: ChatSendPayload): Promise<void>;
    stop(id: string): Promise<void>;
    onChunk(cb: (e: ChatChunkEvent) => void): () => void;
    onDone(cb: (e: ChatDoneEvent) => void): () => void;
    onError(cb: (e: ChatErrorEvent) => void): () => void;
  };
  voice: {
    ttsInfo(): Promise<TtsInfo>;
    speak(text: string): Promise<SpeakResult>;
    stop(): Promise<void>;
    sttAvailable(): Promise<{ available: boolean; reason?: string }>;
    sttListen(): Promise<SttResult>;
  };
  testKey(apiKey: string, model: ModelId): Promise<TestKeyResult>;
  listModels(apiKey: string): Promise<ListModelsResult>;
  wake: {
    state(): Promise<WakeState>;
    set(enabled: boolean): Promise<WakeState>;
    onState(cb: (s: WakeState) => void): () => void;
    onDetected(cb: (e: WakeDetectedEvent) => void): () => void;
  };
  update: {
    state(): Promise<UpdateState>;
    check(): Promise<UpdateState>;
    download(): Promise<UpdateState>;
    onState(cb: (s: UpdateState) => void): () => void;
  };
  win: {
    minimize(): Promise<void>;
    toggleMaximize(): Promise<void>;
    close(): Promise<void>;
    showAndListen(): Promise<void>;
    onListen(cb: () => void): () => void;
  };
  app: {
    info(): Promise<AppInfo>;
  };
}
