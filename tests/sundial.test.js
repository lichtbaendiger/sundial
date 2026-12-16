import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sunVector, solarPosition, hourAngle, timeZoneAt, compassName } from '../js/sun.js';
import { createDial, hourLabel } from '../js/dial.js';
import { fontFromBuffer } from '../js/font.js';
import { buildModel } from '../js/model.js';
import { makeDownload, toSTL } from '../js/export.js';
import { describeDial } from '../js/info.js';

const font = fontFromBuffer(new Uint8Array(readFileSync(new URL('../fonts/cinzel.woff', import.meta.url))).buffer);
const BASE = {
  mount: 'wand', lat: 47.27, lon: 11.39, azimuth: 180, utcOffset: 1, shape: 'rund',
  width: 160, height: 160, digitHeight: 9, gnomonWidth: 3, roman: false, halfHours: true, holes: false,
};
const CASES = {
  Boden: { mount: 'boden', azimuth: null },
  'Boden, schräg nach Fliesen': { mount: 'boden', azimuth: 152, shape: 'eckig' },
  'Boden, 45° gedreht': { mount: 'boden', azimuth: 225, shape: 'eckig' },
  'Boden, von Norden gelesen': { mount: 'boden', azimuth: 10, shape: 'eckig' },
  'Boden, Südhalbkugel': { mount: 'boden', azimuth: null, lat: -33.87, lon: 151.2, utcOffset: 10 },
  'Boden, Äquatornähe': { mount: 'boden', azimuth: null, lat: 1, lon: 33, utcOffset: 3 },
  'Boden, breites Rechteck': { mount: 'boden', azimuth: null, shape: 'eckig', width: 240, height: 120 },
  'Boden, tiefes Rechteck, gedreht': { mount: 'boden', azimuth: 140, shape: 'eckig', width: 110, height: 260 },
  'Südostwand, breites Rechteck': { azimuth: 130, shape: 'eckig', width: 300, height: 120 },
  'Ostwand, hohes Rechteck': { azimuth: 92, shape: 'eckig', width: 100, height: 220 },
  'Boden, niedriges Dreieck': { mount: 'boden', azimuth: null, gnomonHeight: 25 },
  'Boden, runde Spitze': { mount: 'boden', azimuth: null, tipRadius: 8 },
  'Südostwand, runde Spitze': { azimuth: 140, tipRadius: 99 },
  'Ostwand, runde Ecken': { azimuth: 90, shape: 'eckig', tipRadius: 12 },
  'Westwand, runde Ecken': { azimuth: 258, tipRadius: 99 },
  'Ostwand, niedriges Trapez': { azimuth: 90, shape: 'eckig', gnomonHeight: 20 },
  'Westwand, niedriges Trapez': { azimuth: 258, gnomonHeight: 30 },
  Südwand: {},
  Südwestwand: { azimuth: 235, shape: 'eckig' },
  Ostwand: { azimuth: 90, shape: 'eckig' },
  Westwand: { azimuth: 262 },
  Nordwand: { azimuth: 355 },
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const dialFor = (c) => { const p = { ...BASE, ...c }; return [p, createDial(p, (t) => font.shape(t))]; };

for (const [name, c] of Object.entries(CASES)) {
  test(`${name}: Schatten der Dreieckskante liegt ganzjährig auf der Stundenlinie`, () => {
    const [p, d] = dialFor(c);
    const g = d.gnomon, [e0, e1] = g.edge;
    let checked = 0;
    for (const l of d.lines) for (let dec = -23; dec <= 23; dec += 4.6) {
      const s = sunVector(hourAngle(l.clock, p.utcOffset, p.lon), dec, p.lat);
      const sun = [dot(s, d.basis.x), dot(s, d.basis.y), dot(s, d.basis.n)];
      if (s[2] < 0.05 || sun[2] < 0.1) continue;
      const len = Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]);
      const dir = [(l.b[0] - l.a[0]) / len, (l.b[1] - l.a[1]) / len];
      // Eine der beiden oberen Kanten des Dreiecks muss genau auf die Linie fallen.
      const miss = [-1, 1].map((side) => Math.max(...[e0, e1].map(([along, z]) => {
        const x = g.foot[0] + g.b[0] * along + g.c[0] * side * g.width / 2 - sun[0] * z / sun[2] - l.a[0];
        const y = g.foot[1] + g.b[1] * along + g.c[1] * side * g.width / 2 - sun[1] * z / sun[2] - l.a[1];
        return Math.abs(x * dir[1] - y * dir[0]);
      })));
      assert.ok(Math.min(...miss) < 1e-6, `${l.clock} Uhr, Deklination ${dec}: ${Math.min(...miss)} mm daneben`);
      checked++;
    }
    assert.ok(checked > 10);
  });

  test(`${name}: Körper sind geschlossen`, async () => {
    const [, d] = dialFor(c);
    const m = await buildModel(d, font, { plate: 5, relief: 1.2 });
    for (const part of ['body', 'dark', 'whole']) {
      const t = m[part].indices, edges = new Map();
      for (let i = 0; i < t.length; i += 3) for (let k = 0; k < 3; k++) {
        const a = t[i + k], b = t[i + (k + 1) % 3], key = a < b ? `${a}_${b}` : `${b}_${a}`;
        edges.set(key, (edges.get(key) ?? 0) + (a < b ? 1 : -1));
      }
      assert.ok([...edges.values()].every((v) => v === 0), part);
      assert.ok(m[part].volume > 0);
    }
  });
}

