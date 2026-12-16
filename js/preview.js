// 3D-Vorschau mit echtem Sonnenstand. Welt: x = Osten, y = oben, z = Süden.
import * as T from '../vendor/three/three.min.js';
import { RAD, compassShort } from './sun.js';

/** Beschriftung, die flach auf dem Boden oder der Wand liegt. Norden ist gelb hinterlegt. */
function sign(text, size) {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = 384; c.height = 192;
  if (text === 'N') {
    g.fillStyle = '#ffc93c'; g.strokeStyle = '#22315f'; g.lineWidth = 8;
    g.beginPath(); g.arc(192, 96, 88, 0, 7); g.fill(); g.stroke();
  }
  g.fillStyle = '#22315f';
  g.font = '800 150px "Alegreya Sans", sans-serif';
  g.textAlign = 'center';
  const m = g.measureText(text);
  g.fillText(text, 192, 96 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  const mesh = new T.Mesh(new T.PlaneGeometry(2 * size, size),
    new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
  mesh.position.z = size * 0.03;
  return mesh;
}

export class Preview {
  constructor(host) {
    this.host = host;
    this.renderer = new T.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFShadowMap;
    host.append(this.renderer.domElement);
    this.renderer.domElement.setAttribute('aria-hidden', 'true');

    this.scene = new T.Scene();
    this.scene.background = new T.Color('#8fa5c6');
    this.camera = new T.PerspectiveCamera(32, 1, 1, 5000);
    this.controls = new T.OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enablePan = false;
    this.controls.addEventListener('change', () => this.render());

    this.sky = new T.HemisphereLight('#dfe9ff', '#8d9ab5', 1.15);
    this.sun = new T.DirectionalLight('#fff7e6', 2.3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.scene.add(this.sky, this.sun, this.sun.target);

    this.dial = new T.Group();
    this.dial.matrixAutoUpdate = false;
    this.scene.add(this.dial);

    this.white = new T.MeshStandardMaterial({ color: '#f3f3f0', roughness: 0.85, flatShading: true });
    this.black = new T.MeshStandardMaterial({ color: '#17181c', roughness: 0.75, flatShading: true });
    this.base = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshLambertMaterial({ color: '#a9b9d0' }));
    this.base.receiveShadow = true;
    this.dial.add(this.base);
    this.parts = [];
    this.signs = [];
    document.fonts?.load('800 20px "Alegreya Sans"').then(() => { if (this.dialData) { this.placeSigns(); this.render(); } });

    new ResizeObserver(() => this.resize()).observe(host);
  }

  setModel(model, dial, twoColor) {
    for (const m of this.parts) { this.dial.remove(m); m.geometry.dispose(); }
    const make = (mesh, material) => {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(mesh.positions, 3));
      g.setIndex(new T.BufferAttribute(mesh.indices, 1));
      const o = new T.Mesh(g, material);
      o.castShadow = o.receiveShadow = true;
      this.dial.add(o);
      return o;
    };
    this.parts = twoColor ? [make(model.body, this.white), make(model.dark, this.black)] : [make(model.whole, this.white)];

    const { x, y, n } = dial.basis;
    const w = (v) => [v[0], v[2], -v[1]];
    const [X, Y, Z] = [w(x), w(y), w(n)];
    this.dial.matrix.set(
      X[0], Y[0], Z[0], 0, X[1], Y[1], Z[1], 0, X[2], Y[2], Z[2], 0, 0, 0, 0, 1);
    this.dial.matrixWorldNeedsUpdate = true;
    const size = Math.max(dial.width, dial.height);
    this.base.scale.set(size * 30, size * 30, 1);
    this.axes = { X: new T.Vector3(...X), Y: new T.Vector3(...Y), Z: new T.Vector3(...Z) };
    this.size = size;
    this.dialData = dial;
    this.placeSigns();
    this.modelHeight = model.height;

    const r = size;
    const cam = this.sun.shadow.camera;
    Object.assign(cam, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 8 * r });
    cam.updateProjectionMatrix();
    this.sun.shadow.normalBias = r * 0.002;
    this.sun.shadow.bias = -0.0004;

    const view = JSON.stringify([dial.basis, dial.width, dial.height]);
    if (view !== this.view) { this.view = view; this.resetView(); }
    this.placeSun();
    this.render();
  }

  /** Himmelsrichtungen rund um die Uhr. An der Wand stehen sie links und rechts. */
  placeSigns() {
    for (const s of this.signs) { this.dial.remove(s); s.geometry.dispose(); s.material.map.dispose(); s.material.dispose(); }
    const { basis, width, height, shape } = this.dialData, { size } = this;
    const h = size * 0.15, gap = size * 0.1;
    const azimuths = basis.n[2] > 0.5 ? [0, 90, 180, 270]
      : [-1, 1].map((k) => Math.atan2(k * basis.x[0], k * basis.x[1]) / RAD);
    this.signs = azimuths.map((az) => {
      const e = Math.sin(az * RAD), n = Math.cos(az * RAD);
      const dx = basis.x[0] * e + basis.x[1] * n, dy = basis.y[0] * e + basis.y[1] * n;
      const edge = shape === 'rund' ? size / 2 : Math.min(width / 2 / Math.max(1e-9, Math.abs(dx)), height / 2 / Math.max(1e-9, Math.abs(dy)));
      const text = compassShort(az), s = sign(text, h);
      const r = edge + gap + (text.length - 1) * h * 0.25;
      s.position.x = dx * r; s.position.y = dy * r;
      this.dial.add(s);
      return s;
    });
  }

  resetView() {
    const { X, Y, Z } = this.axes;
    const flat = Z.y > 0.5;
    const dir = flat
      // seitlich versetzt, damit das Dreieck das N nicht verdeckt
      ? new T.Vector3().addScaledVector(X, this.dialData.gnomon.b[0] > 0.05 ? 0.32 : -0.32).addScaledVector(Y, -0.8).addScaledVector(Z, 1)
      : new T.Vector3().addScaledVector(X, -0.5).addScaledVector(Y, 0.12).addScaledVector(Z, 1);
    const aspect = Math.min(1, this.camera.aspect);
    const dist = this.size * 2.7 / aspect;
    this.camera.near = this.size / 20;
    this.camera.far = this.size * 40;
    this.camera.updateProjectionMatrix();
    this.controls.target.copy(Z).multiplyScalar(this.modelHeight * (flat ? 0.25 : 0.15));
    this.camera.position.copy(dir.normalize().multiplyScalar(dist)).add(this.controls.target);
    this.controls.minDistance = this.size * 0.8;
    this.controls.maxDistance = this.size * 8;
    this.controls.update();
  }

  /** s: Sonnenrichtung [Ost, Nord, Oben]; front: wie steil das Licht auftrifft (0 = gar nicht, 1 = senkrecht) */
  setSun(s, front) { this.s = s; this.front = front; if (this.size) { this.placeSun(); this.render(); } }

  placeSun() {
    if (!this.s) return;
    this.sun.position.set(this.s[0], this.s[2], -this.s[1]).multiplyScalar(this.size * 4);
    // Flaches Licht wird aufgehellt wie von einer Kamera, sonst wäre der Winter kaum zu erkennen.
    this.sun.intensity = this.front > 0 ? Math.min(7, Math.max(1.8, 1.7 / this.front)) : 0;
    this.sky.intensity = this.front > 0 ? 1.3 : 1.7;
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    const first = !this.sized;
    this.sized = true;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (first && this.axes) this.resetView();
    this.render();
  }

  render() {
    if (this.sized && this.axes) this.renderer.render(this.scene, this.camera);
  }
}
