import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Opens real apps and websites on Windows for the "open ..." local skill.
// This module uses only Node built-ins so it can be tested outside Electron.

export type BrowserKey = 'chrome' | 'edge' | 'firefox' | 'brave';
export type AppKey =
  | BrowserKey
  | 'vscode'
  | 'notepad'
  | 'calculator'
  | 'explorer'
  | 'settings'
  | 'youtube';

export interface AppOpenRequest {
  app: AppKey;
  browser?: BrowserKey | null;
}

export interface AppOpenResult {
  ok: boolean;
  message: string;
}

interface AppEntry {
  label: string;
  // Process names (lower case, without .exe) that mean the app is open.
  processNames: string[];
  // Full paths of the executable to try, in order.
  exeCandidates?: string[];
  // Command used with "cmd /c start" when no known executable path exists.
  startCommand?: string;
  // Command spawned directly (system tools).
  directExe?: string;
  directArgs?: string[];
  // Website used when the app is not installed or for website-only targets.
  url?: string;
  websiteOnly?: boolean;
  // Browser name to show in messages.
  browserLabel?: string;
}

const PF = process.env.ProgramFiles || 'C:\\Program Files';
const PF86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
const LOCAL = process.env.LOCALAPPDATA || '';

export const APPS: Record<AppKey, AppEntry> = {
  chrome: {
    label: 'Chrome',
    processNames: ['chrome'],
    exeCandidates: [
      path.join(PF, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(PF86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(LOCAL, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    ],
    startCommand: 'chrome',
    url: 'https://www.google.com/chrome/',
    browserLabel: 'Chrome',
  },
  edge: {
    label: 'Edge',
    processNames: ['msedge'],
    exeCandidates: [
      path.join(PF86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(PF, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    ],
    startCommand: 'msedge',
    url: 'https://www.microsoft.com/edge',
    browserLabel: 'Edge',
  },
  firefox: {
    label: 'Firefox',
    processNames: ['firefox'],
    exeCandidates: [
      path.join(PF, 'Mozilla Firefox', 'firefox.exe'),
      path.join(PF86, 'Mozilla Firefox', 'firefox.exe'),
    ],
    startCommand: 'firefox',
    url: 'https://www.mozilla.org/firefox/',
    browserLabel: 'Firefox',
  },
  brave: {
    label: 'Brave',
    processNames: ['brave'],
    exeCandidates: [
      path.join(PF, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
      path.join(PF86, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
      path.join(LOCAL, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
    ],
    startCommand: 'brave',
    url: 'https://brave.com/download/',
    browserLabel: 'Brave',
  },
  vscode: {
    label: 'VS Code',
    processNames: ['code'],
    exeCandidates: [
      path.join(LOCAL, 'Programs', 'Microsoft VS Code', 'Code.exe'),
      path.join(PF, 'Microsoft VS Code', 'Code.exe'),
      path.join(PF86, 'Microsoft VS Code', 'Code.exe'),
    ],
    startCommand: 'code',
    url: 'https://code.visualstudio.com/',
  },
  notepad: {
    label: 'Notepad',
    processNames: ['notepad'],
    directExe: 'notepad.exe',
  },
  calculator: {
    label: 'Calculator',
    processNames: ['calculatorapp', 'calculator', 'windowscalculator'],
    directExe: 'calc.exe',
  },
  explorer: {
    label: 'File Explorer',
    processNames: ['explorer'],
    directExe: 'explorer.exe',
  },
  settings: {
    label: 'Windows Settings',
    processNames: ['systemsettings'],
    directExe: 'explorer.exe',
    directArgs: ['ms-settings:'],
  },
  youtube: {
    label: 'YouTube',
    processNames: [],
    url: 'https://www.youtube.com/',
    websiteOnly: true,
  },
};

function writeScript(name: string, content: string): string {
  const dir = path.join(os.tmpdir(), 'aira-apps');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  try {
    const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    if (current !== content) fs.writeFileSync(file, content, 'utf8');
  } catch {
    // ignore write errors; run from temp path
  }
  return file;
}

function runPowerShellFile(file: string, args: string[], timeoutMs: number): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    try {
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file, ...args],
        { windowsHide: true, timeout: timeoutMs },
        (err, stdout, stderr) => {
          const code = err ? (typeof (err as { code?: unknown }).code === 'number' ? ((err as { code: number }).code) : 1) : 0;
          resolve({ code, stdout: String(stdout || ''), stderr: String(stderr || '') });
        },
      );
    } catch (err) {
      resolve({ code: 1, stdout: '', stderr: (err as Error).message });
    }
  });
}

// Find a running app that has a visible main window. If one is found, bring it
// to the front. Output: "NONE" or "FOUND|<focused 0/1>|<pid>|<process>|<title>".
const FIND_SCRIPT = [
  '$ErrorActionPreference = "SilentlyContinue"',
  '$names = @()',
  'foreach ($a in $args) { $names += $a.ToLower() }',
  '$p = Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and ($names -contains $_.ProcessName.ToLower()) } | Select-Object -First 1',
  'if (-not $p) { [Console]::Out.Write("NONE"); exit 0 }',
  '$focused = 0',
  'try {',
  '  $ws = New-Object -ComObject WScript.Shell',
  '  if ($ws.AppActivate($p.Id)) { $focused = 1 }',
  '} catch { }',
  'if ($focused -eq 0) {',
  '  try {',
  '    Add-Type -AssemblyName Microsoft.VisualBasic',
  '    [Microsoft.VisualBasic.Interaction]::AppActivate($p.Id)',
  '    $focused = 1',
  '  } catch { }',
  '}',
  '[Console]::Out.Write("FOUND|" + $focused + "|" + $p.Id + "|" + $p.ProcessName + "|" + $p.MainWindowTitle)',
].join('\n');

export interface RunningResult {
  running: boolean;
  focused: boolean;
  pid?: number;
  process?: string;
  title?: string;
}

// Find a running app with a visible window by process name, and bring it to the front.
export async function findRunningByProcessNames(processNames: string[]): Promise<RunningResult> {
  if (!processNames || processNames.length === 0) return { running: false, focused: false };
  if (process.platform !== 'win32') return { running: false, focused: false };
  const file = writeScript('find-window.ps1', FIND_SCRIPT);
  const res = await runPowerShellFile(file, processNames, 12000);
  const out = res.stdout.trim();
  if (out === 'NONE' || !out) return { running: false, focused: false };
  const parts = out.split('|');
  if (parts[0] !== 'FOUND') return { running: false, focused: false };
  return {
    running: true,
    focused: parts[1] === '1',
    pid: Number(parts[2]) || undefined,
    process: parts[3] || undefined,
    title: parts.slice(4).join('|') || undefined,
  };
}

export async function findRunningApp(key: AppKey): Promise<RunningResult> {
  const entry = APPS[key];
  if (!entry || entry.websiteOnly || entry.processNames.length === 0) {
    return { running: false, focused: false };
  }
  return findRunningByProcessNames(entry.processNames);
}

export function findBrowserExe(browser: BrowserKey): string | null {
  const entry = APPS[browser];
  if (!entry || !entry.exeCandidates) return null;
  for (const p of entry.exeCandidates) {
    try {
      if (p && fs.existsSync(p)) return p;
    } catch {
      // ignore
    }
  }
  return null;
}

export function spawnDetached(exe: string, args: string[]): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (r: { ok: boolean; error?: string }) => {
      if (settled) return;
      settled = true;
      resolve(r);
    };
    try {
      const child = spawn(exe, args, { detached: true, stdio: 'ignore', windowsHide: false });
      child.once('error', (err) => done({ ok: false, error: err.message }));
      child.once('spawn', () => {
        try {
          child.unref();
        } catch {
          // ignore
        }
        done({ ok: true });
      });
    } catch (err) {
      done({ ok: false, error: (err as Error).message });
    }
  });
}

