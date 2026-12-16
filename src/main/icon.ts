import zlib from 'node:zlib';

// Draws a small teal robot-face PNG in code. No image files are shipped.

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function roundedBox(px: number, py: number, cx: number, cy: number, hw: number, hh: number, r: number): number {
  const qx = Math.abs(px - cx) - (hw - r);
  const qy = Math.abs(py - cy) - (hh - r);
  const ax = Math.max(qx, 0);
  const ay = Math.max(qy, 0);
  return Math.sqrt(ax * ax + ay * ay) + Math.min(Math.max(qx, qy), 0) - r;
}

function ellipse(px: number, py: number, cx: number, cy: number, rx: number, ry: number): number {
  const dx = (px - cx) / rx;
  const dy = (py - cy) / ry;
  return Math.sqrt(dx * dx + dy * dy) - 1;
}

function blend(dst: number[], src: number[], a: number): number[] {
  return [
    Math.round(dst[0] + (src[0] - dst[0]) * a),
    Math.round(dst[1] + (src[1] - dst[1]) * a),
    Math.round(dst[2] + (src[2] - dst[2]) * a),
  ];
}

export function makeTrayIconPng(size = 32): Buffer {
  const s = size;
  const raw = Buffer.alloc((s * 4 + 1) * s);
  const half = s / 2;
  for (let y = 0; y < s; y++) {
    raw[y * (s * 4 + 1)] = 0; // filter: none
    for (let x = 0; x < s; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const u = px / s;
      const v = py / s;

      // Soft outer glow behind the head.
      let rgb = [11, 18, 32];
      let alpha = 0;

      const glow = Math.max(0, 1 - Math.hypot(px - half, py - half) / (s * 0.52));
      if (glow > 0) {
        rgb = blend(rgb, [20, 184, 166], glow * 0.55);
        alpha = Math.min(1, glow * 1.6);
      }

      // Teal rounded head with a diagonal gradient.
      const dHead = roundedBox(px, py, half, half, s * 0.44, s * 0.44, s * 0.2);
      if (dHead < 1) {
        const t = Math.min(1, Math.max(0, (u + v) / 2));
        const head = blend([45, 212, 191], [13, 148, 136], t);
        const a = Math.min(1, Math.max(0, 0.5 - dHead));
        rgb = blend(rgb, head, a);
        alpha = Math.max(alpha, a);
      }

      // Dark visor.
      const dVisor = roundedBox(px, py, half, s * 0.52, s * 0.32, s * 0.24, s * 0.13);
      if (dVisor < 1) {
        const a = Math.min(1, Math.max(0, 0.5 - dVisor));
        rgb = blend(rgb, [4, 26, 31], a);
      }

      // Two light eyes.
      const eL = ellipse(px, py, s * 0.37, s * 0.51, s * 0.075, s * 0.11);
      const eR = ellipse(px, py, s * 0.63, s * 0.51, s * 0.075, s * 0.11);
      const e = Math.min(eL, eR);
      if (e < 1) {
        const a = Math.min(1, Math.max(0, 0.5 - e * 4));
        rgb = blend(rgb, [153, 246, 228], a);
      }

      // Small mouth line.
      const mouth = roundedBox(px, py, half, s * 0.7, s * 0.1, s * 0.018, s * 0.018);
      if (mouth < 1 && dVisor < 1) {
        const a = Math.min(1, Math.max(0, 0.5 - mouth * 2));
        rgb = blend(rgb, [94, 234, 212], a * 0.85);
      }

      const off = y * (s * 4 + 1) + 1 + x * 4;
      raw[off] = rgb[0];
      raw[off + 1] = rgb[1];
      raw[off + 2] = rgb[2];
      raw[off + 3] = Math.round(alpha * 255);
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(s, 0);
  ihdr.writeUInt32BE(s, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
