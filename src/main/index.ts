import {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  screen,
  shell,
  Tray,
} from 'electron';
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
import { runLocalSkill } from './skills';
import { openApp as runOpenApp, warmAppIndex } from './app-index';

const APP_NAME = 'Aira Desktop';
const isDev = !!process.env.VITE_DEV_SERVER_URL;

app.setName(APP_NAME);

let mainWindow: BrowserWindow | null = null;
let floatingWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
const controllers = new Map<string, AbortController>();

function resolveRendererFile(): string {
  // In the packaged app the compiled main file sits in app.asar/dist-electron/main/.
  return path.join(__dirname, '..', '..', 'dist-renderer', 'index.html');
}

function createWindow(): void {
  const icon = nativeImage.createFromBuffer(makeTrayIconPng(64));
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 1060,
    minHeight: 680,
    title: APP_NAME,
    icon,
    frame: false,
    backgroundColor: '#050b12',
    show: false,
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
    if (url.startsWith('https://') || url.startsWith('http://')) shell.openExternal(url);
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
    if (floatingWindow && !floatingWindow.isDestroyed()) {
      floatingWindow.close();
    }
  });
}

// ---------- Floating mini bubble (always on top) ----------

function createFloatingWindow(): void {
  if (floatingWindow && !floatingWindow.isDestroyed()) return;
  try {
    const work = screen.getPrimaryDisplay().workArea;
    const width = 140;
    const height = 168;
    floatingWindow = new BrowserWindow({
      width,
      height,
      x: work.x + work.width - width - 24,
      y: work.y + work.height - height - 24,
      frame: false,
      transparent: true,
      resizable: false,
      movable: true,
      alwaysOnTop: true,
      skipTaskbar: true,
      hasShadow: false,
      show: false,
      backgroundColor: '#00000000',
      title: 'Aira Floating',
      webPreferences: {
        preload: path.join(__dirname, '..', 'preload', 'index.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
      },
    });
    floatingWindow.setAlwaysOnTop(true, 'floating');
    floatingWindow.once('ready-to-show', () => floatingWindow?.showInactive());
    floatingWindow.on('closed', () => {
      floatingWindow = null;
    });
    floatingWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    if (isDev) {
      floatingWindow.loadURL((process.env.VITE_DEV_SERVER_URL as string) + '?floating=1');
    } else {
      floatingWindow.loadFile(resolveRendererFile(), { query: { floating: '1' } });
    }
  } catch {
    floatingWindow = null;
  }
}

function updateFloatingWindow(enabled: boolean): void {
  if (enabled) createFloatingWindow();
  else if (floatingWindow && !floatingWindow.isDestroyed()) floatingWindow.close();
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
  const settings = loadSettings();
  const visible = !!mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible();
  const menu = Menu.buildFromTemplate([
    { label: visible ? 'Hide Aira' : 'Show Aira', click: () => toggleWindow() },
    { type: 'separator' },
    {
      label: "Listen for 'hey aira'",
      type: 'checkbox',
      checked: settings.wakeWord,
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
    {
      label: 'Floating bubble',
      type: 'checkbox',
      checked: settings.floating,
      click: (item) => {
        const saved = saveSettings({ floating: item.checked });
        updateFloatingWindow(saved.floating);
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

function scheduleReminder(
  ms: number,
  text: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    if (!Notification.isSupported()) {
      return Promise.resolve({ ok: false, error: 'Windows notifications are not available on this PC.' });
    }
    const delay = Math.max(1000, Math.min(ms, 24 * 60 * 60 * 1000));
    setTimeout(() => {
      try {
        const icon = nativeImage.createFromBuffer(makeTrayIconPng(64));
        new Notification({ title: 'Aira Reminder', body: text, icon }).show();
      } catch {
        // ignore notification errors
      }
    }, delay);
    return Promise.resolve({ ok: true });
  } catch (err) {
    return Promise.resolve({ ok: false, error: (err as Error).message });
  }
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
    if (saved.floating !== prev.floating) {
      updateFloatingWindow(saved.floating);
    }
    updateTrayMenu();
    return saved;
  });

  ipcMain.handle('win:minimize', () => {
    mainWindow?.minimize();
  });
  ipcMain.handle('win:toggle-maximize', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.handle('win:close', () => {
    mainWindow?.close();
  });
  ipcMain.handle('win:show-and-listen', () => {
    showWindow();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('floating:listen');
    }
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

  ipcMain.handle('chat:send', async (event, payload: ChatSendPayload) => {
    if (!payload || typeof payload.id !== 'string') return;
    const settings = loadSettings();
    const memories = listMemories();

    // Local skills run on this PC before Gemini is asked.
    const userMessages = (payload.messages || []).filter(
      (m) => m && m.role === 'user' && typeof m.content === 'string',
    );
    const last = userMessages[userMessages.length - 1];
    const previousUser = userMessages.length > 1 ? userMessages[userMessages.length - 2] : null;
    if (last) {
      try {
        const reply = await runLocalSkill(
          last.content,
          settings,
          {
          openUrl: (url) => {
            void shell.openExternal(url);
          },
          openAppRequest: (req) =>
            runOpenApp(req, { openExternal: (url) => void shell.openExternal(url) }),
          setSpeakReplies: (on) => {
            const saved = saveSettings({ speakReplies: on });
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send('settings:changed', saved);
            }
          },
          addMemory: (text) => {
            addMemory(text);
          },
          setOwnerName: (name) => {
            const saved = saveSettings({ ownerName: name, ownerNamePromptDone: true });
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send('settings:changed', saved);
            }
          },
          scheduleReminder: (ms, text) => scheduleReminder(ms, text),
          },
          previousUser ? previousUser.content : undefined,
        );
        if (reply) {
          if (!event.sender.isDestroyed()) {
            event.sender.send('chat:chunk', { id: payload.id, text: reply });
            event.sender.send('chat:done', { id: payload.id, aborted: false });
          }
          return;
        }
      } catch {
        // A skill failure must never block the chat. Fall through to Gemini.
      }
    }

    const ctx = {
      settings,
      memories,
      controllers,
    };
    void streamGeminiChat(event.sender, payload, ctx);
  });

  ipcMain.handle('chat:stop', (_e, id: string) => {
    const c = controllers.get(String(id || ''));
    if (c) c.abort();
  });

  ipcMain.handle('voice:tts-info', () => getTtsInfo());
  ipcMain.handle('voice:speak', (_e, text: string) => {
    const s = loadSettings();
    return speakText(String(text || ''), { voice: s.voiceName, rate: s.speechRate });
  });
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
    // Build the installed-app index in the background so the first open_app call is fast.
    warmAppIndex();
    createTray();
    const startSettings = loadSettings();
    if (startSettings.wakeWord) {
      startWake();
    }
    if (startSettings.floating) {
      setTimeout(() => updateFloatingWindow(true), 1200);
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