export async function launchApp(key: AppKey, url?: string): Promise<{ ok: boolean; error?: string }> {
  const entry = APPS[key];
  if (!entry) return { ok: false, error: 'Unknown app.' };
  if (process.platform !== 'win32') return { ok: false, error: 'Opening apps is only supported on Windows.' };

  if (entry.exeCandidates) {
    const exe = findBrowserExe(key as BrowserKey) || entry.exeCandidates.find((p) => p && fs.existsSync(p)) || null;
    if (exe) {
      return spawnDetached(exe, url ? [url] : []);
    }
    if (entry.startCommand) {
      // Last try: the command may still be on PATH (for example "code").
      const cmdArgs = ['/c', 'start', '', entry.startCommand, ...(url ? [url] : [])];
      return new Promise((resolve) => {
        try {
          const child = spawn('cmd.exe', cmdArgs, { detached: true, stdio: 'ignore', windowsHide: true });
          child.once('error', (err) => resolve({ ok: false, error: err.message }));
          child.once('spawn', () => {
            try {
              child.unref();
            } catch {
              // ignore
            }
            resolve({ ok: true });
          });
        } catch (err) {
          resolve({ ok: false, error: (err as Error).message });
        }
      });
    }
    return { ok: false, error: 'not installed (no executable found)' };
  }

  if (entry.directExe) {
    return spawnDetached(entry.directExe, entry.directArgs || []);
  }
  return { ok: false, error: 'no launch method' };
}