test('Zeitgleichung und Deklination', () => {
  const nov = solarPosition(new Date('2026-11-03T12:00:00Z'));
  assert.ok(Math.abs(nov.eot - 16.4) < 0.2);
  assert.ok(Math.abs(solarPosition(new Date('2026-06-21T12:00:00Z')).dec - 23.43) < 0.02);
});

test('Zeitzonen', () => {
  const now = new Date('2026-12-16T12:00:00Z');
  const pick = ({ winter, summer, hasDst }) => ({ winter, summer, hasDst });
  assert.deepEqual(pick(timeZoneAt(47.27, 11.39, now)), { winter: 1, summer: 2, hasDst: true });
  assert.deepEqual(pick(timeZoneAt(-33.87, 151.2, now)), { winter: 10, summer: 11, hasDst: true });
  assert.deepEqual(pick(timeZoneAt(28.61, 77.2, now)), { winter: 5.5, summer: 5.5, hasDst: false });
});

test('Beschriftung', () => {
  assert.equal(hourLabel(18, true), 'XVIII');
  assert.equal(hourLabel(24, false), '0');
  assert.equal(compassName(359), 'Norden');
});

test('Bodenuhr: Dreieck zeigt auch gedreht nach Norden', () => {
  for (const azimuth of [null, 152, 225, 10, 300]) {
    const { basis, gnomon } = dialFor({ mount: 'boden', azimuth })[1];
    const [east, north] = [0, 1].map((i) => basis.x[i] * gnomon.b[0] + basis.y[i] * gnomon.b[1]);
    assert.ok(Math.abs(east) < 1e-9 && north > 0.999, `${azimuth}`);
  }
});

test('Ziffern und Löcher bleiben auf der Platte und frei voneinander', () => {
  for (const [width, height] of [[60, 400], [400, 60], [300, 150], [150, 300], [60, 60], [400, 400]]) {
    for (const c of [{ mount: 'boden', azimuth: null }, { mount: 'boden', azimuth: 225 }, { azimuth: 180 }, { azimuth: 120 }, { azimuth: 90 }]) {
      const d = dialFor({ ...c, shape: 'eckig', width, height, digitHeight: Math.min(width, height) * 0.056, holes: true })[1];
      const tag = `${width}×${height} ${JSON.stringify(c)}`;
      assert.ok(d.labels.length >= 4, tag);
      for (const l of d.labels) {
        assert.ok(Math.abs(l.x) + l.hw < width / 2 && Math.abs(l.y) + l.hh < height / 2, tag);
        for (const o of d.labels) assert.ok(o === l || Math.abs(o.x - l.x) > o.hw + l.hw || Math.abs(o.y - l.y) > o.hh + l.hh, tag);
      }
      for (const [x, y] of d.holes) assert.ok(Math.abs(x) + d.holeHead < width / 2 && Math.abs(y) + d.holeHead < height / 2, tag);
      const g = d.gnomon;
      for (const [s] of g.profile) assert.ok(Math.abs(g.foot[0] + g.b[0] * s) < width / 2 && Math.abs(g.foot[1] + g.b[1] * s) < height / 2, `Dreieck ${tag}`);
    }
  }
});

test('Bodenuhr: um 180° gedrehte Ziffern ändern die Stundenlinien nicht', () => {
  for (const [azimuth, turned] of [[180, 0], [152, 332]]) {
    const [a, b] = [azimuth, turned].map((az) => dialFor({ mount: 'boden', azimuth: az, shape: 'eckig', width: 200, height: 140 })[1]);
    assert.equal(a.lines.length, b.lines.length);
    a.lines.forEach((l, i) => {
      const o = b.lines[i];
      assert.equal(l.clock, o.clock);
      assert.ok(Math.hypot(l.a[0] + o.a[0], l.a[1] + o.a[1]) < 1e-6 && Math.hypot(l.b[0] + o.b[0], l.b[1] + o.b[1]) < 1e-6, `${l.clock} Uhr`);
    });
  }
});

