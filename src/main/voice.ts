import { app } from 'electron';
import { spawn, ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SpeakResult, SttResult, TtsInfo } from '../shared/types';

// All Windows speech work goes through Windows PowerShell 5.1 (powershell.exe) and
// the built-in System.Speech assembly. No extra packages are needed.

const VOICES_SCRIPT = [
  '$ErrorActionPreference = "Stop"',
  'try {',
  '  Add-Type -AssemblyName System.Speech',
  '  $s = New-Object System.Speech.Synthesis.SpeechSynthesizer',
  '  $names = @()',
  '  foreach ($v in $s.GetInstalledVoices()) { if ($v.Enabled) { $names += $v.VoiceInfo.Name } }',
  '  $s.Dispose()',
  '  [Console]::Out.Write(($names -join "`n"))',
  '} catch {',
  '  [Console]::Error.Write($_.Exception.Message)',
  '  exit 1',
  '}',
].join('\n');

const SPEAK_SCRIPT = [
  '$ErrorActionPreference = "Stop"',
  'try {',
  '  Add-Type -AssemblyName System.Speech',
  '  $text = [System.IO.File]::ReadAllText($args[0], [System.Text.Encoding]::UTF8)',
  '  $s = New-Object System.Speech.Synthesis.SpeechSynthesizer',
  '  $rate = 0',
  '  if ($args.Length -ge 3) { [void][int]::TryParse($args[2], [ref]$rate) }',
  '  if ($rate -lt -10) { $rate = -10 }',
  '  if ($rate -gt 10) { $rate = 10 }',
  '  $s.Rate = $rate',
  '  if ($args.Length -ge 2 -and $args[1]) {',
  '    try { $s.SelectVoice($args[1]) } catch { }',
  '  }',
  '  $s.Volume = 100',
  '  $s.Speak($text)',
  '  $s.Dispose()',
  '} catch {',
  '  [Console]::Error.Write($_.Exception.Message)',
  '  exit 1',
  '}',
].join('\n');

const STT_SCRIPT = [
  '$ErrorActionPreference = "Stop"',
  '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
  'try {',
  '  Add-Type -AssemblyName System.Speech',
  '  $r = New-Object System.Speech.Recognition.SpeechRecognitionEngine',
  '  $r.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))',
  '  $r.SetInputToDefaultAudioDevice()',
  '  $res = $r.Recognize([TimeSpan]::FromSeconds(8))',
  '  $r.Dispose()',
  '  if ($null -ne $res -and $res.Text) { [Console]::Out.Write($res.Text) } else { [Console]::Error.Write("NO_SPEECH"); exit 2 }',
  '} catch {',
  '  [Console]::Error.Write($_.Exception.Message)',
  '  exit 1',
  '}',
].join('\n');

export function scriptPath(name: string, content: string): string {
  const dir = path.join(app.getPath('userData'), 'ps-scripts');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  try {
    const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    if (current !== content) fs.writeFileSync(file, content, 'utf8');
  } catch {
    // If the folder is not writable, fall back to the temp folder.
    const tmpFile = path.join(os.tmpdir(), 'aira-' + name);
    fs.writeFileSync(tmpFile, content, 'utf8');
    return tmpFile;
  }
  return file;
}

function runPowerShell(
  args: string[],
  timeoutMs: number,
): Promise<{ code: number | null; stdout: string; stderr: string; timedOut: boolean }> {
  return new Promise((resolve) => {
    let child: ChildProcessWithoutNullStreams;
    try {
      child = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', ...args],
        { windowsHide: true },
      );
    } catch (err) {
      resolve({ code: -1, stdout: '', stderr: (err as Error).message, timedOut: false });
      return;
    }
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill();
      } catch {
        // ignore
      }
    }, timeoutMs);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d: string) => (stdout += d));
    child.stderr.on('data', (d: string) => (stderr += d));
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: err.message, timedOut });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut });
    });
  });
}

// ---------- Text to speech (Windows SAPI voices) ----------

let ttsInfoCache: TtsInfo | null = null;
let currentSpeak: ChildProcessWithoutNullStreams | null = null;
let currentSpeakResolve: (() => void) | null = null;

export async function getTtsInfo(force = false): Promise<TtsInfo> {
  if (ttsInfoCache && !force) return ttsInfoCache;
  if (process.platform !== 'win32') {
    ttsInfoCache = { available: false, voices: [], error: 'Windows voices are only available on Windows.' };
    return ttsInfoCache;
  }
  try {
    const file = scriptPath('voices.ps1', VOICES_SCRIPT);
    const res = await runPowerShell(['-File', file], 15000);
    if (res.code !== 0) {
      ttsInfoCache = {
        available: false,
        voices: [],
        error: (res.stderr || 'Could not read Windows voices.').trim().slice(0, 300),
      };
    } else {
      const voices = res.stdout
        .split(/\r?\n/)
        .map((v) => v.trim())
        .filter(Boolean);
      ttsInfoCache = {
        available: voices.length > 0,
        voices,
        error: voices.length > 0 ? undefined : 'No Windows speech voices are installed.',
      };
    }
  } catch (err) {
    ttsInfoCache = { available: false, voices: [], error: (err as Error).message };
  }
  return ttsInfoCache;
}

