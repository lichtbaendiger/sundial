import { sunVector, solarPosition, hourAngle, timeZoneAt, formatOffset, compassName } from './sun.js';
import { createDial } from './dial.js';
import { FONTS, loadFont, fontFromBuffer } from './font.js';
import { buildModel, initModeler } from './model.js';
import { makeDownload } from './export.js';
import { describeDial } from './info.js';
import { Preview } from './preview.js';
import { SiteMap, searchPlace, gpsPosition } from './map.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const komma = (x, n = 1) => x.toFixed(n).replace('.', ',').replace(/,0+$/, '');

const state = {
  step: 'montage', mount: null, lat: null, lon: null, place: '', align: 'nord', northSide: 1, wallAzimuth: 180, wallSeen: false, tz: null,
  time: null, colors: 'zwei', shape: 'rund', roman: false, font: 'cinzel', customFont: null, customFontName: '',
  halfHours: true, holes: false, format: 'stl',
  size: 160, width: 200, height: 140, corner: 14, digitHeight: 9, plate: 5, relief: 1.2, gnomonWidth: 3,
  tipRadius: 0, gnomonHeight: null, // null: so hoch, wie es auf die Platte passt
};
const touched = new Set();

/* ---------- Schritte und Stundenfächer ---------- */

const TITLES = { montage: 'Montage', standort: 'Standort', wand: 'Wand', gestalten: 'Gestalten', drucken: 'Drucken' };
const steps = () => ['montage', 'standort', 'wand', 'gestalten', 'drucken'];
const titleOf = (s) => (s === 'wand' && state.mount === 'boden' ? 'Richtung' : TITLES[s]);
// Die Bodenuhr liegt entweder nach Norden oder an einer eingezeichneten Linie.
const toNorth = () => state.mount === 'boden' && state.align === 'nord';
// Seite, von der aus die Ziffern aufrecht stehen: bei Nordausrichtung normal die Mittagsseite.
const readerNorth = () => ((state.lat >= 0) === (state.northSide === 1) ? 180 : 0);
const azimuth = () => (toNorth() ? readerNorth() : state.wallAzimuth);
const reachable = (s) => {
  if (s === 'montage') return true;
  if (!state.mount) return false;
  if (s === 'standort') return true;
  if (state.lat === null) return false;
  return s === 'wand' || toNorth() || state.wallSeen; // ohne eingezeichnete Linie kein Modell
};

let fanTip = null, fanAnim = 0;
function drawFan(animate) {
  const nav = $('.faecher'), svg = nav.querySelector('svg'), list = $('#schritte');
  const W = nav.clientWidth, names = steps(), n = names.length;
  const half = Math.min(W / 2, 330), foot = [W / 2, 8];
  const pos = names.map((_, i) => {
    const r = (i + 0.5) / n * 2 - 1;
    return [W / 2 + r * half, 30 + 42 * Math.sqrt(1 - r * r)];
  });
  svg.setAttribute('viewBox', `0 0 ${W} 100`);
  $('#fusspunkt').setAttribute('cx', foot[0]); $('#fusspunkt').setAttribute('cy', foot[1]);
  $('#strahlen').innerHTML = pos.map(([x, y]) => `<line x1="${foot[0]}" y1="${foot[1]}" x2="${x}" y2="${y - 3}"/>`).join('');
  list.replaceChildren(...names.map((s, i) => {
    const li = document.createElement('li'), b = document.createElement('button');
    b.type = 'button'; b.textContent = titleOf(s); b.disabled = !reachable(s);
    if (s === state.step) b.setAttribute('aria-current', 'step');
    b.onclick = () => go(s);
    li.style.left = `${pos[i][0]}px`; li.style.top = `${pos[i][1]}px`;
    li.append(b);
    return li;
  }));
  const target = pos[names.indexOf(state.step)];
  const tip = [target[0], target[1] - 3];
  // Der Schatten des Dreiecks wandert zur Linie des aktuellen Schritts.
  const paint = (q) => { fanTip = q; $('#schatten').setAttribute('points', `${foot} ${q} ${foot[0]},${foot[1] + 34}`); };
  cancelAnimationFrame(fanAnim);
  if (!animate || !fanTip || matchMedia('(prefers-reduced-motion: reduce)').matches) return paint(tip);
  const from = fanTip, t0 = performance.now();
  const ang = (q) => Math.atan2(q[0] - foot[0], q[1] - foot[1]), len = (q) => Math.hypot(q[0] - foot[0], q[1] - foot[1]);
  const tick = (now) => {
    const k = Math.min(1, (now - t0) / 450), e = 1 - (1 - k) ** 3;
    const a = ang(from) + (ang(tip) - ang(from)) * e, l = len(from) + (len(tip) - len(from)) * e;
    paint([foot[0] + Math.sin(a) * l, foot[1] + Math.cos(a) * l]);
    if (k < 1) fanAnim = requestAnimationFrame(tick);
  };
  fanAnim = requestAnimationFrame(tick);
}

