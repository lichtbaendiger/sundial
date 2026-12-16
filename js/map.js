// Karte: Standort wählen und eine Wand oder Bodenlinie mit zwei Ziehpunkten einzeichnen.
import * as L from '../vendor/leaflet/leaflet.js';

const ARROW = [[-6, 6], [-6, 38], [-15, 38], [0, 60], [15, 38], [6, 38], [6, 6]];

const icon = (cls, size) => L.divIcon({ className: `punkt ${cls}`, iconSize: [size, size], html: '<i></i>' });

/** Ziehpunkte auch mit den Pfeiltasten bewegen. */
function nudgeable(marker, map, moved) {
  marker.on('add', () => marker.getElement().addEventListener('keydown', (e) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!d) return;
    e.preventDefault(); e.stopPropagation();
    const k = e.shiftKey ? 10 : 1;
    marker.setLatLng(map.containerPointToLatLng(map.latLngToContainerPoint(marker.getLatLng()).add([d[0] * k, d[1] * k])));
    moved();
  }));
  return marker;
}

export class SiteMap {
  constructor(host, { onLocation, onWall }) {
    this.onWall = onWall;
    this.map = L.map(host, { zoomControl: false, maxZoom: 22, worldCopyJump: true }).setView([50, 10.5], 5);
    this.map.attributionControl.setPrefix(false);
    L.control.zoom({ position: 'topright', zoomInTitle: 'Vergrößern', zoomOutTitle: 'Verkleinern' }).addTo(this.map);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxNativeZoom: 19, maxZoom: 22,
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap-Mitwirkende</a>',
    }).addTo(this.map);

    this.place = nudgeable(L.marker([0, 0], { draggable: true, icon: icon('ort', 44), title: 'Standort', alt: 'Standort', keyboard: true }),
      this.map, () => onLocation(this.place.getLatLng().wrap()));
    this.place.on('dragend', () => onLocation(this.place.getLatLng().wrap()));
    this.map.on('click', (e) => { if (this.mode === 'standort') onLocation(e.latlng.wrap()); });

    const end = (name) => {
      const m = nudgeable(L.marker([0, 0], { draggable: true, icon: icon('ecke', 48), title: name, alt: name, zIndexOffset: 1000 }),
        this.map, () => this.wallChanged());
      return m.on('drag', () => this.wallChanged());
    };
    this.ends = [end('Erstes Ende der Linie'), end('Zweites Ende der Linie')];
    this.band = L.polygon([], { className: 'wand-aussen', stroke: false, fillColor: '#ffc93c', fillOpacity: 0.55, interactive: false });
    this.line = L.polyline([], { color: '#22315f', weight: 7, interactive: false });
    this.arrow = L.polygon([], { color: '#22315f', weight: 2, fillColor: '#ffc93c', fillOpacity: 1, interactive: false });
    this.wall = L.layerGroup([this.band, this.line, this.arrow, ...this.ends]);
    // Pfeil für die Ausrichtung nach Norden (auf der Südhalbkugel nach Süden), ohne Ziehpunkte
    this.north = L.polygon([], { color: '#22315f', weight: 2, fillColor: '#ffc93c', fillOpacity: 1, interactive: false });
    this.map.on('zoomend', () => {
      if (this.mode === 'wand') this.drawWall();
      if (this.mode === 'nord') this.drawNorth();
    });
    this.side = 1;
  }

  /** 'standort', 'wand' (Linie mit Ziehpunkten) oder 'nord' (nur Pfeil nach Norden) */
  setMode(mode) {
    this.mode = mode;
    const m = this.map;
    m.invalidateSize();
    if (mode !== 'wand') { this.wall.remove(); if (this.hasPlace) this.place.addTo(m); }
    if (mode !== 'nord') this.north.remove();
    if (mode === 'nord') {
      m.setView(this.place.getLatLng(), Math.max(19, m.getZoom()), { animate: false });
      this.north.addTo(m);
      this.drawNorth();
    }
    if (mode === 'wand') {
      this.place.remove();
      this.wall.addTo(m);
      if (!this.hasWall) this.resetWall();
      else m.fitBounds(this.line.getBounds().pad(0.8), { maxZoom: 21, animate: false });
      this.wallChanged();
    }
  }

  setPlace(lat, lon, zoom) {
    this.hasPlace = true;
    this.hasWall = false;
    this.place.setLatLng([lat, lon]);
    if (this.mode === 'standort') this.place.addTo(this.map);
    if (zoom) this.map.setView([lat, lon], zoom, { animate: false });
    if (this.mode === 'nord') this.drawNorth();
  }

  resetWall() {
    const c = this.place.getLatLng();
    this.map.setView(c, 20, { animate: false });
    const p = this.map.project(c, 20), d = Math.min(90, this.map.getSize().x * 0.25);
    this.ends[0].setLatLng(this.map.unproject(p.add([-d, 0]), 20));
    this.ends[1].setLatLng(this.map.unproject(p.add([d, 0]), 20));
    this.side = c.lat >= 0 ? 1 : -1; // zeigt zunächst zur Mittagssonne
    this.hasWall = true;
  }

  flip() { this.side *= -1; this.wallChanged(); }

  /** Himmelsrichtung, in die der Pfeil zeigt (0 = Norden, 90 = Osten). */
  get azimuth() {
    const [a, b] = this.ends.map((m) => this.map.project(m.getLatLng(), 22));
    const along = Math.atan2(b.x - a.x, a.y - b.y) * 180 / Math.PI;
    return (along + 90 * this.side + 720) % 360;
  }

  wallChanged() { this.drawWall(); this.onWall(this.azimuth); }

  drawWall() {
    const [A, B] = this.ends.map((m) => m.getLatLng());
    const [a, b] = [A, B].map((q) => this.map.latLngToLayerPoint(q));
    const az = this.azimuth * Math.PI / 180;
    const n = L.point(Math.sin(az), -Math.cos(az)), t = L.point(-n.y, n.x);
    const mid = a.add(b).divideBy(2);
    const ll = (pts) => pts.map((q) => this.map.layerPointToLatLng(q));
    const off = (q, x, y) => q.add(n.multiplyBy(y)).add(t.multiplyBy(x));
    this.line.setLatLngs([A, B]);
    this.band.setLatLngs(ll([a, b, off(b, 0, 26), off(a, 0, 26)]));
    this.arrow.setLatLngs(ll(ARROW.map(([x, y]) => off(mid, x, y))));
  }

  drawNorth() {
    const c = this.map.latLngToLayerPoint(this.place.getLatLng());
    this.north.setLatLngs(ARROW.map(([x, y]) => this.map.layerPointToLatLng(c.add(this.place.getLatLng().lat >= 0 ? [x, -y - 16] : [x, y + 16]))));
  }
}

