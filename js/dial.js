// Berechnet die Sonnenuhr als ebene Zeichnung plus Profil des Schattendreiecks.
//
// Grundlage: Die Schattenkante zeigt parallel zur Erdachse. Der Schatten dieser
// Kante liegt dann zu einer festen Sonnenzeit an jedem Tag des Jahres auf
// derselben Geraden. Diese Geraden sind die Stundenlinien.
//
// Zifferblatt-Koordinaten (mm): x nach rechts, y nach oben, z aus der Fläche heraus.
import { RAD, EKLIPTIK, sunVector, hourAngle } from './sun.js';

const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);

/**
 * Achsen des Zifferblatts, ausgedrückt in [Ost, Nord, Oben].
 * azimuth: Wanduhr: Richtung, in die die Wand schaut. Bodenuhr: Richtung der
 * Unterkante, also der Seite, von der aus die Ziffern aufrecht stehen. Ohne Angabe
 * liegt die Bodenuhr in Nord-Süd-Richtung.
 */
export function dialBasis(mount, lat, azimuth) {
  const a = (azimuth ?? (lat >= 0 ? 180 : 0)) * RAD;
  const x = [-Math.cos(a), Math.sin(a), 0], out = [Math.sin(a), Math.cos(a), 0];
  return mount === 'boden'
    ? { x, y: [-out[0], -out[1], 0], n: [0, 0, 1] }
    : { x, y: [0, 0, 1], n: out };
}

const ROEMISCH = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
export function hourLabel(h, roman) {
  let n = ((h % 24) + 24) % 24;
  if (!roman) return String(n);
  if (n === 0) n = 24;
  let s = '';
  for (const [v, z] of ROEMISCH) while (n >= v) { s += z; n -= v; }
  return s;
}

/**
 * Scheint die Sonne bei diesem Stundenwinkel irgendwann im Jahr auf die Uhr?
 * Sehr flaches Streiflicht zählt nicht, weil es keinen lesbaren Schatten gibt.
 */
function isLit(H, lat, n) {
  for (let dec = -EKLIPTIK; dec <= EKLIPTIK + 1e-6; dec += EKLIPTIK / 8) {
    const s = sunVector(H, dec, lat);
    if (s[2] > Math.sin(2 * RAD) && dot(s, n) > Math.sin(5 * RAD)) return true;
  }
  return false;
}

const FLACH = 18 * RAD; // darunter wird aus dem Dreieck ein angehobenes Trapez

/**
 * @param {object} p mount, lat, lon, azimuth (siehe dialBasis), utcOffset, shape ('rund'|'eckig'),
 *   width, height (bei runden Uhren beide gleich), digitHeight, gnomonWidth, roman, halfHours, holes,
 *   corner (Eckenradius bei eckigen Uhren, 0 = scharfe Ecken),
 *   gnomonHeight (höchster Punkt über der Platte, ohne Angabe so hoch wie möglich),
 *   tipRadius (Rundung der Spitze, beim Trapez der beiden oberen Ecken)
 * @param {(text:string)=>{w:number,h:number}} measure Textmaße bei Ziffernhöhe 1
 */
export function createDial(p, measure) {
  const dial = sizedDial(p, measure);
  return { ...dial, gnomon: roundTop(dial.gnomon, p.tipRadius ?? 0) };
}

/**
 * Rundet die Ecken oberhalb der Platte. Die Schattenkante bleibt dazwischen gerade,
 * sie wird nur kürzer. edge: Anfang und Ende dieses geraden Stücks.
 */
