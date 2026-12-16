// Schriften laden und Ziffern in Polygone umwandeln.
import { parse } from '../vendor/opentype/opentype.min.js';

export const FONTS = [
  { id: 'cinzel', name: 'Cinzel' },
  { id: 'josefin-sans', name: 'Josefin Sans' },
  { id: 'bitter', name: 'Bitter' },
  { id: 'oswald', name: 'Oswald' },
  { id: 'bebas-neue', name: 'Bebas Neue' },
  { id: 'poppins', name: 'Poppins' },
  { id: 'comfortaa', name: 'Comfortaa' },
  { id: 'limelight', name: 'Limelight' },
  { id: 'unifrakturcook', name: 'UnifrakturCook' },
  { id: 'pacifico', name: 'Pacifico' },
  { id: 'allerta-stencil', name: 'Allerta Stencil' },
];

const cache = new Map();

export function loadFont(id) {
  if (!cache.has(id)) {
    const job = fetch(new URL(`../fonts/${id}.woff`, import.meta.url)).then((r) => {
      if (!r.ok) throw new Error(`Schrift ${id}: ${r.status}`);
      return r.arrayBuffer();
    }).then(fontFromBuffer);
    job.catch(() => cache.delete(id));
    cache.set(id, job);
  }
  return cache.get(id);
}

export function fontFromBuffer(buffer) {
  const font = parse(buffer);
  const missing = [...'0123456789'].filter((z) => !font.charToGlyphIndex(z));
  if (missing.length) throw new Error('Dieser Schrift fehlen Ziffern.');
  return new GlyphSource(font);
}

class GlyphSource {
  constructor(font) { this.font = font; this.shapes = new Map(); }

  /** Konturen eines Textes, zentriert und so skaliert, dass Ziffern 1 hoch sind. */
  shape(text) {
    if (!this.shapes.has(text)) {
      const ref = bounds(outline(this.font, /[IVX]/.test(text) ? 'X' : '0'));
      const polys = outline(this.font, text);
      const bb = bounds(polys), k = 1 / (ref.y1 - ref.y0);
      const cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2;
      this.shapes.set(text, {
        polys: polys.map((poly) => poly.map(([x, y]) => [(x - cx) * k, (y - cy) * k])),
        w: (bb.x1 - bb.x0) * k, h: (bb.y1 - bb.y0) * k,
      });
    }
    return this.shapes.get(text);
  }
}

function outline(font, text) {
  const polys = [];
  let cur = [], x = 0, y = 0;
  const N = 8;
  const close = () => { if (cur.length > 2) polys.push(cur); cur = []; };
  for (const k of font.getPath(text, 0, 0, 100).commands) {
    if (k.type === 'M') { close(); cur = [[k.x, -k.y]]; }
    else if (k.type === 'L') cur.push([k.x, -k.y]);
    else if (k.type === 'Q') {
      for (let i = 1; i <= N; i++) {
        const t = i / N, s = 1 - t;
        cur.push([s * s * x + 2 * s * t * k.x1 + t * t * k.x, -(s * s * y + 2 * s * t * k.y1 + t * t * k.y)]);
      }
    } else if (k.type === 'C') {
      for (let i = 1; i <= N; i++) {
        const t = i / N, s = 1 - t;
        cur.push([
          s ** 3 * x + 3 * s * s * t * k.x1 + 3 * s * t * t * k.x2 + t ** 3 * k.x,
          -(s ** 3 * y + 3 * s * s * t * k.y1 + 3 * s * t * t * k.y2 + t ** 3 * k.y)]);
      }
    } else if (k.type === 'Z') close();
    if (k.x !== undefined) { x = k.x; y = k.y; }
  }
  close();
  return polys;
}

function bounds(polys) {
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const p of polys) for (const [x, y] of p) {
    b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x);
    b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y);
  }
  return b;
}
