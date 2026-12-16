import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  APPS,
  openAppRequest,
  openUrlInBrowser,
  findRunningByProcessNames,
  spawnDetached,
} from './apps';
import type { AppKey, BrowserKey } from './apps';

// Installed-app index for the open_app tool and the local "open ..." router.
// Sources: Start Menu shortcuts (user and all users), Desktop shortcuts,
// Registry uninstall entries, Get-StartApps (Start Menu app list) and a small
// known-path table. Uses only Node built-ins so it can be tested in plain Node.

export interface OpenAppRequest {
  name: string;
  browser?: BrowserKey | null;
}

export interface OpenAppResult {
  ok: boolean;
  message: string;
  closest?: string[];
  ambiguous?: string[];
}

export interface IndexedApp {
  name: string;
  key: string;
  source: 'known' | 'lnk' | 'startapp' | 'registry';
  kind: 'exe' | 'lnk' | 'appsFolder';
  // exe path, lnk path, or AppsFolder AppID, depending on kind.
  target: string;
  args: string[];
  processNames: string[];
}

export interface MatchResult {
  app: IndexedApp;
  score: number;
}

export interface FindResult {
  best?: IndexedApp;
  ambiguous?: string[];
  closest: IndexedApp[];
  ranked: MatchResult[];
}

// ---------- Known-path table ----------

const PF = process.env.ProgramFiles || 'C:\\Program Files';
const PF86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
const LOCAL = process.env.LOCALAPPDATA || '';

interface KnownEntry {
  name: string;
  exeCandidates?: string[];
  directExe?: string;
  args?: string[];
  processNames: string[];
}

