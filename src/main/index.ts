import { app, BrowserWindow, ipcMain, shell } from 'electron';
import path from 'node:path';
import {
  AppInfo,
  ChatSendPayload,
  ModelId,
  Settings,
} from '../shared/types';
import {
  addMemory,
  listMemories,
  loadSettings,
  removeMemory,
  saveSettings,
  updateMemory,
} from './store';
import { listGeminiModels, streamGeminiChat, testGeminiKey } from './gemini';
import {
  getSttInfo,
  getTtsInfo,
  listenWindows,
  speakText,
  stopSpeaking,
} from './voice';

const APP_NAME = 'Aira Desktop';
const isDev = !!process.env.VITE_DEV_SERVER_URL;

app.setName(APP_NAME);

let mainWindow: BrowserWindow | null = null;
const controllers = new Map<string, AbortController>();

function resolveRendererFile(): string {
  // In the packaged app the compiled main file sits in app.asar/dist-electron/main/.
  return path.join(__dirname, '..', '..', 'dist-renderer', 'index.html');
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 900,
    minHeight: 620,
    title: APP_NAME,
    backgroundColor: '#0b1220',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });

  if (isDev) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL as string);
  } else {
    mainWindow.loadFile(resolveRendererFile());
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
    stopSpeaking();
    for (const c of controllers.values()) {
      try {
        c.abort();
      } catch {
        // ignore
      }
    }
    controllers.clear();
  });
}

function registerIpc(): void {
  ipcMain.handle('settings:get', () => loadSettings());
  ipcMain.handle('settings:save', (_e, next: Partial<Settings>) => saveSettings(next || {}));

  ipcMain.handle('memory:list', () => listMemories());
  ipcMain.handle('memory:add', (_e, text: string) => addMemory(String(text || '')));
  ipcMain.handle('memory:update', (_e, id: string, text: string) =>
    updateMemory(String(id || ''), String(text || '')),
  );
  ipcMain.handle('memory:remove', (_e, id: string) => removeMemory(String(id || '')));

  ipcMain.handle('gemini:test', (_e, apiKey: string, model: ModelId) =>
    testGeminiKey(String(apiKey || ''), model),
  );

  ipcMain.handle('gemini:list-models', (_e, apiKey: string) =>
    listGeminiModels(String(apiKey || '')),
  );

  ipcMain.handle('chat:send', (event, payload: ChatSendPayload) => {
    if (!payload || typeof payload.id !== 'string') return;
    const ctx = {
      settings: loadSettings(),
      memories: listMemories(),
      controllers,
    };
    void streamGeminiChat(event.sender, payload, ctx);
  });

  ipcMain.handle('chat:stop', (_e, id: string) => {
    const c = controllers.get(String(id || ''));
    if (c) c.abort();
  });

  ipcMain.handle('voice:tts-info', () => getTtsInfo());
  ipcMain.handle('voice:speak', (_e, text: string) => speakText(String(text || '')));
  ipcMain.handle('voice:stop', () => stopSpeaking());
  ipcMain.handle('voice:stt-available', () => getSttInfo());
  ipcMain.handle('voice:stt-listen', () => listenWindows());

  ipcMain.handle('app:info', (): AppInfo => ({
    name: APP_NAME,
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    platform: process.platform + ' ' + process.arch,
    userDataPath: app.getPath('userData'),
  }));
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    registerIpc();
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    stopSpeaking();
    app.quit();
  });
}
