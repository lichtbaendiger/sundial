// Baut aus der Zeichnung geschlossene, druckbare Körper (Maße in mm).
import Module from '../vendor/manifold-3d/manifold.js';

let ready;
export function initModeler() {
  if (!ready) {
    ready = Module().then((m) => { m.setup(); return m; });
    ready.catch(() => { ready = null; }); // nach einem Ladefehler erneut versuchen
  }
  return ready;
}

const SINK = 0.4; // so tief greifen Schrift und Dreieck in den Körper, wenn alles ein Teil ist

/**
 * @param {object} dial Ergebnis von createDial
 * @param {{shape:(text:string)=>{polys:number[][][]}}} font
 * @param {{plate:number, relief:number}} dims
 * @returns {Promise<{body:Mesh, dark:Mesh, whole:Mesh}>} Netze als {positions, indices}
 */
export async function buildModel(dial, font, dims) {
  const { CrossSection, Manifold } = await initModeler();
  const trash = [];
  const keep = (o) => { trash.push(o); return o; };
  try {
    const { lineWidth: lw, margin } = dial;
    const T = dims.plate;

    const outline = (inset) => {
      const rx = dial.width / 2 - inset, ry = dial.height / 2 - inset;
      if (dial.shape === 'rund') return keep(CrossSection.circle(rx, 192));
      const rc = Math.max(0, dial.corner - inset);
      if (rc < 0.01) return keep(CrossSection.square([2 * rx, 2 * ry], true));
      const n = Math.min(48, Math.max(6, Math.ceil(rc))), pts = [];
      [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([sx, sy], q) => {
        for (let i = 0; i <= n; i++) {
          const a = (q + i / n) * Math.PI / 2;
          pts.push([sx * (rx - rc) + rc * Math.cos(a), sy * (ry - rc) + rc * Math.sin(a)]);
        }
      });
      return keep(CrossSection.nonZero([pts]));
    };

    let body = keep(outline(0).extrude(T));
    for (const [x, y] of dial.holes) {
      const bore = keep(keep(Manifold.cylinder(T + 2, dial.holeBore, dial.holeBore, 48)).translate([x, y, -1]));
      const depth = Math.min(dial.holeHead - dial.holeBore, T * 0.6);
      const sink = keep(keep(Manifold.cylinder(depth + 0.01, dial.holeBore, dial.holeHead, 48)).translate([x, y, T - depth]));
      body = keep(keep(body.subtract(bore)).subtract(sink));
    }

    // Linien, Ziffern und Rand als eine Fläche
    const flat = [keep(outline(margin).subtract(outline(margin + lw)))];
    const stroke = (s, w) => {
      const dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1], l = Math.hypot(dx, dy) || 1;
      const nx = -dy / l * w / 2, ny = dx / l * w / 2;
      flat.push(keep(CrossSection.nonZero([[
        [s.a[0] + nx, s.a[1] + ny], [s.a[0] - nx, s.a[1] - ny],
        [s.b[0] - nx, s.b[1] - ny], [s.b[0] + nx, s.b[1] + ny]]])));
    };
    dial.lines.forEach((l) => stroke(l, lw));
    dial.ticks.forEach((l) => stroke(l, lw * 0.8));
    for (const l of dial.labels) {
      const k = dial.digitHeight;
      flat.push(keep(CrossSection.nonZero(font.shape(l.text).polys.map((poly) => poly.map(([x, y]) => [l.x + x * k, l.y + y * k])))));
    }
    const relief = keep(keep(CrossSection.union(flat)).simplify(0.005));

    const g = dial.gnomon;
    const prism = (z0) => {
      const prof = g.profile.map(([s, z]) => [s, z]);
      // Grundkante bis z0 verlängern, damit das Dreieck im Körper verankert ist
      const foot = z0 < T ? [[prof[0][0], z0 - T], [prof[1][0], z0 - T], ...prof.slice(1), ...(prof[0][1] === 0 ? [prof[0]] : [])] : prof;
      const solid = keep(keep(CrossSection.nonZero([foot])).extrude(g.width));
      const [bx, by] = g.b;
      const ox = g.foot[0] + g.c[0] * g.width / 2, oy = g.foot[1] + g.c[1] * g.width / 2;
      // x → b, y → aus der Fläche heraus, z → −c
      return keep(solid.transform([bx, by, 0, 0, 0, 0, 1, 0, by, -bx, 0, 0, ox, oy, T, 1]));
    };

    const dark = keep(Manifold.union([
      keep(keep(relief.extrude(dims.relief)).translate([0, 0, T])), prism(T)]));
    const whole = keep(Manifold.union([
      body, keep(keep(relief.extrude(dims.relief + SINK)).translate([0, 0, T - SINK])), prism(T - SINK)]));

    return { body: toMesh(body), dark: toMesh(dark), whole: toMesh(whole), height: T + Math.max(...g.profile.map((q) => q[1])) };
  } finally {
    for (const o of trash) o.delete();
  }
}

function toMesh(m) {
  if (m.status() !== 'NoError') throw new Error(`3D-Modell fehlerhaft: ${m.status()}`);
  const mesh = m.getMesh();
  const n = mesh.numProp, count = mesh.vertProperties.length / n;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) positions[3 * i + k] = mesh.vertProperties[n * i + k];
  return { positions, indices: new Uint32Array(mesh.triVerts), volume: m.volume() };
}