const KNOWN: KnownEntry[] = [
  {
    name: 'Google Chrome',
    exeCandidates: [
      path.join(PF, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(PF86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(LOCAL, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    ],
    processNames: ['chrome'],
  },
  {
    name: 'Microsoft Edge',
    exeCandidates: [
      path.join(PF86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(PF, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    ],
    processNames: ['msedge'],
  },
  {
    name: 'Mozilla Firefox',
    exeCandidates: [
      path.join(PF, 'Mozilla Firefox', 'firefox.exe'),
      path.join(PF86, 'Mozilla Firefox', 'firefox.exe'),
    ],
    processNames: ['firefox'],
  },
  {
    name: 'Brave',
    exeCandidates: [
      path.join(PF, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
      path.join(PF86, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
      path.join(LOCAL, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
    ],
    processNames: ['brave'],
  },
  {
    name: 'Visual Studio Code',
    exeCandidates: [
      path.join(LOCAL, 'Programs', 'Microsoft VS Code', 'Code.exe'),
      path.join(PF, 'Microsoft VS Code', 'Code.exe'),
      path.join(PF86, 'Microsoft VS Code', 'Code.exe'),
    ],
    processNames: ['code'],
  },
  { name: 'Notepad', directExe: 'notepad.exe', processNames: ['notepad'] },
  { name: 'Calculator', directExe: 'calc.exe', processNames: ['calculatorapp', 'calculator', 'windowscalculator'] },
  { name: 'Command Prompt', directExe: 'cmd.exe', processNames: ['cmd', 'windowsterminal'] },
  { name: 'Windows PowerShell', directExe: 'powershell.exe', processNames: ['powershell', 'windowsterminal'] },
  { name: 'Task Manager', directExe: 'taskmgr.exe', processNames: ['taskmgr'] },
  { name: 'Paint', directExe: 'mspaint.exe', processNames: ['mspaint'] },
  { name: 'Control Panel', directExe: 'control.exe', processNames: ['control'] },
  { name: 'Registry Editor', directExe: 'regedit.exe', processNames: ['regedit'] },
  { name: 'File Explorer', directExe: 'explorer.exe', processNames: ['explorer'] },
];

// ---------- Normalisation, aliases, similarity ----------

export function compactName(s: string): string {
  return (s || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097F]+/g, '')
    .trim();
}

const QUERY_ALIASES: Record<string, string> = {
  'vs code': 'visual studio code',
  'vs-code': 'visual studio code',
  vscode: 'visual studio code',
  'visual studio': 'visual studio code',
  code: 'visual studio code',
  calc: 'calculator',
  'pc settings': 'windows settings',
  'file manager': 'file explorer',
  'my computer': 'file explorer',
  'cmd': 'command prompt',
  'command line': 'command prompt',
  'terminal': 'windows terminal',
  'powershell': 'windows powershell',
  'taskmgr': 'task manager',
  'ms paint': 'paint',
  'brave browser': 'brave',
  'google-chrome': 'google chrome',
  'microsoft edge': 'microsoft edge',
  'ms edge': 'microsoft edge',
  'edge': 'microsoft edge',
  'fire fox': 'mozilla firefox',
};

function aliasQuery(q: string): string {
  const lower = (q || '').toLowerCase().replace(/\s+/g, ' ').trim();
  return QUERY_ALIASES[lower] || lower;
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = new Array<number>(b.length + 1);
  let cur = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= b.length; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    const tmp = prev;
    prev = cur;
    cur = tmp;
  }
  return prev[b.length];
}

// Score how well an app name matches a user query. 0 = no match, 100 = exact.
export function scoreName(queryRaw: string, nameRaw: string): number {
  const q = compactName(aliasQuery(queryRaw));
  const n = compactName(nameRaw);
  if (!q || !n) return 0;
  if (q === n) return 100;

  const words = nameRaw
    .toLowerCase()
    .split(/[^a-z0-9\u0900-\u097F]+/)
    .filter(Boolean);

  if (n.startsWith(q)) return 88 + Math.min(6, (q.length / n.length) * 6);
  if (words.some((w) => w === q || (q.length >= 3 && w.startsWith(q)))) {
    return 82 - Math.min(10, Math.max(0, n.length - q.length) * 0.4);
  }
  if (q.length >= 3 && n.includes(q)) {
    return 74 - Math.min(12, Math.max(0, n.length - q.length) * 0.5);
  }

  // Fuzzy: whole compact strings, then each word of the app name.
  let best = 0;
  const simFull = 1 - levenshtein(q, n) / Math.max(q.length, n.length);
  if (q.length >= 3 && simFull >= 0.78) best = 40 + simFull * 40;
  for (const w of words) {
    if (w.length < 3) continue;
    if (Math.abs(w.length - q.length) > 3) continue;
    const sim = 1 - levenshtein(q, w) / Math.max(q.length, w.length);
    if (sim >= 0.7) {
      const sc = 52 + sim * 30;
      if (sc > best) best = sc;
    }
  }
  // Multi-word query with a typo: compare word by word.
  const qWords = aliasQuery(queryRaw).split(/\s+/).filter(Boolean);
  if (qWords.length > 1 && words.length > 1 && best === 0) {
    let total = 0;
    for (const qw of qWords) {
      let wBest = 0;
      for (const w of words) {
        if (qw === w) {
          wBest = Math.max(wBest, 1);
        } else if (qw.length >= 3 && w.length >= 3) {
          const sim = 1 - levenshtein(qw, w) / Math.max(qw.length, w.length);
          if (sim >= 0.7) wBest = Math.max(wBest, sim);
        }
      }
      total += wBest;
    }
    const avg = total / qWords.length;
    if (avg >= 0.74) best = Math.max(best, 50 + avg * 30);
  }
  return best;
}

const ACCEPT_SCORE = 66;

// ---------- Index build ----------

const SCAN_SCRIPT = [
  '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
  '$ErrorActionPreference = "SilentlyContinue"',
  '$ws = New-Object -ComObject WScript.Shell',
  '$menus = @("$env:APPDATA\\Microsoft\\Windows\\Start Menu\\Programs", "$env:ProgramData\\Microsoft\\Windows\\Start Menu\\Programs")',
  'foreach ($d in $menus) {',
  '  if (Test-Path $d) {',
  '    foreach ($f in Get-ChildItem -Path $d -Recurse -Filter *.lnk) {',
  '      try {',
  '        $sc = $ws.CreateShortcut($f.FullName)',
  '        [Console]::Out.WriteLine("SM`t" + $f.FullName + "`t" + $f.BaseName + "`t" + $sc.TargetPath + "`t" + $sc.Arguments)',
  '      } catch { }',
  '    }',
  '  }',
  '}',
  '$desktops = @("$env:USERPROFILE\\Desktop", "$env:PUBLIC\\Desktop")',
  'foreach ($d in $desktops) {',
  '  if (Test-Path $d) {',
  '    foreach ($f in Get-ChildItem -Path $d -Filter *.lnk) {',
  '      try {',
  '        $sc = $ws.CreateShortcut($f.FullName)',
  '        [Console]::Out.WriteLine("DT`t" + $f.FullName + "`t" + $f.BaseName + "`t" + $sc.TargetPath + "`t" + $sc.Arguments)',
  '      } catch { }',
  '    }',
  '  }',
  '}',
  '$keys = @("HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*", "HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*", "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*")',
  'foreach ($k in Get-ItemProperty $keys) {',
  '  if ($k.DisplayName) {',
  '    [Console]::Out.WriteLine("REG`t" + $k.DisplayName + "`t" + $k.DisplayIcon + "`t" + $k.InstallLocation)',
  '  }',
  '}',
  'try {',
  '  foreach ($a in Get-StartApps) {',
  '    [Console]::Out.WriteLine("SA`t" + $a.Name + "`t" + $a.AppID)',
  '  }',
  '} catch { }',
  '[Console]::Out.WriteLine("END")',
].join('\r\n');

function scanPowerShell(timeoutMs: number): Promise<string> {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') {
      resolve('');
      return;
    }
    let file = '';
    try {
      const dir = path.join(os.tmpdir(), 'aira-apps');
      fs.mkdirSync(dir, { recursive: true });
      file = path.join(dir, 'scan-apps.ps1');
      fs.writeFileSync(file, SCAN_SCRIPT, 'utf8');
    } catch {
      resolve('');
      return;
    }
    try {
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file],
        { windowsHide: true, timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024 },
        (err, stdout) => {
          resolve(String(stdout || ''));
        },
      );
    } catch {
      resolve('');
    }
  });
}

const SKIP_NAME = /(uninstall|unins|update|updater|hotfix|redistributable|\bruntime\b|webview|\bsdk\b|\bdriver|language pack|help|documentation|release notes|readme|website|repair)/i;
const SKIP_REG_NAME = /(uninstall|update|hotfix|redistributable|\bruntime\b|sdk|webview|driver|language pack|kb\d{5,})/i;

function exeFromDisplayIcon(raw: string): string | null {
  if (!raw) return null;
  let s = raw.trim();
  // Remove quotes and a trailing icon index like ",0".
  s = s.replace(/^"+/, '').replace(/"+$/, '');
  s = s.replace(/,\s*-?\d+\s*$/, '').trim();
  s = s.replace(/^"+/, '').replace(/"+$/, '');
  if (!/\.exe$/i.test(s)) return null;
  try {
    return fs.existsSync(s) ? s : null;
  } catch {
    return null;
  }
}

function processNamesFromExe(exe: string): string[] {
  try {
    const base = path.basename(exe).replace(/\.exe$/i, '').toLowerCase();
    return base ? [base] : [];
  } catch {
    return [];
  }
}

function addUnique(map: Map<string, IndexedApp>, app: IndexedApp): void {
  const key = compactName(app.name);
  if (!key || key.length < 2) return;
  const existing = map.get(key);
  if (!existing) {
    map.set(key, app);
    return;
  }
  const rank = { known: 0, lnk: 1, startapp: 2, registry: 3 };
  if (rank[app.source] < rank[existing.source]) {
    // Keep the better source, but fill missing launch info from the old one.
    map.set(key, app);
  }
}

export interface AppIndex {
  apps: IndexedApp[];
  builtAt: number;
  counts: { known: number; lnk: number; startapp: number; registry: number };
}

function buildKnown(map: Map<string, IndexedApp>): number {
  let n = 0;
  for (const k of KNOWN) {
    let exe: string | null = null;
    if (k.exeCandidates) {
      for (const c of k.exeCandidates) {
        try {
          if (c && fs.existsSync(c)) {
            exe = c;
            break;
          }
        } catch {
          // ignore
        }
      }
      if (!exe) continue; // not installed on this PC
    }
    const target = exe || k.directExe;
    if (!target) continue;
    addUnique(map, {
      name: k.name,
      key: compactName(k.name),
      source: 'known',
      kind: 'exe',
      target,
      args: k.args || [],
      processNames: k.processNames,
    });
    n++;
  }
  return n;
}

export function parseScanOutput(output: string): AppIndex {
  const map = new Map<string, IndexedApp>();
  const known = buildKnown(map);
  const counts = { known, lnk: 0, startapp: 0, registry: 0 };

  for (const line of (output || '').split(/\r?\n/)) {
    if (!line.trim() || line === 'END') continue;
    const parts = line.split('\t');
    const type = parts[0];
    if (type === 'SM' || type === 'DT') {
      const lnkPath = (parts[1] || '').trim();
      const baseName = (parts[2] || '').trim();
      const target = (parts[3] || '').trim();
      const argsStr = (parts[4] || '').trim();
      if (!baseName || SKIP_NAME.test(baseName)) continue;
      let exe: string | null = null;
      try {
        if (/\.exe$/i.test(target) && target && fs.existsSync(target)) exe = target;
      } catch {
        exe = null;
      }
      let args: string[] = [];
      if (exe && argsStr) {
        // Simple split that keeps quoted pieces together.
        const m = argsStr.match(/"[^"]*"|\S+/g) || [];
        args = m.map((a) => a.replace(/^"|"$/g, '')).filter(Boolean);
        if (exe.toLowerCase().endsWith('explorer.exe') && args.length === 0) args = [];
      }
      let kind: IndexedApp['kind'];
      let launchTarget: string;
      if (exe) {
        kind = 'exe';
        launchTarget = exe;
      } else {
        try {
          if (!lnkPath || !fs.existsSync(lnkPath)) continue;
        } catch {
          continue;
        }
        kind = 'lnk';
        launchTarget = lnkPath;
      }
      addUnique(map, {
        name: baseName,
        key: compactName(baseName),
        source: 'lnk',
        kind,
        target: launchTarget,
        args,
        processNames: exe ? processNamesFromExe(exe) : [],
      });
      counts.lnk++;
      continue;
    }
    if (type === 'SA') {
      const name = (parts[1] || '').trim();
      const appId = parts.slice(2).join('\t').trim();
      if (!name || !appId || SKIP_NAME.test(name)) continue;
      addUnique(map, {
        name,
        key: compactName(name),
        source: 'startapp',
        kind: 'appsFolder',
        target: appId,
        args: [],
        processNames: [],
      });
      counts.startapp++;
      continue;
    }
    if (type === 'REG') {
      const name = (parts[1] || '').trim();
      const icon = (parts[2] || '').trim();
      if (!name || SKIP_REG_NAME.test(name)) continue;
      const exe = exeFromDisplayIcon(icon);
      if (!exe) continue;
      addUnique(map, {
        name: name.replace(/\s*\(x64.*\)$/i, '').trim() || name,
        key: compactName(name),
        source: 'registry',
        kind: 'exe',
        target: exe,
        args: [],
        processNames: processNamesFromExe(exe),
      });
      counts.registry++;
    }
  }

  return { apps: [...map.values()], builtAt: Date.now(), counts };
}

let indexCache: AppIndex | null = null;
let indexPromise: Promise<AppIndex> | null = null;
const INDEX_MAX_AGE_MS = 30 * 60 * 1000;

export async function getAppIndex(force = false): Promise<AppIndex> {
  if (!force && indexCache && Date.now() - indexCache.builtAt < INDEX_MAX_AGE_MS) return indexCache;
  if (!force && indexPromise) return indexPromise;
  indexPromise = (async () => {
    let output = '';
    try {
      output = await scanPowerShell(40000);
    } catch {
      output = '';
    }
    indexCache = parseScanOutput(output);
    return indexCache;
  })();
  try {
    return await indexPromise;
  } finally {
    indexPromise = null;
  }
}

export async function rebuildAppIndex(): Promise<AppIndex> {
  return getAppIndex(true);
}

export function warmAppIndex(): void {
  void getAppIndex().catch(() => undefined);
}

// ---------- Matching ----------

export function rankApps(apps: IndexedApp[], query: string): MatchResult[] {
  const ranked: MatchResult[] = [];
  for (const app of apps) {
    const score = scoreName(query, app.name);
    if (score > 0) ranked.push({ app, score });
  }
  const rank = { known: 0, lnk: 1, startapp: 2, registry: 3 };
  ranked.sort((a, b) => {
    if (Math.abs(b.score - a.score) > 0.01) return b.score - a.score;
    if (rank[a.app.source] !== rank[b.app.source]) return rank[a.app.source] - rank[b.app.source];
    return a.app.name.length - b.app.name.length;
  });
  return ranked;
}

// Find the best app for a name. Sets `ambiguous` when two different apps match
// about equally well, and `closest` with up to three names for not-found replies.
export function findApp(apps: IndexedApp[], queryRaw: string): FindResult {
  const query = (queryRaw || '').trim();
  const ranked = rankApps(apps, query).filter((r) => r.score >= 12);
  const good = ranked.filter((r) => r.score >= ACCEPT_SCORE);
  const closest = ranked.slice(0, 3).map((r) => r.app);

  if (good.length === 0) {
    return { closest, ranked };
  }

  const top = good[0];
  const topKey = compactName(top.app.name);
  // Other apps that are about as good, but not the same app family
  // (e.g. "Chrome" vs "Google Chrome" is not an ambiguity).
  const rivals = good.slice(1).filter((r) => {
    if (top.score - r.score > 6) return false;
    const k = compactName(r.app.name);
    if (k === topKey || k.includes(topKey) || topKey.includes(k)) return false;
    return true;
  });

  if (top.score < 96 && rivals.length > 0) {
    const names: string[] = [top.app.name];
    for (const r of rivals) {
      if (names.length >= 4) break;
      if (!names.includes(r.app.name)) names.push(r.app.name);
    }
    return { ambiguous: names, closest: names.map((n) => ({ name: n }) as IndexedApp), ranked };
  }
  const others = good
    .slice(1)
    .filter((r) => compactName(r.app.name) !== topKey)
    .slice(0, 3)
    .map((r) => r.app);
  return { best: top.app, closest: others.length > 0 ? others : closest, ranked };
}

export function matchApps(name: string, limit = 5): { app: IndexedApp; score: number }[] {
  if (!indexCache) return [];
  return rankApps(indexCache.apps, name).slice(0, limit);
}

export async function searchApps(name: string, limit = 5): Promise<MatchResult[]> {
  const idx = await getAppIndex();
  return rankApps(idx.apps, name).slice(0, limit);
}

// ---------- Launching ----------

function launchIndexed(app: IndexedApp): Promise<{ ok: boolean; error?: string }> {
  if (app.kind === 'exe') {
    if (path.isAbsolute(app.target)) {
      try {
        if (!fs.existsSync(app.target)) {
          return Promise.resolve({ ok: false, error: 'file is missing: ' + app.target });
        }
      } catch {
        return Promise.resolve({ ok: false, error: 'file is missing: ' + app.target });
      }
    }
    return spawnDetached(app.target, app.args || []);
  }
  if (app.kind === 'lnk') {
    try {
      if (!fs.existsSync(app.target)) {
        return Promise.resolve({ ok: false, error: 'shortcut is missing: ' + app.target });
      }
    } catch {
      return Promise.resolve({ ok: false, error: 'shortcut is missing: ' + app.target });
    }
    return spawnDetached('cmd.exe', ['/c', 'start', '', app.target]);
  }
  // Start Menu app (including Microsoft Store apps such as WhatsApp or Camera).
  return spawnDetached('explorer.exe', ['shell:AppsFolder\\' + app.target]);
}

// ---------- Website / browser helpers ----------

const SITE_ALIASES: Record<string, string> = {
  yt: 'https://www.youtube.com/',
  youtube: 'https://www.youtube.com/',
  'you tube': 'https://www.youtube.com/',
  'youtube.com': 'https://www.youtube.com/',
  google: 'https://www.google.com/',
  gmail: 'https://mail.google.com/',
  maps: 'https://maps.google.com/',
  'google maps': 'https://maps.google.com/',
  instagram: 'https://www.instagram.com/',
  facebook: 'https://www.facebook.com/',
  whatsapp: '', // filled below only when WhatsApp is a website request
  'whatsapp web': 'https://web.whatsapp.com/',
  twitter: 'https://x.com/',
  x: 'https://x.com/',
  chatgpt: 'https://chatgpt.com/',
  github: 'https://github.com/',
  amazon: 'https://www.amazon.in/',
  flipkart: 'https://www.flipkart.com/',
  netflix: 'https://www.netflix.com/',
  spotify: 'https://open.spotify.com/',
  wikipedia: 'https://www.wikipedia.org/',
};

const BROWSER_NAMES: Record<string, BrowserKey> = {
  chrome: 'chrome',
  'google chrome': 'chrome',
  edge: 'edge',
  'microsoft edge': 'edge',
  'ms edge': 'edge',
  firefox: 'firefox',
  'mozilla firefox': 'firefox',
  brave: 'brave',
  'brave browser': 'brave',
};

const DIRECT_APPS: Record<string, AppKey> = {
  notepad: 'notepad',
  calc: 'calculator',
  calculator: 'calculator',
  explorer: 'explorer',
  'file explorer': 'explorer',
  'my computer': 'explorer',
  settings: 'settings',
  'windows settings': 'settings',
  'pc settings': 'settings',
  'vs code': 'vscode',
  vscode: 'vscode',
  'vs-code': 'vscode',
  'v s code': 'vscode',
  'visual studio code': 'vscode',
  code: 'vscode',
};

function closestText(closest: string[] | undefined): string {
  if (!closest || closest.length === 0) return '';
  return '. Closest apps: ' + closest.join(', ');
}

async function openSite(url: string, browser: BrowserKey | null | undefined, label: string, opts: { openExternal: (url: string) => void }): Promise<OpenAppResult> {
  if (browser) {
    const bLabel = APPS[browser].browserLabel || APPS[browser].label;
    const res = await openUrlInBrowser(browser, url);
    if (res && res.ok) {
      return { ok: true, message: 'Opened ' + label + ' in ' + bLabel + '.' };
    }
    opts.openExternal(url);
    return {
      ok: true,
      message: (res ? 'Could not start ' + bLabel : bLabel + ' is not installed') + ', so I opened ' + label + ' in your default browser.',
    };
  }
  opts.openExternal(url);
  return { ok: true, message: 'Opened ' + label + ' in your default browser.' };
}

// Open an app, browser or website by the name the user said.
export async function openApp(
  req: OpenAppRequest,
  opts: { openExternal: (url: string) => void },
): Promise<OpenAppResult> {
  const raw = (req.name || '').trim();
  if (!raw) {
    return { ok: false, message: 'Which app or website should I open? Tell me the name, like "open WhatsApp".' };
  }
  const lower = raw.toLowerCase().replace(/[.!?।]+$/g, '').replace(/\s+/g, ' ').trim();
  const browser = req.browser || null;

  // 1. Website names and domains.
  if (lower === 'youtube' || lower === 'yt' || lower === 'you tube' || lower === 'youtube.com') {
    const r = await openAppRequest({ app: 'youtube', browser }, opts);
    return { ok: r.ok, message: r.message };
  }
  const site = SITE_ALIASES[lower];
  if (site) {
    if (lower === 'whatsapp') {
      // "whatsapp" usually means the app; fall through to the app index below.
    } else {
      return openSite(site, browser, raw.charAt(0).toUpperCase() + raw.slice(1), opts);
    }
  }
  if (/^(?:https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(lower)) {
    const url = /^https?:\/\//i.test(lower) ? lower : 'https://' + lower;
    return openSite(url, browser, raw, opts);
  }

  // 2. Browsers (bring to front if open, else start them).
  const browserKey = BROWSER_NAMES[lower];
  if (browserKey) {
    const r = await openAppRequest({ app: browserKey, browser: null }, opts);
    return { ok: r.ok, message: r.message };
  }

  // 3. Known apps from the small fixed table (bring to front, else launch).
  const direct = DIRECT_APPS[lower];
  if (direct) {
    const r = await openAppRequest({ app: direct, browser: null }, opts);
    if (r.ok) return { ok: true, message: r.message };
    // Fall through to the installed-app index if the fixed launch failed.
  }

  // 4. Installed-app index: Start Menu, Desktop, Registry, known paths.
  const idx = await getAppIndex();
  const found = findApp(idx.apps, raw);
  if (found.ambiguous && found.ambiguous.length > 1) {
    return {
      ok: false,
      ambiguous: found.ambiguous,
      message: 'I found more than one app for "' + raw + '": ' + found.ambiguous.join(', ') + '. Which one should I open?',
    };
  }
  if (!found.best) {
    const closest = found.closest.map((a) => a.name);
    return {
      ok: false,
      closest,
      message: 'app not found: ' + raw + closestText(closest),
    };
  }
  const app = found.best;
  const others = found.closest.filter((a) => a.name !== app.name).slice(0, 3).map((a) => a.name);

  // Already running? Bring its window to the front.
  if (app.processNames.length > 0) {
    const running = await findRunningByProcessNames(app.processNames);
    if (running.running) {
      if (running.focused) {
        return { ok: true, message: app.name + ' is already open. I brought its window to the front.' };
      }
      return {
        ok: true,
        message: app.name + ' is already open' + (running.process ? ' (' + running.process + ')' : '') + ', but I could not bring its window to the front.',
      };
    }
  }

  const launched = await launchIndexed(app);
  if (launched.ok) {
    return { ok: true, message: 'opened ' + app.name };
  }
  return {
    ok: false,
    closest: others,
    message: 'Could not open ' + app.name + ': ' + (launched.error || 'launch failed') + closestText(others.length ? others : undefined),
  };
}

// Gemini function declaration for the open_app tool.
export const OPEN_APP_TOOL_DECLARATION = {
  name: 'open_app',
  description:
    'Open an installed Windows application, browser or website by name. Searches the installed apps on this PC, brings an already-open app to the front, or launches it. Use this for every request to open an app, browser or website, including "open yt", "open chrome", "chrome me youtube kholo", "kholo", "open it". Returns the exact result; never say an app was opened unless this tool returns success.',
  parameters: {
    type: 'OBJECT',
    properties: {
      name: {
        type: 'STRING',
        description:
          'The application name exactly as the user says it, such as WhatsApp, Camera, Chrome, VS Code, Notepad, or Calculator or any apps.',
      },
    },
    required: ['name'],
  },
};
