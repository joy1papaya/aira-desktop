import type { WebContents } from 'electron';
import {
  ChatSendPayload,
  GeminiModel,
  Language,
  ListModelsResult,
  MemoryNote,
  ModelId,
  Personality,
  Settings,
  TestKeyResult,
} from '../shared/types';
import { buildQuickSkillPrompt } from '../shared/prompts';
import { OPEN_APP_TOOL_DECLARATION } from './app-index';

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

function normalizeModel(model: ModelId | string): string {
  return String(model || '').trim().replace(/^models\//, '');
}

const LANGUAGE_RULES: Record<Language, string> = {
  english:
    'Always reply in clear, simple English.',
  hinglish:
    'Always reply in Hinglish: natural Hindi written in Latin script, mixed with common English words, the way Indian speakers chat. Keep it easy to read.',
  hindi:
    'Always reply in Hindi using Devanagari script (हिन्दी). Keep sentences simple and natural.',
};

const PERSONALITY_RULES: Record<Personality, string> = {
  friendly:
    'Your personality is Friendly. Be warm, friendly and helpful. Use simple, natural words. Be encouraging and easy to talk to.',
  professional:
    'Your personality is Professional. Be clear, direct and professional. Keep replies structured and to the point.',
  funny:
    'Your personality is Funny. Be cheerful and lightly funny. Add a small touch of humour when it fits, but stay helpful and correct.',
  caring:
    'Your personality is Caring. Be gentle, patient and caring. Show empathy and support, and keep the user calm and encouraged.',
};

export function currentClockLine(now: Date): string {
  const tz = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'local time';
    } catch {
      return 'local time';
    }
  })();
  const dateStr = now.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const timeStr = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return (
    'Current date and time on this PC: ' +
    dateStr +
    ', ' +
    timeStr +
    ' (' +
    tz +
    '). This is the real clock of the PC. Use it for every date or time question. Never guess the date.'
  );
}

export function buildSystemPrompt(
  settings: Settings,
  memories: MemoryNote[],
  skillPrompt?: string,
): string {
  const lines: string[] = [];
  lines.push(
    'You are Aira, a helpful personal assistant that lives on the user\'s Windows computer.',
  );
  lines.push('You are honest, concise and practical. If you are not sure about something, say so.');
  lines.push(PERSONALITY_RULES[settings.personality] ?? PERSONALITY_RULES.friendly);
  lines.push(LANGUAGE_RULES[settings.language] ?? LANGUAGE_RULES.english);
  lines.push(currentClockLine(new Date()));
  lines.push(
    'Never say phrases like "ya jo bhi aapke system ki current date hai" or "aap apne taskbar me dekh sakte hain" or "check your taskbar". Never tell the user that you cannot read the clock or cannot see today\'s date. The PC clock is given above: answer date and time questions directly from it, in the user\'s language.',
  );
  lines.push(
    'You have voice output: every reply you send is spoken out loud by Aira when Speak is on. Never say that you have no voice output, that you cannot speak, or that you can only reply in text. If the user says "speak", "bolo" or "aawaz me bolo", reply with a short line they can hear.',
  );
  lines.push(
    'To open any installed Windows application, use the open_app tool. Never claim an application was opened unless the tool confirms successful launch.',
  );
  lines.push(
    'You can open apps, browsers and websites on this PC with the open_app tool. Never say that you cannot open apps or a browser on Windows, and never tell the user to open a site themselves. Use open_app for requests like "open yt", "open chrome", "chrome me youtube kholo", "kholoo", "open it". If the user gives no name ("kholo", "open it"), call open_app with the app or website from the earlier message in this conversation. Report only what the tool returns: if it succeeds, say it opened; if it fails, say why in one line and name the closest apps it returned. Never write a line like "khol rahi hoon" before the tool has confirmed success.',
  );
  if (settings.ownerName.trim()) {
    lines.push(
      'The user\'s name is ' +
        settings.ownerName.trim() +
        '. Address them by name sometimes, in a natural way.',
    );
  } else {
    lines.push('You do not know the user\'s name yet. If it fits naturally, you may ask for it once.');
  }
  if (skillPrompt) {
    lines.push('');
    lines.push('Task mode (follow this for this reply):');
    lines.push(skillPrompt);
  }
  if (memories.length > 0) {
    lines.push('');
    lines.push('Things the user asked you to remember (use them when relevant):');
    for (const m of memories) {
      lines.push('- ' + m.text.replace(/\s+/g, ' ').trim());
    }
  }
  return lines.join('\n');
}

