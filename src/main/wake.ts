import { ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import { WakeState } from '../shared/types';
import { scriptPath } from './voice';

// Background wake-word listener. Uses Windows built-in speech recognition
// (System.Speech DictationGrammar) in a hidden PowerShell process.
// It writes READY when listening and WAKE:<heard text> when it hears the wake word.

const WAKE_SCRIPT = [
  '$ErrorActionPreference = "Stop"',
  '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
  'try {',
  '  Add-Type -AssemblyName System.Speech',
  '  $r = New-Object System.Speech.Recognition.SpeechRecognitionEngine',
  '  $r.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))',
  '  $r.SetInputToDefaultAudioDevice()',
  '  [Console]::Out.WriteLine("READY")',
  '  [Console]::Out.Flush()',
  '  while ($true) {',
  '    $res = $r.Recognize()',
  '    if ($null -ne $res -and $res.Text) {',
  '      $t = $res.Text.ToLowerInvariant()',
  '      if ($t -match "\\b(hey\\s+|ok\\s+|okay\\s+)?(aira|ayra|ira|era|aara|eyra)\\b") {',
  '        [Console]::Out.WriteLine("WAKE:" + $res.Text)',
  '        [Console]::Out.Flush()',
  '        break',
  '      }',
  '    }',
  '  }',
  '  $r.Dispose()',
  '} catch {',
  '  [Console]::Error.WriteLine($_.Exception.Message)',
  '  exit 1',
  '}',
].join('\n');

let proc: ChildProcessWithoutNullStreams | null = null;
let state: WakeState = { enabled: false, active: false };
let stateCb: ((s: WakeState) => void) | null = null;
let detectCb: ((text: string) => void) | null = null;
let outBuf = '';

export function initWake(callbacks: {
  onState?: (s: WakeState) => void;
  onDetect?: (text: string) => void;
}): void {
  stateCb = callbacks.onState || null;
  detectCb = callbacks.onDetect || null;
}

export function getWakeState(): WakeState {
  return { ...state };
}

function setState(patch: Partial<WakeState>): void {
  state = { ...state, ...patch };
  if (stateCb) stateCb(getWakeState());
}

function friendlyError(stderr: string): string {
  const text = (stderr || '').trim();
  if (!text) return 'Windows speech recognition stopped.';
  if (/no recognizer|installedrecognizers|recognizer/i.test(text)) {
    return 'Windows speech recognition is not set up on this PC.';
  }
  if (/audio device|microphone|audio input|no audio/i.test(text)) {
    return 'Windows could not open the microphone. Check that a microphone is connected and allowed.';
  }
  return text.slice(0, 200);
}

export function startWake(): WakeState {
  if (proc) {
    state = { ...state, enabled: true };
    return getWakeState();
  }
  if (process.platform !== 'win32') {
    setState({ enabled: true, active: false, error: 'Wake word is only available on Windows.' });
    return getWakeState();
  }
  outBuf = '';
  setState({ enabled: true, active: false, error: undefined });

  try {
    const file = scriptPath('wake.ps1', WAKE_SCRIPT);
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file],
      { windowsHide: true },
    );
    proc = child;
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    let err = '';

    child.stdout.on('data', (data: string) => {
      if (proc !== child) return;
      outBuf += data;
      let idx = outBuf.indexOf('\n');
      while (idx !== -1) {
        const line = outBuf.slice(0, idx).trim();
        outBuf = outBuf.slice(idx + 1);
        idx = outBuf.indexOf('\n');
        if (!line) continue;
        if (line === 'READY') {
          setState({ active: true, error: undefined });
        } else if (line.startsWith('WAKE:')) {
          const heard = line.slice(5).trim();
          proc = null;
          try {
            child.kill();
          } catch {
            // ignore
          }
          // Pause the listener so the mic is free for the question.
          setState({ enabled: true, active: false, error: undefined });
          if (detectCb) detectCb(heard);
          return;
        }
      }
    });

    child.stderr.on('data', (data: string) => {
      err += data;
    });

    child.on('error', (e) => {
      if (proc !== child) return;
      proc = null;
      setState({
        enabled: true,
        active: false,
        error: 'Could not start wake word: ' + e.message,
      });
    });

    child.on('close', () => {
      if (proc !== child) return;
      proc = null;
      setState({ enabled: true, active: false, error: friendlyError(err) });
    });
  } catch (e) {
    setState({
      enabled: true,
      active: false,
      error: 'Could not start wake word: ' + (e as Error).message,
    });
  }
  return getWakeState();
}

export function stopWake(enabled: boolean): WakeState {
  const child = proc;
  proc = null;
  if (child) {
    try {
      child.kill();
    } catch {
      // ignore
    }
  }
  setState({ enabled, active: false, error: undefined });
  return getWakeState();
}
