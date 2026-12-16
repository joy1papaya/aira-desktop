import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  CharacterLook,
  DEFAULT_SETTINGS,
  DEFAULT_SKILLS,
  GlowColor,
  Settings,
  MemoryNote,
  Language,
  Personality,
  SkillsState,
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

function isCharacter(v: unknown): v is CharacterLook {
  return v === 'long' || v === 'bob' || v === 'veil';
}

function isGlow(v: unknown): v is GlowColor {
  return v === 'cyan' || v === 'ice' || v === 'emerald' || v === 'violet';
}

function isPersonality(v: unknown): v is Personality {
  return v === 'friendly' || v === 'professional' || v === 'funny' || v === 'caring';
}

function readText(v: unknown, fallback: string, max: number): string {
  if (typeof v !== 'string') return fallback;
  return v.trim().slice(0, max);
}

function readRate(v: unknown, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(-5, Math.min(5, Math.round(v)));
}

function readStrength(v: unknown, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(0, Math.min(100, Math.round(v)));
}

function readSkills(v: unknown, fallback: SkillsState): SkillsState {
  const raw = v && typeof v === 'object' ? (v as Partial<SkillsState>) : {};
  const out: SkillsState = { ...fallback };
  for (const key of Object.keys(DEFAULT_SKILLS) as (keyof SkillsState)[]) {
    if (typeof raw[key] === 'boolean') out[key] = raw[key] as boolean;
  }
  return out;
}


export function loadSettings(): Settings {
  const raw = readJson<Partial<Settings> & { settingsVersion?: number }>('settings.json', {});
  // Before 0.5.2 Speak was off by default. Turn it on once for old settings;
  // after that the Speak / Mute toggle is respected.
  const version = typeof raw.settingsVersion === 'number' ? raw.settingsVersion : 1;
  const speakReplies = version < 2 ? true : typeof raw.speakReplies === 'boolean' ? raw.speakReplies : DEFAULT_SETTINGS.speakReplies;
  return {
    apiKey: typeof raw.apiKey === 'string' ? raw.apiKey.trim() : DEFAULT_SETTINGS.apiKey,
    model: normalizeModel(raw.model) ?? DEFAULT_SETTINGS.model,
    language: isLanguage(raw.language) ? raw.language : DEFAULT_SETTINGS.language,
    speakReplies,
    theme: isTheme(raw.theme) ? raw.theme : DEFAULT_SETTINGS.theme,
    wakeWord:
      typeof raw.wakeWord === 'boolean' ? raw.wakeWord : DEFAULT_SETTINGS.wakeWord,
    dismissedUpdateVersion:
      typeof raw.dismissedUpdateVersion === 'string'
        ? raw.dismissedUpdateVersion.trim()
        : DEFAULT_SETTINGS.dismissedUpdateVersion,
    floating: typeof raw.floating === 'boolean' ? raw.floating : DEFAULT_SETTINGS.floating,
    awareness:
      typeof raw.awareness === 'boolean' ? raw.awareness : DEFAULT_SETTINGS.awareness,
    character: isCharacter(raw.character) ? raw.character : DEFAULT_SETTINGS.character,
    glowColor: isGlow(raw.glowColor) ? raw.glowColor : DEFAULT_SETTINGS.glowColor,
    glowStrength: readStrength(raw.glowStrength, DEFAULT_SETTINGS.glowStrength),
    skills: readSkills(raw.skills, DEFAULT_SETTINGS.skills),
    personality: isPersonality(raw.personality)
      ? raw.personality
      : DEFAULT_SETTINGS.personality,
    ownerName: readText(raw.ownerName, DEFAULT_SETTINGS.ownerName, 60),
    ownerNamePromptDone:
      typeof raw.ownerNamePromptDone === 'boolean'
        ? raw.ownerNamePromptDone
        : DEFAULT_SETTINGS.ownerNamePromptDone,
    voiceName: readText(raw.voiceName, DEFAULT_SETTINGS.voiceName, 120),
    speechRate: readRate(raw.speechRate, DEFAULT_SETTINGS.speechRate),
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
    floating: typeof next.floating === 'boolean' ? next.floating : current.floating,
    awareness: typeof next.awareness === 'boolean' ? next.awareness : current.awareness,
    character: isCharacter(next.character) ? next.character : current.character,
    glowColor: isGlow(next.glowColor) ? next.glowColor : current.glowColor,
    glowStrength: readStrength(next.glowStrength, current.glowStrength),
    skills: readSkills(next.skills, current.skills),
    personality: isPersonality(next.personality) ? next.personality : current.personality,
    ownerName: readText(next.ownerName, current.ownerName, 60),
    ownerNamePromptDone:
      typeof next.ownerNamePromptDone === 'boolean'
        ? next.ownerNamePromptDone
        : current.ownerNamePromptDone,
    voiceName: readText(next.voiceName, current.voiceName, 120),
    speechRate: readRate(next.speechRate, current.speechRate),
  };
  writeJson('settings.json', { ...merged, settingsVersion: 2 });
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