// Ask Aira to use Google Search for clear search requests and live topics.
export function needsWebSearch(rawText: string): boolean {
  const text = (rawText || '').trim();
  if (!text) return false;
  if (/^(?:please\s+)?(?:search|google|look\s+up|find\s+out\s+about|khoj|dhundo|search\s+karo)\b/i.test(text)) {
    return true;
  }
  return /\b(search\s+for|search\s+the\s+web|google\s+it|latest|breaking\s+news|news\s+today|today'?s\s+news|current\s+news|currently|right\s+now|live\s+score|weather|temperature|forecast|stock\s+price|share\s+price|exchange\s+rate|match\s+result|who\s+won|trending|newest|recent\s+news|in\s+2025|in\s+2026|aaj\s+ka|aaj\s+ki|abhi\s+ka|abhi\s+ki|taza\s+khabar|taaza\s+khabar)\b/i.test(
    text,
  ) || /खोज|समाचार|ताज़ा|आज की|मौसम|भाव|स्कोर/.test(text);
}

interface GeminiFunctionCall {
  name?: string;
  args?: Record<string, unknown>;
}

interface GeminiPart {
  text?: string;
  functionCall?: GeminiFunctionCall;
}

interface GeminiCandidate {
  content?: { parts?: GeminiPart[] };
  finishReason?: string;
  groundingMetadata?: {
    groundingChunks?: { web?: { uri?: string; title?: string } }[];
  };
}

interface GeminiResponse {
  candidates?: GeminiCandidate[];
  promptFeedback?: { blockReason?: string };
  error?: { code?: number; message?: string; status?: string };
}

function extractError(status: number, bodyText: string): string {
  let detail = '';
  try {
    const parsed = JSON.parse(bodyText) as GeminiResponse;
    detail = parsed.error?.message || '';
  } catch {
    detail = bodyText.slice(0, 300);
  }
  if (status === 400 && /API key not valid|API_KEY_INVALID/i.test(detail)) {
    return 'The API key is not valid. Check the key in Settings.';
  }
  if (status === 403) {
    return 'Google refused the request (403). The key may be restricted or the API is not enabled. ' + (detail ? 'Details: ' + detail : '');
  }
  if (status === 404 || /no longer available|is not found|not supported for generateContent/i.test(detail)) {
    return 'This model is not available for your key. Pick another model in Settings. ' + (detail ? 'Details: ' + detail : '');
  }
  if (status === 429) {
    return 'Rate limit or quota reached (429). Wait a moment and try again. ' + (detail ? 'Details: ' + detail : '');
  }
  if (status >= 500) {
    return 'Google Gemini is having a problem (HTTP ' + status + '). Try again shortly.';
  }
  return 'Gemini error (HTTP ' + status + '): ' + (detail || 'Unknown error');
}

interface GeminiApiModel {
  name?: string;
  displayName?: string;
  supportedGenerationMethods?: string[];
}

interface GeminiListResponse {
  models?: GeminiApiModel[];
  nextPageToken?: string;
}

