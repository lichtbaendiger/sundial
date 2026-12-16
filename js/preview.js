// 3D-Vorschau mit echtem Sonnenstand. Welt: x = Osten, y = oben, z = Süden.
import * as T from '../vendor/three/three.min.js';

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
    this.base.scale.set(dial.size * 30, dial.size * 30, 1);
    this.axes = { X: new T.Vector3(...X), Y: new T.Vector3(...Y), Z: new T.Vector3(...Z) };
    this.size = dial.size;
    this.modelHeight = model.height;

    const r = dial.size;
    const cam = this.sun.shadow.camera;
    Object.assign(cam, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 8 * r });
    cam.updateProjectionMatrix();
    this.sun.shadow.normalBias = r * 0.002;
    this.sun.shadow.bias = -0.0004;

    const view = JSON.stringify([dial.basis, dial.size]);
    if (view !== this.view) { this.view = view; this.resetView(); }
    this.placeSun();
    this.render();
  }

  resetView() {
    const { X, Y, Z } = this.axes;
    const flat = Z.y > 0.5;
    const dir = flat
      ? new T.Vector3().addScaledVector(X, -0.25).addScaledVector(Y, -0.8).addScaledVector(Z, 1)
      : new T.Vector3().addScaledVector(X, -0.5).addScaledVector(Y, 0.12).addScaledVector(Z, 1);
    const aspect = Math.min(1, this.camera.aspect);
    const dist = this.size * 2.05 / aspect;
    this.camera.near = this.size / 20;
    this.camera.far = this.size * 40;
    this.camera.updateProjectionMatrix();
    this.controls.target.copy(Z).multiplyScalar(this.modelHeight * (flat ? 0.4 : 0.15));
    this.camera.position.copy(dir.normalize().multiplyScalar(dist)).add(this.controls.target);
    this.controls.minDistance = this.size * 0.8;
    this.controls.maxDistance = this.size * 8;
    this.controls.update();
  }

  /** s: Sonnenrichtung [Ost, Nord, Oben]; lit: trifft die Sonne das Zifferblatt? */
  setSun(s, lit) { this.s = s; this.lit = lit; if (this.size) { this.placeSun(); this.render(); } }

  placeSun() {
    if (!this.s) return;
    this.sun.position.set(this.s[0], this.s[2], -this.s[1]).multiplyScalar(this.size * 4);
    this.sun.intensity = this.lit ? 2.3 : 0;
    this.sky.intensity = this.lit ? 1.15 : 1.7;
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