function roundTop(g, radius) {
  const pts = g.profile, n = pts.length;
  const corners = pts.map((v, i) => {
    if (i < 2) return null; // die ersten beiden Punkte liegen auf der Platte
    const a = pts[i - 1], b = pts[(i + 1) % n];
    const la = Math.hypot(a[0] - v[0], a[1] - v[1]), lb = Math.hypot(b[0] - v[0], b[1] - v[1]);
    const ua = [(a[0] - v[0]) / la, (a[1] - v[1]) / la], ub = [(b[0] - v[0]) / lb, (b[1] - v[1]) / lb];
    return { v, la, lb, ua, ub, half: Math.acos(Math.max(-1, Math.min(1, ua[0] * ub[0] + ua[1] * ub[1]))) / 2 };
  });
  // Mindestens 40 % der Schattenkante bleiben gerade, sonst ließe sich nichts mehr ablesen.
  const style = corners[2].lb, share = g.flat ? 0.3 : 0.6;
  const maxRadius = Math.min(...corners.filter(Boolean).map((k, i) =>
    Math.tan(k.half) * Math.min(share * style, 0.9 * (i === 0 ? k.la : k.lb))));
  const r = Math.min(radius, maxRadius);
  if (r < 0.05) return { ...g, maxRadius, edge: g.flat ? [pts[3], pts[2]] : [pts[0], pts[2]] };

  const touch = [];
  const profile = pts.flatMap((v, i) => {
    const k = corners[i];
    if (!k) return [v];
    const t = r / Math.tan(k.half), m = r / Math.sin(k.half);
    const on = (d) => [v[0] + d[0] * t, v[1] + d[1] * t];
    const mid = [k.ua[0] + k.ub[0], k.ua[1] + k.ub[1]], lm = Math.hypot(...mid);
    const c = [v[0] + mid[0] / lm * m, v[1] + mid[1] / lm * m];
    const from = on(k.ua), to = on(k.ub);
    touch.push(i === 2 ? to : from);
    const a0 = Math.atan2(from[1] - c[1], from[0] - c[0]), turn = Math.PI - 2 * k.half;
    const steps = Math.max(4, Math.ceil(turn / (4 * RAD)));
    return Array.from({ length: steps + 1 }, (_, j) => [c[0] + r * Math.cos(a0 + turn * j / steps), c[1] + r * Math.sin(a0 + turn * j / steps)]);
  });
  return { ...g, profile, maxRadius, edge: [g.flat ? touch[1] : pts[0], touch[0]] };
}

function sizedDial(p, measure) {
  const full = design(p, measure);
  const { flat, height: maxHeight, profile } = full.gnomon;
  // Beim Trapez steigt die Kante über ihre Länge an, darunter muss noch Wandstärke bleiben.
  const rise = flat ? profile[2][1] - full.gnomon.edgeHeight : 0;
  const minHeight = Math.min(maxHeight, flat ? Math.max(5, rise + 0.05 * Math.min(p.width, p.height)) : Math.max(5, 0.12 * maxHeight));
  const limits = { minHeight, maxHeight };
  if (p.gnomonHeight == null || p.gnomonHeight >= maxHeight) return { ...full, gnomon: { ...full.gnomon, ...limits } };

  const height = Math.max(minHeight, p.gnomonHeight);
  if (!flat) {
    // Der Winkel ist durch die Erdachse festgelegt, also schrumpfen Höhe und Länge gemeinsam.
    const k = height / maxHeight;
    return { ...full, gnomon: { ...full.gnomon, ...limits, height, profile: profile.map(([s, z]) => [s * k, z * k]) } };
  }
  // Beim Trapez bestimmt die Höhe auch den Abstand der Stundenlinien. Die Länge hängt
  // ein wenig von der Lage der Ziffern ab, deshalb nähert sich die Schleife dem Wert an.
  let dial = full;
  for (let i = 0; i < 6; i++) {
    const g = dial.gnomon;
    dial = design(p, measure, height - (g.height - g.edgeHeight));
    if (Math.abs(dial.gnomon.height - height) < 0.05) break;
  }
  return { ...dial, gnomon: { ...dial.gnomon, ...limits } };
}