let map, preview;
function go(step) {
  if (!reachable(step)) return;
  state.step = step;
  if (step === 'wand' && !toNorth()) state.wallSeen = true;
  document.body.dataset.step = step;
  $$('[data-for]').forEach((s) => { s.hidden = s.dataset.for !== step; });
  const onMap = step === 'standort' || step === 'wand', onModel = step === 'gestalten' || step === 'drucken';
  $('#buehne').hidden = step === 'montage';
  $('#karte').hidden = !onMap;
  $('#modell').hidden = !onModel;
  if (onMap) {
    map ??= new SiteMap($('#karte'), {
      onLocation: (p) => setLocation(p.lat, p.lng, ''),
      onWall: (az) => { state.wallAzimuth = az; showWall(); queueBuild(); },
    });
    if (step === 'wand') showDirection(); else map.setMode(step);
  }
  if (onModel) { showSliders(); showReader(); queueBuild(); }
  drawFan(true);
  updateNav();
  scrollTo({ top: 0 });
}

function updateNav() {
  const s = steps(), i = s.indexOf(state.step);
  $('#zurueck').hidden = i === 0;
  $('#vor').hidden = i === s.length - 1 || i === 0;
  $('#vor').disabled = !(s[i + 1] && reachable(s[i + 1]));
}
$('#zurueck').onclick = () => go(steps()[steps().indexOf(state.step) - 1]);
$('#vor').onclick = () => go(steps()[steps().indexOf(state.step) + 1]);
addEventListener('resize', () => drawFan(false));

/* ---------- Montage ---------- */

$$('[data-mount]').forEach((b) => {
  b.onclick = () => {
    state.mount = b.dataset.mount;
    if (!touched.has('holes')) { state.holes = state.mount === 'wand'; $('#loecher').checked = state.holes; }
    $$('[data-mount]').forEach((o) => o.setAttribute('aria-pressed', o === b));
    go('standort');
  };
});

/* ---------- Standort ---------- */

function setLocation(lat, lon, name, zoom) {
  const moved = state.lat === null || Math.abs(lat - state.lat) > 1e-9 || Math.abs(lon - state.lon) > 1e-9;
  Object.assign(state, { lat, lon, place: name });
  if (moved || zoom) { map.setPlace(lat, lon, zoom); state.wallSeen = false; }
  state.tz = timeZoneAt(lat, lon);
  if (!touched.has('time') || !state.tz.hasDst) {
    state.time = state.tz.hasDst && state.tz.current === state.tz.summer ? 'sommer' : 'winter';
  }
  const coord = `${komma(Math.abs(lat), 4)}° ${lat >= 0 ? 'Nord' : 'Süd'}, ${komma(Math.abs(lon), 4)}° ${lon >= 0 ? 'Ost' : 'West'}`;
  say('#ort-meldung', `${name ? `${name}: ` : 'Standort: '}${coord}`);
  showTime();
  if (state.step === 'wand') showDirection();
  drawFan(false);
  updateNav();
}

function say(sel, text, bad = false) {
  const el = $(sel);
  el.textContent = text;
  el.classList.toggle('fehler', bad);
  if (text) el.scrollIntoView({ block: 'nearest' });
}