test('Höhe des Schattendreiecks', async () => {
  for (const c of [{ mount: 'boden', azimuth: null }, { azimuth: 180 }, { azimuth: 130 }, { azimuth: 90 }, { azimuth: 254 }, { mount: 'boden', azimuth: null, lat: 5 }, { mount: 'boden', azimuth: null, lat: 80 }]) {
    const full = dialFor(c)[1].gnomon, tag = JSON.stringify(c);
    assert.ok(full.minHeight >= 5 && full.minHeight < full.maxHeight, tag);
    assert.ok(Math.abs(full.height - full.maxHeight) < 1e-9, tag);
    for (const h of [full.minHeight, (full.minHeight + full.maxHeight) / 2, full.maxHeight - 1]) {
      const g = dialFor({ ...c, gnomonHeight: h })[1].gnomon;
      assert.ok(Math.abs(Math.max(...g.profile.map((q) => q[1])) - h) < 0.3, `${tag} ${h}: ${g.height}`);
      assert.ok(g.profile.every((q) => q[1] >= 0), tag);
    }
    assert.equal(dialFor({ ...c, gnomonHeight: 999 })[1].gnomon.height, full.height);
  }
  const [a, b] = [null, 30].map((gnomonHeight) => dialFor({ mount: 'boden', azimuth: null, gnomonHeight })[1]);
  assert.deepEqual(a.lines, b.lines); // die Stundenlinien hängen beim Dreieck nicht von der Höhe ab
  const m = await buildModel(b, font, { plate: 5, relief: 1.2 });
  assert.ok(Math.abs(m.height - 35) < 1e-6);
});

test('Eckenradius von scharf bis halbrund', async () => {
  for (const [width, height, corner] of [[160, 160, 0], [160, 160, 2], [160, 160, 80], [160, 160, 999], [240, 120, 0], [240, 120, 60], [100, 200, 35]]) {
    for (const c of [{ mount: 'boden', azimuth: 225 }, { azimuth: 180 }]) {
      const d = dialFor({ ...c, shape: 'eckig', width, height, corner, digitHeight: 7, holes: true })[1];
      const r = Math.min(corner, width / 2, height / 2), tag = `${width}×${height} r${corner}`;
      const onPlate = (x, y) => {
        const dx = Math.max(0, Math.abs(x) - width / 2 + r), dy = Math.max(0, Math.abs(y) - height / 2 + r);
        return Math.abs(x) < width / 2 && Math.abs(y) < height / 2 && (r === 0 || Math.hypot(dx, dy) < r);
      };
      for (const l of d.labels) for (const [i, k] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) assert.ok(onPlate(l.x + i * l.hw, l.y + k * l.hh), tag);
      for (const l of [...d.lines, ...d.ticks]) assert.ok(onPlate(...l.a) && onPlate(...l.b), tag);
      for (const [x, y] of d.holes) assert.ok(onPlate(x, y), tag);
      const m = await buildModel({ ...d, holes: [] }, font, { plate: 5, relief: 1.2 });
      const area = width * height - (4 - Math.PI) * r * r;
      assert.ok(Math.abs(m.body.volume / 5 / area - 1) < 0.003, `${tag}: Fläche ${m.body.volume / 5} statt ${area}`);
    }
  }
});

test('Rundung oben am Schattendreieck', async () => {
  const cases = [{ mount: 'boden', azimuth: null }, { azimuth: 180 }, { azimuth: 90 }, { azimuth: 256 }, { mount: 'boden', azimuth: null, lat: 5 },
    { mount: 'boden', azimuth: null, lat: 82 }, { mount: 'boden', azimuth: null, gnomonHeight: 20 }, { azimuth: 90, gnomonHeight: 12 }];
  for (const c of cases) {
    const sharp = dialFor(c)[1];
    for (const tipRadius of [0.5, 3, sharp.gnomon.maxRadius, 999]) {
      const d = dialFor({ ...c, tipRadius })[1], g = d.gnomon, tag = `${JSON.stringify(c)} r${tipRadius}`;
      const r = Math.min(tipRadius, g.maxRadius);
      assert.deepEqual(d.lines, sharp.lines);
      const top = (q) => Math.max(...q.gnomon.profile.map((v) => v[1]));
      assert.ok(top(d) <= top(sharp) + 1e-9, tag);
      const len = (e) => Math.hypot(e[1][0] - e[0][0], e[1][1] - e[0][1]);
      assert.ok(len(g.edge) >= 0.399 * len(sharp.gnomon.edge), tag);
      // Profil bleibt konvex, und der Krümmungsradius stimmt
      const q = g.profile, n = q.length;
      for (let i = 0; i < n; i++) {
        const [a, b, e] = [q[i], q[(i + 1) % n], q[(i + 2) % n]];
        assert.ok((b[0] - a[0]) * (e[1] - b[1]) - (b[1] - a[1]) * (e[0] - b[0]) > -1e-9, tag);
      }
      const [a, b, e] = q.slice(2, 5), A = Math.hypot(b[0] - e[0], b[1] - e[1]), B = Math.hypot(a[0] - e[0], a[1] - e[1]), C = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const area = Math.abs((b[0] - a[0]) * (e[1] - a[1]) - (b[1] - a[1]) * (e[0] - a[0])) / 2;
      assert.ok(Math.abs(A * B * C / (4 * area) - r) < 1e-6 * Math.max(1, r) + 1e-6, tag);
      const m = await buildModel(d, font, { plate: 5, relief: 1.2 });
      assert.ok(Math.abs(m.height - 5 - Math.max(1.2, top(d))) < 1e-9, tag);
    }
  }
});

