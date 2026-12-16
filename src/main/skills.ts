import { Settings } from '../shared/types';
import type { AppKey, AppOpenRequest, BrowserKey } from './apps';

// Local skills that run on this PC without calling Gemini.
// Each one only answers when it really understands the message.

export interface SkillContext {
  openUrl: (url: string) => void;
  openAppRequest: (req: AppOpenRequest) => Promise<{ ok: boolean; message: string }>;
  addMemory: (text: string) => void;
  setOwnerName: (name: string) => void;
  scheduleReminder: (ms: number, text: string) => Promise<{ ok: boolean; error?: string }>;
}

function evalMath(src: string): number | null {
  const text = src.replace(/×/g, '*').replace(/÷/g, '/');
  let i = 0;

  const peek = () => text[i];
  const skip = () => {
    while (i < text.length && /\s/.test(text[i])) i++;
  };

  function parseExpr(): number | null {
    let left = parseTerm();
    if (left === null) return null;
    for (;;) {
      skip();
      const ch = peek();
      if (ch === '+' || ch === '-') {
        i++;
        const right = parseTerm();
        if (right === null) return null;
        left = ch === '+' ? left + right : left - right;
      } else break;
    }
    return left;
  }

  function parseTerm(): number | null {
    let left = parsePower();
    if (left === null) return null;
    for (;;) {
      skip();
      const ch = peek();
      if (ch === '*' || ch === '/' || ch === '%') {
        i++;
        const right = parsePower();
        if (right === null) return null;
        if ((ch === '/' || ch === '%') && right === 0) return null;
        left = ch === '*' ? left * right : ch === '/' ? left / right : left % right;
      } else break;
    }
    return left;
  }

  function parsePower(): number | null {
    let base = parseUnary();
    if (base === null) return null;
    skip();
    if (peek() === '^') {
      i++;
      const exp = parsePower();
      if (exp === null) return null;
      base = Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number | null {
    skip();
    const ch = peek();
    if (ch === '-') {
      i++;
      const v = parseUnary();
      return v === null ? null : -v;
    }
    if (ch === '+') {
      i++;
      return parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): number | null {
    skip();
    const ch = peek();
    if (ch === '(') {
      i++;
      const v = parseExpr();
      if (v === null) return null;
      skip();
      if (peek() !== ')') return null;
      i++;
      return v;
    }
    const start = i;
    while (i < text.length && /[0-9.]/.test(text[i])) i++;
    if (i === start) return null;
    const num = Number(text.slice(start, i));
    if (!Number.isFinite(num)) return null;
    return num;
  }

  const result = parseExpr();
  skip();
  if (result === null || i !== text.length || !Number.isFinite(result)) return null;
  return result;
}

function normalizeUrl(target: string): string | null {
  let t = target.trim().replace(/[.,!?]+$/, '');
  if (!t || /\s/.test(t)) return null;
  if (!/^https?:\/\//i.test(t)) {
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(t)) return null;
    t = 'https://' + t;
  }
  try {
    const u = new URL(t);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.toString();
  } catch {
    return null;
  }
}

// ---------- Open apps ----------

const BROWSER_ALIASES: Record<string, BrowserKey> = {
  chrome: 'chrome',
  'google chrome': 'chrome',
  'google-chrome': 'chrome',
  edge: 'edge',
  'microsoft edge': 'edge',
  'ms edge': 'edge',
  'msedge': 'edge',
  firefox: 'firefox',
  'mozilla firefox': 'firefox',
  brave: 'brave',
  'brave browser': 'brave',
};

const APP_ALIASES: Record<string, AppKey> = {
  yt: 'youtube',
  youtube: 'youtube',
  'you tube': 'youtube',
  'yt music': 'youtube',
  vscode: 'vscode',
  'vs code': 'vscode',
  'vs-code': 'vscode',
  'v s code': 'vscode',
  'visual studio code': 'vscode',
  'visual studio': 'vscode',
  code: 'vscode',
  notepad: 'notepad',
  'note pad': 'notepad',
  calculator: 'calculator',
  calc: 'calculator',
  'windows calculator': 'calculator',
  explorer: 'explorer',
  'file explorer': 'explorer',
  'my computer': 'explorer',
  files: 'explorer',
  settings: 'settings',
  'pc settings': 'settings',
  'windows settings': 'settings',
};

function cleanAppTarget(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/["'`]/g, '')
    .replace(/[.!?।]+$/g, '')
    .replace(/^(?:the|my|a|an)\s+/i, '')
    .replace(/^(?:app|application)\s+/i, '')
    .replace(/\s+(?:app|application)$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const BROWSER_RE = 'google chrome|microsoft edge|ms edge|chrome|firefox|brave|edge';

export interface OpenCommand {
  app: AppKey;
  browser?: BrowserKey | null;
}

/**
 * Understand "open yt", "open vs code", "kholo chrome", "open yt in chrome",
 * "chrome me youtube kholo" and similar. Returns null when it is not an app
 * or website open request.
 */
export function parseOpenCommand(rawText: string): OpenCommand | null {
  let text = (rawText || '').toLowerCase().replace(/[?!।]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text || text.length > 120) return null;
  text = text
    .replace(/^(?:hey\s+aira[,\s]+|aira[,\s]+)/, '')
    .replace(/^(?:please|plz|pls)\s+/, '')
    .replace(/^(?:can you|could you|would you|will you)\s+/, '')
    .replace(/^(?:mujhe|muje|mere liye|zara|jara|ek baar)\s+/, '')
    .replace(/,\s*please$/, '')
    .replace(/\s+(?:please|plz|na|yaar)$/, '')
    .trim();

  let rest: string | null = null;
  let m: RegExpMatchArray | null;

  // English verb first: "open chrome", "launch vs code", "start notepad".
  m = text.match(/^(?:open|launch|start)\s+(.+)$/);
  if (m) rest = m[1].trim();

  // Hinglish verb first: "kholo chrome", "open karo youtube".
  if (!rest) {
    m = text.match(/^(?:kholo|khol\s+do|khol|open\s+karo|open\s+kar\s+do|chalu\s+karo|chalao|start\s+karo|on\s+karo)\s+(.+)$/);
    if (m) rest = m[1].trim();
  }

  // Hinglish verb last: "chrome kholo", "youtube khol do", "vs code open karo".
  if (!rest) {
    m = text.match(/^(.+?)\s+(?:ko\s+)?(?:kholo|khol\s+do|khol|open\s+karo|open\s+kar\s+do|chalu\s+karo|chalao|start\s+karo|on\s+karo|open)$/);
    if (m) rest = m[1].trim();
  }

  if (!rest) return null;
  rest = rest
    .replace(/^(?:mujhe|muje|zara|jara)\s+/, '')
    .replace(/\s+(?:please|plz|na|yaar)$/, '')
    .replace(/[.!?।]+$/g, '')
    .trim();
  if (!rest) return null;

  let browser: BrowserKey | null = null;
  let target = rest;

  // "chrome me youtube", "chrome mein youtube kholo", "edge par youtube".
  m = target.match(new RegExp('^(' + BROWSER_RE + ')\\s+(?:me|mein|par|pe|mai|me\\s+in)\\s+(.+)$'));
  if (m) {
    browser = BROWSER_ALIASES[m[1]];
    target = m[2];
  }

  // "youtube in chrome", "open yt in chrome", "youtube on edge".
  if (!browser) {
    m = target.match(new RegExp('^(.+?)\\s+(?:in|on|with|using|via)\\s+(' + BROWSER_RE + ')$'));
    if (m) {
      target = m[1];
      browser = BROWSER_ALIASES[m[2]];
    }
  }

  // "youtube chrome me", "youtube chrome mein kholo".
  if (!browser) {
    m = target.match(new RegExp('^(.+?)\\s+(' + BROWSER_RE + ')\\s+(?:me|mein|par|pe|mai)$'));
    if (m) {
      target = m[1];
      browser = BROWSER_ALIASES[m[2]];
    }
  }

  const cleaned = cleanAppTarget(target);

  // The target itself is a browser: "open chrome", "open google chrome".
  if (BROWSER_ALIASES[cleaned]) {
    return { app: BROWSER_ALIASES[cleaned], browser: null };
  }

  // A website address belongs to the open-website skill, not here.
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(cleaned)) return null;

  const app = APP_ALIASES[cleaned];
  if (!app) return null;
  return { app, browser };
}

async function openApp(req: OpenCommand, ctx: SkillContext): Promise<string | null> {
  try {
    const res = await ctx.openAppRequest({ app: req.app, browser: req.browser ?? null });
    return res.message;
  } catch (err) {
    return 'Could not open the app: ' + (err as Error).message;
  }
}

// ---------- Reminders ----------

const UNIT_MS: Record<string, number> = {
  second: 1000,
  seconds: 1000,
  sec: 1000,
  secs: 1000,
  minute: 60000,
  minutes: 60000,
  min: 60000,
  mins: 60000,
  hour: 3600000,
  hours: 3600000,
  hr: 3600000,
  hrs: 3600000,
};

const HINDI_UNITS: Record<string, string> = {
  सेकंड: 'second',
  मिनट: 'minute',
  घंटा: 'hour',
  घंटे: 'hour',
};

interface ParsedReminder {
  ms: number;
  label: string;
  text: string;
}

function parseReminder(text: string): ParsedReminder | null {
  const make = (num: string, unitRaw: string, body: string): ParsedReminder | null => {
    const unit = HINDI_UNITS[unitRaw] || unitRaw.toLowerCase().replace(/s$/, '');
    const mult = UNIT_MS[unit] || UNIT_MS[unitRaw.toLowerCase()];
    const n = parseInt(num, 10);
    const cleanBody = (body || '').trim().replace(/^[:\-,\s]+/, '');
    if (!mult || !Number.isFinite(n) || n <= 0 || !cleanBody) return null;
    const label = n + ' ' + (unit === 'second' ? 'second' : unit === 'minute' ? 'minute' : 'hour') + (n === 1 ? '' : 's');
    return { ms: n * mult, label, text: cleanBody.slice(0, 200) };
  };

  const patterns: RegExp[] = [
    /remind\s+me\s+to\s+(.+?)\s+in\s+(\d+)\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?)\b/i,
    /remind\s+me\s+in\s+(\d+)\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?)\s*(?:to|about|that|for)?\s+(.+)$/i,
    /(?:set\s+(?:a\s+)?reminder|reminder)\s+(?:for|in)\s+(\d+)\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?)\s*(?:to|about|for)?\s+(.+)$/i,
    /(?:in\s+)?(\d+)\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?)\s+(?:me|mein|baad|later)\s*(?:mujhe\s+)?(?:yaad\s+dila(?:na|do)|remind\s+me|reminder)\s*(?:to|about|ki|ke\s+liye|:|-)?\s*(.+)$/i,
    /(\d+)\s*(सेकंड|मिनट|घंटा|घंटे)\s*(?:बाद|में)\s*(?:याद\s+दिलाना|याद\s+दिला\s+दो|मुझे\s+याद\s+दिलाना)\s*(.+)$/i,
  ];

  // Pattern 1 has the text first and the duration last.
  const p1 = text.match(patterns[0]);
  if (p1) return make(p1[2], p1[3], p1[1]);
  for (let i = 1; i < patterns.length; i++) {
    const m = text.match(patterns[i]);
    if (m) return make(m[1], m[2], m[3]);
  }
  return null;
}

