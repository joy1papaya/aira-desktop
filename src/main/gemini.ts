import type { WebContents } from 'electron';
import {
  ChatSendPayload,
  Language,
  MemoryNote,
  ModelId,
  Settings,
  TestKeyResult,
} from '../shared/types';

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

const LANGUAGE_RULES: Record<Language, string> = {
  english:
    'Always reply in clear, simple English.',
  hinglish:
    'Always reply in Hinglish: natural Hindi written in Latin script, mixed with common English words, the way Indian speakers chat. Keep it easy to read.',
  hindi:
    'Always reply in Hindi using Devanagari script (हिन्दी). Keep sentences simple and natural.',
};

export function buildSystemPrompt(
  language: Language,
  memories: MemoryNote[],
): string {
  const lines: string[] = [];
  lines.push(
    'You are Aira, a friendly and helpful personal assistant that lives on the user\'s Windows computer.',
  );
  lines.push(
    'You are honest, concise and practical. If you are not sure about something, say so.',
  );
  lines.push(LANGUAGE_RULES[language] ?? LANGUAGE_RULES.english);
  if (memories.length > 0) {
    lines.push('');
    lines.push('Things the user asked you to remember (use them when relevant):');
    for (const m of memories) {
      lines.push('- ' + m.text.replace(/\s+/g, ' ').trim());
    }
  }
  return lines.join('\n');
}

interface GeminiCandidate {
  content?: { parts?: { text?: string }[] };
  finishReason?: string;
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
  if (status === 404) {
    return 'The selected model was not found for this key. ' + (detail ? 'Details: ' + detail : '');
  }
  if (status === 429) {
    return 'Rate limit or quota reached (429). Wait a moment and try again. ' + (detail ? 'Details: ' + detail : '');
  }
  if (status >= 500) {
    return 'Google Gemini is having a problem (HTTP ' + status + '). Try again shortly.';
  }
  return 'Gemini error (HTTP ' + status + '): ' + (detail || 'Unknown error');
}

export async function testGeminiKey(
  apiKey: string,
  model: ModelId,
): Promise<TestKeyResult> {
  const key = (apiKey || '').trim();
  if (!key) return { ok: false, message: 'Enter an API key first.' };
  try {
    const res = await fetch(API_BASE + '/models/' + encodeURIComponent(model), {
      method: 'GET',
      headers: { 'x-goog-api-key': key },
    });
    const bodyText = await res.text();
    if (res.ok) {
      return { ok: true, message: 'Key works. Connected to Google Gemini (' + model + ').' };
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
          message: 'Key works, but the model "' + model + '" was not found. Pick another model.',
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

export interface ChatContext {
  settings: Settings;
  memories: MemoryNote[];
  controllers: Map<string, AbortController>;
}

export async function streamGeminiChat(
  sender: WebContents,
  payload: ChatSendPayload,
  ctx: ChatContext,
): Promise<void> {
  const { id, messages } = payload;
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

  const contents = (messages || [])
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

  let finishedNormally = false;
  try {
    const url =
      API_BASE +
      '/models/' +
      encodeURIComponent(settings.model) +
      ':streamGenerateContent?alt=sse';
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: buildSystemPrompt(settings.language, memories) }],
        },
        contents,
        generationConfig: { temperature: 0.7 },
      }),
      signal: controller.signal,
    });

    if (!res.ok || !res.body) {
      const text = await res.text().catch(() => '');
      send('chat:error', { id, message: extractError(res.status, text) });
      finishedNormally = true;
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let sawText = false;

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
        send('chat:error', {
          id,
          message: parsed.error.message || 'Gemini returned an error.',
        });
        return;
      }
      if (parsed.promptFeedback?.blockReason) {
        send('chat:error', {
          id,
          message:
            'The reply was blocked by Gemini (' + parsed.promptFeedback.blockReason + '). Try rephrasing.',
        });
        return;
      }
      const parts = parsed.candidates?.[0]?.content?.parts || [];
      const text = parts.map((p) => p.text || '').join('');
      if (text) {
        sawText = true;
        send('chat:chunk', { id, text });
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

    finishedNormally = true;
    if (!sawText) {
      send('chat:error', {
        id,
        message: 'Gemini sent an empty reply. Try again, or pick another model in Settings.',
      });
      return;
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
