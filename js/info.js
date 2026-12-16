// Textdatei mit allen Angaben zur erzeugten Sonnenuhr.
import { compassName, formatOffset, RAD } from './sun.js';

const zahl = (x, n = 1) => x.toFixed(n).replace('.', ',').replace(/,0+$/, '');
const mm = (x) => `${zahl(x)} mm`;
const grad = (x) => `${zahl(x)}°`;
const koord = (x, n, pos, neg) => `${Math.abs(x).toFixed(n).replace('.', ',')}° ${x >= 0 ? pos : neg}`;

/**
 * @param {object} p mount, lat, lon, place, azimuth, toNorth, zone, summer, utcOffset, hasDst,
 *   shape ('rund'|'quadrat'|'rechteck'), plate, relief, digitHeight, gnomonWidth, tipRadius,
 *   fontName, roman, halfHours, twoColor
 * @param {object} dial Ergebnis von createDial
 * @param {{height:number}} model Ergebnis von buildModel
 * @param {Date} date Zeitpunkt der Erstellung
 */
export function describeDial(p, dial, model, date) {
  const g = dial.gnomon, floor = p.mount === 'boden';
  const tip = Math.min(p.tipRadius, g.maxRadius);
  const section = (title, rows) => {
    const list = rows.filter(Boolean);
    const w = Math.max(...list.map(([k]) => k.length)) + 2;
    return [title, '-'.repeat(title.length), ...list.map(([k, v]) => `${`${k}:`.padEnd(w)}${v}`), ''];
  };
  const when = `${String(date.getDate()).padStart(2, '0')}.${String(date.getMonth() + 1).padStart(2, '0')}.${date.getFullYear()}, ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')} Uhr`;
  const out = [
    'SONNENUHR', '=========', '',
    `Erstellt am ${when}`, 'https://lichtbaendiger.github.io/sundial/', '',
    ...section('Standort und Ausrichtung', [
      p.place && ['Ort', p.place],
      ['Breitengrad', koord(p.lat, 5, 'Nord', 'Süd')],
      ['Längengrad', koord(p.lon, 5, 'Ost', 'West')],
      ['Montage', floor ? 'auf dem Boden, waagerecht' : 'an der Wand, senkrecht'],
      floor && ['Ausrichtung', p.toNorth ? 'Nord-Süd-Richtung' : 'an einer eingezeichneten Linie'],
      floor ? ['Ziffern lesbar von', `${compassName(p.azimuth)} (Unterkante zeigt nach ${grad(p.azimuth)})`]
        : ['Wand schaut nach', `${compassName(p.azimuth)} (${grad(p.azimuth)})`],
      floor && ['Hohe Seite', `des ${g.flat ? 'Trapezes' : 'Dreiecks'} zeigt nach ${p.lat >= 0 ? 'Norden' : 'Süden'}`],
    ]),
    ...section('Zeit', [
      ['Zifferblatt', `${!p.hasDst ? 'Normalzeit' : p.summer ? 'Sommerzeit' : 'Winterzeit'} (${formatOffset(p.utcOffset)})`],
      p.zone && ['Zeitzone', p.zone],
      ['Stunden', [...dial.labels].sort((a, b) => a.clock - b.clock).map((l) => l.text).join(', ')],
      ['Zeitgleichung', 'nicht eingerechnet, bis zu 16 Minuten Abweichung im Jahreslauf'],
    ]),
    ...section('Platte', [
      ['Form', { rund: 'rund', quadrat: 'quadratisch', rechteck: 'rechteckig' }[p.shape]],
      p.shape === 'rund' && ['Durchmesser', mm(dial.width)],
      p.shape === 'quadrat' && ['Seitenlänge', mm(dial.width)],
      p.shape === 'rechteck' && ['Breite', mm(dial.width)],
      p.shape === 'rechteck' && [floor ? 'Tiefe' : 'Höhe', mm(dial.height)],
      p.shape !== 'rund' && ['Radius der Ecken', mm(dial.corner)],
      ['Dicke', mm(p.plate)],
      ['Schraublöcher', dial.holes.length ? `2 Stück, ${mm(dial.holeBore * 2)} Durchmesser, Abstand ${mm(Math.hypot(dial.holes[1][0] - dial.holes[0][0], dial.holes[1][1] - dial.holes[0][1]))}` : 'keine'],
    ]),
    ...section('Schrift', [
      ['Schriftart', p.fontName],
      ['Ziffern', p.roman ? 'römisch' : 'arabisch'],
      ['Höhe der Ziffern', mm(dial.digitHeight) + (dial.digitHeight < p.digitHeight - 0.05 ? ` (eingestellt ${mm(p.digitHeight)}, aus Platzgründen verkleinert)` : '')],
      ['Erhabene Höhe', mm(p.relief)],
      ['Halbe Stunden', p.halfHours ? 'mit Strichen' : 'ohne Striche'],
    ]),
    ...section(g.flat ? 'Schattentrapez' : 'Schattendreieck', [
      ['Höhe über Platte', mm(model.height - p.plate) + (tip >= 0.05 ? ` (ohne Rundung ${mm(g.height)})` : '')],
      ['Länge am Fuß', mm(Math.abs(g.profile[1][0] - g.profile[0][0]))],
      ['Dicke', mm(g.width)],
      [g.flat ? 'Rundung der Ecken' : 'Rundung der Spitze', tip >= 0.05 ? mm(tip) : 'keine'],
      ['Winkel zur Platte', grad(dial.sigma / RAD)],
    ]),
    ...section('Druck', [
      ['Druckmaß', `${zahl(dial.width)} × ${zahl(dial.height)} × ${mm(model.height)}`],
      ['Farben', p.twoColor ? 'Schrift und Dreieck schwarz, Körper weiß' : 'einfarbig'],
      p.twoColor && ['Filamentwechsel', `bei ${mm(p.plate)} Höhe von Weiß auf Schwarz`],
      ['Einheit', 'Millimeter'],
    ]),
    ...(dial.warnings.length ? ['Hinweise', '--------', ...dial.warnings, ''] : []),
  ];
  // Windows-Zeilenenden, damit auch einfache Editoren die Datei richtig zeigen
  return out.join('\r\n');
}