// Open a URL in a named browser. Returns null when that browser is not installed.
export async function openUrlInBrowser(browser: BrowserKey, url: string): Promise<{ ok: boolean; error?: string } | null> {
  const exe = findBrowserExe(browser);
  if (!exe) return null;
  return spawnDetached(exe, [url]);
}

export async function openAppRequest(
  req: AppOpenRequest,
  opts: { openExternal: (url: string) => void },
): Promise<AppOpenResult> {
  const entry = APPS[req.app];
  if (!entry) return { ok: false, message: 'I do not know that app.' };

  // Websites such as YouTube.
  if (entry.websiteOnly) {
    const url = entry.url || '';
    if (req.browser) {
      const browserEntry = APPS[req.browser];
      const bLabel = browserEntry.browserLabel || browserEntry.label;
      const res = await openUrlInBrowser(req.browser, url);
      if (res && res.ok) {
        return { ok: true, message: 'Opened ' + entry.label + ' in ' + bLabel + '.' };
      }
      opts.openExternal(url);
      const reason = res ? 'could not start ' + bLabel : bLabel + ' is not installed';
      return {
        ok: true,
        message: reason + ', so I opened ' + entry.label + ' in your default browser.',
      };
    }
    opts.openExternal(url);
    return { ok: true, message: 'Opened ' + entry.label + ' in your default browser.' };
  }

  // Real apps: bring the open window to the front first.
  const running = await findRunningApp(req.app);
  if (running.running) {
    if (running.focused) {
      return { ok: true, message: entry.label + ' is already open. I brought its window to the front.' };
    }
    return {
      ok: true,
      message: entry.label + ' is already open' + (running.process ? ' (' + running.process + ')' : '') + ', but I could not bring it to the front.',
    };
  }

  const launched = await launchApp(req.app);
  if (launched.ok) {
    return { ok: true, message: 'Opened ' + entry.label + '.' };
  }
  if (entry.url) {
    opts.openExternal(entry.url);
    return {
      ok: true,
      message: entry.label + ' was not found on this PC (' + (launched.error || 'not installed') + '), so I opened its website instead.',
    };
  }
  return {
    ok: false,
    message: 'Could not open ' + entry.label + ': ' + (launched.error || 'launch failed'),
  };
}
