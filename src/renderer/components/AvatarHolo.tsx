import { useEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import type { CharacterLook, GlowColor } from '../../shared/types';
import { GLOW_COLORS } from '../../shared/types';
import faceLong from '../assets/faces/face-long.jpg';
import faceBob from '../assets/faces/face-bob.jpg';
import faceVeil from '../assets/faces/face-veil.jpg';

export type AvatarState = 'idle' | 'listening' | 'thinking' | 'speaking';

export const FACE_IMAGES: Record<CharacterLook, string> = {
  long: faceLong,
  bob: faceBob,
  veil: faceVeil,
};

interface Props {
  look: CharacterLook;
  glow: GlowColor;
  strength: number;
  state: AvatarState;
  className?: string;
}

interface HoloPoint {
  x: number;
  y: number;
  b: number;
  ph: number;
}

interface FaceData {
  points: HoloPoint[];
  base: HTMLCanvasElement;
}

const CW = 180;
const CH = 132;

const faceCache = new Map<string, Promise<FaceData>>();

function buildFaceData(img: HTMLImageElement, glow: GlowColor): FaceData {
  const off = document.createElement('canvas');
  off.width = CW;
  off.height = CH;
  const o = off.getContext('2d', { willReadFrequently: true });
  if (!o) return { points: [], base: off };

  // Cover crop of the source image, centered.
  const sw = img.width;
  const sh = img.height;
  const cropW = Math.min(sw, sh * (CW / CH));
  const cropH = Math.min(sh, sw * (CH / CW));
  const sx = (sw - cropW) / 2;
  const sy = (sh - cropH) / 2;

  o.filter = 'grayscale(1) brightness(1.18) contrast(1.08)';
  o.drawImage(img, sx, sy, cropW, cropH, 0, 0, CW, CH);
  o.filter = 'none';

  const pixels = o.getImageData(0, 0, CW, CH).data;
  const points: HoloPoint[] = [];
  for (let y = 1; y < CH; y += 2) {
    for (let x = 0; x < CW; x += 2) {
      const i = (y * CW + x) * 4;
      const b = (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3 / 255;
      if (b > 0.14) {
        points.push({ x, y, b: Math.min(1, b), ph: x * 0.05 + y * 0.032 });
      }
    }
  }

  // Dim tinted base image for the soft glow behind the dots.
  const base = document.createElement('canvas');
  base.width = CW;
  base.height = CH;
  const bc = base.getContext('2d');
  if (bc) {
    bc.drawImage(off, 0, 0);
    bc.globalCompositeOperation = 'multiply';
    bc.fillStyle = GLOW_COLORS[glow];
    bc.fillRect(0, 0, CW, CH);
  }

  return { points, base };
}

function loadFaceData(look: CharacterLook, glow: GlowColor): Promise<FaceData> {
  const key = look + ':' + glow;
  const cached = faceCache.get(key);
  if (cached) return cached;
  const p = new Promise<FaceData>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        resolve(buildFaceData(img, glow));
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error('face image could not load'));
    img.src = FACE_IMAGES[look];
  });
  faceCache.set(key, p);
  p.catch(() => faceCache.delete(key));
  return p;
}

function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [45, 226, 230];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// A hologram of the chosen face: a dim tinted image, a field of drifting dots
// sampled from the image, and CSS glow that reacts to the voice state.
// Animations run at about 30 fps and stop when the window is hidden.
export default function AvatarHolo({ look, glow, strength, state, className }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dataRef = useRef<FaceData | null>(null);
  const stateRef = useRef<AvatarState>(state);
  stateRef.current = state;
  const strengthRef = useRef(strength);
  strengthRef.current = strength;
  const rgbRef = useRef<[number, number, number]>(hexToRgb(GLOW_COLORS[glow]));
  rgbRef.current = hexToRgb(GLOW_COLORS[glow]);

  useEffect(() => {
    let cancelled = false;
    dataRef.current = null;
    loadFaceData(look, glow)
      .then((data) => {
        if (!cancelled) dataRef.current = data;
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [look, glow]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let last = 0;
    let visible = !document.hidden;

    const onVisibility = () => {
      visible = !document.hidden;
      if (visible && !raf) raf = requestAnimationFrame(frame);
    };
    document.addEventListener('visibilitychange', onVisibility);

    const BUCKETS = 6;
    const buckets: HoloPoint[][] = Array.from({ length: BUCKETS }, () => []);

    const frame = (t: number) => {
      raf = 0;
      if (!visible) return;
      raf = requestAnimationFrame(frame);
      if (t - last < 32) return; // about 30 fps
      last = t;

      ctx.clearRect(0, 0, CW, CH);
      const data = dataRef.current;
      if (!data) return;
      const [r, g, b] = rgbRef.current;
      const st = stateRef.current;
      const k = 0.35 + (Math.max(0, Math.min(100, strengthRef.current)) / 100) * 0.65;

      // Soft base image.
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.42 * k;
      ctx.drawImage(data.base, 0, 0);
      ctx.globalAlpha = 1;

      // Points into brightness buckets.
      for (const bucket of buckets) bucket.length = 0;
      const breatheY = Math.sin(t * 0.0016) * 1.3;
      const driftRate = st === 'listening' ? 0.0011 : st === 'thinking' ? 0.0007 : st === 'speaking' ? 0.0009 : 0.0006;
      const driftAmp = st === 'listening' ? 2.2 : st === 'thinking' ? 0.8 : st === 'speaking' ? 1.5 : 1.2;

      for (const p of data.points) {
        let m = 0.72 + 0.2 * Math.sin(t * 0.0015 + p.ph);
        if (st === 'listening') m = 0.85 + 0.25 * Math.sin(t * 0.005 + p.x * 0.08);
        else if (st === 'thinking') m = 0.78 + 0.22 * Math.sin(t * 0.004 - p.y * 0.09);
        else if (st === 'speaking') m = 0.72 + 0.3 * Math.sin(t * 0.012 + p.ph);

        const alpha = p.b * m * k;
        if (alpha < 0.05) continue;
        const idx = Math.min(BUCKETS - 1, Math.floor(alpha * BUCKETS));
        buckets[idx].push(p);
      }

      for (let i = 0; i < BUCKETS; i++) {
        const bucket = buckets[i];
        if (bucket.length === 0) continue;
        const a = Math.min(1, ((i + 0.6) / BUCKETS) * 1.35);
        ctx.fillStyle = 'rgba(' + r + ',' + g + ',' + b + ',' + a.toFixed(3) + ')';
        for (const p of bucket) {
          const dx = Math.sin(t * driftRate + p.ph) * driftAmp;
          const dy = Math.cos(t * driftRate * 0.85 + p.ph * 0.9) * driftAmp * 0.6 + breatheY * (0.4 + p.y / CH);
          const size = p.b > 0.55 ? 1.6 : 1.3;
          ctx.fillRect(p.x + dx, p.y + dy, size, size);
        }
      }
    };

    raf = requestAnimationFrame(frame);

    return () => {
      if (raf) cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const color = GLOW_COLORS[glow];
  const style = {
    '--holo-color': color,
    '--holo-strength': String(Math.max(0, Math.min(100, strength)) / 100),
  } as CSSProperties;

  return (
    <div
      className={'avatar-holo avatar-holo-' + state + (className ? ' ' + className : '')}
      style={style}
      aria-hidden="true"
    >
      <div className="holo-aura" />
      <canvas ref={canvasRef} width={CW} height={CH} className="holo-canvas" />
      <div className="holo-glow holo-glow-face" />
      <div className="holo-scan" />
    </div>
  );
}
