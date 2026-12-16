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

/**
 * Speak text with the Windows voices (via PowerShell SAPI in the main process).
 * Falls back to the browser speechSynthesis when available.
 * Returns an error message when nothing could speak, otherwise null.
 */
export async function speakReply(text: string): Promise<string | null> {
  const clean = (text || '').trim();
  if (!clean) return null;
  try {
    if (window.aira?.voice) {
      const res = await window.aira.voice.speak(clean);
      if (res && res.ok) return null;
    }
  } catch {
    // fall through to browser speech
  }
  try {
    if (typeof window.speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined') {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(clean);
      window.speechSynthesis.speak(u);
      return null;
    }
  } catch {
    // ignore
  }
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