test('Sommerzeit verschiebt die Ziffern um eine Stunde', () => {
  const w = dialFor({})[1], s = dialFor({ utcOffset: 2 })[1];
  const at = (d, h) => d.lines.find((l) => l.clock === h).a;
  assert.ok(Math.hypot(at(w, 11)[0] - at(s, 12)[0], at(w, 11)[1] - at(s, 12)[1]) < 1e-9);
});

test('Dateien', async () => {
  const m = await buildModel(dialFor({})[1], font, { plate: 5, relief: 1.2 });
  assert.equal(toSTL(m.whole).length, 84 + 50 * m.whole.indices.length / 3);
  const expected = {
    'stl true': ['x-weiss.stl', 'x-schwarz.stl', 'x-komplett.stl', 'x.txt'], 'stl false': ['x.stl', 'x.txt'],
    'obj true': ['x.obj', 'x.mtl', 'x.txt'], 'obj false': ['x.obj', 'x.txt'],
  };
  for (const format of ['stl', 'obj']) for (const twoColor of [true, false]) {
    const f = makeDownload(m, { format, twoColor, name: 'x', info: 'Höhe' });
    assert.equal(f.name, 'x.zip');
    const raw = Buffer.from(f.data).toString('latin1');
    const names = [...raw.matchAll(/PK\x01\x02[\s\S]{42}(x[-.\w]*?\.(?:stl|obj|mtl|txt))/g)].map((q) => q[1]);
    assert.deepEqual(names, expected[`${format} ${twoColor}`]);
  }
});

test('Textdatei nennt die tatsächlichen Maße', async () => {
  const p = {
    mount: 'boden', lat: 47.26543, lon: 11.39277, place: 'Innsbruck', azimuth: 157.4, toNorth: false, zone: 'Europe/Vienna', hasDst: true,
    summer: true, utcOffset: 2, shape: 'rechteck', plate: 5, relief: 1.2, digitHeight: 9, tipRadius: 999, fontName: 'Cinzel',
    roman: true, halfHours: true, twoColor: true,
  };
  const d = dialFor({ ...p, shape: 'eckig', width: 200, height: 120, corner: 999, holes: true })[1];
  const m = await buildModel(d, font, { plate: 5, relief: 1.2 });
  const text = describeDial(p, d, m, new Date(2026, 11, 6, 9, 5));
  for (const part of ['06.12.2026, 09:05 Uhr', '47,26543° Nord', 'Südsüdosten (Unterkante zeigt nach 157,4°)', 'Sommerzeit (UTC+2)', 'Europe/Vienna',
    'rechteckig', '200 mm', '120 mm', '60 mm', 'römisch', 'aus Platzgründen verkleinert', '2 Stück', 'bei 5 mm Höhe']) assert.ok(text.includes(part), `${part}\n${text}`);
  assert.ok(!/undefined|NaN|null|false|999/.test(text), text);
  const wall = { ...p, mount: 'wand', azimuth: 90, shape: 'rund', twoColor: false, tipRadius: 0, hasDst: false, place: '', zone: null, lat: -33.87, lon: -70.6 };
  const w = dialFor({ ...wall, utcOffset: -4, width: 160, height: 160 })[1];
  const t = describeDial({ ...wall, utcOffset: -4 }, w, await buildModel(w, font, { plate: 5, relief: 1.2 }), new Date());
  for (const part of ['33,87000° Süd', '70,60000° West', 'Osten (90°)', 'Normalzeit (UTC−4)', 'Schattentrapez', 'einfarbig', 'Rundung der Ecken']) assert.ok(t.includes(part), `${part}\n${t}`);
  assert.ok(!/undefined|NaN|null|false|Ort:|Filamentwechsel/.test(t), t);
});
