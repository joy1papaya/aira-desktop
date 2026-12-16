import { Settings } from '../shared/types';

// Local skills that run on this PC without calling Gemini.
// Each one only answers when it really understands the message.

export interface SkillContext {
  openUrl: (url: string) => void;
  openApp: (command: string) => Promise<{ ok: boolean }>;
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

interface AppTarget {
  names: string[];
  label: string;
  command?: string;
  url?: string;
}

const APPS: AppTarget[] = [
  {
    names: ['google chrome', 'chrome'],
    label: 'Chrome',
    command: 'chrome',
    url: 'https://www.google.com/chrome/',
  },
  {
    names: ['visual studio code', 'vs code', 'vscode', 'vs-code'],
    label: 'VS Code',
    command: 'code',
    url: 'https://code.visualstudio.com/',
  },
  { names: ['youtube'], label: 'YouTube', url: 'https://www.youtube.com/' },
  { names: ['notepad'], label: 'Notepad', command: 'notepad' },
  { names: ['calculator', 'calc'], label: 'Calculator', command: 'calc' },
];

function cleanAppName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[.!?]+$/g, '')
    .replace(/^(?:the|my)\s+/i, '')
    .replace(/^(?:app|application)\s+/i, '')
    .replace(/\s+(?:app|application)$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractOpenTarget(text: string): string | null {
  // "open chrome", "launch the chrome app", "start vs code", "kholo chrome"
  let m = text.match(
    /^(?:please\s+)?(?:open|launch|start|kholo|khol\s+do|khol)\s+(.+)$/i,
  );
  if (m) return m[1];
  // "chrome kholo", "youtube khol do", "vs code open karo"
  m = text.match(/^(.+?)\s+(?:kholo|khol\s+do|khol|open\s+karo|chalu\s+karo)$/i);
  if (m) return m[1];
  return null;
}

async function tryOpenApp(
  targetRaw: string,
  ctx: SkillContext,
): Promise<string | null> {
  const target = cleanAppName(targetRaw);
  if (!target) return null;
  const app = APPS.find((a) => a.names.includes(target));
  if (!app) return null;

  if (app.command) {
    let ok = false;
    try {
      const res = await ctx.openApp(app.command);
      ok = !!(res && res.ok);
    } catch {
      ok = false;
    }
    if (ok) return 'Opened ' + app.label + ' on this PC.';
    if (app.url) {
      ctx.openUrl(app.url);
      return app.label + ' was not found on this PC, so I opened its website instead.';
    }
    return app.label + ' was not found on this PC.';
  }
  if (app.url) {
    ctx.openUrl(app.url);
    return 'Opened ' + app.label + ' in your browser.';
  }
  return null;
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
  return /^(?:please\s+)?(?:remind\s+me|set\s+(?:a\s+)?reminder|reminder\b|yaad\s+dila(?:na|do)|mujhe\b.*yaad\s+dila)/i.test(
    text,
  ) || /याद\s+दिलाना|रिमाइंड/.test(text) || /\d+\s*(?:secs?|seconds?|mins?|minutes?|hrs?|hours?)\s+(?:me|mein|baad|later)\s+(?:mujhe\s+)?yaad\s+dila/i.test(text);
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

  // Open apps (Chrome, YouTube, VS Code, Notepad, Calculator).
  if (skills.openApps) {
    const target = extractOpenTarget(text);
    if (target) {
      const reply = await tryOpenApp(target, ctx);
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
    const m = text.match(/^(?:open|kholo|khol\s+do|khol)\s+(?:site\s+|website\s+)?(.+)$/i);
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

  // Time.
  if (skills.time) {
    if (
      /\b(what\s+time\s+is\s+it|what'?s\s+the\s+time|current\s+time|time\s+now|kitne\s+baje|samay\s+kya|abhi\s+kitna\s+samay)\b/i.test(
        text,
      ) ||
      /कितने बजे|समय क्या|अभी समय/.test(text)
    ) {
      const now = new Date();
      const t = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      return 'It is ' + t + ' on this PC.';
    }
  }

  // Date.
  if (skills.date) {
    if (
      /\b(what('?s|\s+is)\s+(today'?s\s+)?date|today'?s\s+date|date\s+today|what\s+day\s+is\s+(it|today)|aaj\s+ki\s+tareekh|aaj\s+kya\s+din)\b/i.test(
        text,
      ) ||
      /आज की तारीख|आज कौन सा दिन|आज क्या दिन/.test(text)
    ) {
      const now = new Date();
      return (
        'Today is ' +
        now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) +
        '.'
      );
    }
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
