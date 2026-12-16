// STL- und OBJ-Dateien schreiben.
import { zipSync, strToU8 } from '../vendor/fflate/fflate.min.js';

export function toSTL(mesh) {
  const { positions: p, indices: t } = mesh;
  const n = t.length / 3;
  const buf = new ArrayBuffer(84 + 50 * n), v = new DataView(buf);
  [...'Sonnenuhr, Einheit: mm'].forEach((ch, i) => v.setUint8(i, ch.charCodeAt(0)));
  v.setUint32(80, n, true);
  let o = 84;
  for (let i = 0; i < n; i++) {
    const [a, b, c] = [0, 1, 2].map((k) => 3 * t[3 * i + k]);
    const e = [0, 1, 2].map((k) => p[b + k] - p[a + k]), f = [0, 1, 2].map((k) => p[c + k] - p[a + k]);
    const m = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    const l = Math.hypot(...m) || 1;
    for (const x of m) { v.setFloat32(o, x / l, true); o += 4; }
    for (const q of [a, b, c]) for (let k = 0; k < 3; k++) { v.setFloat32(o, p[q + k], true); o += 4; }
    o += 2;
  }
  return new Uint8Array(buf);
}

/** parts: [{name, material, mesh}] */
export function toOBJ(parts, mtlName) {
  const out = ['# Sonnenuhr, Einheit: mm'];
  if (mtlName) out.push(`mtllib ${mtlName}`);
  let base = 1;
  for (const { name, material, mesh } of parts) {
    out.push(`o ${name}`);
    if (material) out.push(`usemtl ${material}`);
    const { positions: p, indices: t } = mesh;
    for (let i = 0; i < p.length; i += 3) out.push(`v ${+p[i].toFixed(5)} ${+p[i + 1].toFixed(5)} ${+p[i + 2].toFixed(5)}`);
    for (let i = 0; i < t.length; i += 3) out.push(`f ${t[i] + base} ${t[i + 1] + base} ${t[i + 2] + base}`);
    base += p.length / 3;
  }
  return strToU8(out.join('\n') + '\n');
}

const MTL = `newmtl weiss
Kd 0.95 0.95 0.93
Ka 0 0 0
Ks 0 0 0
d 1

newmtl schwarz
Kd 0.03 0.03 0.03
Ka 0 0 0
Ks 0 0 0
d 1
`;

/** Packt Modell und Textdatei in ein ZIP und liefert {name, data, type} für den Download. */
export function makeDownload(model, { format, twoColor, name, info }) {
  const files = {};
  if (format === 'stl') {
    if (twoColor) {
      files[`${name}-weiss.stl`] = toSTL(model.body);
      files[`${name}-schwarz.stl`] = toSTL(model.dark);
      files[`${name}-komplett.stl`] = toSTL(model.whole);
    } else files[`${name}.stl`] = toSTL(model.whole);
  } else if (twoColor) {
    files[`${name}.obj`] = toOBJ([
      { name: 'Koerper', material: 'weiss', mesh: model.body },
      { name: 'Schrift_und_Dreieck', material: 'schwarz', mesh: model.dark },
    ], `${name}.mtl`);
    files[`${name}.mtl`] = strToU8(MTL);
  } else files[`${name}.obj`] = toOBJ([{ name: 'Sonnenuhr', mesh: model.whole }]);
  // Die Kennung am Anfang (BOM) sorgt überall für richtige Umlaute.
  files[`${name}.txt`] = strToU8(`\uFEFF${info}`);
  return { name: `${name}.zip`, data: zipSync(files, { level: 6 }), type: 'application/zip' };
}