export async function speakText(
  text: string,
  opts?: { voice?: string; rate?: number },
): Promise<SpeakResult> {
  const clean = (text || '').trim();
  if (!clean) return { ok: false, error: 'Nothing to speak.' };
  if (process.platform !== 'win32') {
    return { ok: false, error: 'Windows voices are only available on Windows.' };
  }
  stopSpeaking();

  const info = await getTtsInfo();
  if (!info.available) {
    return { ok: false, error: info.error || 'No Windows speech voices are installed.' };
  }

  const tmpDir = path.join(os.tmpdir(), 'aira-tts');
  fs.mkdirSync(tmpDir, { recursive: true });
  const textFile = path.join(tmpDir, 'speak-' + Date.now() + '.txt');
  fs.writeFileSync(textFile, clean, 'utf8');
  const file = scriptPath('speak.ps1', SPEAK_SCRIPT);

  return new Promise<SpeakResult>((resolve) => {
    let settled = false;
    const finish = (result: SpeakResult) => {
      if (settled) return;
      settled = true;
      currentSpeak = null;
      currentSpeakResolve = null;
      try {
        fs.unlinkSync(textFile);
      } catch {
        // ignore
      }
      resolve(result);
    };

    let child: ChildProcessWithoutNullStreams;
    try {
      const voiceName = (opts?.voice || '').trim();
      const rate = Math.max(-10, Math.min(10, Math.round(Number(opts?.rate) || 0)));
      child = spawn(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          file,
          textFile,
          voiceName,
          String(rate),
        ],
        { windowsHide: true },
      );
    } catch (err) {
      finish({ ok: false, error: (err as Error).message });
      return;
    }

    currentSpeak = child;
    currentSpeakResolve = () => finish({ ok: true });
    let stderr = '';
    let stdout = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d: string) => (stdout += d));
    child.stderr.on('data', (d: string) => (stderr += d));
    child.on('error', (err) => finish({ ok: false, error: err.message }));
    child.on('close', (code) => {
      if (code === 0) finish({ ok: true });
      else finish({ ok: false, error: (stderr || stdout || 'Windows voice failed.').trim().slice(0, 300) });
    });
  });
}

export function stopSpeaking(): void {
  if (currentSpeak) {
    try {
      currentSpeak.kill();
    } catch {
      // ignore
    }
    currentSpeak = null;
  }
  if (currentSpeakResolve) {
    const done = currentSpeakResolve;
    currentSpeakResolve = null;
    done();
  }
}

// ---------- Speech to text (Windows built-in speech recognition) ----------

export async function getSttInfo(): Promise<{ available: boolean; reason?: string }> {
  if (process.platform !== 'win32') {
    return { available: false, reason: 'Windows speech recognition is only available on Windows.' };
  }
  try {
    const probe = [
      '$ErrorActionPreference = "Stop"',
      'try {',
      '  Add-Type -AssemblyName System.Speech',
      '  $i = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers()',
      '  if ($i.Count -gt 0) { [Console]::Out.Write("OK") } else { [Console]::Error.Write("NO_RECOGNIZER"); exit 2 }',
      '} catch { [Console]::Error.Write($_.Exception.Message); exit 1 }',
    ].join('\n');
    const file = scriptPath('stt-probe.ps1', probe);
    const res = await runPowerShell(['-File', file], 15000);
    if (res.code === 0 && res.stdout.includes('OK')) return { available: true };
    return {
      available: false,
      reason: (res.stderr || 'Windows speech recognition is not set up on this PC.').trim().slice(0, 300),
    };
  } catch (err) {
    return { available: false, reason: (err as Error).message };
  }
}

export async function listenWindows(): Promise<SttResult> {
  if (process.platform !== 'win32') {
    return { ok: false, error: 'Windows speech recognition is only available on Windows.' };
  }
  try {
    const file = scriptPath('stt.ps1', STT_SCRIPT);
    const res = await runPowerShell(['-File', file], 20000);
    const text = res.stdout.trim();
    if (res.code === 0 && text) return { ok: true, text };
    if (res.timedOut) {
      return { ok: false, error: 'Listening timed out. Check your microphone and try again.' };
    }
    if (res.code === 2 || /NO_SPEECH/i.test(res.stderr)) {
      return { ok: false, error: 'I did not hear any speech. Try again.' };
    }
    const err = res.stderr.trim();
    if (/No recognizer/i.test(err)) {
      return {
        ok: false,
        error: 'Windows speech recognition is not set up for your language. Use Windows voice typing (Win+H) instead.',
      };
    }
    return { ok: false, error: err ? err.slice(0, 300) : 'Speech recognition failed.' };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}
