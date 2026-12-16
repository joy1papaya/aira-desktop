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
  // Tinted, masked figure with a transparent background (keeps the silhouette sharp).
  figure: HTMLCanvasElement;
  // Soft blurred copy for the glow behind the figure.
  glow: HTMLCanvasElement;
  // Head area in canvas pixels, used for the face light.
  head: { x: number; y: number; r: number };
}

// Drawing resolution. Higher than the on-screen size for a clean, sharp figure.
const CW = 360;
const CH = 352;

// Crop of the source photo: full height, centred on the figure. The source
// photos are wide with the figure in the middle, so this frames head, hair,
// shoulders and chest without stretching.
const CROP_W_FRAC = 0.58;
const CROP_Y0_FRAC = 0.0;
const CROP_H_FRAC = 1.0;

const faceCache = new Map<string, Promise<FaceData>>();

function buildFaceData(img: HTMLImageElement, glow: GlowColor): FaceData {
  const off = document.createElement('canvas');
  off.width = CW;
  off.height = CH;
  const o = off.getContext('2d', { willReadFrequently: true });
  const empty = document.createElement('canvas');
  empty.width = CW;
  empty.height = CH;
  if (!o) return { points: [], figure: empty, glow: empty, head: { x: CW * 0.52, y: CH * 0.34, r: CW * 0.14 } };

  const sw = img.naturalWidth || img.width;
  const sh = img.naturalHeight || img.height;
  const cropH = sh * CROP_H_FRAC;
  const cropW = Math.min(sw, CROP_W_FRAC * sw);
  const sx = (sw - cropW) / 2;
  const sy = sh * CROP_Y0_FRAC;

  // Grayscale with stronger contrast so the figure stands out from the dark grid.
  o.filter = 'grayscale(1) brightness(1.06) contrast(1.55)';
  o.drawImage(img, sx, sy, cropW, cropH, 0, 0, CW, CH);
  o.filter = 'none';

  const src = o.getImageData(0, 0, CW, CH);
  const px = src.data;
  const [tr, tg, tb] = hexToRgb(GLOW_COLORS[glow]);

  // Build the masked figure: background grid and dark teal become transparent,
  // the luminous figure keeps its brightness. This gives a sharp silhouette.
  const figCanvas = document.createElement('canvas');
  figCanvas.width = CW;
  figCanvas.height = CH;
  const fc = figCanvas.getContext('2d');
  const out = fc ? fc.createImageData(CW, CH) : null;
  const points: HoloPoint[] = [];

  if (out && fc) {
    const d = out.data;
    let sumX = 0;
    let sumY = 0;
    let headCount = 0;
    for (let y = 0; y < CH; y++) {
      for (let x = 0; x < CW; x++) {
        const i = (y * CW + x) * 4;
        const lum = (px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11) / 255;
        // Keep only the bright figure; the backdrop is below ~0.22 after contrast.
        const mask = Math.max(0, Math.min(1, (lum - 0.2) / 0.28));
        if (mask <= 0) continue;
        const gain = 0.55 + 0.85 * Math.pow(lum, 0.9);
        d[i] = Math.min(255, tr * gain * mask + 180 * Math.pow(lum, 2.2) * mask);
        d[i + 1] = Math.min(255, tg * gain * mask + 180 * Math.pow(lum, 2.2) * mask);
        d[i + 2] = Math.min(255, tb * gain * mask + 180 * Math.pow(lum, 2.2) * mask);
        d[i + 3] = Math.min(255, 255 * Math.min(1, mask * (0.35 + lum)));
      }
    }
    fc.putImageData(out, 0, 0);

    // Sample particles from the masked figure: step 2 for higher density,
    // smaller dots so the face stays readable.
    for (let y = 2; y < CH - 2; y += 2) {
      for (let x = 2; x < CW - 2; x += 2) {
        const i = (y * CW + x) * 4;
        const lum = (px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11) / 255;
        const b = Math.max(0, Math.min(1, (lum - 0.3) / 0.5));
        if (b > 0.04) {
          points.push({ x, y, b, ph: x * 0.045 + y * 0.03 });
          if (y < CH * 0.48 && lum > 0.55) {
            sumX += x;
            sumY += y;
            headCount++;
          }
        }
      }
    }
    if (headCount > 0) {
      // The head cluster is the brightest area of the upper figure.
      const head = { x: sumX / headCount, y: sumY / headCount, r: CW * 0.13 };
      return { points, figure: figCanvas, glow: makeGlow(figCanvas), head };
    }
  }

  return { points, figure: figCanvas, glow: makeGlow(figCanvas), head: { x: CW * 0.52, y: CH * 0.34, r: CW * 0.14 } };
}