$('#suche').onsubmit = async (e) => {
  e.preventDefault();
  const q = $('#ort').value.trim();
  if (!q) return;
  const button = e.target.querySelector('button');
  button.disabled = true;
  $('#treffer').replaceChildren();
  say('#ort-meldung', 'Suche …');
  try {
    const hits = await searchPlace(q);
    if (!hits.length) return say('#ort-meldung', `Für „${q}“ gibt es keinen Treffer. Versuche es mit Postleitzahl und Ort.`, true);
    const pick = (h) => { $('#treffer').replaceChildren(); $('#ort').blur(); setLocation(h.lat, h.lon, h.name, h.zoom); };
    if (hits.length === 1) return pick(hits[0]);
    say('#ort-meldung', 'Welcher Ort ist gemeint?');
    $('#treffer').replaceChildren(...hits.map((h) => {
      const li = document.createElement('li'), b = document.createElement('button');
      b.type = 'button'; b.textContent = h.label; b.onclick = () => pick(h);
      li.append(b);
      return li;
    }));
  } catch {
    say('#ort-meldung', 'Die Ortssuche ist nicht erreichbar. Prüfe die Internetverbindung oder tippe auf die Karte.', true);
  } finally { button.disabled = false; }
};

$('#gps').onclick = async (e) => {
  const b = e.currentTarget;
  b.disabled = true;
  $('#treffer').replaceChildren();
  say('#ort-meldung', 'Standort wird bestimmt …');
  try {
    const p = await gpsPosition();
    setLocation(p.lat, p.lon, '', p.accuracy > 500 ? 14 : 19);
  } catch (err) { say('#ort-meldung', err.message, true); } finally { b.disabled = false; }
};

/* ---------- Wand oder Richtung der Bodenuhr ---------- */

const direction = (az) => `${compassName(az)} (${Math.round(az) % 360}°)`;
function showWall() { $('#richtung').textContent = direction(state.wallAzimuth); }

function showDirection() {
  const floor = state.mount === 'boden', north = toNorth();
  const pole = state.lat >= 0 ? 'Norden' : 'Süden', reader = compassName(readerNorth());
  $('#t-wand').textContent = floor ? 'Wie soll die Uhr liegen?' : 'Zeichne die Wand ein';
  $('#ausrichtung').hidden = !floor;
  $('#nord-text').innerHTML = `Nach ${pole} <small>wie ein Kompass</small>`;
  $(`[name=ausrichtung][value=${state.align}]`).checked = true;
  $('#linie-text').textContent = !floor
    ? 'Ziehe die beiden Punkte an die Enden der Hauswand. Der gelbe Pfeil zeigt nach draußen, dorthin, wo die Uhr hängt.'
    : north ? `Der Pfeil zeigt nach ${pole}, dorthin zeigt auch die hohe Seite des Dreiecks. Die Ziffern liest du von ${reader} aus.`
      : 'Lege die Punkte an eine Kante, die parallel zu deinen Fliesen läuft, zum Beispiel an die Hauswand. Der gelbe Pfeil zeigt zu der Seite, von der du die Ziffern liest. Das Dreieck sitzt dann schräg auf der Platte.';
  $('#befund-text').textContent = floor ? 'Die Unterkante der Uhr zeigt nach' : 'Die Wand schaut nach';
  $('#seite').textContent = floor ? 'Von der anderen Seite lesen' : 'Andere Seite der Wand';
  $('.befund').hidden = $('#seite').hidden = $('#genauigkeit').hidden = north;
  map.setMode(north ? 'nord' : 'wand');
}

$$('[name=ausrichtung]').forEach((r) => {
  r.onchange = () => {
    state.align = r.value;
    if (state.align === 'linie') {
      state.wallSeen = true;
      // Eine runde Uhr hat keine Kante, die sich anlegen lässt.
      if (!touched.has('shape')) { state.shape = 'quadrat'; $('[name=form][value=quadrat]').checked = true; showSliders(); }
    }
    showDirection();
    queueBuild();
    drawFan(false);
    updateNav();
  };
});
$('#seite').onclick = () => map.flip();

/* ---------- Gestaltung ---------- */

/** Bodenuhr: von welcher der beiden gegenüberliegenden Seiten liest man die Ziffern? */
function showReader() {
  const floor = state.mount === 'boden', north = toNorth();
  $('#leseseite').hidden = !floor;
  if (!floor) return;
  const side = north ? state.northSide : map.side;
  for (const r of $$('[name=leseseite]')) {
    r.checked = +r.value === side;
    r.nextElementSibling.textContent = compassName(azimuth() + (r.checked ? 0 : 180));
  }
}
$$('[name=leseseite]').forEach((r) => {
  r.onchange = () => {
    if (toNorth()) state.northSide = +r.value; else map.flip();
    showReader();
    queueBuild();
  };
});

