import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron';
import type {
  AiraApi,
  ChatChunkEvent,
  ChatDoneEvent,
  ChatErrorEvent,
  ChatSendPayload,
  ModelId,
  Settings,
  UpdateState,
  WakeDetectedEvent,
  WakeState,
} from '../shared/types';

function subscribe<T>(channel: string, cb: (e: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, data: T) => cb(data);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api: AiraApi = {
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    save: (settings: Settings) => ipcRenderer.invoke('settings:save', settings),
    onChanged: (cb: (s: Settings) => void) => subscribe('settings:changed', cb),
  },
  memory: {
    list: () => ipcRenderer.invoke('memory:list'),
    add: (text: string) => ipcRenderer.invoke('memory:add', text),
    update: (id: string, text: string) => ipcRenderer.invoke('memory:update', id, text),
    remove: (id: string) => ipcRenderer.invoke('memory:remove', id),
  },
  chat: {
    send: (payload: ChatSendPayload) => ipcRenderer.invoke('chat:send', payload),
    stop: (id: string) => ipcRenderer.invoke('chat:stop', id),
    onChunk: (cb: (e: ChatChunkEvent) => void) => subscribe('chat:chunk', cb),
    onDone: (cb: (e: ChatDoneEvent) => void) => subscribe('chat:done', cb),
    onError: (cb: (e: ChatErrorEvent) => void) => subscribe('chat:error', cb),
  },
  voice: {
    ttsInfo: () => ipcRenderer.invoke('voice:tts-info'),
    speak: (text: string) => ipcRenderer.invoke('voice:speak', text),
    stop: () => ipcRenderer.invoke('voice:stop'),
    sttAvailable: () => ipcRenderer.invoke('voice:stt-available'),
    sttListen: () => ipcRenderer.invoke('voice:stt-listen'),
  },
  testKey: (apiKey: string, model: ModelId) =>
    ipcRenderer.invoke('gemini:test', apiKey, model),
  listModels: (apiKey: string) => ipcRenderer.invoke('gemini:list-models', apiKey),
  wake: {
    state: () => ipcRenderer.invoke('wake:state'),
    set: (enabled: boolean) => ipcRenderer.invoke('wake:set', enabled),
    onState: (cb: (s: WakeState) => void) => subscribe('wake:state', cb),
    onDetected: (cb: (e: WakeDetectedEvent) => void) => subscribe('wake:detected', cb),
  },
  update: {
    state: () => ipcRenderer.invoke('update:state'),
    check: () => ipcRenderer.invoke('update:check'),
    download: () => ipcRenderer.invoke('update:download'),
    onState: (cb: (s: UpdateState) => void) => subscribe('update:state', cb),
  },
  win: {
    minimize: () => ipcRenderer.invoke('win:minimize'),
    toggleMaximize: () => ipcRenderer.invoke('win:toggle-maximize'),
    close: () => ipcRenderer.invoke('win:close'),
    showAndListen: () => ipcRenderer.invoke('win:show-and-listen'),
    onListen: (cb: () => void) => subscribe<void>('floating:listen', () => cb()),
  },
  app: {
    info: () => ipcRenderer.invoke('app:info'),
  },
};

contextBridge.exposeInMainWorld('aira', api);
