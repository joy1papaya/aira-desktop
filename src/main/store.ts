import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  DEFAULT_SETTINGS,
  Settings,
  MemoryNote,
  Language,
  Theme,
} from '../shared/types';

// Models that Google has retired. Old saved values migrate to the default.
const RETIRED_MODELS = new Set(['gemini-2.5-flash', 'gemini-2.5-pro']);

function normalizeModel(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const id = v.trim().replace(/^models\//, '');
  if (!id || !/^[A-Za-z0-9._-]+$/.test(id)) return null;
  if (RETIRED_MODELS.has(id)) return null;
  return id;
}

function userFile(name: string): string {
  return path.join(app.getPath('userData'), name);
}

function readJson<T>(name: string, fallback: T): T {
  try {
    const file = userFile(name);
    if (!fs.existsSync(file)) return fallback;
    const raw = fs.readFileSync(file, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(name: string, value: unknown): void {
  const file = userFile(name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function isLanguage(v: unknown): v is Language {
  return v === 'hinglish' || v === 'hindi' || v === 'english';
}

function isTheme(v: unknown): v is Theme {
  return v === 'dark' || v === 'light';
}


export function loadSettings(): Settings {
  const raw = readJson<Partial<Settings>>('settings.json', {});
  return {
    apiKey: typeof raw.apiKey === 'string' ? raw.apiKey.trim() : DEFAULT_SETTINGS.apiKey,
    model: normalizeModel(raw.model) ?? DEFAULT_SETTINGS.model,
    language: isLanguage(raw.language) ? raw.language : DEFAULT_SETTINGS.language,
    speakReplies:
      typeof raw.speakReplies === 'boolean'
        ? raw.speakReplies
        : DEFAULT_SETTINGS.speakReplies,
    theme: isTheme(raw.theme) ? raw.theme : DEFAULT_SETTINGS.theme,
    wakeWord:
      typeof raw.wakeWord === 'boolean' ? raw.wakeWord : DEFAULT_SETTINGS.wakeWord,
    dismissedUpdateVersion:
      typeof raw.dismissedUpdateVersion === 'string'
        ? raw.dismissedUpdateVersion.trim()
        : DEFAULT_SETTINGS.dismissedUpdateVersion,
  };
}

export function saveSettings(next: Partial<Settings>): Settings {
  const current = loadSettings();
  const merged: Settings = {
    apiKey: typeof next.apiKey === 'string' ? next.apiKey.trim() : current.apiKey,
    model: normalizeModel(next.model) ?? current.model,
    language: isLanguage(next.language) ? next.language : current.language,
    speakReplies:
      typeof next.speakReplies === 'boolean' ? next.speakReplies : current.speakReplies,
    theme: isTheme(next.theme) ? next.theme : current.theme,
    wakeWord:
      typeof next.wakeWord === 'boolean' ? next.wakeWord : current.wakeWord,
    dismissedUpdateVersion:
      typeof next.dismissedUpdateVersion === 'string'
        ? next.dismissedUpdateVersion.trim()
        : current.dismissedUpdateVersion,
  };
  writeJson('settings.json', merged);
  return merged;
}

export function listMemories(): MemoryNote[] {
  const raw = readJson<MemoryNote[]>('memories.json', []);
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((n) => n && typeof n.id === 'string' && typeof n.text === 'string')
    .map((n) => ({
      id: n.id,
      text: n.text,
      createdAt: typeof n.createdAt === 'number' ? n.createdAt : Date.now(),
      updatedAt: typeof n.updatedAt === 'number' ? n.updatedAt : Date.now(),
    }));
}

export function addMemory(text: string): MemoryNote[] {
  const clean = text.trim();
  if (!clean) return listMemories();
  const notes = listMemories();
  const now = Date.now();
  notes.unshift({ id: randomUUID(), text: clean, createdAt: now, updatedAt: now });
  writeJson('memories.json', notes);
  return notes;
}

export function updateMemory(id: string, text: string): MemoryNote[] {
  const clean = text.trim();
  const notes = listMemories();
  const idx = notes.findIndex((n) => n.id === id);
  if (idx !== -1 && clean) {
    notes[idx] = { ...notes[idx], text: clean, updatedAt: Date.now() };
    writeJson('memories.json', notes);
  }
  return notes;
}

export function removeMemory(id: string): MemoryNote[] {
  const notes = listMemories().filter((n) => n.id !== id);
  writeJson('memories.json', notes);
  return notes;
}