const utcOffset = () => (state.time === 'sommer' ? state.tz.summer : state.tz.winter);

function showTime() {
  const { tz } = state;
  $('#off-winter').textContent = formatOffset(tz.winter);
  $('#off-sommer').textContent = tz.hasDst ? formatOffset(tz.summer) : '';
  $('[name=zeit][value=sommer]').disabled = !tz.hasDst;
  $(`[name=zeit][value=${state.time}]`).checked = true;
  $('#zeit-hinweis').textContent = tz.hasDst ? '' : 'An diesem Ort wird die Uhr nicht umgestellt.';
}

const radios = (name, fn) => $$(`[name=${name}]`).forEach((r) => { r.onchange = () => { fn(r.value); queueBuild(); }; });
radios('zeit', (v) => { state.time = v; touched.add('time'); if (!touched.has('day')) daySelect.value = defaultDay(); freshTime = true; });
radios('farbe', (v) => { state.colors = v; });
/** Außenmaße der Platte: nur das Rechteck hat zwei verschiedene Kanten. */
const plateSize = () => (state.shape === 'rechteck' ? [state.width, state.height] : [state.size, state.size]);
radios('form', (v) => {
  state.shape = v;
  touched.add('shape');
  scaleDetails();
  showSliders();
});
radios('ziffern', (v) => { state.roman = v === 'roemisch'; });
radios('format', (v) => { state.format = v; });
$('#halbe').onchange = (e) => { state.halfHours = e.target.checked; queueBuild(); };
$('#loecher').onchange = (e) => { state.holes = e.target.checked; touched.add('holes'); queueBuild(); };

const SLIDERS = [
  ['size', 'Durchmesser', 60, 400, 5],
  ['width', 'Breite', 60, 400, 5],
  ['height', 'Höhe', 60, 400, 5],
  ['corner', 'Radius der Ecken', 0, 80, 1],
  ['digitHeight', 'Höhe der Ziffern', 3, 30, 0.5],
  ['plate', 'Dicke der Platte', 2, 12, 0.2],
  ['relief', 'Höhe der erhabenen Schrift', 0.4, 3, 0.2],
  ['gnomonHeight', 'Höhe des Schattendreiecks', 5, 100, 1],
  ['tipRadius', 'Rundung der Spitze', 0, 20, 0.5],
  ['gnomonWidth', 'Dicke des Schattendreiecks', 1.2, 8, 0.2],
];
for (const [key, label, min, max, step] of SLIDERS) {
  const row = document.createElement('label');
  row.innerHTML = `<span>${label}</span><output></output><input type="range" id="r-${key}" min="${min}" max="${max}" step="${step}">`;
  $('#masse').append(row);
  row.querySelector('input').oninput = (e) => {
    state[key] = +e.target.value;
    if (key === 'gnomonHeight' && e.target.value === e.target.max) state.gnomonHeight = null;
    touched.add(key);
    if (key === 'size' || key === 'width' || key === 'height') scaleDetails();
    showSliders();
    queueBuild();
  };
}
/** Ziffern, Dreieck und Ecken wachsen mit der kürzeren Kante, solange sie nicht selbst eingestellt sind. */
function scaleDetails() {
  const short = Math.min(...plateSize());
  if (!touched.has('corner')) state.corner = Math.round(short * 0.09);
  if (!touched.has('digitHeight')) state.digitHeight = Math.min(30, Math.max(3.5, Math.round(short * 0.1125) / 2));
  if (!touched.has('gnomonWidth')) state.gnomonWidth = Math.min(8, Math.max(1.6, Math.round(short * 0.095) / 5));
}
function showSliders() {
  const rect = state.shape === 'rechteck';
  const row = (key) => $(`#r-${key}`).closest('label');
  row('size').hidden = rect;
  row('width').hidden = row('height').hidden = !rect;
  row('corner').hidden = state.shape === 'rund';
  $('#r-corner').max = Math.floor(Math.min(...plateSize()) / 2); // mehr als ein Halbkreis geht nicht
  row('size').querySelector('span').textContent = state.shape === 'rund' ? 'Durchmesser' : 'Seitenlänge';
  row('height').querySelector('span').textContent = state.mount === 'boden' ? 'Tiefe' : 'Höhe';
  for (const [key] of SLIDERS) {
    const i = $(`#r-${key}`);
    i.value = state[key] ?? i.max; // der Browser hält den Wert in den Grenzen des Reglers
    i.style.setProperty('--wert', `${(i.value - i.min) / (i.max - i.min) * 100}%`);
    i.previousElementSibling.textContent = `${komma(+i.value)} mm`;
  }
}
showSliders();