function makeGlow(figure: HTMLCanvasElement): HTMLCanvasElement {
  const g = document.createElement('canvas');
  g.width = CW;
  g.height = CH;
  const gc = g.getContext('2d');
  if (gc) {
    try {
      gc.filter = 'blur(9px)';
    } catch {
      // filter unsupported: plain copy
    }
    gc.drawImage(figure, 0, 0);
    gc.filter = 'none';
  }
  return g;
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

// A hologram of the chosen face: a sharp tinted figure with a soft glow behind
// it, plus drifting particles sampled from the photo. The face light follows
// the brightest spot of the head. About 30 fps, paused when the window is hidden.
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
      const k = 0.55 + (Math.max(0, Math.min(100, strengthRef.current)) / 100) * 0.45;
      const breathe = Math.sin(t * 0.0016);

      // 1. Soft glow behind the figure.
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(1, 0.42 * k * (1 + 0.12 * breathe));
      ctx.drawImage(data.glow, 0, 0);
      ctx.globalAlpha = 1;

      // 2. Sharp figure on top (normal blending keeps it crisp, not washed out).
      ctx.globalCompositeOperation = 'source-over';
      const shimmer =
        st === 'listening'
          ? 0.94 + 0.08 * Math.sin(t * 0.006)
          : st === 'thinking'
            ? 0.9 + 0.1 * Math.sin(t * 0.003)
            : st === 'speaking'
              ? 0.93 + 0.09 * Math.sin(t * 0.012)
              : 0.93 + 0.04 * breathe;
      ctx.globalAlpha = Math.max(0, Math.min(1, 0.82 * k * shimmer));
      ctx.drawImage(data.figure, 0, 0, CW, CH);
      ctx.globalAlpha = 1;

      // 3. Face light: a small bright spot where the face glows in the photo.
      const hx = data.head.x;
      const hy = data.head.y;
      const hr = data.head.r * (st === 'speaking' ? 1.15 + 0.25 * Math.sin(t * 0.012) : 1);
      const fg = ctx.createRadialGradient(hx, hy, 0, hx, hy, hr);
      const faceAlpha = st === 'listening' ? 0.42 : st === 'thinking' ? 0.26 : st === 'speaking' ? 0.38 : 0.22;
      fg.addColorStop(0, 'rgba(215,250,255,' + (faceAlpha * k).toFixed(3) + ')');
      fg.addColorStop(0.45, 'rgba(' + r + ',' + g + ',' + b + ',' + (faceAlpha * 0.55 * k).toFixed(3) + ')');
      fg.addColorStop(1, 'rgba(' + r + ',' + g + ',' + b + ',0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(hx, hy, hr, 0, Math.PI * 2);
      ctx.fill();

      // 4. Particles: small drifting dots over the figure.
      for (const bucket of buckets) bucket.length = 0;
      const breatheY = breathe * 1.1;
      const driftRate = st === 'listening' ? 0.0011 : st === 'thinking' ? 0.0007 : st === 'speaking' ? 0.0009 : 0.0006;
      const driftAmp = st === 'listening' ? 1.5 : st === 'thinking' ? 0.6 : st === 'speaking' ? 1.0 : 0.8;

      for (const p of data.points) {
        let m = 0.74 + 0.16 * Math.sin(t * 0.0015 + p.ph);
        if (st === 'listening') m = 0.84 + 0.2 * Math.sin(t * 0.005 + p.x * 0.08);
        else if (st === 'thinking') m = 0.78 + 0.18 * Math.sin(t * 0.004 - p.y * 0.09);
        else if (st === 'speaking') m = 0.74 + 0.24 * Math.sin(t * 0.012 + p.ph);

        const alpha = p.b * m * k;
        if (alpha < 0.06) continue;
        const idx = Math.min(BUCKETS - 1, Math.floor(alpha * BUCKETS));
        buckets[idx].push(p);
      }

      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < BUCKETS; i++) {
        const bucket = buckets[i];
        if (bucket.length === 0) continue;
        const a = Math.min(0.85, ((i + 0.6) / BUCKETS) * 0.9);
        ctx.fillStyle = 'rgba(' + r + ',' + g + ',' + b + ',' + a.toFixed(3) + ')';
        for (const p of bucket) {
          const dx = Math.sin(t * driftRate + p.ph) * driftAmp;
          const dy = Math.cos(t * driftRate * 0.85 + p.ph * 0.9) * driftAmp * 0.6 + breatheY * (0.3 + p.y / CH);
          const size = p.b > 0.6 ? 1.25 : 1.0;
          ctx.fillRect(p.x + dx, p.y + dy, size, size);
        }
      }
      ctx.globalCompositeOperation = 'source-over';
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
      <div className="holo-scan" />
    </div>
  );
}
