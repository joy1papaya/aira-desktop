import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { autoUpdater } from 'electron-updater';
import { getChangesForVersion } from '../shared/changelog';
import { UpdateState } from '../shared/types';

// Auto update through electron-updater with the GitHub release feed.
// All failures are quiet: they go to logs/update.log, never to a crash.

let state: UpdateState = { status: 'idle', currentVersion: '' };
let emit: (s: UpdateState) => void = () => {};
let manual = false;

function log(message: string): void {
  try {
    const dir = path.join(app.getPath('userData'), 'logs');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'update.log');
    fs.appendFileSync(file, new Date().toISOString() + ' ' + message + '\n', 'utf8');
  } catch {
    // ignore log errors
  }
}

function setState(patch: Partial<UpdateState>): void {
  state = { ...state, ...patch };
  emit({ ...state });
}

function errText(err: unknown): string {
  let text = '';
  if (err && typeof err === 'object' && 'message' in err) {
    text = String((err as { message?: unknown }).message || '');
  } else {
    text = String(err || '');
  }
  // Keep the log small and quiet: first line only.
  const firstLine = text.split(/\r?\n/)[0] || '';
  return firstLine.replace(/\s+/g, ' ').trim().slice(0, 240);
}

function notesFromRelease(version: string, releaseNotes: unknown): string[] {
  let text = '';
  if (typeof releaseNotes === 'string') {
    text = releaseNotes;
  } else if (Array.isArray(releaseNotes)) {
    for (const item of releaseNotes) {
      if (!item || typeof item !== 'object') continue;
      const entry = item as { version?: string; note?: string };
      const v = String(entry.version || '').replace(/^v/i, '');
      if (typeof entry.note === 'string' && (v === version || releaseNotes.length === 1)) {
        text = entry.note;
      }
    }
  }
  const lines = text
    .replace(/<[^>]+>/g, '\n')
    .split(/\r?\n/)
    .map((l) => l.replace(/^[\s*\-•]+/, '').trim())
    .filter((l) => l.length > 0 && !/^release\s+v/i.test(l) && !/^#{1,6}\s*$/.test(l));
  return lines.slice(0, 4);
}

function changesFor(version: string, releaseNotes: unknown): string[] {
  const bundled = getChangesForVersion(version);
  const known = bundled[0] !== 'Bug fixes and improvements.';
  if (known) return bundled;
  const fromRelease = notesFromRelease(version, releaseNotes);
  return fromRelease.length > 0 ? fromRelease : bundled;
}

export function getUpdateState(): UpdateState {
  return { ...state };
}

export function initUpdater(stateCb: (s: UpdateState) => void): void {
  emit = stateCb;
  state = { status: 'idle', currentVersion: app.getVersion() };

  try {
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.disableWebInstaller = true;
  } catch (err) {
    log('setup warning: ' + errText(err));
  }
  try {
    (autoUpdater as unknown as { logger: unknown }).logger = null;
  } catch {
    // ignore
  }

  autoUpdater.on('checking-for-update', () => {
    setState({ status: 'checking' });
  });

  autoUpdater.on('update-available', (info) => {
    const version = String(info?.version || '').replace(/^v/i, '');
    log('update available: ' + version);
    const wasManual = manual;
    manual = false;
    setState({
      status: 'available',
      version,
      changes: changesFor(version, info?.releaseNotes),
      message: wasManual ? 'Aira ' + version + ' is available.' : undefined,
    });
  });

  autoUpdater.on('update-not-available', () => {
    log('no update available, current ' + state.currentVersion);
    manual = false;
    setState({
      status: 'not-available',
      version: undefined,
      changes: undefined,
      percent: undefined,
      message: 'Aira is up to date (' + state.currentVersion + ').',
    });
  });

  autoUpdater.on('download-progress', (progress) => {
    const pct = Math.max(0, Math.min(100, Math.round(Number(progress?.percent) || 0)));
    setState({ status: 'downloading', percent: pct });
  });

  autoUpdater.on('update-downloaded', (info) => {
    const version = String(info?.version || state.version || '').replace(/^v/i, '');
    log('update downloaded: ' + version);
    setState({
      status: 'downloaded',
      version,
      percent: 100,
      message: 'Update downloaded. Aira will restart and install it.',
    });
    setTimeout(() => {
      try {
        autoUpdater.quitAndInstall();
      } catch (err) {
        log('install failed: ' + errText(err));
      }
    }, 900);
  });

  autoUpdater.on('error', (err) => {
    log('error: ' + errText(err));
    const wasManual = manual;
    manual = false;
    if (state.status === 'downloading') {
      setState({
        status: 'available',
        percent: undefined,
        message: 'Could not download the update. Try again later.',
      });
      return;
    }
    if (state.status === 'available' || state.status === 'downloaded') return;
    setState({
      status: 'error',
      message: wasManual
        ? 'Could not check for updates. Check your internet connection and try again.'
        : undefined,
    });
  });
}

export async function checkForUpdates(byUser: boolean): Promise<UpdateState> {
  if (byUser) manual = true;
  if (!app.isPackaged) {
    log('skip update check: app is not installed (dev mode)');
    if (byUser) {
      manual = false;
      setState({
        status: 'idle',
        message: 'Updates work only in the installed app.',
      });
    }
    return getUpdateState();
  }
  if (state.status === 'downloading' || state.status === 'downloaded') return getUpdateState();
  if (byUser) setState({ status: 'checking', message: undefined });
  try {
    log('checking for updates, current ' + state.currentVersion);
    await autoUpdater.checkForUpdates();
  } catch (err) {
    log('check failed: ' + errText(err));
    const wasManual = manual;
    manual = false;
    setState({
      status: 'error',
      message: wasManual
        ? 'Could not check for updates. Check your internet connection and try again.'
        : undefined,
    });
  }
  return getUpdateState();
}

export async function downloadUpdate(): Promise<UpdateState> {
  try {
    if (state.status === 'downloaded') {
      autoUpdater.quitAndInstall();
      return getUpdateState();
    }
    if (state.status === 'downloading') return getUpdateState();
    if (state.status !== 'available') return getUpdateState();
    log('downloading update ' + (state.version || ''));
    setState({ status: 'downloading', percent: 0 });
    await autoUpdater.downloadUpdate();
  } catch (err) {
    log('download failed: ' + errText(err));
    setState({
      status: 'available',
      percent: undefined,
      message: 'Could not download the update. Try again later.',
    });
  }
  return getUpdateState();
}
