// Sonnenstand und Zeitzonen. Winkel in Grad, Vektoren als [Ost, Nord, Oben].
import tzLookup from '../vendor/tz-lookup/tz-lookup.min.js';

export const RAD = Math.PI / 180;
export const EKLIPTIK = 23.44;

/** Richtung zur Sonne für Stundenwinkel H, Deklination dec und Breite lat. */
export function sunVector(H, dec, lat) {
  const h = H * RAD, d = dec * RAD, p = lat * RAD;
  return [
    -Math.cos(d) * Math.sin(h),
    Math.sin(d) * Math.cos(p) - Math.cos(d) * Math.cos(h) * Math.sin(p),
    Math.sin(d) * Math.sin(p) + Math.cos(d) * Math.cos(h) * Math.cos(p),
  ];
}

/** Deklination (Grad) und Zeitgleichung (Minuten) für einen Zeitpunkt, nach NOAA. */
export function solarPosition(date) {
  const T = (date.getTime() / 86400000 + 2440587.5 - 2451545) / 36525;
  const L = (280.46646 + T * (36000.76983 + T * 0.0003032)) * RAD;
  const M = (357.52911 + T * (35999.05029 - 0.0001537 * T)) * RAD;
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const C = (Math.sin(M) * (1.914602 - T * (0.004817 + 0.000014 * T))
    + Math.sin(2 * M) * (0.019993 - 0.000101 * T) + Math.sin(3 * M) * 0.000289) * RAD;
  const om = (125.04 - 1934.136 * T) * RAD;
  const lam = L + C - (0.00569 + 0.00478 * Math.sin(om)) * RAD;
  const eps = (23.4392911 - 0.0130042 * T + 0.00256 * Math.cos(om)) * RAD;
  const dec = Math.asin(Math.sin(eps) * Math.sin(lam)) / RAD;
  const y = Math.tan(eps / 2) ** 2;
  const eot = 4 / RAD * (y * Math.sin(2 * L) - 2 * e * Math.sin(M)
    + 4 * e * y * Math.sin(M) * Math.cos(2 * L)
    - 0.5 * y * y * Math.sin(4 * L) - 1.25 * e * e * Math.sin(2 * M));
  return { dec, eot };
}

const wrap180 = (a) => ((a + 180) % 360 + 360) % 360 - 180;

/** Stundenwinkel der mittleren Sonne für eine Uhrzeit (Stunden) mit UTC-Versatz (Stunden). */
export function hourAngle(clock, utcOffset, lon, eot = 0) {
  return wrap180(15 * (clock - utcOffset - 12 + eot / 60) + lon);
}

function offsetHours(zone, date) {
  const parts = {};
  for (const p of new Intl.DateTimeFormat('en-US', {
    timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(date)) parts[p.type] = +p.value;
  const local = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return Math.round((local - date.getTime()) / 60000) / 60;
}

/** Zeitzone eines Ortes: Name, Winter- und Sommerzeit-Versatz, aktueller Versatz. */
export function timeZoneAt(lat, lon, now = new Date()) {
  let zone;
  try { zone = tzLookup(lat, lon); offsetHours(zone, now); } catch { zone = null; }
  if (!zone) {
    const o = Math.round(lon / 15);
    return { zone: null, winter: o, summer: o, current: o, hasDst: false };
  }
  const y = now.getUTCFullYear();
  const a = offsetHours(zone, new Date(Date.UTC(y, 0, 15, 12)));
  const b = offsetHours(zone, new Date(Date.UTC(y, 6, 15, 12)));
  return { zone, winter: Math.min(a, b), summer: Math.max(a, b), current: offsetHours(zone, now), hasDst: a !== b };
}

export function formatOffset(h) {
  const m = Math.round(Math.abs(h) * 60);
  const s = h < 0 ? '−' : '+';
  return `UTC${s}${Math.floor(m / 60)}${m % 60 ? ':' + String(m % 60).padStart(2, '0') : ''}`;
}

const HIMMEL = ['Norden', 'Nordnordosten', 'Nordosten', 'Ostnordosten', 'Osten', 'Ostsüdosten', 'Südosten', 'Südsüdosten',
  'Süden', 'Südsüdwesten', 'Südwesten', 'Westsüdwesten', 'Westen', 'Westnordwesten', 'Nordwesten', 'Nordnordwesten'];
const KURZ = ['N', 'NNO', 'NO', 'ONO', 'O', 'OSO', 'SO', 'SSO', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
export const compassShort = (az) => KURZ[Math.round((((az % 360) + 360) % 360) / 22.5) % 16];
export const compassName = (az) => HIMMEL[Math.round((((az % 360) + 360) % 360) / 22.5) % 16];
