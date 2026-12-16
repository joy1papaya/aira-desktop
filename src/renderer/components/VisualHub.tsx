import { useEffect, useRef } from 'react';

const PROMPTS = [
  'Explain quantum computing in simple words',
  'Write a short polite email to my boss',
  'Plan my day in 5 steps',
  'Tell me a fun fact about space',
];

interface Vec {
  x: number;
  y: number;
  z: number;
}

function makeShape(): { verts: Vec[]; edges: [number, number][] } {
  const phi = (1 + Math.sqrt(5)) / 2;
  const raw: Vec[] = [];
  for (const a of [-1, 1]) {
    for (const b of [-phi, phi]) {
      raw.push({ x: 0, y: a, z: b });
      raw.push({ x: a, y: b, z: 0 });
      raw.push({ x: b, y: 0, z: a });
    }
  }
  const edges: [number, number][] = [];
  for (let i = 0; i < raw.length; i++) {
    for (let j = i + 1; j < raw.length; j++) {
      const dx = raw[i].x - raw[j].x;
      const dy = raw[i].y - raw[j].y;
      const dz = raw[i].z - raw[j].z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < 2.05) edges.push([i, j]);
    }
  }
  return { verts: raw, edges };
}

const SHAPE = makeShape();

// Small rotating wireframe shape drawn on a canvas (about 30 fps, paused when hidden).
export default function VisualHub({ color, onPrompt }: { color: string; onPrompt: (text: string) => void }) {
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
    const S = Math.min(W, H) * 0.3;

    let raf = 0;
    let last = 0;
    let visible = !document.hidden;
    const onVisibility = () => {
      visible = !document.hidden;
      if (visible && !raf) raf = requestAnimationFrame(frame);
    };
    document.addEventListener('visibilitychange', onVisibility);

    const project = (v: Vec, ry: number, rx: number) => {
      const cyy = Math.cos(ry);
      const syy = Math.sin(ry);
      const x1 = v.x * cyy + v.z * syy;
      const z1 = -v.x * syy + v.z * cyy;
      const cxx = Math.cos(rx);
      const sxx = Math.sin(rx);
      const y1 = v.y * cxx - z1 * sxx;
      const z2 = v.y * sxx + z1 * cxx;
      const k = 3.2 / (3.2 + z2);
      return { x: cx + x1 * S * k, y: cy - y1 * S * k, z: z2 };
    };

    const frame = (t: number) => {
      raf = 0;
      if (!visible) return;
      raf = requestAnimationFrame(frame);
      if (t - last < 32) return;
      last = t;

      ctx.clearRect(0, 0, W, H);
      const ry = t * 0.0005;
      const rx = 0.35 + Math.sin(t * 0.0003) * 0.15;
      const pts = SHAPE.verts.map((v) => project(v, ry, rx));

      ctx.lineWidth = 1;
      for (const [a, b] of SHAPE.edges) {
        const p = pts[a];
        const q = pts[b];
        const depth = Math.max(0, Math.min(1, (1 - ((p.z + q.z) / 2 + 1.6) / 3.2)));
        ctx.strokeStyle = colorRef.current;
        ctx.globalAlpha = 0.18 + depth * 0.65;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(q.x, q.y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Orbit ring.
      ctx.strokeStyle = colorRef.current;
      ctx.globalAlpha = 0.3;
      ctx.beginPath();
      ctx.ellipse(cx, cy, S * 1.9, S * 0.6, -0.35, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    };

    raf = requestAnimationFrame(frame);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return (
    <div className="panel visual-hub">
      <div className="hub-head">
        <div className="panel-title no-margin">VISUAL HUB</div>
        <span className="hub-ready">Ready</span>
      </div>
      <div className="hub-row">
        <canvas ref={canvasRef} width={150} height={96} className="hub-canvas" aria-hidden="true" />
        <div className="hub-content">
          <div className="hub-heading">What do you want to see?</div>
          <div className="hub-prompts">
            {PROMPTS.map((p, i) => (
              <button key={p} type="button" className="hub-prompt" onClick={() => onPrompt(p)}>
                <span className="hub-num">{i + 1}</span>
                <span>{p}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