/** Wie hoch das Dreieck sein darf, hängt von Platte, Standort und Richtung ab. */
function limitGnomon({ minHeight, maxHeight, maxRadius, flat }) {
  const i = $('#r-gnomonHeight');
  i.min = Math.ceil(minHeight);
  i.max = Math.max(+i.min, Math.round(maxHeight));
  const r = $('#r-tipRadius');
  r.max = Math.floor(maxRadius * 2) / 2;
  r.closest('label').querySelector('span').textContent = flat ? 'Rundung der oberen Ecken' : 'Rundung der Spitze';
  showSliders();
}

const css = document.createElement('style');
css.textContent = FONTS.map((f) => `@font-face{font-family:"z-${f.id}";src:url("fonts/${f.id}.woff") format("woff");font-display:swap}`).join('');
document.head.append(css);
function fontTile(id, name) {
  const l = document.createElement('label');
  l.innerHTML = `<input type="radio" name="schrift"><span><b style="font-family:'z-${id}'">12</b><small></small></span>`;
  l.querySelector('small').textContent = name;
  const r = l.querySelector('input');
  r.value = id; r.checked = id === state.font;
  r.onchange = () => { state.font = id; queueBuild(); };
  $('#schriften').append(l);
  return r;
}
FONTS.forEach((f) => fontTile(f.id, f.name));

$('#schriftdatei').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const buffer = await file.arrayBuffer();
    const font = fontFromBuffer(buffer.slice(0));
    document.fonts.add(await new FontFace('z-eigene', buffer).load());
    const name = file.name.replace(/\.\w+$/, '');
    state.customFont = font;
    state.customFontName = name;
    let r = $('[name=schrift][value=eigene]');
    if (r) r.closest('label').querySelector('small').textContent = name; else r = fontTile('eigene', name);
    r.checked = true;
    state.font = 'eigene';
    say('#schrift-meldung', '');
    queueBuild();
  } catch (err) {
    say('#schrift-meldung', err.message === 'Dieser Schrift fehlen Ziffern.' ? err.message : 'Diese Datei lässt sich nicht als Schrift lesen. Verwende TTF, OTF oder WOFF.', true);
  }
};

/* ---------- Modell bauen ---------- */

let model = null, dial = null, building = false, dirty = false, timer = 0, freshTime = true, buildError = false;
const dialKey = () => [state.mount, state.lat, state.lon, toNorth() ? 'n' : Math.round(state.wallAzimuth * 10)].join();
let lastKey = '';

function queueBuild() {
  dirty = true;
  clearTimeout(timer);
  timer = setTimeout(build, 60);
}

async function build() {
  if (building || !dirty || state.lat === null) return;
  building = true;
  const slow = setTimeout(() => { $('#baut').hidden = false; }, 250);
  try {
    const font = state.font === 'eigene' ? state.customFont : await loadFont(state.font);
    dirty = false;
    dial = createDial({
      mount: state.mount, lat: state.lat, lon: state.lon, azimuth: azimuth(), utcOffset: utcOffset(),
      shape: state.shape === 'rund' ? 'rund' : 'eckig', width: plateSize()[0], height: plateSize()[1], corner: state.corner, digitHeight: state.digitHeight, gnomonWidth: state.gnomonWidth, gnomonHeight: state.gnomonHeight, tipRadius: state.tipRadius,
      roman: state.roman, halfHours: state.halfHours, holes: state.holes,
    }, (t) => font.shape(t));
    limitGnomon(dial.gnomon);
    $$('[data-warnungen]').forEach((p) => { p.textContent = (state.step === 'wand' ? dial.warnings.filter((w) => w.includes('Wand')) : dial.warnings).join(' '); });
    if (state.step === 'gestalten' || state.step === 'drucken') {
      model = await buildModel(dial, font, { plate: state.plate, relief: state.relief });
      if (preview === undefined) {
        try { preview = new Preview($('#modell-fenster')); } catch (err) {
          // Ohne WebGL gibt es keine Vorschau, das Modell selbst ist trotzdem fertig.
          console.warn(err);
          preview = null;
          $('.sonnenlauf').hidden = true;
          $('#modell-fenster').innerHTML = '<p class="ohne-bild">Dein Browser zeigt keine 3D-Grafik an. Die Datei lässt sich trotzdem herunterladen.</p>';
        }
      }
      if (lastKey !== dialKey()) { lastKey = dialKey(); freshTime = true; if (!touched.has('day')) daySelect.value = defaultDay(); }
      preview?.setModel(model, dial, state.colors === 'zwei');
      setTimeRange();
      showPrint();
    }
    buildError = false;
  } catch (err) {
    console.error(err);
    buildError = true;
    dirty = false;
    $$('[data-warnungen]').forEach((p) => { p.textContent = 'Das Modell ließ sich nicht bauen. Lade die Seite neu oder ändere die letzte Einstellung.'; });
  } finally {
    clearTimeout(slow);
    $('#baut').hidden = true;
    $('#laden').disabled = buildError || !model || !dial.labels.length;
    building = false;
    if (dirty) queueBuild();
  }
}