function isReminderIntent(text: string): boolean {
  return (
    /^(?:please\s+)?(?:remind\s+me|set\s+(?:a\s+)?reminder|reminder\b|yaad\s+dila(?:na|do)|mujhe\b.*yaad\s+dila)/i.test(text) ||
    /याद\s+दिलाना|रिमाइंड/.test(text) ||
    /\d+\s*(?:secs?|seconds?|mins?|minutes?|hrs?|hours?)\s+(?:me|mein|baad|later)\s+(?:mujhe\s+)?yaad\s+dila/i.test(text)
  );
}

// ---------- Owner name ----------

function extractOwnerName(text: string): string | null {
  let m = text.match(
    /^(?:hi,?\s+|hello,?\s+)?my\s+name\s+is\s+([A-Za-z\u0900-\u097F][A-Za-z\u0900-\u097F .'-]{0,40}?)(?:\s+and\b|[,!.]|\s*$)/i,
  );
  if (m) return m[1].trim();
  m = text.match(
    /^(?:mera|meri)\s+na+m\s+([A-Za-z\u0900-\u097F][A-Za-z\u0900-\u097F .'-]{0,40}?)\s+hai\b/i,
  );
  if (m) return m[1].trim();
  m = text.match(/^मेरा\s+नाम\s+([\u0900-\u097F]+(?:\s+[\u0900-\u097F]+)?)\s+है/);
  if (m) return m[1].trim();
  return null;
}

// ---------- Date and time ----------

function normalizeShort(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/[?!.,।;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isTimeQuestion(rawText: string): boolean {
  const t = normalizeShort(rawText);
  if (!t || t.length > 60) return false;
  if (/कितने बजे|समय क्या|अभी समय|समय बताओ|टाइम क्या|क्या समय/.test(t)) return true;
  return /^(?:(?:hey\s+)?aira\s+)?(?:(?:what|whats|what'?s|tell me|tell|may i know|can you tell(?: me)?|batao|bata do)\s+)*(?:the\s+)?(?:current\s+|exact\s+|right\s+now\s+)?time(?:\s+(?:is it|now|hai|hain|kya hai|batao|bata do|please))?(?:\s+(?:now|please|right now|hai|hain))*$/.test(t) ||
    /^(?:(?:hey\s+)?aira\s+)?(?:what(?:'s| is) the time(?: now| right now)?|what time is it(?: now| right now)?|tell me the time|current time|time now|time please)$/.test(t) ||
    /^(?:abhi\s+)?(?:kitne\s+baje|kitne\s+baj\s+rahe)(?:\s+(?:hai|hain|hue|ho|rahe))?(?:\s+hai)?$/.test(t) ||
    /^(?:abhi\s+|abhi\s+ka\s+|is\s+|iss\s+|current\s+|aaj\s+ka\s+)?(?:time|samay)\s+(?:kya|kitna|batao|bata\s+do)(?:\s+(?:hai|hain|hua|hai ji))?$/.test(t) ||
    /^(?:abhi\s+ka\s+|abhi\s+|current\s+)?(?:time|samay)$/.test(t);
}

export function isDateQuestion(rawText: string): boolean {
  const t = normalizeShort(rawText);
  if (!t || t.length > 60) return false;
  if (/आज की तारीख|आज कौन सा दिन|आज क्या दिन|तारीख|तारीख क्या|आज की डेट/.test(t)) return true;
  return /^(?:(?:hey\s+)?aira\s+)?(?:date|todays date|today'?s date|today date|tareekh|tarikh|aaj ki tareekh|aaj ki tarikh|aaj ki date|aaj ka date|aaj tareekh|aaj tarikh|aaj)$/.test(t) ||
    /^(?:(?:hey\s+)?aira\s+)?(?:what(?:'s| is)\s+)?(?:today'?s\s+|the\s+|todays\s+)?date(?:\s+(?:today|is it|hai|hain|please))?$/.test(t) ||
    /^(?:what|which)\s+(?:date|day)\s+is\s+(?:it|today)(?:\s+today)?$/.test(t) ||
    /^(?:what(?:'s| is)\s+)?today'?s\s+(?:date|day)$/.test(t) ||
    /^(?:date|tareekh|tarikh)\s+(?:kya|batao|bata\s+do)(?:\s+(?:hai|hain))?$/.test(t) ||
    /^(?:aaj|today)\s+(?:ki\s+|ka\s+|ki\s+)?(?:date|tareekh|tarikh|day)(?:\s+(?:kya|hai|hain|batao)){0,2}$/.test(t) ||
    /^(?:aaj\s+)?(?:kya|kaun\s+sa|kaunsa)\s+(?:din|date|tareekh|tarikh)(?:\s+(?:hai|hain))?$/.test(t) ||
    /^(?:what\s+day\s+is\s+(?:it|today)|what\s+day\s+today)$/.test(t);
}

function dateAnswer(now: Date): string {
  return 'Today is ' + now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + '.';
}

function timeAnswer(now: Date): string {
  const tz = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch {
      return '';
    }
  })();
  return 'It is ' + now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + (tz ? ' (' + tz + ').' : '.');
}

function isDateTimeQuestion(rawText: string): boolean {
  const t = normalizeShort(rawText);
  return (
    t.length <= 50 &&
    /(?:date\s*(?:and|&|aur|\/)\s*time|time\s*(?:and|&|aur|\/)\s*date|date\s+time|time\s+date|tareekh\s+aur\s+samay|samay\s+aur\s+tareekh|din\s+aur\s+samay)/.test(t)
  );
}

export async function runLocalSkill(
  rawText: string,
  settings: Settings,
  ctx: SkillContext,
): Promise<string | null> {
  const text = (rawText || '').trim();
  if (!text || text.length > 400) return null;
  const skills = settings.skills;

  // Save the owner's name when they tell it.
  const newName = extractOwnerName(text);
  if (newName && newName.length >= 2) {
    ctx.setOwnerName(newName);
    return 'Nice to meet you, ' + newName + '! I will call you ' + newName + ' from now on.';
  }

  // Open apps and websites (Chrome, YouTube, VS Code, Notepad, Calculator, ...).
  if (skills.openApps) {
    const cmd = parseOpenCommand(text);
    if (cmd) {
      const reply = await openApp(cmd, ctx);
      if (reply) return reply;
    }
  }

  // Reminders.
  if (skills.reminder && isReminderIntent(text)) {
    const parsed = parseReminder(text);
    if (!parsed) {
      return 'I did not understand the reminder. Try: "remind me in 10 minutes to drink water".';
    }
    try {
      const res = await ctx.scheduleReminder(parsed.ms, parsed.text);
      if (!res || !res.ok) {
        return 'I could not set the reminder' + (res && res.error ? ': ' + res.error : '.');
      }
      return 'Okay, I will remind you in ' + parsed.label + ': ' + parsed.text + '.';
    } catch (err) {
      return 'I could not set the reminder: ' + (err as Error).message;
    }
  }

  // Open a website in the default browser.
  if (skills.openSite) {
    const m = text.match(/^(?:please\s+)?(?:open|kholo|khol\s+do|khol)\s+(?:site\s+|website\s+)?(.+)$/i);
    if (m) {
      const url = normalizeUrl(m[1]);
      if (url) {
        ctx.openUrl(url);
        return 'Opened ' + url + ' in your browser.';
      }
    }
  }

  // Remember a note.
  if (skills.remember) {
    const m = text.match(/^(?:remember(?:\s+this)?|yaad\s+rakho|please\s+remember)[:\s,-]+(.+)$/i);
    if (m && m[1].trim().length > 1) {
      const note = m[1].trim().slice(0, 300);
      ctx.addMemory(note);
      return 'Saved to Memory: ' + note;
    }
  }

  // Date and time, answered from this PC's clock.
  const dateQ = skills.date && isDateQuestion(text);
  const timeQ = skills.time && isTimeQuestion(text);
  if (dateQ || timeQ || isDateTimeQuestion(text)) {
    const now = new Date();
    const parts: string[] = [];
    if (dateQ || (!timeQ && isDateTimeQuestion(text))) parts.push(dateAnswer(now));
    if (timeQ || (!dateQ && isDateTimeQuestion(text))) parts.push(timeAnswer(now));
    if (parts.length > 0) return parts.join(' ');
  }

  // Simple maths.
  if (skills.calculate) {
    const m = text.match(/^(?:calculate|calc|what\s+is|what'?s|kitna\s+hota\s+hai)?\s*([0-9\s+\-*/().%^×÷]+)$/i);
    if (m) {
      const expr = m[1].trim();
      if (/[+\-*/^%×÷]/.test(expr) && /\d/.test(expr)) {
        const value = evalMath(expr);
        if (value !== null) {
          const rounded = Math.round(value * 1e10) / 1e10;
          return expr + ' = ' + String(rounded);
        }
      }
    }
  }

  return null;
}
