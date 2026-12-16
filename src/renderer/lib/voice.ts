import type { Language, SttResult } from '../../shared/types';

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}

interface SpeechRecognitionEventLike {
  results?: { [index: number]: { [index: number]: { transcript?: string } } };
}

function getWebSpeechCtor(): (new () => SpeechRecognitionLike) | null {
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function hasWebSpeech(): boolean {
  return getWebSpeechCtor() !== null;
}

// Lets the app stop an in-progress listen (used when the voice loop is turned off).
let activeCancel: (() => void) | null = null;

export function cancelListening(): void {
  const c = activeCancel;
  activeCancel = null;
  if (c) {
    try {
      c();
    } catch {
      // ignore
    }
  }
}

function langCode(lang: Language): string {
  return lang === 'hindi' ? 'hi-IN' : 'en-IN';
}

/**
 * Listen for one short phrase. Tries the browser Web Speech API first when present,
 * then falls back to the Windows built-in speech recognizer in the main process.
 * Never throws: always resolves with a SttResult that has a readable error.
 */
export async function listenOnce(lang: Language): Promise<SttResult> {
  const Ctor = getWebSpeechCtor();
  if (Ctor) {
    const webResult = await new Promise<SttResult | null>((resolve) => {
      let rec: SpeechRecognitionLike;
      try {
        rec = new Ctor();
      } catch {
        resolve(null);
        return;
      }
      let settled = false;
      let got = '';
      let timer = 0;
      const finish = (r: SttResult | null) => {
        if (settled) return;
        settled = true;
        activeCancel = null;
        window.clearTimeout(timer);
        try {
          rec.abort();
        } catch {
          // ignore
        }
        resolve(r);
      };
      activeCancel = () => finish({ ok: false, error: '' });
      rec.lang = langCode(lang);
      rec.interimResults = false;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        try {
          got = ev.results?.[0]?.[0]?.transcript || '';
        } catch {
          got = '';
        }
      };
      rec.onerror = (ev) => {
        const err = ev?.error || 'unknown';
        if (err === 'no-speech') {
          finish({ ok: false, error: 'I did not hear any speech. Try again.' });
        } else if (err === 'aborted') {
          finish({ ok: false, error: '' });
        } else {
          // Not allowed / network / service not allowed -> try Windows speech instead.
          finish(null);
        }
      };
      rec.onend = () => {
        if (got.trim()) finish({ ok: true, text: got.trim() });
        else finish(null);
      };
      timer = window.setTimeout(() => finish(null), 12000);
      try {
        rec.start();
      } catch {
        finish(null);
      }
    });
    if (webResult) return webResult;
  }

  try {
    if (window.aira?.voice) {
      return await window.aira.voice.sttListen();
    }
  } catch (err) {
    return { ok: false, error: 'Voice input failed: ' + (err as Error).message };
  }
  return {
    ok: false,
    error: 'Voice input is not available on this machine. Use Windows voice typing (Win+H) to type.',
  };
}

export interface SpeakOptions {
  voice?: string;
  rate?: number;
}

function findSpeechVoice(voices: SpeechSynthesisVoice[], wanted: string): SpeechSynthesisVoice | null {
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const w = norm(wanted);
  if (!w) return null;
  const wWords = w.split(' ').filter((x) => x && !['microsoft', 'desktop', 'voice', 'windows'].includes(x));
  for (const v of voices) {
    const vn = norm(v.name);
    if (vn === w) return v;
    if (wWords.length > 0 && wWords.every((word) => vn.includes(word))) return v;
  }
  return null;
}

// Speak with the browser speech synthesizer using the installed voices.
// Resolves true when speech finished (or started and ended), false when the
// browser speech path is not usable so the caller can fall back to SAPI.
async function speakWithWebSpeech(text: string, opts: SpeakOptions): Promise<boolean> {
  try {
    if (typeof window.speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') {
      return false;
    }
    const synth = window.speechSynthesis;
    const voices = typeof synth.getVoices === 'function' ? synth.getVoices() : [];
    if (voices.length === 0) return false;
    const wanted = (opts.voice || '').trim();
    const matched = wanted ? findSpeechVoice(voices, wanted) : null;
    // A specific Windows voice is chosen but the browser cannot load it:
    // let the main process speak with SAPI so the chosen voice is used.
    if (wanted && !matched) return false;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    if (matched) u.voice = matched;
    const rate = Math.max(-10, Math.min(10, Number(opts.rate) || 0));
    u.rate = Math.max(0.5, Math.min(2, 1 + rate * 0.1));
    u.volume = 1;
    return await new Promise<boolean>((resolve) => {
      let settled = false;
      let timer = 0;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(ok);
      };
      u.onend = () => finish(true);
      u.onerror = () => finish(false);
      const words = text.split(/\s+/).filter(Boolean).length;
      // Safety net in case onend never fires.
      timer = window.setTimeout(() => finish(true), Math.max(8000, words * 700));
      try {
        synth.speak(u);
      } catch {
        finish(false);
      }
    });
  } catch {
    return false;
  }
}

/**
 * Speak text out loud. First with the browser speech voices using the voice and
 * speed chosen in Settings, then with Windows SAPI in the main process as the
 * fallback. Returns an error message when nothing could speak, otherwise null.
 */
export async function speakReply(text: string, opts: SpeakOptions = {}): Promise<string | null> {
  const clean = (text || '').trim();
  if (!clean) return null;
  stopSpeaking();

  // 1. Browser speech synthesis with the installed voices from Settings.
  if (await speakWithWebSpeech(clean, opts)) return null;

  // 2. Windows SAPI voices through the main process (exact voice name and speed).
  try {
    if (window.aira?.voice) {
      const res = await window.aira.voice.speak(clean);
      if (res && res.ok) return null;
    }
  } catch {
    // fall through
  }

  // 3. Last try: browser speech with its default voice.
  if (await speakWithWebSpeech(clean, { voice: '', rate: opts.rate })) return null;

  return 'Voice replies are not available on this machine. Text to speech is turned off.';
}

export function stopSpeaking(): void {
  try {
    window.aira?.voice.stop();
  } catch {
    // ignore
  }
  try {
    if (typeof window.speechSynthesis !== 'undefined') window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}