/* ---------- Sonnenlauf in der Vorschau ---------- */

const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const daySelect = $('#tag');
daySelect.append(new Option('heute', 'heute'), ...MONATE.map((m, i) => new Option(`21. ${m}`, i)));
const defaultDay = () => ((state.time === 'sommer') === (state.lat >= 0) ? '5' : '11');
daySelect.onchange = () => { touched.add('day'); updateSun(); };
$('#uhrzeit').oninput = updateSun;

function setTimeRange() {
  const h = dial.labels.map((l) => l.clock);
  // Stunden können über Mitternacht laufen, deshalb am größten Loch aufschneiden.
  const s = [...h].sort((a, b) => a - b);
  let start = s[0] ?? 6, hole = -1;
  s.forEach((v, i) => { const g = ((s[(i + 1) % s.length] - v + 23) % 24) + 1; if (g > hole) { hole = g; start = s[(i + 1) % s.length]; } });
  const len = s.length > 1 ? 24 - hole : 12;
  const r = $('#uhrzeit');
  r.min = start - 1; r.max = start + len + 1;
  if (freshTime) { r.value = start + Math.round(len * 0.7); freshTime = false; }
  updateSun();
}

const clockText = (t) => { const m = Math.round((((t % 24) + 24) % 24) * 60) % 1440; return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };

function updateSun() {
  if (!dial || !preview) return;
  const r = $('#uhrzeit'), clock = +r.value, off = utcOffset(), now = new Date();
  r.style.setProperty('--wert', `${(clock - r.min) / (r.max - r.min) * 100}%`);
  const [m, d] = daySelect.value === 'heute' ? [now.getMonth(), now.getDate()] : [+daySelect.value, 21];
  const when = new Date(Date.UTC(now.getFullYear(), m, d) + (clock - off) * 3600000);
  const { dec, eot } = solarPosition(when);
  const s = sunVector(hourAngle(clock, off, state.lon, eot), dec, state.lat);
  const front = s[0] * dial.basis.n[0] + s[1] * dial.basis.n[1] + s[2] * dial.basis.n[2];
  const lit = s[2] > 0 && front > 0.01;
  preview.setSun(s, lit ? front : 0);
  $('#uhrzeit-text').textContent = lit ? `${clockText(clock)} Uhr, die Sonnenuhr zeigt ${clockText(clock + eot / 60)}` : `${clockText(clock)} Uhr, keine Sonne auf der Uhr`;
}

/* ---------- Drucken ---------- */

const list = (sel, items) => $(sel).replaceChildren(...items.map((t) => Object.assign(document.createElement('li'), { textContent: t })));

