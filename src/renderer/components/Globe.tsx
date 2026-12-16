import { useEffect, useRef } from 'react';

interface Props {
  color?: string;
}

interface Dot {
  lat: number;
  lon: number;
}

const DOTS: Dot[] = [];
for (let lat = -80; lat <= 80; lat += 11) {
  const step = 12 / Math.max(0.35, Math.cos((lat * Math.PI) / 180));
  for (let lon = 0; lon < 360; lon += step) {
    DOTS.push({ lat: (lat * Math.PI) / 180, lon: (lon * Math.PI) / 180 });
  }
}

// A small dotted globe drawn on a canvas. Spins slowly, capped at about 30 fps,
// and stops when the window is hidden.
export default function Globe({ color = '#2de2e6' }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const colorRef = useRef(color);
  colorRef.current = color;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const W = canvas.width;
    const H = canvas.height;
    const cx = W / 2;
    const cy = H / 2;
    const R = Math.min(W, H) * 0.42;

    let raf = 0;
    let last = 0;
    let visible = !document.hidden;

    const onVisibility = () => {
      visible = !document.hidden;
      if (visible && !raf) raf = requestAnimationFrame(frame);
    };
    document.addEventListener('visibilitychange', onVisibility);

    const frame = (t: number) => {
      raf = 0;
      if (!visible) return;
      raf = requestAnimationFrame(frame);
      if (t - last < 32) return;
      last = t;

      ctx.clearRect(0, 0, W, H);
      const angle = t * 0.00022;

      // Faint sphere outline.
      ctx.strokeStyle = 'rgba(45, 226, 230, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.stroke();

      for (const d of DOTS) {
        const lon = d.lon + angle;
        const cosLat = Math.cos(d.lat);
        const x = cosLat * Math.sin(lon);
        const y = Math.sin(d.lat);
        const z = cosLat * Math.cos(lon);
        if (z <= 0) continue;
        const px = cx + x * R;
        const py = cy - y * R;
        const alpha = 0.12 + 0.8 * z;
        const size = 0.9 + z * 0.9;
        ctx.fillStyle = colorRef.current;
        ctx.globalAlpha = alpha;
        ctx.fillRect(px - size / 2, py - size / 2, size, size);
      }
      ctx.globalAlpha = 1;
    };

    raf = requestAnimationFrame(frame);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return <canvas ref={canvasRef} width={200} height={200} className="globe-canvas" aria-hidden="true" />;
}