export async function listGeminiModels(apiKey: string): Promise<ListModelsResult> {
  const key = (apiKey || '').trim();
  if (!key) return { ok: false, models: [], message: 'Enter an API key first.' };
  try {
    const found: GeminiModel[] = [];
    let pageToken = '';
    for (let page = 0; page < 10; page++) {
      const url =
        API_BASE +
        '/models?pageSize=1000' +
        (pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : '');
      const res = await fetch(url, {
        method: 'GET',
        headers: { 'x-goog-api-key': key },
      });
      const bodyText = await res.text();
      if (!res.ok) {
        return { ok: false, models: [], message: extractError(res.status, bodyText) };
      }
      let parsed: GeminiListResponse;
      try {
        parsed = JSON.parse(bodyText) as GeminiListResponse;
      } catch {
        return { ok: false, models: [], message: 'Google sent an unexpected reply.' };
      }
      for (const m of parsed.models || []) {
        const id = normalizeModel(m.name || '');
        const methods = m.supportedGenerationMethods || [];
        if (!id || !id.startsWith('gemini-')) continue;
        if (!methods.includes('generateContent')) continue;
        found.push({ id, displayName: m.displayName || id });
      }
      pageToken = parsed.nextPageToken || '';
      if (!pageToken) break;
    }
    const seen = new Set<string>();
    const models = found
      .filter((m) => {
        if (seen.has(m.id)) return false;
        seen.add(m.id);
        return true;
      })
      .sort((a, b) => a.id.localeCompare(b.id));
    if (models.length === 0) {
      return {
        ok: false,
        models: [],
        message: 'No chat models found for this key. Keeping the current list.',
      };
    }
    return { ok: true, models };
  } catch (err) {
    const e = err as Error;
    return {
      ok: false,
      models: [],
      message: 'Could not reach Google. Check your internet connection. (' + e.message + ')',
    };
  }
}

export async function testGeminiKey(
  apiKey: string,
  model: ModelId,
): Promise<TestKeyResult> {
  const key = (apiKey || '').trim();
  if (!key) return { ok: false, message: 'Enter an API key first.' };
  const modelId = normalizeModel(model) || 'gemini-3.5-flash-lite';
  try {
    const res = await fetch(API_BASE + '/models/' + encodeURIComponent(modelId), {
      method: 'GET',
      headers: { 'x-goog-api-key': key },
    });
    const bodyText = await res.text();
    if (res.ok) {
      return { ok: true, message: 'Key works. Connected to Google Gemini (' + modelId + ').' };
    }
    const msg = extractError(res.status, bodyText);
    if (res.status === 404) {
      // Key itself may be fine but the model name is not served. Check the model list.
      const list = await fetch(API_BASE + '/models?pageSize=1', {
        method: 'GET',
        headers: { 'x-goog-api-key': key },
      });
      if (list.ok) {
        return {
          ok: true,
          message: 'Key works, but this model is not available for your key. Pick another model in Settings.' + ' (Model: ' + modelId + ')',
        };
      }
      const listText = await list.text();
      return { ok: false, message: extractError(list.status, listText) };
    }
    return { ok: false, message: msg };
  } catch (err) {
    const e = err as Error;
    return {
      ok: false,
      message: 'Could not reach Google. Check your internet connection. (' + e.message + ')',
    };
  }
}

export interface ToolResult {
  ok: boolean;
  message: string;
  closest?: string[];
  ambiguous?: string[];
}

export interface ChatContext {
  settings: Settings;
  memories: MemoryNote[];
  controllers: Map<string, AbortController>;
  // Runs the open_app tool on this PC.
  openApp?: (name: string) => Promise<ToolResult>;
}

