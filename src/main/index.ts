import { app, BrowserWindow, ipcMain, Menu, nativeImage, shell, Tray } from 'electron';
import path from 'node:path';
import {
  AppInfo,
  ChatSendPayload,
  ModelId,
  Settings,
  UpdateState,
  WakeState,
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
import { getWakeState, initWake, startWake, stopWake } from './wake';
import { makeTrayIconPng } from './icon';
import { checkForUpdates, downloadUpdate, getUpdateState, initUpdater } from './updater';

const APP_NAME = 'Aira Desktop';
const isDev = !!process.env.VITE_DEV_SERVER_URL;

app.setName(APP_NAME);

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
const controllers = new Map<string, AbortController>();

function resolveRendererFile(): string {
  // In the packaged app the compiled main file sits in app.asar/dist-electron/main/.
  return path.join(__dirname, '..', '..', 'dist-renderer', 'index.html');
}

function createWindow(): void {
  const icon = nativeImage.createFromBuffer(makeTrayIconPng(64));
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 900,
    minHeight: 620,
    title: APP_NAME,
    icon,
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

  mainWindow.on('show', () => updateTrayMenu());
  mainWindow.on('hide', () => updateTrayMenu());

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

function showWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function toggleWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isVisible()) mainWindow.hide();
  else showWindow();
  updateTrayMenu();
}

function createTray(): void {
  if (tray) return;
  try {
    const image = nativeImage.createFromBuffer(makeTrayIconPng(32));
    tray = new Tray(image);
    tray.setToolTip(APP_NAME);
    tray.on('click', () => toggleWindow());
    tray.on('double-click', () => showWindow());
    updateTrayMenu();
  } catch {
    // Tray is a convenience. The app keeps working without it.
    tray = null;
  }
}

function updateTrayMenu(): void {
  if (!tray) return;
  const wakeOn = loadSettings().wakeWord;
  const visible = !!mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible();
  const menu = Menu.buildFromTemplate([
    { label: visible ? 'Hide Aira' : 'Show Aira', click: () => toggleWindow() },
    { type: 'separator' },
    {
      label: "Listen for 'hey aira'",
      type: 'checkbox',
      checked: wakeOn,
      click: (item) => {
        const saved = saveSettings({ wakeWord: item.checked });
        if (saved.wakeWord) startWake();
        else stopWake(false);
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('settings:changed', saved);
        }
        updateTrayMenu();
      },
    },
    { type: 'separator' },
    {
      label: 'Quit Aira',
      click: () => {
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

function onWakeDetected(text: string): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  // Bring the window to the front, even when it was hidden in the tray.
  mainWindow.setAlwaysOnTop(true);
  mainWindow.show();
  mainWindow.focus();
  mainWindow.setAlwaysOnTop(false);
  updateTrayMenu();
  if (!mainWindow.webContents.isDestroyed()) {
    mainWindow.webContents.send('wake:detected', { text });
  }
}

function registerIpc(): void {
  ipcMain.handle('settings:get', () => loadSettings());
  ipcMain.handle('settings:save', (_e, next: Partial<Settings>) => {
    const prev = loadSettings();
    const saved = saveSettings(next || {});
    if (saved.wakeWord !== prev.wakeWord) {
      if (saved.wakeWord) startWake();
      else stopWake(false);
    }
    updateTrayMenu();
    return saved;
  });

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

  ipcMain.handle('update:state', () => getUpdateState());
  ipcMain.handle('update:check', () => checkForUpdates(true));
  ipcMain.handle('update:download', () => downloadUpdate());

  ipcMain.handle('wake:state', () => getWakeState());
  ipcMain.handle('wake:set', (_e, enabled: boolean): WakeState => {
    if (enabled) return startWake();
    return stopWake(false);
  });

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
    showWindow();
  });

  app.whenReady().then(() => {
    initWake({
      onState: (s) => {
        updateTrayMenu();
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('wake:state', s);
        }
      },
      onDetect: (text) => onWakeDetected(text),
    });
    initUpdater((s: UpdateState) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('update:state', s);
      }
    });
    registerIpc();
    createWindow();
    createTray();
    if (loadSettings().wakeWord) {
      startWake();
    }
    // Quiet background check a few seconds after start. Errors only go to logs/update.log.
    setTimeout(() => {
      void checkForUpdates(false);
    }, 5000);
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('before-quit', () => {
    stopWake(false);
  });

  app.on('window-all-closed', () => {
    stopSpeaking();
    stopWake(false);
    app.quit();
  });
}