function showPrint() {
  const two = state.colors === 'zwei', stl = state.format === 'stl';
  const where = state.mount === 'wand' ? `Wanduhr für eine Wand nach ${direction(state.wallAzimuth)}`
    : toNorth() ? `Bodenuhr in Nord-Süd-Richtung, lesbar von ${compassName(readerNorth())}` : `Bodenuhr, Unterkante nach ${direction(state.wallAzimuth)}`;
  $('#zusammenfassung').textContent = `${where}${state.place ? `, ${state.place}` : ''}, ${state.time === 'sommer' ? 'Sommerzeit' : 'Winterzeit'}. Druckmaß ${plateSize().map((x) => komma(x)).join(' × ')} × ${komma(model.height)} mm.`;
  $('#laden').textContent = `${stl ? 'STL' : 'OBJ'} herunterladen`;
  $('#inhalt').textContent = `${!two ? `ZIP mit der ${stl ? 'STL' : 'OBJ'}-Datei, alles in einem Körper.`
    : stl ? 'ZIP mit drei STL-Dateien: weißer Körper, schwarze Teile und beides zusammen. STL speichert keine Farben, deshalb sind die Teile getrennt.'
      : 'ZIP mit OBJ und Farbdatei (MTL). Der weiße Körper und die schwarzen Teile sind getrennte Objekte.'} Dazu kommt eine Textdatei mit allen Einstellungen und deinem Standort.`;
  list('#druck-tipps', [
    'Flach mit der Rückseite aufs Druckbett legen. Stützen sind nicht nötig.',
    ...(two ? [
      `Mit einem einfachen Drucker: ${stl ? 'die komplette Datei' : 'das Modell'} weiß starten und bei ${komma(state.plate)} mm Höhe auf schwarzes Filament wechseln. Alles Schwarze liegt oberhalb.`,
      stl ? 'Mit Mehrfarbdrucker: die weiße und die schwarze Datei zusammen laden und im Slicer als ein Objekt mit mehreren Teilen öffnen.'
        : 'Mit Mehrfarbdrucker: im Slicer jedem der beiden Objekte sein Filament zuweisen.'] : []),
    'PETG oder ASA nehmen. PLA verzieht sich in der prallen Sonne.',
  ]);
  const pole = state.lat >= 0 ? 'Norden' : 'Süden';
  list('#montage-tipps', state.mount === 'boden' ? [
    'Mit der Wasserwaage genau waagerecht ausrichten.',
    ...(toNorth() ? [] : [`Die Platte parallel zu der eingezeichneten Linie legen. Die Unterkante, von der aus die Ziffern aufrecht stehen, zeigt nach ${direction(state.wallAzimuth)}.`]),
    `${toNorth() ? '' : 'Zur Kontrolle: '}Das Dreieck zeigt mit der hohen Seite nach ${pole}. Gemeint ist die geografische Richtung, der Kompass weicht etwas davon ab.`,
    toNorth() ? 'Einfacher Abgleich: an einem sonnigen Tag drehen, bis die Uhr die Zeit aus der Vorschau für heute zeigt.'
      : 'An einem sonnigen Tag mit der Zeit vergleichen, die die Vorschau für heute anzeigt.',
  ] : [
    'Flach an die eingezeichnete Wand schrauben oder kleben.',
    ...(dial.holes.length ? ['Die beiden Schraublöcher liegen auf gleicher Höhe. Mit der Wasserwaage ausrichten.'] : ['Die Ziffern müssen aufrecht stehen. Mit der Wasserwaage ausrichten.']),
    'An einer anderen Wand oder in einer anderen Stadt geht die Uhr falsch.',
  ]);
}

const infoText = () => describeDial({
  mount: state.mount, lat: state.lat, lon: state.lon, place: state.place, azimuth: azimuth(), toNorth: toNorth(),
  zone: state.tz.zone, hasDst: state.tz.hasDst, summer: state.time === 'sommer', utcOffset: utcOffset(),
  shape: state.shape, plate: state.plate, relief: state.relief, digitHeight: state.digitHeight, tipRadius: state.tipRadius,
  fontName: state.font === 'eigene' ? state.customFontName : FONTS.find((f) => f.id === state.font).name,
  roman: state.roman, halfHours: state.halfHours, twoColor: state.colors === 'zwei',
}, dial, model, new Date());

$('#laden').onclick = () => {
  const slug = state.place.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const file = makeDownload(model, {
    format: state.format, twoColor: state.colors === 'zwei', info: infoText(),
    name: ['sonnenuhr', state.mount, slug, state.time === 'sommer' ? 'sommerzeit' : 'winterzeit'].filter(Boolean).join('-'),
  });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([file.data], { type: file.type }));
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
};

go('montage');
initModeler().catch(() => {}); // schon laden, während der Standort gewählt wird
