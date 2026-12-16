import { Settings } from '../shared/types';

// Local skills that run on this PC without calling Gemini.
// Each one only answers when it really understands the message.

export interface SkillContext {
  openUrl: (url: string) => void;
  addMemory: (text: string) => void;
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

export async function runLocalSkill(
  rawText: string,
  settings: Settings,
  ctx: SkillContext,
): Promise<string | null> {
  const text = (rawText || '').trim();
  if (!text || text.length > 240) return null;
  const skills = settings.skills;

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