/**
 * Ortssuche in den OpenStreetMap-Daten. Nur auf ausdrückliches Absenden, keine
 * Vorschläge beim Tippen. Antwortet Nominatim nicht, springt Photon ein.
 */
export async function searchPlace(query) {
  try { return await nominatim(query); } catch { return photon(query); }
}

async function getJSON(base, params) {
  const url = new URL(base);
  url.search = new URLSearchParams(params);
  const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

async function nominatim(q) {
  const hits = await getJSON('https://nominatim.openstreetmap.org/search', { q, format: 'jsonv2', limit: '6', 'accept-language': 'de' });
  return hits.map((o) => ({
    lat: +o.lat, lon: +o.lon, label: o.display_name,
    name: o.name || o.display_name.split(',')[0],
    zoom: o.boundingbox ? zoomFor(o.boundingbox.map(Number)) : 17,
  }));
}

async function photon(q) {
  const { features } = await getJSON('https://photon.komoot.io/api/', { q, limit: '6', lang: 'de' });
  return features.map(({ geometry, properties: o }) => {
    const street = [o.street, o.housenumber].filter(Boolean).join(' ');
    const parts = [o.name, street, [o.postcode, o.city].filter(Boolean).join(' '), o.state, o.country].filter(Boolean);
    const [w, n, e, s] = o.extent ?? [];
    return {
      lat: geometry.coordinates[1], lon: geometry.coordinates[0],
      label: [...new Set(parts)].join(', '), name: o.name || street || parts[0],
      zoom: o.extent ? zoomFor([s, n, w, e]) : 19,
    };
  });
}

const zoomFor = ([s, n, w, e]) => Math.max(5, Math.min(19, Math.floor(Math.log2(360 / Math.max(n - s, (e - w) / 2, 1e-4)))));

export function gpsPosition() {
  return new Promise((ok, fail) => {
    if (!navigator.geolocation) return fail(new Error('Dein Browser unterstützt keine Standortabfrage. Suche den Ort oder tippe auf die Karte.'));
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy }),
      (e) => fail(new Error(e.code === 1
        ? 'Der Zugriff auf den Standort ist gesperrt. Erlaube ihn im Browser, suche den Ort oder tippe auf die Karte.'
        : 'Dein Standort ließ sich nicht bestimmen. Suche den Ort oder tippe auf die Karte.')),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  });
}