/** edge: Höhe der Trapezkante über der Plattenmitte, falls vorgegeben */
function design(p, measure, edge) {
  const RX = p.width / 2, RY = p.height / 2, R = Math.min(RX, RY);
  const basis = dialBasis(p.mount, p.lat, p.azimuth);
  const local = (v) => [dot(v, basis.x), dot(v, basis.y), dot(v, basis.n)];

  // Erdachse, so gerichtet, dass sie aus dem Zifferblatt heraus zeigt.
  const pole = [0, Math.cos(p.lat * RAD), Math.sin(p.lat * RAD)];
  let u = local(pole);
  if (u[2] < -1e-9 || (Math.abs(u[2]) <= 1e-9 && u[1] > 0)) u = u.map((v) => -v);
  const sigma = Math.asin(Math.min(1, Math.max(0, u[2])));
  const bl = Math.hypot(u[0], u[1]);
  const b = bl > 1e-6 ? [u[0] / bl, u[1] / bl] : [0, 1]; // Fußlinie des Dreiecks
  const c = [-b[1], b[0]];                               // quer dazu
  const flat = sigma < FLACH;
  // Halbe Ausdehnung der Platte in einer Richtung (Radius der einbeschriebenen Ellipse)
  const extent = (d) => RX * RY / Math.hypot(RY * d[0], RX * d[1]);
  const Rb = extent(b), Rc = extent(c);

  const hours = [];
  for (let k = 0; k < 48; k++) {
    const H = hourAngle(k / 2, p.utcOffset, p.lon);
    if (!isLit(H, p.lat, basis.n)) continue;
    const s = local(sunVector(H, 0, p.lat));
    let d = [u[0] * s[2] - s[0] * u[2], u[1] * s[2] - s[1] * u[2]];
    const l = Math.hypot(d[0], d[1]);
    // tau: Winkel der Sonne um die Schattenkante, gemessen ab ihrer Oberseite
    const top = [-b[0] * Math.sin(sigma), -b[1] * Math.sin(sigma), Math.cos(sigma)];
    const tau = Math.atan2(s[0] * c[0] + s[1] * c[1], dot(s, top));
    if (flat && Math.abs(tau) > 80 * RAD) continue;
    d = l > 1e-9 ? [d[0] / l, d[1] / l] : [...b];
    hours.push({ clock: k / 2, half: k % 2 === 1, H, d, tau });
  }

  const margin = 0.035 * R;
  const lineWidth = Math.max(0.9, 0.016 * R);
  const pad = margin + lineWidth * 1.8;
  const gw = p.gnomonWidth;

  // Passt ein Rechteck (halbe Maße a, b) um Punkt q in den Innenraum?
  const corner = Math.min(R, Math.max(0, p.corner ?? 0.18 * R));
  const inside = (q, hw, hh, inset) => {
    const rx = RX - inset, ry = RY - inset;
    if (p.shape === 'rund') return Math.hypot(Math.abs(q[0]) + hw, Math.abs(q[1]) + hh) <= rx;
    const x = Math.abs(q[0]) + hw, y = Math.abs(q[1]) + hh, rc = Math.max(0, corner - inset);
    if (x > rx || y > ry) return false;
    return x < rx - rc || y < ry - rc || Math.hypot(x - rx + rc, y - ry + rc) <= rc;
  };
  const at = (q, d, t) => [q[0] + d[0] * t, q[1] + d[1] * t];
  // Größtes t, bei dem das Rechteck auf dem Strahl noch hineinpasst.
  const reach = (q, d, hw, hh, inset) => {
    if (!inside(q, hw, hh, inset)) return -1;
    let lo = 0, hi = 4 * Math.max(RX, RY);
    for (let i = 0; i < 40; i++) {
      const m = (lo + hi) / 2;
      if (inside(at(q, d, m), hw, hh, inset)) lo = m; else hi = m;
    }
    return lo;
  };
  const support = (d, hw, hh) => Math.min(
    Math.abs(d[0]) > 1e-9 ? hw / Math.abs(d[0]) : Infinity,
    Math.abs(d[1]) > 1e-9 ? hh / Math.abs(d[1]) : Infinity);

  // Lage der Schattenkante
  let foot, edgeHeight = 0;
  if (flat) {
    const off = (h) => -Math.cos(sigma) * Math.tan(h.tau);
    const pitch = (measure(hourLabel(12, p.roman)).w + 0.25) * p.digitHeight;
    const tallest = 0.42 * Math.min(Rc, 1.3 * R);
    let span, limit = 76;
    do {
      limit -= 4;
      const o = hours.filter((h) => !h.half && Math.abs(h.tau) <= limit * RAD).map(off);
      span = [Math.min(0, ...o), Math.max(0, ...o)];
      edgeHeight = Math.min(tallest, 1.3 * Rc / Math.max(0.1, span[1] - span[0]));
      // Nachbarstunden sollen auch dicht am Dreieck eine Ziffer breit auseinander liegen.
    } while (edgeHeight * Math.tan(15 * RAD) < pitch && limit > 48 && edgeHeight < 0.999 * tallest);
    if (edge) edgeHeight = edge;
    const q = -edgeHeight * (span[0] + span[1]) / 2;
    foot = [c[0] * q, c[1] * q];
    for (const h of hours) h.off = edgeHeight * off(h);
  } else {
    const k = (p.mount === 'boden' ? 0.35 * Math.cos(sigma) : 0.5) * Rb;
    foot = [-b[0] * k, -b[1] * k];
  }

  function layout(fs, dropOverlaps) {
    const gap = 0.28 * fs;
    const labels = [], lines = [], ticks = [];
    let overlaps = 0;
    for (const h of hours) {
      // Die Schattengrenze wirft je nach Tageszeit die linke oder rechte Kante der
      // Platte. Die Stundenlinie beginnt deshalb an der jeweils wirksamen Kante.
      const side = flat ? h.off : (h.d[0] * b[0] + h.d[1] * b[1]) * (h.d[0] * c[0] + h.d[1] * c[1]);
      const scale = flat ? R : 1;
      const edges = Math.abs(side) < 1e-4 * scale ? [-1, 1] : [Math.sign(side)];
      const origin = (e) => {
        const o = (flat ? h.off : 0) + e * gw / 2;
        return [foot[0] + c[0] * o, foot[1] + c[1] * o];
      };
      const start = (q) => (flat ? -reach(q, [-h.d[0], -h.d[1]], 0, 0, pad) : 0.2 * R);
      const mid = origin(edges.length === 2 ? 0 : edges[0]);

      if (h.half) {
        if (!p.halfHours) continue;
        const t1 = reach(mid, h.d, 0, 0, pad);
        if (t1 > 0) ticks.push({ a: at(mid, h.d, t1 - 0.75 * fs), b: at(mid, h.d, t1), clock: h.clock });
        continue;
      }
      const text = hourLabel(h.clock, p.roman);
      const m = measure(text);
      const hw = m.w * fs / 2, hh = m.h * fs / 2;
      const t = reach(mid, h.d, hw, hh, pad + 0.1 * fs);
      if (t < 0) continue;
      const q = at(mid, h.d, t);
      const label = { text, x: q[0], y: q[1], hw, hh, clock: h.clock };
      const hit = labels.some((o) => Math.abs(o.x - label.x) < o.hw + hw + 0.22 * fs
        && Math.abs(o.y - label.y) < o.hh + hh + 0.22 * fs);
      if (hit) overlaps++;
      if (!(hit && dropOverlaps)) labels.push(label);
      const end = t - support(h.d, hw, hh) - gap;
      for (const e of edges) {
        const o = origin(e), s = start(o);
        if (end > s + 1) lines.push({ a: at(o, h.d, s), b: at(o, h.d, end), clock: h.clock, origin: o, d: h.d });
      }
    }
    return { fs, labels, lines, ticks, overlaps };
  }

  const warnings = [];
  const minFs = Math.min(p.digitHeight, Math.max(3.5, 0.55 * p.digitHeight));
  let fs = p.digitHeight, plan = layout(fs, false);
  while (plan.overlaps && fs > minFs) { fs = Math.max(minFs, fs * 0.95); plan = layout(fs, false); }
  if (plan.overlaps) {
    plan = layout(fs, true);
    warnings.push(`Einige Stunden liegen so eng beieinander, dass nicht jede eine Ziffer bekommt. Eine größere Uhr oder kleinere Ziffern helfen${p.roman ? ', ebenso arabische Ziffern' : ''}${edge ? ', ebenso ein höheres Schattendreieck' : ''}.`);
  }
  if (fs < p.digitHeight - 0.05) {
    warnings.push(`Die Ziffern sind auf ${fs.toFixed(1).replace('.', ',')} mm verkleinert, damit sie sich nicht berühren.`);
  }

  // Schattendreieck: Profil in der Ebene (b, z)
  const widest = Math.max(1, ...plan.labels.map((l) => l.hw)), tallest = Math.max(1, ...plan.labels.map((l) => l.hh));
  const free = (d) => reach(foot, d, widest, tallest, pad) - support(d, widest, tallest) - 0.4 * fs;
  const tan = Math.tan(sigma);
  let profile;
  if (flat) {
    const s1 = Math.max(0.2 * R, free(b));
    const s0 = -Math.max(0.2 * R, Math.min(free([-b[0], -b[1]]), 0.9 * edgeHeight / Math.max(1e-6, tan)));
    profile = [[s0, 0], [s1, 0], [s1, edgeHeight + s1 * tan], [s0, edgeHeight + s0 * tan]];
  } else {
    const run = Math.min(Math.max(0.3 * R, free(b)), (p.mount === 'boden' ? 1.0 : 0.9) * Math.min(Rb, 1.3 * R) / tan);
    profile = [[0, 0], [Math.max(run, 0.2 * R), 0], [run, run * tan]];
  }
  const gnomon = { foot, b, c, width: gw, profile, flat, edgeHeight, height: Math.max(...profile.map((q) => q[1])) };

  // Halbstundenstriche, die eine Ziffer berühren würden, entfallen.
  const segRect = (s, l, m) => {
    for (let i = 0; i <= 8; i++) {
      const x = s.a[0] + (s.b[0] - s.a[0]) * i / 8, y = s.a[1] + (s.b[1] - s.a[1]) * i / 8;
      if (Math.abs(x - l.x) < l.hw + m && Math.abs(y - l.y) < l.hh + m) return true;
    }
    return false;
  };
  const ticks = plan.ticks.filter((s) => !plan.labels.some((l) => segRect(s, l, 0.15 * fs + lineWidth)));

  // Schraublöcher auf gleicher Höhe, möglichst weit oben und außen
  const holes = [];
  const HEAD = 4.5;
  if (p.holes) {
    const segDist = (q, a, e) => {
      const v = [e[0] - a[0], e[1] - a[1]], l2 = v[0] ** 2 + v[1] ** 2 || 1;
      const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * v[0] + (q[1] - a[1]) * v[1]) / l2));
      return Math.hypot(q[0] - a[0] - t * v[0], q[1] - a[1] - t * v[1]);
    };
    const base = [at(foot, b, profile[0][0]), at(foot, b, profile[1][0])];
    const clear = (q) => inside(q, HEAD * 0.71, HEAD * 0.71, pad + 1)
      && segDist(q, ...base) > gw / 2 + HEAD + 1.5
      && [...plan.lines, ...ticks].every((l) => segDist(q, l.a, l.b) > lineWidth / 2 + HEAD + 0.6)
      && plan.labels.every((l) => Math.hypot(Math.max(0, Math.abs(q[0] - l.x) - l.hw), Math.max(0, Math.abs(q[1] - l.y) - l.hh)) > HEAD + 0.6);
    let best = null;
    const step = R / 24;
    for (let y = RY; y >= -RY; y -= step) {
      const xs = [];
      for (let x = -RX; x <= RX; x += step) if (clear([x, y])) xs.push(x);
      if (xs.length < 2) continue;
      for (const x0 of xs) {
        const x1 = xs.reduce((m, x) => (Math.abs(x + x0) < Math.abs(m + x0) ? x : m), xs[0]);
        const dist = x1 - x0;
        if (dist < 0.45 * R) continue;
        const score = dist + 0.9 * y - 1.5 * Math.abs(x0 + x1);
        if (!best || score > best.score) best = { score, pts: [[x0, y], [x1, y]] };
      }
    }
    if (best) holes.push(...best.pts);
    else warnings.push('Für zwei Schraublöcher ist kein Platz. Vergrößere die Uhr oder verkleinere die Ziffern.');
  }

  const whole = plan.labels.length;
  if (whole === 0) warnings.unshift('Auf diese Wand scheint an deinem Standort nie die Sonne. Wähle eine andere Wand oder wechsle die Seite.');
  else if (whole < 5) warnings.unshift(`Diese Wand bekommt wenig Sonne: Nur ${whole} ${whole === 1 ? 'Stunde lässt' : 'Stunden lassen'} sich ablesen.`);

  return {
    width: p.width, height: p.height, shape: p.shape, corner, margin, lineWidth, basis, sigma, style: u,
    digitHeight: fs, labels: plan.labels, lines: plan.lines, ticks, gnomon, holes, holeHead: HEAD, holeBore: 2.25,
    warnings,
  };
}