export async function streamGeminiChat(
  sender: WebContents,
  payload: ChatSendPayload,
  ctx: ChatContext,
): Promise<void> {
  const { id, messages, skill } = payload;
  const { settings, memories, controllers } = ctx;

  const send = (channel: string, data: unknown) => {
    if (!sender.isDestroyed()) sender.send(channel, data);
  };

  const apiKey = (settings.apiKey || '').trim();
  if (!apiKey) {
    send('chat:error', {
      id,
      message: 'No API key is saved. Add your Google Gemini API key in Settings.',
    });
    return;
  }

  const modelId = normalizeModel(settings.model) || 'gemini-3.5-flash-lite';

  const contents: { role: string; parts: Record<string, unknown>[] }[] = (messages || [])
    .filter((m) => m && typeof m.content === 'string' && m.content.trim().length > 0)
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

  if (contents.length === 0) {
    send('chat:error', { id, message: 'There is nothing to send.' });
    return;
  }

  const controller = new AbortController();
  controllers.set(id, controller);

  const lastUserText =
    [...(messages || [])]
      .reverse()
      .find((m) => m && m.role === 'user' && typeof m.content === 'string')?.content || '';
  const skillPrompt = buildQuickSkillPrompt(skill);
  const systemText = buildSystemPrompt(settings, memories, skillPrompt);
  const wantSearch = !!settings.skills.search && !skill && needsWebSearch(lastUserText);
  const fnTool = { functionDeclarations: [OPEN_APP_TOOL_DECLARATION] };
  const searchTool = { google_search: {} };
  const url =
    API_BASE +
    '/models/' +
    encodeURIComponent(modelId) +
    ':streamGenerateContent?alt=sse';
  const post = (body: unknown) =>
    fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

  const searchNote =
    '(Web search is not available for this model, so this reply may not use live results.)\n\n';

  let finishedNormally = false;
  try {
    let roundContents = contents;
    let sawText = false;
    let searchNoted = false;
    let functionRounds = 0;
    const sources: { title: string; uri: string }[] = [];

    const emitSearchNote = () => {
      if (!wantSearch || searchNoted) return;
      searchNoted = true;
      send('chat:chunk', { id, text: searchNote });
    };

    for (;;) {
      // Tools to offer: Google Search (for live questions) and open_app.
      const variants: { tools: unknown[] | null }[] = [];
      if (wantSearch) {
        variants.push({ tools: [searchTool, fnTool] });
        variants.push({ tools: [fnTool] });
        variants.push({ tools: null });
      } else {
        variants.push({ tools: [fnTool] });
        variants.push({ tools: null });
      }

      const buildBody = (tools: unknown[] | null) => ({
        systemInstruction: { parts: [{ text: systemText }] },
        contents: roundContents,
        generationConfig: {
          temperature: skill === 'fun' || skill === 'story' ? 0.9 : 0.7,
        },
        ...(tools ? { tools } : {}),
      });

      // Try with the tools first. If the model rejects a tool, retry with fewer
      // tools; never crash. Search fallback adds a short note to the reply.
      let res: Response | null = null;
      let usedTools: unknown[] | null = null;
      let lastErrStatus = 0;
      let lastErrBody = '';
      for (let i = 0; i < variants.length; i++) {
        const variant = variants[i];
        const attempt = await post(buildBody(variant.tools));
        if (attempt.ok && attempt.body) {
          res = attempt;
          usedTools = variant.tools;
          break;
        }
        lastErrStatus = attempt.status;
        lastErrBody = await attempt.text().catch(() => '');
        // Only tool-related rejections fall through to the next variant.
        const canRetry =
          i < variants.length - 1 &&
          [400, 404, 422].includes(attempt.status) &&
          (variant.tools !== null || wantSearch) &&
          (i > 0 || /tool|function|google[_\s]?search|not\s+supported|unsupported|invalid|unknown\s+name|declaration/i.test(lastErrBody));
        if (!canRetry) break;
      }

      if (!res || !res.body) {
        send('chat:error', { id, message: extractError(lastErrStatus || 500, lastErrBody) });
        return;
      }

      // Search was wanted but the model did not get the Search tool.
      if (wantSearch && !(usedTools && usedTools.some((t) => t === searchTool))) {
        emitSearchNote();
      }

      // Read one streamed reply. It can contain text, a function call, or both.
      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let streamError = false;
      const functionCalls: { name: string; args: Record<string, unknown> }[] = [];

      const handleLine = (line: string) => {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) return;
        const data = trimmed.slice(5).trim();
        if (!data || data === '[DONE]') return;
        let parsed: GeminiResponse;
        try {
          parsed = JSON.parse(data) as GeminiResponse;
        } catch {
          return;
        }
        if (parsed.error) {
          streamError = true;
          send('chat:error', {
            id,
            message: parsed.error.message || 'Gemini returned an error.',
          });
          return;
        }
        if (parsed.promptFeedback?.blockReason) {
          streamError = true;
          send('chat:error', {
            id,
            message:
              'The reply was blocked by Gemini (' + parsed.promptFeedback.blockReason + '). Try rephrasing.',
          });
          return;
        }
        const candidate = parsed.candidates?.[0];
        const parts = candidate?.content?.parts || [];
        const callParts = parts.filter((p) => p && p.functionCall && p.functionCall.name);
        if (callParts.length > 0) {
          // A function call step. Do not show any text from this step: the model
          // may be promising to open something before the tool has run.
          for (const p of callParts) {
            const fc = p.functionCall as GeminiFunctionCall;
            const args =
              fc.args && typeof fc.args === 'object' ? (fc.args as Record<string, unknown>) : {};
            functionCalls.push({ name: String(fc.name || ''), args });
          }
        } else {
          const text = parts.map((p) => (p && typeof p.text === 'string' ? p.text : '')).join('');
          if (text) {
            sawText = true;
            send('chat:chunk', { id, text });
          }
        }
        const chunks = candidate?.groundingMetadata?.groundingChunks || [];
        for (const c of chunks) {
          const uri = c && c.web && typeof c.web.uri === 'string' ? c.web.uri : '';
          const title = c && c.web && typeof c.web.title === 'string' ? c.web.title : '';
          if (!uri) continue;
          if (sources.some((s) => s.uri === uri)) continue;
          sources.push({ title: title || uri, uri });
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nlIndex = buffer.indexOf('\n');
        while (nlIndex !== -1) {
          const line = buffer.slice(0, nlIndex);
          buffer = buffer.slice(nlIndex + 1);
          handleLine(line);
          nlIndex = buffer.indexOf('\n');
        }
      }
      buffer += decoder.decode();
      if (buffer.trim()) handleLine(buffer);

      if (streamError) return;

      // Run the requested tools, send the results back, and let the model answer.
      if (functionCalls.length > 0 && ctx.openApp) {
        if (functionRounds >= 3) {
          send('chat:error', {
            id,
            message: 'The open-app tool did not finish after 3 tries. Please try again.',
          });
          return;
        }
        functionRounds++;
        const responseParts: Record<string, unknown>[] = [];
        const modelParts: Record<string, unknown>[] = [];
        for (const call of functionCalls) {
          modelParts.push({ functionCall: { name: call.name, args: call.args } });
          let result: ToolResult;
          if (call.name === 'open_app') {
            const name = String(call.args && call.args.name !== undefined ? call.args.name : '');
            try {
              result = await ctx.openApp(name);
            } catch (err) {
              result = { ok: false, message: 'Could not open ' + name + ': ' + (err as Error).message };
            }
          } else {
            result = { ok: false, message: 'Unknown tool: ' + call.name };
          }
          responseParts.push({
            functionResponse: { name: call.name, response: result },
          });
        }
        roundContents = [
          ...roundContents,
          { role: 'model', parts: modelParts },
          { role: 'user', parts: responseParts },
        ];
        continue;
      }

      // A function call arrived but no tool runner is available.
      if (functionCalls.length > 0) {
        send('chat:error', { id, message: 'The open-app tool is not available right now.' });
        return;
      }

      break;
    }

    finishedNormally = true;
    if (!sawText) {
      send('chat:error', {
        id,
        message: 'Gemini sent an empty reply. Try again, or pick another model in Settings.',
      });
      return;
    }
    if (sources.length > 0) {
      const list = sources
        .slice(0, 6)
        .map((s) => '- ' + s.title + ': ' + s.uri)
        .join('\n');
      send('chat:chunk', { id, text: '\n\nSources:\n' + list });
    }
    send('chat:done', { id, aborted: false });
  } catch (err) {
    const e = err as Error;
    if (e && e.name === 'AbortError') {
      finishedNormally = true;
      send('chat:done', { id, aborted: true });
    } else {
      finishedNormally = true;
      send('chat:error', {
        id,
        message: 'Could not reach Google Gemini. Check your internet connection. (' + e.message + ')',
      });
    }
  } finally {
    controllers.delete(id);
    if (!finishedNormally) {
      send('chat:done', { id, aborted: false });
    }
  }
}
